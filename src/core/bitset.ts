import { defaultAvailable } from './heroUnlock';
import type { BitsetOrder, CatalogLite, DeckCollections, DeckComparison, DecodedDeck, SaveState } from '../types/schema';

const groups = [
  ['paidHeroes', 'ownedHeroes', 22],
  ['n5Heroes', 'n5Heroes', 31],
  ['achAntiques', 'antiques', 26],
  ['poolSouvenirs', 'souvenirs', 184],
  ['clearedHeroes', 'clearedHeroes', 31],
] as const;
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function checkOrder(order: BitsetOrder): void {
  if (order.version !== 1 || groups.some(([key, , size]) =>
    order[key].length !== size || new Set(order[key]).size !== size ||
    order[key].some(id => typeof id !== 'string' || !id))) {
    throw new Error('收藏目录的分享码顺序不符合 v1');
  }
}

// CRC-16/CCITT-FALSE, big-endian checksum; collection bits are LSB-first.
function checksum(bytes: Uint8Array): number {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return crc;
}

function pack(state: DeckCollections, order: BitsetOrder): Uint8Array {
  const bits = new Uint8Array(37);
  let offset = 0;
  for (const [orderKey, saveKey] of groups) {
    const set = new Set(state[saveKey]);
    for (const id of order[orderKey]) {
      if (set.has(id)) bits[offset >>> 3] |= 1 << (offset & 7);
      offset++;
    }
  }
  return bits;
}

function unpack(bits: Uint8Array, order: BitsetOrder): DeckCollections {
  const deck: DeckCollections = { ownedHeroes: [], n5Heroes: [], antiques: [], souvenirs: [], clearedHeroes: [] };
  let offset = 0;
  for (const [orderKey, saveKey] of groups) {
    for (const id of order[orderKey]) {
      if (bits[offset >>> 3] & (1 << (offset & 7))) deck[saveKey].push(id);
      offset++;
    }
  }
  return deck;
}

function base64url(bytes: Uint8Array): string {
  let encoded = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const value = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    encoded += alphabet[(value >>> 18) & 63] + alphabet[(value >>> 12) & 63];
    if (i + 1 < bytes.length) encoded += alphabet[(value >>> 6) & 63];
    if (i + 2 < bytes.length) encoded += alphabet[value & 63];
  }
  return encoded;
}

export function encodeShareCode(state: SaveState, order: BitsetOrder): string {
  checkOrder(order);
  const bytes = new Uint8Array(40);
  bytes[0] = 1;
  bytes.set(pack(state, order), 1);
  const crc = checksum(bytes.subarray(0, 38));
  bytes[38] = crc >>> 8;
  bytes[39] = crc & 255;
  return base64url(bytes);
}

export function decodeShareCode(code: string, order: BitsetOrder): DecodedDeck | { error: string } {
  const input = code.trim();
  const encoded = input.includes('#c=') ? input.slice(input.indexOf('#c=') + 3) : input;
  if (!/^[\w-]{54}$/.test(encoded) || (alphabet.indexOf(encoded[53]) & 15) !== 0) {
    return { error: '分享码应为 54 个 Base64URL 字符' };
  }
  const bytes = new Uint8Array(40);
  let buffer = 0;
  let count = 0;
  let index = 0;
  for (const char of encoded) {
    buffer = (buffer << 6) | alphabet.indexOf(char);
    count += 6;
    if (count >= 8) {
      count -= 8;
      bytes[index++] = (buffer >>> count) & 255;
    }
  }
  if (bytes[0] !== 1) return { error: '暂不支持此分享码版本' };
  if ((bytes[37] & 0xc0) || checksum(bytes.subarray(0, 38)) !== ((bytes[38] << 8) | bytes[39])) {
    return { error: '分享码校验失败' };
  }
  try {
    checkOrder(order);
    return { version: 1, ...unpack(bytes.subarray(1, 38), order) };
  } catch {
    return { error: '收藏目录的分享码顺序不符合 v1' };
  }
}

export function compareDecks(mine: SaveState, theirs: DecodedDeck, catalog: CatalogLite): DeckComparison {
  const order = catalog.bitsetOrder;
  checkOrder(order);
  const left = pack(mine, order);
  const right = pack(theirs, order);
  const onlyMine = unpack(left.map((value, index) => value & ~right[index]), order);
  const onlyTheirs = unpack(right.map((value, index) => value & ~left[index]), order);
  const bothMissing = unpack(left.map((value, index) => ~(value | right[index])), order);
  const antiques = new Set(bothMissing.antiques);
  const souvenirs = new Set(bothMissing.souvenirs);
  const usable = new Set([...mine.ownedHeroes, ...theirs.ownedHeroes]);
  const topCoopHeroes = catalog.heroes
    .filter(hero => defaultAvailable(hero) || usable.has(hero.id))
    .map(hero => {
      const missingAntiques = [...new Set(hero.antiques)].filter(id => antiques.has(id));
      const missingSouvenirs = [...new Set([...hero.mainSouvenirs, ...hero.flexSouvenirs])]
        .filter(id => souvenirs.has(id));
      return { heroId: hero.id, hero, score: missingAntiques.length + missingSouvenirs.length,
        antiques: missingAntiques, souvenirs: missingSouvenirs };
    })
    .filter(hero => hero.score > 0)
    .sort((a, b) => b.score - a.score || a.heroId.localeCompare(b.heroId))
    .slice(0, 3);
  return { onlyMine, onlyTheirs, bothMissing, topCoopHeroes };
}
