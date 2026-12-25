import type { Pixels } from './vision';

const MAX_EDGE = 1600;
const MAX_FILE = 32 * 1024 * 1024;
const MAX_NATIVE_FALLBACK_PIXELS = 12_000_000;

interface ImageHeader { width: number; height: number; isCamera: boolean }

function jpegExif(view: DataView, start: number, end: number): { rotate: boolean; camera: boolean } {
  const result = { rotate: false, camera: false };
  if (start + 14 > end || view.getUint32(start) !== 0x45786966 || view.getUint16(start + 4) !== 0) return result;
  const tiff = start + 6;
  const little = view.getUint16(tiff) === 0x4949;
  if ((!little && view.getUint16(tiff) !== 0x4d4d) || view.getUint16(tiff + 2, little) !== 42) return result;
  const table = tiff + view.getUint32(tiff + 4, little);
  if (table < tiff + 8 || table + 2 > end) return result;
  const count = view.getUint16(table, little);
  for (let i = 0; i < count && table + 2 + (i + 1) * 12 <= end; i++) {
    const entry = table + 2 + i * 12;
    const tag = view.getUint16(entry, little);
    if (tag === 0x0112) result.rotate = [5, 6, 7, 8].includes(view.getUint16(entry + 8, little));
    if (tag === 0x010f || tag === 0x0110) result.camera = true;
  }
  return result;
}

export function imageHeader(buffer: ArrayBuffer): ImageHeader | undefined {
  const view = new DataView(buffer);
  const length = view.byteLength;
  if (length < 10) return;
  const image = (width: number, height: number, isCamera = false): ImageHeader => ({ width, height, isCamera });
  if (length >= 24 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a) {
    return image(view.getUint32(16), view.getUint32(20));
  }
  if (view.getUint32(0) === 0x47494638) return image(view.getUint16(6, true), view.getUint16(8, true));
  if (length >= 30 && view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57454250) {
    const tag = view.getUint32(12);
    if (tag === 0x56503858) {
      const le24 = (offset: number) => view.getUint16(offset, true) + (view.getUint8(offset + 2) << 16);
      return image(le24(24) + 1, le24(27) + 1);
    }
    if (tag === 0x5650384c && view.getUint8(20) === 0x2f) {
      const bits = view.getUint32(21, true);
      return image((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    if (tag === 0x56503820 && view.getUint8(23) === 0x9d && view.getUint16(24) === 0x012a) {
      return image(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
    }
  }
  if (view.getUint16(0) === 0xffd8) {
    let rotate = false;
    let camera = false;
    for (let offset = 2; offset + 4 <= length;) {
      if (view.getUint8(offset) !== 0xff) break;
      if (view.getUint8(offset + 1) === 0xff) { offset++; continue; }
      const marker = view.getUint8(offset + 1);
      const size = view.getUint16(offset + 2);
      const end = offset + size + 2;
      if (size < 2 || end > length || marker === 0xda) break;
      if (marker === 0xe1) {
        const exif = jpegExif(view, offset + 4, end);
        rotate ||= exif.rotate;
        camera ||= exif.camera;
      }
      if (size >= 7 && marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        const height = view.getUint16(offset + 5);
        const width = view.getUint16(offset + 7);
        return image(rotate ? height : width, rotate ? width : height, camera);
      }
      offset = end;
    }
  }
  if (length >= 20 && view.getUint32(4) === 0x66747970) {
    const brandSize = Math.min(length, view.getUint32(0));
    let supported = false;
    let camera = false;
    for (let i = 8; i + 4 <= brandSize && i < 256; i += 4) {
      const brand = view.getUint32(i);
      if ([0x68656963, 0x68656978, 0x68657663, 0x6d696631, 0x6d736631, 0x61766966, 0x61766973].includes(brand)) {
        supported = true;
        if (brand !== 0x61766966 && brand !== 0x61766973) camera = true;
      }
    }
    if (!supported) return;
    let largest: ImageHeader | undefined;
    for (let i = 12; i + 16 <= length; i++) {
      if (view.getUint32(i) !== 0x69737065 || view.getUint32(i - 4) < 20 || view.getUint32(i + 4) !== 0) continue;
      const width = view.getUint32(i + 8);
      const height = view.getUint32(i + 12);
      if (width > 0 && height > 0 && width <= 32768 && height <= 32768 &&
          (!largest || width * height > largest.width * largest.height)) largest = image(width, height, camera);
    }
    return largest;
  }
}

function dimensions(width: number, height: number): [number, number] {
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

function rasterize(input: CanvasImageSource, width: number, height: number): Pixels {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('浏览器无法读取图片像素');
    context.drawImage(input, 0, 0, width, height);
    return { width, height, data: context.getImageData(0, 0, width, height).data };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function readBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

async function legacyImage(file: File, signal?: AbortSignal): Promise<Pixels> {
  const url = URL.createObjectURL(file);
  const image = new Image();
  const abort = () => image.dispatchEvent(new Event('error'));
  try {
    if (signal?.aborted) throw signal.reason;
    signal?.addEventListener('abort', abort, { once: true });
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(signal?.aborted ? signal.reason : new Error('浏览器无法解码此图片，可转换为 PNG 或 JPG'));
      image.src = url;
    });
    if (signal?.aborted) throw signal.reason;
    return rasterize(image, ...dimensions(image.naturalWidth, image.naturalHeight));
  } finally {
    signal?.removeEventListener('abort', abort);
    image.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}

export async function decodeImage(file: File, signal?: AbortSignal): Promise<{ pixels: Pixels; isCamera: boolean }> {
  if (file.size === 0 || file.size > MAX_FILE) throw new Error('请选择不超过 32 MiB 的图片');
  if (signal?.aborted) throw signal.reason;
  const header = imageHeader(await readBuffer(file.slice(0, 1024 * 1024)));
  if (signal?.aborted) throw signal.reason;
  if (!header || header.width < 1 || header.height < 1 || header.width * header.height > 80_000_000) {
    throw new Error('图片尺寸未知或过大，可先转存为 PNG 或 JPG');
  }
  if (typeof createImageBitmap === 'function') {
    const [resizeWidth, resizeHeight] = dimensions(header.width, header.height);
    let bitmap: ImageBitmap | undefined;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image', resizeWidth, resizeHeight,
        resizeQuality: 'high' });
      if (signal?.aborted) throw signal.reason;
      return { pixels: rasterize(bitmap, ...dimensions(bitmap.width, bitmap.height)), isCamera: header.isCamera };
    } catch (error) {
      if (signal?.aborted) throw error;
    } finally {
      bitmap?.close();
    }
  }
  if (header.width * header.height > MAX_NATIVE_FALLBACK_PIXELS) {
    throw new Error('浏览器不支持安全缩放，请将图片缩小或转成 PNG / JPG');
  }
  return { pixels: await legacyImage(file, signal), isCamera: header.isCamera };
}
