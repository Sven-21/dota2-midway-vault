import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import { licenseText, relativeFiles, REQUIRED_DATA } from './vite.config';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const OUTPUT = 'dota2-midway-vault-offline.html';
const json = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')
  .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

const GZIP_INLINE_FILES = new Set(['catalog-full.json', 'recognizer_templates.json']);

function oneHtml(): Plugin {
  return {
    name: 'midway-singlefile-html',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const html = Object.values(bundle).find(entry => entry.type === 'asset' && entry.fileName.endsWith('.html'));
        if (!html || html.type !== 'asset') throw new Error('缺少离线版 HTML 入口');
        let main = typeof html.source === 'string' ? html.source : new TextDecoder().decode(html.source);
        const dataDirectory = resolve(ROOT, 'data');
        const dataFiles = relativeFiles(dataDirectory).filter(path => path.endsWith('.json'));
        for (const file of REQUIRED_DATA) if (!dataFiles.includes(file)) this.error('离线版缺少 data/' + file);
        const data: Record<string, unknown> = {};
        const dataGzip: Record<string, string> = {};
        for (const file of dataFiles) {
          const parsed = JSON.parse(readFileSync(resolve(dataDirectory, file), 'utf8')) as unknown;
          if (GZIP_INLINE_FILES.has(file)) {
            dataGzip[file] = gzipSync(Buffer.from(JSON.stringify(parsed), 'utf8'), { level: 9 }).toString('base64');
          } else {
            data[file] = parsed;
          }
        }

        const sprites = resolve(ROOT, 'public/sprites');
        const media: string[] = [];
        const indices = new Map<string, number>();
        const paths: string[] = [];
        for (const file of relativeFiles(sprites)) {
          if (!/\.(webp|svg)$/i.test(file)) continue;
          const bytes = readFileSync(resolve(sprites, file));
          const hash = createHash('sha256').update(bytes).digest('hex');
          let index = indices.get(hash);
          if (index === undefined) {
            index = media.length;
            indices.set(hash, index);
            media.push('data:image/' + (file.endsWith('.svg') ? 'svg+xml' : 'webp') + ';base64,' + bytes.toString('base64'));
          }
          paths.push(json('sprites/' + file) + ':media[' + index + ']');
        }
        const notices = '<script type="text/plain" id="midway-credits">' + licenseText(ROOT).replace(/<\/script/gi, '<\\/script') + '</script>';
        const injection = notices + '<script>(()=>{const media=' + json(media) +
          ';window.__MIDWAY_INLINE_BUNDLE__={data:' + json(data) +
          ',dataGzip:' + json(dataGzip) +
          ',sprites:{' + paths.join(',') + '}};})();</script>';
        main = main.replace(/<link\b[^>]*\brel=["'](?:manifest|modulepreload)["'][^>]*>/gi, '');
        main = main.replace(/<\/head>/i, () => injection + '</head>');
        const resolveEntry = (url: string) => bundle[url.replace(/^\.\//, '').replace(/^\//, '')];
        const scripts: string[] = [];
        main = main.replace(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>\s*<\/script>/gi, (_tag, url: string) => {
          const chunk = resolveEntry(url);
          if (!chunk || chunk.type !== 'chunk') this.error('离线版引用外部脚本 ' + url);
          if (chunk.imports.length || chunk.dynamicImports.length) this.error('离线版脚本仍引用构建分块');
          scripts.push('<script>' + chunk.code.replace(/<\/script/gi, '<\\/script') + '</script>');
          delete bundle[chunk.fileName];
          return '';
        });
        if (!scripts.length) this.error('离线版缺少可内联的应用脚本');
        main = main.replace(/<link\b(?=[^>]*\brel=["']stylesheet["'])(?=[^>]*\bhref=["']([^"']+)["'])[^>]*>/gi,
          (_tag, url: string) => {
            const entry = resolveEntry(url);
            if (!entry || entry.type !== 'asset') this.error('离线版引用外部样式 ' + url);
            const text = typeof entry.source === 'string' ? entry.source : new TextDecoder().decode(entry.source);
            delete bundle[entry.fileName];
            return '<style>' + text.replace(/<\/style/gi, '<\\/style') + '</style>';
          });
        main = main.replace(/<\/body>/i, () => scripts.join('') + '</body>');
        // Bind the two inline programs to this exact build. Offline reads use the embedded catalog.
        const hashes = Array.from(main.matchAll(/<script>([\s\S]*?)<\/script>/gi), match =>
          "'sha256-" + createHash('sha256').update(match[1].replace(/\r\n?/g, '\n')).digest('base64') + "'");
        if (hashes.length !== scripts.length + 1) this.error('离线脚本数与策略不一致');
        const policy = "default-src 'none'; base-uri 'none'; object-src 'none'; form-action 'none'; " +
          "connect-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; worker-src blob: data:; script-src " + hashes.join(' ');
        main = main.replace(/<meta charset="UTF-8"\s*\/?>/i, tag =>
          tag + '\n    <meta http-equiv="Content-Security-Policy" content="' + policy + '" />');
        delete bundle[html.fileName];
        if (Object.keys(bundle).length) this.error('离线版仍生成外部资源 ' + Object.keys(bundle).join(', '));
        if (Buffer.byteLength(main) > 2 * 1024 * 1024) this.error('离线 HTML 超出 2 MiB');
        this.emitFile({ type: 'asset', fileName: OUTPUT, source: main });
      },
    },
  };
}

export default defineConfig({
  base: './',
  publicDir: false,
  define: { 'import.meta.env.MIDWAY_SINGLEFILE': 'true' },
  resolve: {
    alias: [
      { find: /^\.\/workerFactory$/, replacement: resolve(ROOT, 'src/core/recognizer/workerFactory.single.ts') },
      { find: /^(?:\.{1,2}\/)+(?:core\/)?openDota(?:\.ts)?$/, replacement: resolve(ROOT, 'src/core/openDota.single.ts') },
    ],
  },
  plugins: [preact(), oneHtml()],
  build: {
    outDir: 'dist-single',
    target: 'es2022',
    emptyOutDir: true,
    modulePreload: false,
    assetsInlineLimit: () => true,
    cssCodeSplit: false,
    rollupOptions: {
      input: resolve(ROOT, 'index.singlefile.html'),
      output: { format: 'iife', inlineDynamicImports: true },
    },
  },
});
