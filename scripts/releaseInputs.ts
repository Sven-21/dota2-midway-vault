/** Both distributions use this allowlist. A build must never publish arbitrary directory contents. */
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import inputSpec from './release-inputs.json';
import lockedSources from './etl/inputs.lock.json';

const reviewed = new Map(Object.entries({ ...inputSpec.reviewedImages, ...lockedSources.assetSha256 }));
const privateKeys = new Set(['ownedHeroes', 'nickname', 'profileId', 'accountId32', 'account_id',
  'steamId64', 'steam_id', 'match_id', 'matchId', 'personaname', 'recentMatches']);

export const REQUIRED_DATA = Object.keys(inputSpec.data).sort();
export const PUBLIC_FILES = inputSpec.public;
export const SPRITE_FILES = PUBLIC_FILES.filter(name => name.startsWith('sprites/'))
  .map(name => name.slice('sprites/'.length));

function checkDirectory(root: string, dir: string, files: string[]): void {
  const expected = new Set(files);
  const walk = (path: string, prefix: string) => {
    const stat = lstatSync(path);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Invalid input directory: ' + dir);
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const relative = prefix + entry.name;
      if (entry.isFile() && entry.name === '.DS_Store') continue; // macOS metadata is never emitted
      if (entry.isDirectory() && files.some(file => file.startsWith(relative + '/'))) {
        walk(resolve(path, entry.name), relative + '/');
      } else if (!entry.isFile() || !expected.delete(relative)) {
        // Never copy a private filename into a public build log.
        throw new Error('Unapproved input in ' + dir + '/. Move private files out of the project.');
      }
    }
  };
  walk(resolve(root, dir), '');
  if (expected.size) throw new Error('Missing approved input in ' + dir + '/: ' + [...expected].join(', '));
}

export function assertPublicInputs(root: string): void {
  checkDirectory(root, 'data', REQUIRED_DATA);
  checkDirectory(root, 'public', PUBLIC_FILES);
  checkDirectory(root, 'probe', inputSpec.probe);
  const preview = 'r6/index.html';
  if (!PUBLIC_FILES.includes(preview) || PUBLIC_FILES.filter(p => p.startsWith('r6/')).length !== 1) {
    throw new Error('Unexpected preview inventory');
  }
  const previewHash = createHash('sha256').update(readFileSync(resolve(root, 'public', preview))).digest('hex');
  if (previewHash !== inputSpec.reviewedPreview['public/r6/index.html']) throw new Error('Unreviewed preview input');
  const radar = new Map(Object.entries(inputSpec.reviewedRadar));
  for (const required of ['radar/index.html', 'radar/snapshot.json', 'radar/app.js', 'radar/site.css']) {
    if (!PUBLIC_FILES.includes(required)) throw new Error('Missing approved radar file');
  }
  if (radar.size !== 4 || PUBLIC_FILES.filter(file => file.startsWith('radar/')).length !== radar.size) {
    throw new Error('Unexpected radar inventory');
  }
  for (const file of PUBLIC_FILES) {
    if (file.startsWith('radar/')) {
      const actual = createHash('sha256').update(readFileSync(resolve(root, 'public', file))).digest('hex');
      if (radar.get('public/' + file) !== actual) throw new Error('Unreviewed radar input');
    }
    if (!/\.(?:webp|png|svg|jpe?g)$/i.test(file)) continue;
    const hash = createHash('sha256').update(readFileSync(resolve(root, 'public', file))).digest('hex');
    if (reviewed.get('public/' + file) !== hash) throw new Error('Unreviewed public image');
  }
  for (const [file, keys] of Object.entries(inputSpec.data)) {
    let doc: unknown;
    try {
      doc = JSON.parse(readFileSync(resolve(root, 'data', file), 'utf8'));
    } catch {
      throw new Error('Invalid catalog data/' + file);
    }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc) ||
      Object.keys(doc).length !== keys.length || !keys.every(key => Object.hasOwn(doc, key))) {
      throw new Error('Unexpected catalog structure in data/' + file);
    }
    // A renamed or embedded export must not pass as a catalog, even under an approved filename.
    const inspect = (item: unknown): void => {
      if (item == null || typeof item !== 'object') return;
      if (Object.keys(item).some(key => privateKeys.has(key))) {
        throw new Error('Private profile data in data/' + file);
      }
      for (const value of Object.values(item)) inspect(value);
    };
    inspect(doc);
  }
}
