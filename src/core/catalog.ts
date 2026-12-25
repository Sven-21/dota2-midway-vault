import type {
  AliasDictionary, CatalogFull, CatalogLite, ItemIdMap, RecognizerTemplatePack, SpriteRect,
} from '../types/schema';

const pending = new Map<string, Promise<unknown>>();

export function inlineBundle() {
  return typeof window === 'undefined' ? undefined : window.__MIDWAY_INLINE_BUNDLE__;
}

async function gunzipJson<T>(base64: string, file: string): Promise<T> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('当前浏览器不支持离线解压（DecompressionStream）：' + file);
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const text = await new Response(stream).text();
  return JSON.parse(text) as T;
}

function loadData<T>(file: string): Promise<T> {
  const bundle = inlineBundle();
  if (import.meta.env.MIDWAY_SINGLEFILE || bundle) {
    const asset = bundle?.data[file] ?? bundle?.data['data/' + file];
    if (asset !== undefined) return Promise.resolve(asset as T);
    const gz = bundle?.dataGzip?.[file] ?? bundle?.dataGzip?.['data/' + file];
    if (gz !== undefined) {
      const cacheKey = 'gz:' + file;
      const existing = pending.get(cacheKey);
      if (existing) return existing as Promise<T>;
      const req = gunzipJson<T>(gz, file).catch(error => {
        pending.delete(cacheKey);
        throw error;
      });
      pending.set(cacheKey, req);
      return req;
    }
    return Promise.reject(new Error('离线包缺少 data/' + file));
  }
  const existing = pending.get(file);
  if (existing) return existing as Promise<T>;
  const request = fetch((import.meta.env.BASE_URL || './') + 'data/' + file)
    .then(response => {
      if (!response.ok) throw new Error('目录加载失败（' + file + '，HTTP ' + response.status + '）');
      return response.json() as Promise<T>;
    })
    .catch(error => {
      pending.delete(file);
      throw error;
    });
  pending.set(file, request);
  return request;
}

export const loadCatalogLite = () => loadData<CatalogLite>('catalog-lite.json');
export const loadCatalogFull = () => loadData<CatalogFull>('catalog-full.json');
export const loadAliases = () => loadData<AliasDictionary>('aliases.json');
export const loadItemIdMap = () => loadData<ItemIdMap>('item_id_map.json');
export const loadRecognizerTemplates = () => loadData<RecognizerTemplatePack>('recognizer_templates.json');

export function spriteUrl(file: string): string | undefined {
  const normalized = file.replace(/^\.\//, '');
  if (!/^sprites\/[\w.-]+$/.test(normalized)) return;
  const bundle = inlineBundle();
  if (bundle) return bundle.sprites[normalized] ?? bundle.sprites[normalized.slice('sprites/'.length)];
  return (import.meta.env.BASE_URL || './') + normalized;
}

export function getSpriteStyle(rect: SpriteRect, sheets: CatalogLite['sheets'], targetSize = 48): Record<string, string> {
  const size = Number.isFinite(targetSize) && targetSize > 0 ? targetSize : 48;
  const style: Record<string, string> = {
    display: 'inline-block',
    width: size + 'px',
    height: size + 'px',
    backgroundColor: '#302b28',
    backgroundImage: 'linear-gradient(135deg,#423934,#26211f)',
  };
  if (!rect || !Number.isFinite(rect.w + rect.h + rect.x + rect.y) || rect.w <= 0 || rect.h <= 0) return style;
  const sheet = sheets[rect.sheet];
  const url = sheet?.file && spriteUrl(sheet.file);
  if (!sheet || !url || sheet.width <= 0 || sheet.height <= 0 || rect.x < 0 || rect.y < 0 ||
      rect.x + rect.w > sheet.width || rect.y + rect.h > sheet.height) return style;
  const scale = size / Math.max(rect.w, rect.h);
  return {
    ...style,
    width: rect.w * scale + 'px',
    height: rect.h * scale + 'px',
    backgroundImage: 'url(' + JSON.stringify(url) + '), ' + style.backgroundImage,
    backgroundPosition: '-' + rect.x * scale + 'px -' + rect.y * scale + 'px, center',
    backgroundSize: sheet.width * scale + 'px ' + sheet.height * scale + 'px, cover',
    backgroundRepeat: 'no-repeat',
  };
}
