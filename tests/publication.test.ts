// @vitest-environment node
import { afterEach, beforeEach, expect, it } from 'vitest';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import spec from '../scripts/release-inputs.json';
import { assertPublicInputs } from '../scripts/releaseInputs';

let root: string;
function put(file: string, value: unknown) {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value));
}

// Use dummy catalogs plus the exact published icons and sprites. Never read backups or screenshots.
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'midway-public-'));
  for (const [name, keys] of Object.entries(spec.data)) {
    put('data/' + name, Object.fromEntries(keys.map(k => [k, []])));
  }
  for (const name of spec.public) {
    put('public/' + name, {});
    if (/\.(?:webp|png|svg)$/.test(name) || name.startsWith('radar/') || name === 'r6/index.html') {
      copyFileSync('public/' + name, join(root, 'public', name));
    }
  }
  for (const name of spec.probe) put('probe/' + name, {});
  expect(() => assertPublicInputs(root)).not.toThrow();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

it.each(['data/renamed.json', 'public/album/photo.png', 'public/sprites/.extra', 'probe/notes.json'])
  ('rejects unexpected input %s without logging its name', path => {
    put(path, { nickname: 'synthetic' });
    expect(() => assertPublicInputs(root)).toThrow(/^Unapproved input in (data|public|probe)\/\. Move private files out of the project\.$/);
  });

it('rejects an export renamed to a catalog or embedded deeper inside it', () => {
  put('data/aliases.json', { nickname: 'synthetic', ownedHeroes: [] });
  expect(() => assertPublicInputs(root)).toThrow('Unexpected catalog structure');
  put('data/aliases.json', { version: 1, heroes: [{ local: { profileId: 'synthetic' } }], antiques: [], souvenirs: [], effects: [] });
  expect(() => assertPublicInputs(root)).toThrow('Private profile data');
});

it('rejects a symlink at an approved path and a missing required input', () => {
  const index = join(root, 'probe/index.html');
  rmSync(index);
  expect(() => assertPublicInputs(root)).toThrow('Missing approved input');
  symlinkSync(join(root, 'data/aliases.json'), index);
  expect(() => assertPublicInputs(root)).toThrow('Unapproved input');
});

it('rejects a replacement image even when it has an approved name', () => {
  put('public/icons/vault-180.png', { fake: true });
  expect(() => assertPublicInputs(root)).toThrow('Unreviewed public image');
});

it('rejects an unreviewed preview and any additional report', () => {
  put('public/r6/index.html', { unreviewed: true });
  expect(() => assertPublicInputs(root)).toThrow('Unreviewed preview input');
  put('public/r6/export.json', {});
  expect(() => assertPublicInputs(root)).toThrow('Unapproved input');
});

it('blocks a recent match in a catalog even without a player name', () => {
  put('data/aliases.json', { version: 1, heroes: [{ match_id: 1 }], antiques: [], souvenirs: [], effects: [] });
  expect(() => assertPublicInputs(root)).toThrow('Private profile data');
});

it.each(['radar/index.html', 'radar/snapshot.json', 'radar/app.js', 'radar/site.css'])('rejects unreviewed replacement of %s', file => {
  put('public/' + file, { unreviewed: true });
  expect(() => assertPublicInputs(root)).toThrow('Unreviewed radar input');
});
