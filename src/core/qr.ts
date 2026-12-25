export type QrMatrix = boolean[][];

// ISO/IEC 18004 Model 2, versions 1–10, ECC M.
const TOTAL = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
const ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38],
  [6, 24, 42], [6, 26, 46], [6, 28, 50]];

function multiply(left: number, right: number): number {
  let result = 0;
  for (; right; right >>>= 1) {
    if (right & 1) result ^= left;
    left <<= 1;
    if (left & 256) left ^= 0x11d;
  }
  return result;
}

function reedSolomon(data: number[], degree: number): number[] {
  let generator = [1];
  let root = 1;
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(generator.length + 1).fill(0);
    for (let j = 0; j < generator.length; j++) {
      next[j] ^= generator[j];
      next[j + 1] ^= multiply(generator[j], root);
    }
    generator = next;
    root = multiply(root, 2);
  }
  const remainder = [...data, ...new Array<number>(degree).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const factor = remainder[i];
    if (!factor) continue;
    for (let j = 0; j < generator.length; j++) remainder[i + j] ^= multiply(factor, generator[j]);
  }
  return remainder.slice(data.length);
}

function codewords(data: Uint8Array, version: number, utf8: boolean): number[] {
  const index = version - 1;
  const count = BLOCKS[index];
  const degree = ECC[index];
  const capacity = TOTAL[index] - count * degree;
  const bits: number[] = [];
  const append = (value: number, width: number) => {
    for (let i = width - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  if (utf8) {
    append(7, 4);
    append(26, 8);
  }
  append(4, 4);
  append(data.length, version < 10 ? 8 : 16);
  for (const byte of data) append(byte, 8);
  append(0, Math.min(4, capacity * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const bytes: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let value = 0;
    for (let j = 0; j < 8; j++) value = (value << 1) | bits[i + j];
    bytes.push(value);
  }
  for (let pad = 0; bytes.length < capacity; pad++) bytes.push(pad % 2 ? 0x11 : 0xec);

  const shortSize = Math.floor(bytes.length / count);
  const shortBlocks = count - bytes.length % count;
  const groups: number[][] = [];
  let offset = 0;
  for (let i = 0; i < count; i++) {
    const length = shortSize + Number(i >= shortBlocks);
    groups.push(bytes.slice(offset, offset + length));
    offset += length;
  }
  const checks = groups.map(group => reedSolomon(group, degree));
  const result: number[] = [];
  for (let i = 0; i <= shortSize; i++) {
    for (const group of groups) if (i < group.length) result.push(group[i]);
  }
  for (let i = 0; i < degree; i++) for (const check of checks) result.push(check[i]);
  return result;
}

function maskAt(mask: number, x: number, y: number): boolean {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5: return (x * y) % 2 + (x * y) % 3 === 0;
    case 6: return ((x * y) % 2 + (x * y) % 3) % 2 === 0;
    default: return ((x + y) % 2 + (x * y) % 3) % 2 === 0;
  }
}

function penalty(matrix: QrMatrix): number {
  let score = 0;
  let black = 0;
  const size = matrix.length;
  for (let row = 0; row < size; row++) {
    for (let axis = 0; axis < 2; axis++) {
      let run = 0;
      let previous = false;
      let pattern = 0;
      for (let i = -4; i < size + 4; i++) {
        const internal = i >= 0 && i < size;
        const dark = internal && (axis === 0 ? matrix[row][i] : matrix[i][row]);
        if (internal) {
          run = i > 0 && previous === dark ? run + 1 : 1;
          if (run === 5) score += 3;
          else if (run > 5) score++;
          previous = dark;
        }
        pattern = ((pattern << 1) | Number(dark)) & 0x7ff;
        if (i >= 6 && (pattern === 0x05d || pattern === 0x5d0)) score += 40;
      }
    }
    for (let column = 0; column < size; column++) {
      const dark = matrix[row][column];
      black += Number(dark);
      if (row && column && dark === matrix[row - 1][column] &&
          dark === matrix[row][column - 1] && dark === matrix[row - 1][column - 1]) score += 3;
    }
  }
  return score + 10 * Math.floor(Math.abs(black * 20 - size * size * 10) / (size * size));
}

function makeMatrix(version: number, bytes: number[], mask: number): QrMatrix {
  const size = 17 + version * 4;
  const matrix: QrMatrix = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const reserved: QrMatrix = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const set = (x: number, y: number, value: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    matrix[y][x] = value;
    reserved[y][x] = true;
  };
  const bit = (value: number, i: number) => Boolean((value >>> i) & 1);

  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const distance = Math.max(Math.abs(dx), Math.abs(dy));
      set(x + dx, y + dy, distance !== 2 && distance !== 4);
    }
  }
  const centers = ALIGN[version - 1];
  for (const y of centers) for (const x of centers) {
    const last = centers[centers.length - 1];
    if ((x === 6 && (y === 6 || y === last)) || (x === last && y === 6)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  // M has format level bits 00; add the BCH remainder and xor the format mask.
  let bch = mask;
  for (let i = 0; i < 10; i++) bch = (bch << 1) ^ ((bch >>> 9) * 0x537);
  const format = ((mask << 10) | bch) ^ 0x5412;
  for (let i = 0; i <= 5; i++) set(8, i, bit(format, i));
  set(8, 7, bit(format, 6));
  set(8, 8, bit(format, 7));
  set(7, 8, bit(format, 8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(format, i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(format, i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(format, i));
  set(8, size - 8, true);
  if (version >= 7) {
    let remainder = version;
    for (let i = 0; i < 12; i++) remainder = (remainder << 1) ^ ((remainder >>> 11) * 0x1f25);
    const info = (version << 12) | remainder;
    for (let i = 0; i < 18; i++) {
      set(size - 11 + i % 3, Math.floor(i / 3), bit(info, i));
      set(Math.floor(i / 3), size - 11 + i % 3, bit(info, i));
    }
  }

  let offset = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let row = 0; row < size; row++) {
      const y = upward ? size - 1 - row : row;
      for (let x = right; x >= right - 1; x--) {
        if (reserved[y][x]) continue;
        const dark = offset < bytes.length * 8 && bit(bytes[offset >>> 3], 7 - (offset & 7));
        matrix[y][x] = dark !== maskAt(mask, x, y);
        offset++;
      }
    }
    upward = !upward;
  }
  return matrix;
}

export function generateQrMatrix(input: string): QrMatrix {
  const bytes = new TextEncoder().encode(input);
  const utf8 = /[^\x00-\x7f]/.test(input);
  const index = TOTAL.findIndex((total, i) =>
    (total - ECC[i] * BLOCKS[i]) * 8 >= 4 + (i < 9 ? 8 : 16) + bytes.length * 8 + (utf8 ? 12 : 0));
  if (index < 0) throw new RangeError('二维码内容超出 ECC-M 容量（版本 10）');
  const version = index + 1;
  const encoded = codewords(bytes, version, utf8);
  let best = makeMatrix(version, encoded, 0);
  let score = penalty(best);
  for (let mask = 1; mask < 8; mask++) {
    const candidate = makeMatrix(version, encoded, mask);
    const cost = penalty(candidate);
    if (cost < score) {
      best = candidate;
      score = cost;
    }
  }
  return best;
}

export const encodeQr = generateQrMatrix;

export function drawQr(context: CanvasRenderingContext2D, matrix: QrMatrix, x: number, y: number, size: number): void {
  const moduleSize = Math.floor(size / (matrix.length + 8));
  if (moduleSize < 1) throw new RangeError('二维码绘制区域过小');
  const offset = Math.floor((size - moduleSize * matrix.length) / 2);
  context.save();
  try {
    context.fillStyle = '#fff';
    context.fillRect(x, y, size, size);
    context.fillStyle = '#000';
    for (let row = 0; row < matrix.length; row++) for (let column = 0; column < matrix.length; column++) {
      if (matrix[row][column]) context.fillRect(x + offset + column * moduleSize, y + offset + row * moduleSize, moduleSize, moduleSize);
    }
  } finally {
    context.restore();
  }
}
