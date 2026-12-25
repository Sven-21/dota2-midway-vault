import type {
  BatchSavePatch, CatalogLite, EvidenceSource, ImportPreview, SaveKind, SaveState, SaveStore, StorageMode,
} from '../types/schema';
import { decodeShareCode } from './bitset';

const kinds = {
  ownedHero: 'ownedHeroes',
  n5Hero: 'n5Heroes',
  clearedHero: 'clearedHeroes',
  antique: 'antiques',
  souvenir: 'souvenirs',
  pin: 'pins',
} as const;
type Collection = typeof kinds[SaveKind];
const fields = Object.values(kinds);
const kindFor = Object.fromEntries(Object.entries(kinds).map(([kind, field]) => [field, kind])) as Record<Collection, SaveKind>;

const DATABASE = 'dota2-midway-vault';
const TABLE = 'saves';
const UNDO_MS = 5000;

interface Change {
  field: Collection;
  id: string;
  before: boolean;
  after: boolean;
  sourceBefore?: EvidenceSource;
}
interface UndoEntry { at: number; changes: Change[] }
interface Snapshot {
  state: SaveState;
  stamps: Record<string, string>;
  writer?: string;
  // One counter per editing session distinguishes concurrent branches even when
  // their revision numbers differ. This is local metadata, never in JSON exports.
  clock?: Record<string, number>;
}
type Transform<T> = (snapshot: Snapshot) => T;

function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function hash(value: string): string {
  let result = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) result = Math.imul(result ^ value.charCodeAt(i), 0x01000193);
  return (result >>> 0).toString(16).padStart(8, '0');
}

export function saveStorageKeys(profileId = 'local', seasonId = 'midway') {
  const prefix = DATABASE + ':' + JSON.stringify([profileId, seasonId]);
  return { a: prefix + ':a', b: prefix + ':b', lock: prefix };
}

function makeId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    let blocked = false;
    // Some embedded browsers neither resolve nor reject an IDB open request.
    const timer = setTimeout(() => {
      blocked = true;
      reject(new Error('存档数据库打开超时'));
    }, 4000);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(TABLE)) request.result.createObjectStore(TABLE);
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      if (blocked) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => { clearTimeout(timer); reject(request.error); };
    request.onblocked = () => {
      clearTimeout(timer);
      blocked = true;
      reject(new Error('存档数据库升级被其他标签页阻塞'));
    };
  });
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const validId = (id: unknown): id is string => typeof id === 'string' &&
  /^[a-z0-9][a-z0-9_:.\/-]{0,255}$/i.test(id) && !['__proto__', 'prototype', 'constructor'].includes(id);

export function createSaveStore(catalog: CatalogLite, partition: {
  profileId?: string; seasonId?: string;
  onStorageChange?: (mode: StorageMode) => void;
  onRecovery?: (reason: 'merged' | 'damaged') => void;
  onWrite?: () => void;
} = {}): SaveStore {
  const { profileId = 'local', seasonId = 'midway' } = partition;
  const key = [profileId, seasonId];
  const keys = saveStorageKeys(profileId, seasonId);
  const heroes = new Set(catalog.heroes.map(item => item.id));
  const known: Record<Collection, Set<string>> = {
    ownedHeroes: heroes, n5Heroes: heroes, clearedHeroes: heroes,
    antiques: new Set(catalog.antiques.map(item => item.id)),
    souvenirs: new Set(catalog.souvenirs.map(item => item.id)), pins: new Set(),
  };
  const empty = (): SaveState => ({
    version: 1, profileId, seasonId, revision: 0, nickname: '',
    ownedHeroes: [], n5Heroes: [], clearedHeroes: [], antiques: [], souvenirs: [], pins: [],
    updatedAt: '', evidence: {},
  });
  let current: Snapshot = { state: empty(), stamps: {} };
  let database: IDBDatabase | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  const actor = makeId();
  let recovery: 'merged' | 'damaged' | undefined;
  const undoEntries = new Map<string, UndoEntry>();

  const allowed = (field: Collection, id: unknown): id is string =>
    validId(id) && (field === 'pins' || known[field].has(id));
  const stampKey = (field: Collection, id: string) => field + ':' + id;

  function validSnapshot(value: unknown): value is Snapshot {
    if (!object(value) || !object(value.state) || !object(value.stamps)) return false;
    const { state } = value;
    if (value.clock !== undefined && (!object(value.clock) || Object.entries(value.clock).some(([id, n]) =>
      (id !== 'legacy' && !/^[0-9a-f]{32}$/.test(id)) || typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0))) return false;
    return state.version === 1 && state.profileId === profileId && state.seasonId === seasonId &&
      typeof state.revision === 'number' && Number.isSafeInteger(state.revision) && state.revision >= 0 &&
      typeof state.nickname === 'string' && typeof state.updatedAt === 'string' && object(state.evidence) &&
      fields.every(field => {
        const evidence = (state.evidence as Record<string, unknown>)[kindFor[field]];
        return Array.isArray(state[field]) && state[field].every(validId) &&
          (evidence === undefined || (object(evidence) && Object.values(evidence).every(tag => typeof tag === 'string')));
      });
  }

  function salvage(value: unknown): Snapshot | undefined {
    if (validSnapshot(value)) return value;
    if (value === undefined) return;
    recovery = 'damaged';
    if (!object(value) || !object(value.state)) return;
    const recovered = { state: { ...value.state, evidence: {} }, stamps: {} };
    return validSnapshot(recovered) ? recovered : undefined;
  }

  function readSlot(keyName: string): Snapshot | undefined {
    let stored: string | null;
    try { stored = window.localStorage.getItem(keyName); } catch { return; }
    if (!stored) return;
    try {
      const entry: unknown = JSON.parse(stored);
      if (object(entry) && typeof entry.payload === 'string' && entry.checksum === hash(entry.payload)) {
        return salvage(JSON.parse(entry.payload));
      }
    } catch { /* Reject bad bytes before interpreting any fields. */ }
    recovery = 'damaged';
  }

  function readMirror(): Snapshot | undefined {
    const a = readSlot(keys.a);
    const b = readSlot(keys.b);
    return (a?.state.revision ?? -1) >= (b?.state.revision ?? -1) ? a : b;
  }

  function writeMirror(snapshot: Snapshot): boolean {
    try {
      if (recovery === 'damaged' && snapshot.state.revision === 0) return false;
      const a = readSlot(keys.a);
      const b = readSlot(keys.b);
      const newest = (a?.state.revision ?? -1) >= (b?.state.revision ?? -1) ? a : b;
      if (newest && (newest.state.revision > snapshot.state.revision ||
          (newest.state.revision === snapshot.state.revision && newest.writer === snapshot.writer))) return true;
      const payload = JSON.stringify(snapshot);
      const target = (a?.state.revision ?? -1) <= (b?.state.revision ?? -1) ? keys.a : keys.b;
      const encoded = JSON.stringify({ payload, checksum: hash(payload) });
      window.localStorage.setItem(target, encoded);
      return window.localStorage.getItem(target) === encoded;
    } catch {
      return false;
    }
  }

  const clockOf = (s: Snapshot): Record<string, number> => s.clock ?? { legacy: s.state.revision };
  const includesClock = (a: Snapshot, b: Snapshot) => {
    const clock = clockOf(a);
    return Object.entries(clockOf(b)).every(([id, n]) => (clock[id] ?? 0) >= n);
  };

  function reconcile(a: Snapshot, b?: Snapshot): Snapshot {
    if (!b || !b.state.revision) return a;
    if (!a.state.revision) return b;
    if (a.writer === b.writer && a.state.revision === b.state.revision) return a;
    const aHasB = includesClock(a, b);
    const bHasA = includesClock(b, a);
    if (aHasB && !bHasA) return a;
    if (bHasA && !aHasB) return b;
    if (aHasB && bHasA && a.state.revision !== b.state.revision) {
      return a.state.revision > b.state.revision ? a : b;
    }
    // Disconnected stores edited independently. Never choose a winner by revision
    // alone. Keep both sets of collectibles, and tell the player to review them.
    const [latest, other] = a.state.updatedAt >= b.state.updatedAt ? [a, b] : [b, a];
    const merged = copy(latest);
    merged.clock = { ...clockOf(latest) };
    for (const [id, count] of Object.entries(clockOf(other))) {
      merged.clock[id] = Math.max(count, merged.clock[id] ?? 0);
    }
    merged.state.revision = Math.max(a.state.revision, b.state.revision);
    merged.state.nickname ||= other.state.nickname;
    const token = makeId();
    for (const field of fields) {
      for (const id of other.state[field]) {
        if (!merged.state[field].includes(id)) setMembership(merged,
          { field, id, before: false, after: true }, other.state.evidence[kindFor[field]]?.[id] ?? 'import', token);
      }
    }
    // A previous single-tab undo token must not delete a recovered item.
    merged.stamps = {};
    recordRevision(merged, token);
    recovery = 'merged';
    return merged;
  }

  async function withIdb<T>(transform: Transform<T>, save: boolean): Promise<{ snapshot: Snapshot; result: T }> {
    if (!database) {
      database = await openDatabase();
      const opened = database;
      opened.onversionchange = () => {
        opened.close();
        if (database === opened) database = undefined;
      };
    }
    const opened = database;
    return new Promise((resolve, reject) => {
      const tx = opened.transaction(TABLE, 'readwrite');
      const table = tx.objectStore(TABLE);
      const request = table.get(key);
      let completed: { snapshot: Snapshot; result: T } | undefined;
      tx.oncomplete = () => completed ? resolve(completed) : reject(new Error('存档事务未完成'));
      tx.onabort = () => reject(tx.error ?? new Error('存档事务已中止'));
      request.onsuccess = () => {
        const persisted: unknown = request.result;
        const primary = salvage(persisted);
        const initial = reconcile(reconcile(primary ?? { state: empty(), stamps: {} }, readMirror()), current);
        const invalid = persisted !== undefined && !validSnapshot(persisted);
        // If put() fails after a successful read, keep the newest baseline for fallback.
        current = initial;
        const snapshot = copy(initial);
        const result = transform(snapshot);
        if (invalid && (snapshot.state.revision > 0 || save)) {
          // Keep the original bytes in the same atomic transaction as a repair.
          table.put(persisted, ['recovery', ...key, makeId()]);
          table.put(snapshot, key);
        } else if (!invalid && (save || !primary || initial.state.revision > primary.state.revision)) {
          table.put(snapshot, key);
        }
        completed = { snapshot, result };
      };
    });
  }

  async function transact<T>(transform: Transform<T>, save = true): Promise<{
    state: SaveState; result: T; storageMode: StorageMode; warning?: string;
  }> {
    const operation = queue.then(async () => {
      try {
        const { snapshot, result } = await withIdb(transform, save);
        current = snapshot;
        const mirror = writeMirror(snapshot);
        return { state: copy(snapshot.state), result, storageMode: mirror ? 'idb' as const : 'idb_only' as const,
          warning: mirror ? undefined : '本机主存档可用，备用副本写入失败。请导出备份。' };
      } catch {
        database?.close();
        database = undefined;
      }
      const fallback = () => {
        const snapshot = copy(reconcile(current, readMirror()));
        const result = transform(snapshot);
        current = snapshot;
        const mirror = writeMirror(snapshot);
        return { state: copy(snapshot.state), result, storageMode: mirror ? 'ls_fallback' as const : 'memory_only' as const,
          warning: mirror ? 'IndexedDB 不可用，已使用本地备份存档。'
            : '本地存储不可用，关闭此页面会丢失本次修改。请导出备份。' };
      };
      const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
      if (locks) {
        let started = false;
        try {
          return await locks.request(keys.lock, () => {
            started = true;
            return fallback();
          });
        } catch (error) {
          if (started) throw error;
        }
      }
      return fallback();
    });
    queue = operation.then(() => {}, () => {});
    const completed = await operation;
    // Observers run outside the transaction so a view error never replays a toggle.
    try { partition.onStorageChange?.(completed.storageMode); } catch { /* saved already */ }
    if (recovery) {
      const reason = recovery;
      recovery = undefined;
      try { partition.onRecovery?.(reason); } catch { /* notification only */ }
    }
    if (save && completed.storageMode !== 'memory_only') {
      try { partition.onWrite?.(); } catch { /* a missing channel does not invalidate the save */ }
    }
    return completed;
  }

  function setMembership(snapshot: Snapshot, change: Change, source: EvidenceSource | undefined, token: string) {
    const { field, id, after } = change;
    const members = snapshot.state[field];
    const kind = kindFor[field];
    if (after) members.push(id);
    else members.splice(members.indexOf(id), 1);
    const evidence = snapshot.state.evidence[kind] ??= {};
    if (after && source) evidence[id] = source;
    else delete evidence[id];
    snapshot.stamps[stampKey(field, id)] = token;
  }

  function recordRevision(snapshot: Snapshot, token: string) {
    snapshot.clock ??= clockOf(snapshot);
    snapshot.clock[actor] = (snapshot.clock[actor] ?? 0) + 1;
    snapshot.state.revision++;
    snapshot.state.updatedAt = new Date().toISOString();
    snapshot.writer = token;
  }

  function remember(token: string, changes: Change[]) {
    const now = Date.now();
    for (const [id, entry] of undoEntries) if (now - entry.at > UNDO_MS) undoEntries.delete(id);
    if (changes.length) undoEntries.set(token, { at: now, changes });
  }

  function changeMembership(snapshot: Snapshot, field: Collection, id: string, after: boolean,
    source: EvidenceSource, token: string, changes: Change[]) {
    const before = snapshot.state[field].includes(id);
    if (before === after) return;
    const change = { field, id, before, after, sourceBefore: snapshot.state.evidence[kindFor[field]]?.[id] };
    setMembership(snapshot, change, source, token);
    changes.push(change);
  }

  function projectImport(input: DeckImport, base: SaveState): SaveState {
    const state = input.source === 'code' ? copy(base) : empty();
    state.revision = base.revision;
    if (input.source === 'json') state.nickname = input.state.nickname;
    for (const field of fields) {
      if (input.source === 'code' && field === 'pins') continue;
      const excluded = input.source === 'code' ? base[field].filter(id => !shareIds[field].has(id)) : [];
      state[field] = [...new Set([...excluded, ...input.state[field].filter(id => allowed(field, id))])];
    }
    return state;
  }

  const shareIds: Record<Collection, Set<string>> = {
    ownedHeroes: new Set(catalog.bitsetOrder.paidHeroes), n5Heroes: new Set(catalog.bitsetOrder.n5Heroes),
    clearedHeroes: new Set(catalog.bitsetOrder.clearedHeroes), antiques: new Set(catalog.bitsetOrder.achAntiques),
    souvenirs: new Set(catalog.bitsetOrder.poolSouvenirs), pins: new Set(),
  };
  type DeckImport = { source: 'json' | 'code'; state: SaveState };

  return {
    async load() {
      const { state, storageMode, warning } = await transact(() => undefined, false);
      return { state, storageMode, warning };
    },
    async toggle(kind, id, source = 'manual', desired) {
      const field = kinds[kind];
      // Automatic sources must use the additive, allow-listed batch path.
      if (!allowed(field, id) || source === 'openDota' || source === 'recognizer') {
        throw new Error('此收藏项不支持该操作');
      }
      const undoToken = makeId();
      const { state, result } = await transact(snapshot => {
        const changes: Change[] = [];
        changeMembership(snapshot, field, id, desired ?? !snapshot.state[field].includes(id), source, undoToken, changes);
        if (changes.length) recordRevision(snapshot, undoToken);
        return changes;
      });
      remember(undoToken, result);
      return { state, undoToken: result.length ? undoToken : '' };
    },
    async applyBatch(patch, { additiveOnly, source }) {
      const batchId = makeId();
      const protectedImport = source === 'openDota' || source === 'recognizer';
      const { state, result } = await transact(snapshot => {
        const changes: Change[] = [];
        let skippedCount = 0;
        for (const field of fields) {
          const incoming = patch[field];
          if (!Array.isArray(incoming)) continue;
          if ((source === 'openDota' && field !== 'clearedHeroes' && field !== 'antiques') ||
              (source === 'recognizer' && field !== 'souvenirs')) {
            skippedCount += incoming.length;
            continue;
          }
          const desired = new Set<string>();
          for (const id of incoming) {
            if (!allowed(field, id) || desired.has(id)) skippedCount++;
            else desired.add(id);
          }
          if (!additiveOnly && !protectedImport && (incoming.length === 0 || desired.size > 0)) {
            for (const id of [...snapshot.state[field]]) {
              if (!desired.has(id)) changeMembership(snapshot, field, id, false, source, batchId, changes);
            }
          }
          for (const id of desired) {
            if (snapshot.state[field].includes(id)) skippedCount++;
            else changeMembership(snapshot, field, id, true, source, batchId, changes);
          }
        }
        if (changes.length) recordRevision(snapshot, batchId);
        return { changes, addedCount: changes.filter(change => change.after).length, skippedCount };
      });
      remember(batchId, result.changes);
      return { state, batchId, addedCount: result.addedCount, skippedCount: result.skippedCount };
    },
    async undo(token) {
      const undoId = makeId();
      const { state } = await transact(snapshot => {
        const entry = undoEntries.get(token);
        if (!entry || Date.now() - entry.at > UNDO_MS) return;
        let changed = false;
        for (const change of entry.changes) {
          if (snapshot.stamps[stampKey(change.field, change.id)] !== token ||
              snapshot.state[change.field].includes(change.id) !== change.after) continue;
          setMembership(snapshot, { ...change, after: change.before }, change.sourceBefore, undoId);
          changed = true;
        }
        if (changed) recordRevision(snapshot, undoId);
      });
      undoEntries.delete(token);
      return state;
    },
    async setNickname(name) {
      const nickname = Array.from(name.trim()).slice(0, 40).join('');
      const token = makeId();
      return (await transact(snapshot => {
        if (nickname === snapshot.state.nickname) return;
        snapshot.state.nickname = nickname;
        recordRevision(snapshot, token);
      })).state;
    },
    previewImport(raw) {
      if (raw.length > 2_000_000) return { ok: false, error: '存档超过 2 MB' };
      const input = raw.trim();
      let imported: DeckImport;
      if (input.startsWith('{')) {
        try {
          const parsed: unknown = JSON.parse(input);
          if (!object(parsed) || parsed.version !== 1 || (parsed.seasonId !== undefined && parsed.seasonId !== seasonId) ||
              fields.some(field => !Array.isArray(parsed[field]) || !parsed[field].every(id => allowed(field, id)))) {
            return { ok: false, error: '存档格式不符或包含目录之外的收藏项' };
          }
          const nickname = typeof parsed.nickname === 'string' ? Array.from(parsed.nickname.trim()).slice(0, 40).join('') : '';
          const state = { ...empty(), nickname };
          for (const field of fields) state[field] = [...new Set(parsed[field] as string[])];
          imported = { source: 'json', state };
        } catch {
          return { ok: false, error: '无法读取存档 JSON' };
        }
      } else {
        const deck = decodeShareCode(input, catalog.bitsetOrder);
        if ('error' in deck) return { ok: false, error: deck.error };
        imported = { source: 'code', state: { ...empty(), ...deck } };
      }
      const next = projectImport(imported, current.state);
      const added: BatchSavePatch = {};
      const removed: BatchSavePatch = {};
      let addedCount = 0;
      let removedCount = 0;
      for (const field of fields) {
        added[field] = next[field].filter(id => !current.state[field].includes(id));
        removed[field] = current.state[field].filter(id => !next[field].includes(id));
        addedCount += added[field].length;
        removedCount += removed[field].length;
      }
      return { ok: true, ...imported, baseRevision: current.state.revision, baseWriter: current.writer, added, removed, addedCount, removedCount } satisfies ImportPreview;
    },
    async commitImport(preview, mode, expectedRevision) {
      if (!preview.ok) throw new Error(preview.error);
      const token = makeId();
      const committed = await transact(snapshot => {
        // Check the revision against the actual write transaction, even across tabs.
        if (expectedRevision !== undefined && (snapshot.state.revision !== expectedRevision ||
            snapshot.writer !== preview.baseWriter)) return false;
        const target = projectImport(preview, snapshot.state);
        const changes: Change[] = [];
        for (const field of fields) {
          const desired = new Set(target[field]);
          if (mode === 'replace') {
            for (const id of [...snapshot.state[field]]) {
              if (!desired.has(id)) changeMembership(snapshot, field, id, false, 'import', token, changes);
            }
          }
          for (const id of desired) changeMembership(snapshot, field, id, true, 'import', token, changes);
        }
        const nameChanged = preview.source === 'json' && (mode === 'replace' || !snapshot.state.nickname) &&
          snapshot.state.nickname !== target.nickname;
        if (nameChanged) snapshot.state.nickname = target.nickname;
        if (changes.length || nameChanged) recordRevision(snapshot, token);
        return true;
      });
      if (!committed.result) throw new Error('STALE_PREVIEW');
      return committed.state;
    },
    exportJson() {
      return JSON.stringify(current.state, null, 2);
    },
  };
}
