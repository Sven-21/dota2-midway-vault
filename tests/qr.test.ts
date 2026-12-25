import { expect, it, vi } from 'vitest';
import { drawQr, generateQrMatrix } from '../src/core/qr';

function decodeVersionOne(matrix: boolean[][]): string {
  const size = 21;
  const read = (x: number, y: number) => Number(matrix[y][x]);
  let format = 0;
  for (let i = 0; i < 6; i++) format |= read(8, i) << i;
  format |= read(8, 7) << 6 | read(8, 8) << 7 | read(7, 8) << 8;
  for (let i = 9; i < 15; i++) format |= read(14 - i, 8) << i;
  const formatData = (format ^ 0x5412) >>> 10;
  expect(formatData >>> 3).toBe(0);
  const mask = formatData & 7;
  const masked = (x: number, y: number) => [
    (x + y) % 2 === 0, y % 2 === 0, x % 3 === 0, (x + y) % 3 === 0,
    (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
    x * y % 2 + x * y % 3 === 0, (x * y % 2 + x * y % 3) % 2 === 0,
    ((x + y) % 2 + x * y % 3) % 2 === 0,
  ][mask];
  const bits: number[] = [];
  let direction = -1;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--;
    for (let slot = 0; slot < size; slot++) {
      const y = direction === -1 ? size - 1 - slot : slot;
      for (const x of [right, right - 1]) {
        if (x === 6 || y === 6 || (x <= 8 && y <= 8) ||
            (x >= 13 && y <= 8) || (x <= 8 && y >= 13)) continue;
        bits.push(read(x, y) ^ Number(masked(x, y)));
      }
    }
    direction *= -1;
  }
  expect(bits).toHaveLength(208);
  const unsigned = (offset: number, length: number) => bits.slice(offset, offset + length).reduce((n, bit) => n * 2 + bit, 0);
  expect(unsigned(0, 4)).toBe(4);
  const length = unsigned(4, 8);
  return new TextDecoder().decode(Uint8Array.from({ length }, (_, i) => unsigned(12 + 8 * i, 8)));
}

it('生成可按 ISO Byte/ECC-M 读取的版本 1 矩阵', () => {
  const text = 'midway#c=test';
  const matrix = generateQrMatrix(text);
  expect(matrix).toHaveLength(21);
  expect(decodeVersionOne(matrix)).toBe(text);
  expect(generateQrMatrix(text)).toEqual(matrix);
});

it('分享链接、UTF-8、版本 10 边界与整数模块静区', () => {
  const url = 'https://example.github.io/dota2-midway-vault/#c=' + 'A'.repeat(54);
  const matrix = generateQrMatrix(url);
  expect(matrix.length).toBeGreaterThan(21);
  expect(generateQrMatrix('迷乱奇境').length).toBe(21);
  expect(generateQrMatrix('x'.repeat(213))).toHaveLength(57);
  expect(() => generateQrMatrix('x'.repeat(214))).toThrow(RangeError);
  const fillRect = vi.fn();
  drawQr({ fillRect, save: vi.fn(), restore: vi.fn() } as unknown as CanvasRenderingContext2D, matrix, 10, 20, 220);
  expect(fillRect.mock.calls[0]).toEqual([10, 20, 220, 220]);
  const modules = fillRect.mock.calls.slice(1);
  expect(modules.every((call: number[]) => call.every(Number.isInteger))).toBe(true);
  const pitch = modules[0][2];
  expect(Math.min(...modules.map(call => call[0]))).toBeGreaterThanOrEqual(10 + 4 * pitch);
});
