import { expect, it } from 'vitest';
import { assignWithUnknown, hungarian } from '../src/core/recognizer/hungarian';
import { imageHeader } from '../src/core/recognizer/image';
import { mergeRecognizedHits } from '../src/core/recognizer';
import { locateGrid, recognizePixels } from '../src/core/recognizer/vision';
import type { RecognizedHit, RecognizerTemplatePack } from '../src/types/schema';

it('全局赋值避开贪心冲突，每个未知占用独立虚拟列', () => {
  expect(hungarian([[4, 1, 3], [2, 0, 5], [3, 2, 2]])).toEqual([1, 0, 2]);
  expect(hungarian([[-5, -2, 1], [1, -6, 2]])).toEqual([0, 1]);
  expect(assignWithUnknown([[0.2], [0.1], [0.9], [0.8]], 0.4)).toEqual([-1, 0, -1, -1]);
  expect(assignWithUnknown([[], []], 0.4)).toEqual([-1, -1]);
  expect(() => hungarian([[1], [2]])).toThrow();
});

it('只返回新增项，保留高置信命中，不修改输入集合', () => {
  const hit = (id: string, confidence: number): RecognizedHit =>
    ({ id, confidence, fileName: 'a.png', row: 2, column: 4 });
  const original = new Set(['owned']);
  const result = mergeRecognizedHits([hit('new', 0.8), hit('owned', 0.99), hit('new', 0.94)], original);
  expect(result.added).toEqual([hit('new', 0.94)]);
  expect(result.conflicts).toMatchObject([hit('new', 0.8)]);
  expect([...original]).toEqual(['owned']);
});

it('从图像头读取 PNG 尺寸和 JPEG EXIF 旋转标记', () => {
  const png = new Uint8Array(24);
  const view = new DataView(png.buffer);
  view.setUint32(0, 0x89504e47);
  view.setUint32(4, 0x0d0a1a0a);
  view.setUint32(16, 4000);
  view.setUint32(20, 3000);
  expect(imageHeader(png.buffer)).toEqual({ width: 4000, height: 3000, isCamera: false });
  const jpeg = Uint8Array.from([
    0xff, 0xd8, 0xff, 0xe1, 0, 34, 69, 120, 105, 102, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8,
    0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0,
    0xff, 0xc0, 0, 8, 8, 0, 30, 0, 40, 1,
  ]);
  expect(imageHeader(jpeg.buffer)).toEqual({ width: 30, height: 40, isCamera: false });
});

it('自治定位合成等距网格，空白或失稳图像不自动增档', async () => {
  const width = 240;
  const height = 180;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    if (Math.hypot(x % 40 - 20, y % 40 - 20) < 12) data.set([210, 45, 80, 255], i);
    else data.set([18, 18, 18, 255], i);
  }
  const grid = locateGrid({ width, height, data });
  expect(grid.cells.length).toBeGreaterThanOrEqual(18);
  expect(grid.confidence).toBeGreaterThan(0.25);
  const pack: RecognizerTemplatePack = {
    version: 'fixture', templateSize: 16,
    entries: [{ id: 'fake', gridDim: 16, rgbVec: Array(768).fill(0), lumaVec: Array(256).fill(0), meanSat: 0.3 }],
  };
  const blank = new Uint8ClampedArray(64 * 64 * 4).fill(255);
  expect(await recognizePixels({ width: 64, height: 64, data: blank }, pack, 'photo.png'))
    .toMatchObject({ added: [], suspectedCameraCapture: true });
});
