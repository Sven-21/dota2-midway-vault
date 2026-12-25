import type { RecognizedHit, RecognizerTemplatePack } from '../../types/schema';
import { assignWithUnknown } from './hungarian';

export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

interface Cell { x: number; y: number; radius: number; row: number; column: number }
interface Axis { period: number; centers: number[]; confidence: number }
interface Descriptor { rgb: Float32Array; luma: Float32Array; sat: number; contrast: number }
interface MatchResult {
  added: RecognizedHit[];
  conflicts: RecognizedHit[];
  needsReview: RecognizedHit[];
  suspectedCameraCapture: boolean;
}

const DIM = 16;
const WEIGHTS = Float32Array.from({ length: DIM * DIM }, (_, i) => {
  const radius = Math.hypot((i % DIM + 0.5 - DIM / 2) / (DIM / 2), (Math.floor(i / DIM) + 0.5 - DIM / 2) / (DIM / 2));
  return Math.max(0, Math.min(1, (1 - radius) * 5));
});
const UNKNOWN = 0.31;
const AUTO = 0.15;
const MARGIN = 0.058;

function correlation(left: Float32Array, right: Float32Array): number {
  let lr = 0;
  let ll = 0;
  let rr = 0;
  for (let i = 0; i < left.length; i++) {
    lr += left[i] * right[i];
    ll += left[i] * left[i];
    rr += right[i] * right[i];
  }
  return ll && rr ? Math.max(-1, Math.min(1, lr / Math.sqrt(ll * rr))) : 0;
}

function centered(input: ArrayLike<number>, channels: 1 | 3, applyMask: boolean): Float32Array {
  const sums = new Float64Array(channels);
  let count = 0;
  for (let p = 0; p < WEIGHTS.length; p++) {
    const w = WEIGHTS[p];
    count += w;
    for (let c = 0; c < channels; c++) sums[c] += input[p * channels + c] * w;
  }
  return Float32Array.from({ length: input.length }, (_, i) => {
    const weight = WEIGHTS[Math.floor(i / channels)];
    if (!weight) return 0;
    // Templates already have a radial mask. Candidate pixels receive it here.
    return (input[i] - sums[i % channels] / count) * (applyMask ? weight : 1);
  });
}

const luminance = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function explainCapture(image: Pixels, gridConfidence: number): boolean {
  const { width, height, data } = image;
  // Count near-white, achromatic pixels and compare opposed outer bands for glare/perspective.
  let clipped = 0;
  let total = 0;
  const corners = [0, 0, 0, 0];
  const counts = [0, 0, 0, 0];
  const step = Math.max(1, Math.floor(Math.max(width, height) / 220));
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const index = (y * width + x) * 4;
      const r = data[index];
      const g = data[index + 1];
      const b = data[index + 2];
      if (Math.min(r, g, b) > 236) clipped++;
      total++;
      if ((x < width * 0.18 || x > width * 0.82) && (y < height * 0.18 || y > height * 0.82)) {
        const corner = +(x > width / 2) + 2 * +(y > height / 2);
        corners[corner] += luminance(r, g, b);
        counts[corner]++;
      }
    }
  }
  const means = corners.map((sum, i) => sum / Math.max(1, counts[i]));
  const uneven = Math.max(...means) - Math.min(...means);
  return gridConfidence < 0.16 || clipped / total > 0.13 || (gridConfidence < 0.33 && uneven > 58);
}

function axis(projection: Float64Array): Axis | undefined {
  const n = projection.length;
  const smooth = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) smooth[i] = (projection[i - 1] + projection[i] * 2 + projection[i + 1]) / 4;
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + smooth[i];
  const high = smooth.map((value, i) => {
    const a = Math.max(0, i - 14);
    const b = Math.min(n, i + 15);
    return value - (prefix[b] - prefix[a]) / (b - a);
  });
  const min = Math.max(8, Math.round(n / 26));
  const max = Math.min(Math.round(n / 2.25), 110);
  const correlations = new Float64Array(max + 1);
  for (let lag = min; lag <= max; lag++) {
    let xy = 0;
    let xx = 0;
    let yy = 0;
    for (let i = 2; i < n - lag - 2; i++) {
      xy += high[i] * high[i + lag];
      xx += high[i] ** 2;
      yy += high[i + lag] ** 2;
    }
    correlations[lag] = xy / (Math.sqrt(xx * yy) || 1);
  }
  let period = 0;
  let best = 0.12;
  for (let lag = min; lag < max; lag++) {
    const confidence = correlations[lag];
    if (confidence < correlations[lag - 1] || confidence < correlations[lag + 1]) continue;
    const score = confidence * (1 - 0.30 * lag / max) + (2 * lag <= max ? Math.max(0, correlations[2 * lag]) * 0.10 : 0);
    if (score > best) {
      best = score;
      period = lag;
    }
  }
  if (!period) return;
  let phase = 0;
  let phaseScore = -Infinity;
  const band = Math.max(1, Math.round(period * 0.10));
  for (let offset = 0; offset < period; offset++) {
    let contrast = 0;
    let count = 0;
    // Icon highlights need not be centered. The dark gaps repeat at cell boundaries.
    for (let i = offset; i + period < n - band; i += period) {
      const center = i + Math.floor(period / 2);
      const gapLeft = Math.max(1, i - band);
      const gapRight = i + period;
      const left = (prefix[i + band + 1] - prefix[gapLeft]) / (i + band + 1 - gapLeft);
      const right = (prefix[gapRight + band + 1] - prefix[gapRight - band]) / (2 * band + 1);
      const middle = (prefix[center + band + 1] - prefix[center - band]) / (2 * band + 1);
      contrast += middle * 0.25 - (left + right) / 2;
      count++;
    }
    if (count && contrast / count > phaseScore) {
      phase = (offset + Math.floor(period / 2)) % period;
      phaseScore = contrast / count;
    }
  }
  const centers: number[] = [];
  for (let i = phase; i < n; i += period) {
    if (i >= period * 0.29 && i <= n - period * 0.29) centers.push(i);
  }
  if (centers.length >= 2) return { centers, period, confidence: correlations[period] };
}

export function locateGrid(image: Pixels): { cells: Cell[]; confidence: number } {
  const scale = Math.max(1, Math.max(image.width, image.height) / 360);
  const width = Math.floor(image.width / scale);
  const height = Math.floor(image.height / scale);
  const xSignal = new Float64Array(width);
  const ySignal = new Float64Array(height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = (Math.floor(y * scale) * image.width + Math.floor(x * scale)) * 4;
      const r = image.data[p];
      const g = image.data[p + 1];
      const b = image.data[p + 2];
      const saturation = Math.max(r, g, b) - Math.min(r, g, b);
      const signal = Math.min(130, saturation) + 0.20 * luminance(r, g, b);
      xSignal[x] += signal;
      ySignal[y] += signal;
    }
  }
  const xAxis = axis(xSignal);
  const yAxis = axis(ySignal);
  if (!xAxis || !yAxis || Math.max(xAxis.period, yAxis.period) / Math.min(xAxis.period, yAxis.period) > 2.1) {
    return { cells: [], confidence: 0 };
  }
  const radius = Math.min(xAxis.period, yAxis.period) * scale * 0.40;
  const cells = yAxis.centers.flatMap((y, row) => xAxis.centers.map((x, column) =>
    ({ x: x * scale, y: y * scale, radius, row, column })));
  return { cells: cells.slice(0, 220), confidence: Math.min(xAxis.confidence, yAxis.confidence) };
}

function descriptor(image: Pixels, cell: Cell): Descriptor {
  const pixels = new Float32Array(DIM * DIM * 3);
  const grays = new Float32Array(DIM * DIM);
  let sat = 0;
  let contrast = 0;
  let weightSum = 0;
  let lumaSum = 0;
  for (let i = 0; i < WEIGHTS.length; i++) {
    const w = WEIGHTS[i];
    if (!w) continue;
    const x = Math.min(image.width - 1, Math.max(0, Math.round(cell.x + ((i % DIM + 0.5) / DIM * 2 - 1) * cell.radius)));
    const y = Math.min(image.height - 1, Math.max(0, Math.round(cell.y + ((Math.floor(i / DIM) + 0.5) / DIM * 2 - 1) * cell.radius)));
    const index = (y * image.width + x) * 4;
    const r = image.data[index];
    const g = image.data[index + 1];
    const b = image.data[index + 2];
    pixels[i * 3] = r;
    pixels[i * 3 + 1] = g;
    pixels[i * 3 + 2] = b;
    grays[i] = luminance(r, g, b);
    lumaSum += grays[i] * w;
    contrast += grays[i] ** 2 * w;
    sat += (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(1, r, g, b) * w;
    weightSum += w;
  }
  return { rgb: centered(pixels, 3, true), luma: centered(grays, 1, true), sat: sat / weightSum,
    contrast: Math.sqrt(Math.max(0, contrast / weightSum - (lumaSum / weightSum) ** 2)) };
}

export async function recognizePixels(image: Pixels, pack: RecognizerTemplatePack, fileName: string,
  yieldWork: () => Promise<void> = async () => {}): Promise<MatchResult> {
  if (pack.templateSize !== DIM) throw new Error('不支持此版本的纪念品模板');
  const seen = new Set<string>();
  const templates = pack.entries.flatMap(entry => {
    if (seen.has(entry.id) || entry.gridDim !== DIM || entry.rgbVec.length !== 768 || entry.lumaVec.length !== 256 ||
        !entry.rgbVec.every(Number.isFinite) || !entry.lumaVec.every(Number.isFinite) || !Number.isFinite(entry.meanSat)) return [];
    seen.add(entry.id);
    return [{ id: entry.id, duplicateGroup: entry.duplicateGroup,
      rgb: centered(entry.rgbVec, 3, false), luma: centered(entry.lumaVec, 1, false),
      sat: entry.meanSat > 1 ? entry.meanSat / 255 : entry.meanSat }];
  });
  if (!templates.length) throw new Error('纪念品模板为空或格式错误');
  const { cells, confidence: gridConfidence } = locateGrid(image);
  const suspectedCameraCapture = explainCapture(image, gridConfidence);
  const result: MatchResult = { added: [], conflicts: [], needsReview: [], suspectedCameraCapture };
  if (!cells.length) return result;
  await yieldWork();

  const candidates: Cell[] = [];
  const costs: number[][] = [];
  for (let index = 0; index < cells.length; index++) {
    if (index % 8 === 0) await yieldWork();
    const cell = cells[index];
    const profile = descriptor(image, cell);
    if (profile.contrast < 10 || profile.sat < 0.08) continue;
    const scores = templates.map(template =>
      0.58 * (1 - correlation(profile.rgb, template.rgb)) / 2 +
      0.32 * (1 - correlation(profile.luma, template.luma)) / 2 +
      0.10 * Math.abs(profile.sat - template.sat));
    if (scores.every(score => score >= UNKNOWN)) continue;
    candidates.push(cell);
    costs.push(scores);
  }
  const chosen = assignWithUnknown(costs, UNKNOWN);
  for (let row = 0; row < chosen.length; row++) {
    const ranked = costs[row].map((distance, index) => ({ distance, index }))
      .sort((a, b) => a.distance - b.distance);
    const best = ranked[0];
    const selected = chosen[row] < 0 ? best.index : chosen[row];
    const cell = candidates[row];
    const reference = templates[selected];
    const distance = costs[row][selected];
    const hit: RecognizedHit = {
      id: reference.id, confidence: Math.max(0, 1 - distance), fileName, row: cell.row, column: cell.column,
    };
    if (chosen[row] < 0 || selected !== best.index) {
      result.conflicts.push({ ...hit, reason: '多格匹配到相近图标，请人工确认',
        alternatives: ranked.slice(0, 3).map(entry => templates[entry.index].id) });
      continue;
    }
    const duplicate = reference.duplicateGroup
      ? templates.filter(template => template.id !== reference.id && template.duplicateGroup === reference.duplicateGroup) : [];
    const ambiguous = (ranked[1]?.distance ?? 1) - best.distance < MARGIN;
    if (suspectedCameraCapture || duplicate.length || ambiguous || distance > AUTO) {
      const reason = suspectedCameraCapture ? '疑似手机拍屏或网格不稳定'
        : duplicate.length ? '图鉴中存在同图标纪念品' : '候选图标接近或置信度较低';
      result.needsReview.push({ ...hit, reason,
        alternatives: [...new Set([...duplicate.map(item => item.id), ...ranked.slice(1, 3).map(entry => templates[entry.index].id)])] });
    } else result.added.push(hit);
  }
  return result;
}
