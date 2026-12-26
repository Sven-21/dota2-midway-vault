export interface SpriteRect {
  sheet: 'heroes' | 'antiques' | 'souvenirs' | 'items';
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpriteSheetMeta {
  file: string; // e.g. "sprites/heroes.webp"
  width: number;
  height: number;
  fallbackSvg?: boolean;
}

export interface BitsetOrder {
  version: 1; // append-only! Never reorder existing entries
  paidHeroes: string[];      // length 22
  n5Heroes: string[];        // length 31
  achAntiques: string[];     // length 26 (25 pool + item_dc_vambrace)
  poolSouvenirs: string[];   // length 184
  clearedHeroes: string[];   // length 31
}

export interface MatchSnapshot {
  revision: string;                  // pinned source commit
  generated: string;                 // ISO timestamp, independent of catalog generation
  start: number;                     // observed UTC bounds, Unix seconds
  end: number;
  runs: number;                      // team runs, not hero slots
  highRankRuns: number;
}

export interface CatalogMeta {
  matchSnapshot?: MatchSnapshot;
  catalogVersion: string;       // e.g. "2026.12.25-v1"
  gameVersion: string;          // e.g. "7026"
  upstreamCommit: string;       // pinned SteamDatabase/GameTracking-Dota2 SHA
  dataUpdated: string;          // ISO date
  achievementTarget: 22;
  disclaimer: string;           // 非官方玩家自制非商业工具声明
}

export interface HeroLite {
  id: string;                   // stable hero id e.g. "snapfire"
  npcName: string;              // e.g. "npc_dota_hero_snapfire"
  heroId: number;               // Dota 2 numeric hero_id for OpenDota
  name: string;                 // 中文名
  nameEn: string;               // English name
  pinyin: string;               // 全拼/首字母如 "dyjs dianyanjueshou"
  attr: 'str' | 'agi' | 'int' | 'all';
  unlock: 'free' | 'cogs' | 'story' | 'unlisted';
  unlockCost?: number;
  sprite: SpriteRect;
  antiques: string[];           // antique stable IDs obtainable by this hero
  mainSouvenirs: string[];      // main souvenir pool IDs
  flexSouvenirs: string[];      // flex souvenir pool IDs
  highRankGames: number;             // High-rank games (all outcomes)
  highRankWins: number;
  sampleGames?: number;
  sampleFlagPct?: number;             // published precision (0.1%); no inferred numerator
  partnerHints?: string[];            // existing editorial hints, not a new pair ranking
}

export interface AntiqueLite {
  id: string;                   // stable ID e.g. "item_dc_vindicators_axe"
  numericId?: number;           // Dota 2 numeric item ID e.g. 13454
  name: string;
  nameEn: string;
  pinyin: string;
  tier: 'pool' | 'low';
  countsForAchievement: boolean;
  totalCost: number;            // verified against GameTracking-Dota2 (fixed 6 conflicts!)
  scrollCost: number;
  isNew?: boolean;
  sprite: SpriteRect;
  heroes: string[];             // hero stable IDs
}

export interface SouvenirLite {
  id: string;
  name: string;
  nameEn: string;
  pinyin: string;
  inPool: boolean;
  tier?: 'T0' | 'T1' | 'T2' | 'T3' | 'trap'; // optional (~59/186 have community tier; omit if absent)
  exclusiveTo?: string;         // hero ID if exclusive
  mainHeroes: string[];
  flexHeroes: string[];
  heroCount: number;            // rarity metric: fewer heroes = rarer
  cost: number;
  sprite: SpriteRect;
  keywords: string;             // plain cleaned text for <50ms effect search (0 HTML tags!)
}

export interface CatalogLite {
  meta: CatalogMeta;
  bitsetOrder: BitsetOrder;
  sheets: Record<'heroes' | 'antiques' | 'souvenirs' | 'items', SpriteSheetMeta>;
  heroes: HeroLite[];
  antiques: AntiqueLite[];
  souvenirs: SouvenirLite[];
}


export type Lang = 'zh' | 'en';
export type InspectTarget = { kind: 'antique' | 'souvenir' | 'item'; id: string };

export interface BuildSlot {
  id: string;
  kind: 'antique' | 'item' | 'component';
  note?: string;       // 中文简注（如 "首合核心" / "破防必出"）
  noteEn?: string;     // 英文简注
}

export interface BuildRoute {
  id: string;                 // e.g. "arc_warden__turret_lightning"
  name: string;               // 中文流派名 e.g. "雷暴分身炮台流"
  nameEn: string;             // English archetype name
  tagline: string;            // 中文一句话核心玩法
  taglineEn: string;          // English one-liner
  playstyleTags: string[];    // 中文定位标签 e.g. ["物理爆发", "AOE清场"]
  playstyleTagsEn: string[];
  difficultyTag: string;      // e.g. "难5+ 主推" | "高难热门" | "稳健通关"
  difficultyTagEn: string;    // e.g. "N5+ Meta" | "High Diff" | "Safe Clear"
  keySouvenirs: string[];     // 触发/核心纪念品 IDs（用于按纪念品芯片联动）
  stages: {
    early: BuildSlot[];       // 前期核心过渡 (2-4)
    antiques: BuildSlot[];    // 迷乱奇境核心古董优先级 (2-4)
    late: BuildSlot[];        // 难5+ 成型六神与替换件 (4-6)
  };
  augmentPriority: Array<{
    souvenirId: string;
    name: string;
    nameEn?: string;
    desc: string;
    descEn?: string;
  }>;
  bestCombos: Array<{
    pair: [string, string];
    count?: number;
    note?: string;
    noteEn?: string;
  }>;
}

export interface SouvenirBuildHint {
  souvenirId: string;
  recommendedRouteId: string;
  summary: string;
  summaryEn: string;
  priorityAntiques: string[];
  priorityItems: string[];
}

export interface HeroDetail {
  id: string;
  title: string;
  titleEn?: string;
  summary: string;
  summaryEn?: string;
  buildNote: string;
  buildNoteEn?: string;
  coreItems: Array<{ id: string; isAntique: boolean }>;      // top 6
  flexItems: Array<{ id: string; isAntique: boolean }>;      // top 4
  recommendedSouvenirs: Array<{ id: string }>;
  souvenirCombos: Array<{ pair: [string, string]; count?: number; note?: string; noteEn?: string; source?: string }>;
  coreAugments: Array<{ souvenirId: string; name: string; nameEn?: string; desc?: string; descEn?: string }>;
  buildRoutes?: BuildRoute[];
  souvenirHints?: Record<string, SouvenirBuildHint>;
  eventUpgrades?: { kind: 'scepter' | 'shard'; affix: boolean; text: string; textEn: string }[];
}

export interface RecipeBranch {
  components: string[];         // component or item IDs
  scrollCost: number;
}

export interface AntiqueDetail {
  id: string;
  summary: string;              // 效果一句话（0 HTML 标签，v1.2 起默认全中文）
  summaryEn?: string;
  stats: string[];
  statsEn?: string[];
  descBlocks: string[];         // cleaned plain text（默认全中文）
  descBlocksEn?: string[];
  notes: string[];              // MUST be rendered! 0 raw HTML tags!（默认全中文）
  notesEn?: string[];
  cooldown?: number | string;
  manacost?: number | string;
  recipes: RecipeBranch[];
  buildsInto: string[];
}

export interface SouvenirDetail {
  id: string;
  summary: string;              // 默认全中文
  summaryEn?: string;
  stats: string[];
  statsEn?: string[];
  descBlocks: string[];         // 默认全中文
  descBlocksEn?: string[];
  cooldown?: number | string;
  augments: Array<{ tier: number; name: string; nameEn?: string; desc: string; descEn?: string }>; // up to 4 tiers
}

export interface ItemDetail {
  id: string;
  numericId?: number;
  name: string;
  nameEn: string;
  cost: number;
  sprite: SpriteRect;
  stats: string[];
  statsEn?: string[];
  descBlocks: string[];         // 默认全中文
  descBlocksEn?: string[];
  notes: string[];              // cleaned plain text, 0 HTML tags!（默认全中文）
  notesEn?: string[];
  recipes?: RecipeBranch[];
}

export interface CatalogFull {
  catalogVersion: string;
  heroDetails: Record<string, HeroDetail>;
  antiqueDetails: Record<string, AntiqueDetail>;
  souvenirDetails: Record<string, SouvenirDetail>;
  items: Record<string, ItemDetail>;
  components: Record<string, { id: string; name: string; nameEn: string; cost: number; sprite: SpriteRect; recipe?: string[] }>;
}


export interface AliasDictionary {
  version: string;
  heroes: Record<string, string[]>;    // heroId -> ["sf", "影魔", "ym", "奈文摩尔", ...]
  antiques: Record<string, string[]>;  // antiqueId -> aliases
  souvenirs: Record<string, string[]>; // souvenirId -> aliases
  effects: Record<string, string[]>;   // canonical tag -> synonyms e.g. "暴击": ["crit", "爆击"]
}


export interface ItemIdMapEntry {
  numericId: number;
  internalName: string;
  kind: 'antique' | 'item' | 'component';
  stableId: string;
  countsForAchievement?: boolean;
}
export interface ItemIdMap {
  version: string;
  upstreamCommit: string;
  byNumericId: Record<string, ItemIdMapEntry>; // stringified numeric ID key
}


export interface RecognizerTemplateEntry {
  id: string;         // souvenir stable ID
  gridDim: 16;        // 16x16 radial-masked normalized descriptor
  rgbVec: number[];   // quantized int8 [-127..127] or rounded float array
  lumaVec: number[];  // luminance normalized vector
  meanSat: number;    // reference saturation of colored icon
  duplicateGroup?: string; // mark known identical-icon pairs e.g. 爆炸性军械/爆炸靴
}
export interface RecognizerTemplatePack {
  version: string;
  templateSize: 16;
  entries: RecognizerTemplateEntry[];
}

export type EvidenceSource = 'manual' | 'recognizer' | 'openDota' | 'import' | (string & {});
export type SaveKind = 'ownedHero' | 'n5Hero' | 'clearedHero' | 'antique' | 'souvenir' | 'pin';

export interface DeckCollections {
  ownedHeroes: string[];
  n5Heroes: string[];
  clearedHeroes: string[];
  antiques: string[];
  souvenirs: string[];
}

export interface SaveState extends DeckCollections {
  version: 1;
  profileId: string;
  seasonId: string;
  revision: number;
  nickname: string;
  pins: string[];
  updatedAt: string;
  evidence: Partial<Record<SaveKind, Record<string, EvidenceSource>>>;
}

export type BatchSavePatch = Partial<DeckCollections & { pins: string[] }>;

export interface DecodedDeck extends DeckCollections { version: 1 }

export interface HeroRecommendation {
  heroId: string;
  hero: HeroLite;
  score: number;
  missingSouvenirs: string[];
  uncraftedAntiques: string[];
  needsN5: boolean;
  reasons: string[];
  reason: string;
}

export interface CoopHero {
  heroId: string;
  hero: HeroLite;
  score: number;
  antiques: string[];
  souvenirs: string[];
}

export interface DeckComparison {
  onlyMine: DeckCollections;
  onlyTheirs: DeckCollections;
  bothMissing: DeckCollections;
  topCoopHeroes: CoopHero[];
}

export type StorageMode = 'idb' | 'idb_only' | 'ls_fallback' | 'memory_only';

export type ImportPreview =
  | { ok: false; error: string }
  | {
      ok: true;
      source: 'json' | 'code';
      baseRevision: number;
      baseWriter?: string;
      state: SaveState;
      added: BatchSavePatch;
      removed: BatchSavePatch;
      addedCount: number;
      removedCount: number;
    };

export interface SaveStore {
  load(): Promise<{ state: SaveState; storageMode: StorageMode; warning?: string }>;
  toggle(kind: SaveKind, id: string, source?: EvidenceSource, desired?: boolean): Promise<{ state: SaveState; undoToken: string }>;
  applyBatch(patch: BatchSavePatch, opts: { additiveOnly: boolean; source: EvidenceSource; label: string }):
    Promise<{ state: SaveState; batchId: string; addedCount: number; skippedCount: number }>;
  undo(tokenOrBatchId: string): Promise<SaveState>;
  setNickname(name: string): Promise<SaveState>;
  previewImport(rawJsonOrCode: string): ImportPreview;
  commitImport(preview: ImportPreview, mode: 'merge' | 'replace', expectedRevision?: number): Promise<SaveState>;
  exportJson(): string;
}

export interface SearchHit {
  kind: 'hero' | 'antique' | 'souvenir';
  id: string;
  name: string;
  score: number;
  matchReason: string;
}

export interface SearchIndex { search(query: string, limit?: number): SearchHit[] }

export interface OpenDotaProfile {
  accountId32: string;
  nickname: string;
  avatarUrl?: string;
  profileUrl?: string;
}

export interface SyncProgress {
  phase: 'profile' | 'list' | 'details' | 'retry';
  completed: number;
  total: number;
  retryAfterMs?: number;
}

/** Ephemeral, selected account only. Not part of SaveState or any exported backup. */
type FinalSlot = {state:'known';id:string}|{state:'empty'|'absent'|'unknown'};
type PurchaseEvent = {time:number;id:string|null};
export interface PurchasePreview {
  slots:FinalSlot[];
  records:PurchaseEvent[];
  log:'missing'|'invalid'|'empty'|'observed';
  excluded:number;
  result:'flag'|'other'|'unknown';
  leaver:'none'|'left'|'flagged'|'unknown';
  outsideClock:number;
  activator:boolean;
}

export interface OpenDotaRecentMatch {
  purchasePreview?: PurchasePreview;
  matchId: string;
  heroId: string;
  won: boolean;
  startTime?: number;
  antiques: string[];
}

export interface OpenDotaSyncResult {
  profile: OpenDotaProfile | null;
  matchesScanned: number;
  unavailableDetails?: number;
  unverifiedItems?: boolean;
  newClearedHeroes: string[];
  inferredOwnedHeroes: string[];
  newAntiques: string[];
  recentMatches: OpenDotaRecentMatch[];
  lastSuccessAt: string | null;
  status: 'ok' | 'private_profile' | 'no_midway_matches' | 'details_unavailable' | 'rate_limited' | 'network_error';
}

export interface RecognizedHit {
  id: string;
  confidence: number;
  fileName: string;
  row: number;
  column: number;
  reason?: string;
  alternatives?: string[];
}

export interface RecognizeProgress {
  phase: 'decode' | 'recognize' | 'complete';
  completed: number;
  total: number;
  fileName: string;
}

export interface BatchRecognizeResult {
  added: RecognizedHit[];
  conflicts: RecognizedHit[];
  needsReview: RecognizedHit[];
  failedFiles: Array<{ name: string; reason: string }>;
  suspectedCameraCapture: boolean;
}

export interface MidwayInlineBundle {
  data: Record<string, unknown>;
  dataGzip?: Record<string, string>;
  sprites: Record<string, string>;
}

declare global {
  interface Window { __MIDWAY_INLINE_BUNDLE__?: MidwayInlineBundle }
}
