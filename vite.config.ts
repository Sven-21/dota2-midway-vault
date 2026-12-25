import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import prefresh from '@prefresh/vite';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import { assertPublicInputs, PUBLIC_FILES, REQUIRED_DATA } from './scripts/releaseInputs';

export function licenseText(root: string): string {
  return ['LICENSE', 'THIRD_PARTY_NOTICES.md'].map(file => readFileSync(resolve(root, file), 'utf8')).join('\n');
}

export function relativeFiles(root: string, current = ''): string[] {
  let entries;
  try {
    entries = readdirSync(resolve(root, current), { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  return entries.flatMap(entry => {
    if (entry.name.startsWith('.')) return [];
    const path = current ? current + '/' + entry.name : entry.name;
    if (entry.isDirectory()) return relativeFiles(root, path);
    return entry.isFile() ? [path] : [];
  }).sort();
}

function catalogAssets(): Plugin {
  let root = process.cwd();
  let build = false;
  return {
    name: 'midway-catalog-assets',
    configResolved(config) { root = config.root; build = config.command === 'build'; },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url?.split('?')[0] === '/credits.txt') {
          response.setHeader('Content-Type', 'text/plain; charset=utf-8');
          response.end(licenseText(root));
          return;
        }
        const file = request.url?.split('?')[0].match(/^\/data\/([\w.-]+\.json)$/)?.[1];
        if (!file) return next();
        if (!REQUIRED_DATA.includes(file)) {
          response.statusCode = 404;
          response.end();
          return;
        }
        try {
          const data = readFileSync(resolve(root, 'data', file));
          response.setHeader('Content-Type', 'application/json; charset=utf-8');
          response.end(data);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') return next();
          next(error);
        }
      });
    },
    buildStart() {
      if (!build) return;
      assertPublicInputs(root);
      for (const fileName of PUBLIC_FILES) {
        const source = resolve(root, 'public', fileName);
        this.addWatchFile(source);
        this.emitFile({ type: 'asset', fileName, source: readFileSync(source) });
      }
      this.emitFile({ type: 'asset', fileName: 'credits.txt', source: licenseText(root) });
      const probe = resolve(root, 'probe/index.html');
      this.addWatchFile(probe);
      this.emitFile({ type: 'asset', fileName: 'probe/index.html', source: readFileSync(probe) });
      for (const path of REQUIRED_DATA) {
        const source = resolve(root, 'data', path);
        this.addWatchFile(source);
        this.emitFile({ type: 'asset', fileName: 'data/' + path, source: readFileSync(source) });
      }
    },
  };
}

function offlineManifest(): Plugin {
  let root = process.cwd();
  return {
    name: 'midway-offline-manifest',
    apply: 'build',
    configResolved(config) { root = config.root; },
    writeBundle: {
      order: 'post',
      handler(options) {
        if (!options.dir) throw new Error('Web 构建缺少输出目录');
        const out = resolve(root, options.dir);
        const filenames = relativeFiles(out).filter(name => name !== 'offline-manifest.json' && !name.endsWith('.map'));
        const swPath = resolve(out, 'sw.js');
        let deployment: string | undefined;
        if (filenames.includes('sw.js')) {
          const buildId = createHash('sha256');
          for (const name of filenames) {
            buildId.update(name);
            buildId.update('\0');
            buildId.update(readFileSync(resolve(out, name)));
            buildId.update('\0');
          }
          const original = readFileSync(swPath, 'utf8');
          deployment = buildId.digest('hex');
          const stamped = original.replace("const deployment = 'development';", "const deployment = '" + deployment + "';");
          if (stamped === original) throw new Error('Service worker deployment marker missing');
          writeFileSync(swPath, stamped);
        }
        const files = filenames.map(path => {
          const bytes = readFileSync(resolve(out, path));
          return { path, size: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex') };
        });
        const required = ['index.html', 'manifest.webmanifest', 'sw.js', ...REQUIRED_DATA.map(name => 'data/' + name)];
        const ready = required.every(name => filenames.includes(name));
        const version = createHash('sha256').update(JSON.stringify(files)).digest('hex');
        writeFileSync(resolve(out, 'offline-manifest.json'), JSON.stringify({ version, deployment, ready, files }));
      },
    },
  };
}

function webEntry(): Plugin {
  return {
    name: 'midway-web-entry',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const tags: Array<{ tag: string; attrs: Record<string, string>; injectTo: 'head' }> = [];
        if (!/<link\b[^>]*rel=["']manifest["']/i.test(html)) {
          tags.push({ tag: 'link', attrs: { rel: 'manifest', href: './manifest.webmanifest' }, injectTo: 'head' });
        }
        if (!html.includes('/src/core/pwaEntry.ts')) {
          tags.push({ tag: 'script', attrs: { type: 'module', src: '/src/core/pwaEntry.ts' }, injectTo: 'head' });
        }
        return tags;
      },
    },
  };
}

function webPolicy(): Plugin {
  return {
    name: 'midway-static-policy',
    apply: 'build',
    transformIndexHtml() {
      return [{ tag: 'meta', attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: "default-src 'none'; base-uri 'none'; object-src 'none'; form-action 'none'; script-src 'self'; " +
          "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; manifest-src 'self'; " +
          "worker-src 'self' blob: data:; connect-src 'self' https://api.opendota.com https://api.github.com",
      }, injectTo: 'head-prepend' }];
    },
  };
}

export default defineConfig({
  base: './',
  // JSX is compiled by Vite; keep Preact fast refresh in development only.
  esbuild: { jsx: 'automatic', jsxImportSource: 'preact' },
  plugins: [prefresh(), webEntry(), webPolicy(), catalogAssets(), offlineManifest()],
  build: {
    outDir: 'dist',
    copyPublicDir: false, // Emit only explicitly reviewed static files, even if gitignored.
    emptyOutDir: true,
    target: 'es2022',
    modulePreload: false,
  },
});
