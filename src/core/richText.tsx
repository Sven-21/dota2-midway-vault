import type { JSX } from 'preact';
import type { CatalogFull, CatalogLite, InspectTarget, Lang } from '../types/schema';

export type StyleCategory = 'crit' | 'phys' | 'magic' | 'summon' | 'ctrl' | 'sustain';

export interface EntityLookup {
  lang: Lang;
  regex: RegExp | null;
  byLabel: Map<string, InspectTarget>;
}

export interface RichTextProps {
  text: string;
  lang?: Lang;
  className?: string;
  entities?: EntityLookup | null;
  onInspect?: (target: InspectTarget) => void;
}

type HighlightClass =
  | 'mv-hl-tag'
  | 'mv-hl-num'
  | 'mv-hl-crit'
  | 'mv-hl-phys'
  | 'mv-hl-magic'
  | 'mv-hl-status'
  | 'mv-hl-sustain'
  | 'mv-hl-summon'
  | 'mv-hl-ctrl';

interface TokenRule {
  cls: HighlightClass;
  re: RegExp;
}

const ASCII_LABEL_RE = /^[A-Za-z0-9][A-Za-z0-9 '\-.]*$/;
const LOWER_INDEX_CACHE = new WeakMap<EntityLookup, Map<string, InspectTarget>>();

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getLowerIndex(lookup: EntityLookup): Map<string, InspectTarget> {
  const cached = LOWER_INDEX_CACHE.get(lookup);
  if (cached) return cached;
  const map = new Map<string, InspectTarget>();
  for (const [label, target] of lookup.byLabel.entries()) {
    const key = label.toLowerCase();
    if (!map.has(key)) map.set(key, target);
  }
  LOWER_INDEX_CACHE.set(lookup, map);
  return map;
}

/**
 * 构建正文内可点击实体索引（纪念品 / 古董 / 常规装备）。
 * 全部简称均动态核实真实 ID，绝不写死不存在的 ID。
 * 优先级：antique > souvenir > item（确保同名古董优先于常规装备）。
 */
export function buildEntityLookup(
  catalog: CatalogLite,
  catalogFull: CatalogFull | null,
  lang: Lang,
): EntityLookup {
  const byLabel = new Map<string, InspectTarget>();
  const lowerSeen = new Set<string>();

  const register = (rawLabel: string | undefined, target: InspectTarget) => {
    const label = rawLabel?.trim();
    if (!label) return;
    // 跳过 1 字超短词（如古董「极」），避免误切「极致减CD」等普通词汇。
    if (label.length < 2) return;
    const isAscii = ASCII_LABEL_RE.test(label);
    if (isAscii && label.length < 3) return;
    const lower = label.toLowerCase();
    if (lowerSeen.has(lower)) return;
    lowerSeen.add(lower);
    byLabel.set(label, target);
  };

  // 1) 注册古董（优先于同名常规装备，如宽容之靴 / 静谧之鞋）
  for (const antique of catalog.antiques) {
    const target: InspectTarget = { kind: 'antique', id: antique.id };
    if (lang === 'en') {
      register(antique.nameEn, target);
      register(antique.name, target);
    } else {
      register(antique.name, target);
      register(antique.nameEn, target);
    }
  }

  // 2) 注册纪念品（全部 186 件）
  for (const souvenir of catalog.souvenirs) {
    const target: InspectTarget = { kind: 'souvenir', id: souvenir.id };
    if (lang === 'en') {
      register(souvenir.nameEn, target);
      register(souvenir.name, target);
    } else {
      register(souvenir.name, target);
      register(souvenir.nameEn, target);
    }
  }

  // 3) 注册常规装备（跳过图纸配方 item_recipe_*）
  const regularItems = catalogFull ? Object.values(catalogFull.items) : [];
  for (const item of regularItems) {
    if (item.id.startsWith('item_recipe_')) continue;
    const target: InspectTarget = { kind: 'item', id: item.id };
    if (lang === 'en') {
      register(item.nameEn, target);
      register(item.name, target);
    } else {
      register(item.name, target);
      register(item.nameEn, target);
    }
  }

  // 4) 动态核实的高命中安全简称映射（仅在真实 ID 存在时登记）
  const findSouvenir = (pred: (s: CatalogLite['souvenirs'][number]) => boolean) =>
    catalog.souvenirs.find(pred);
  const findAntique = (pred: (a: CatalogLite['antiques'][number]) => boolean) =>
    catalog.antiques.find(pred);
  const findItem = (id: string) =>
    catalogFull && catalogFull.items[id] && !id.startsWith('item_recipe_')
      ? catalogFull.items[id]
      : undefined;

  const beaconSouv =
    findSouvenir(s => s.id === 'item_dark_carnival_relic_deploy_turrets')
    ?? findSouvenir(s => s.name.includes('信标'));
  if (beaconSouv) {
    register('信标', { kind: 'souvenir', id: beaconSouv.id });
    register('Keen Beacon', { kind: 'souvenir', id: beaconSouv.id });
  }

  const shotgunSouv =
    findSouvenir(s => s.id === 'item_dark_carnival_relic_boomstick')
    ?? findSouvenir(s => s.name.includes('猎枪'));
  if (shotgunSouv) {
    register('猎枪', { kind: 'souvenir', id: shotgunSouv.id });
    register('Boomstick', { kind: 'souvenir', id: shotgunSouv.id });
  }

  const legionBanner =
    findSouvenir(s => s.id === 'item_dark_carnival_relic_legion_standard')
    ?? findSouvenir(s => s.name.includes('军团战旗'))
    ?? findSouvenir(s => s.name.includes('战旗'));
  if (legionBanner) {
    register('军团战旗', { kind: 'souvenir', id: legionBanner.id });
    register('战旗', { kind: 'souvenir', id: legionBanner.id });
  }

  const turretExact = findSouvenir(s => s.name === '炮台' || s.name.includes('炮台'));
  if (turretExact) {
    register('炮台', { kind: 'souvenir', id: turretExact.id });
  }

  const sideGunner = findSouvenir(s => s.name.includes('侧翼机枪'));
  if (sideGunner) {
    register('机枪', { kind: 'souvenir', id: sideGunner.id });
  }

  const whetstone = findSouvenir(s => s.name.includes('磨刀石'));
  if (whetstone) {
    register('磨刀石', { kind: 'souvenir', id: whetstone.id });
  }

  const spellPrism =
    findAntique(a => a.id === 'item_dc_spell_prism')
    ?? findAntique(a => a.name.includes('法术棱镜'));
  if (spellPrism) {
    register('棱镜', { kind: 'antique', id: spellPrism.id });
  }

  const itemAliasPairs: ReadonlyArray<[string, string[]]> = [
    ['item_greater_crit', ['大炮']],
    ['item_black_king_bar', ['BKB']],
    ['item_cyclone', ['吹风', '风杖']],
    ['item_wind_waker', ['大风杖']],
    ['item_bloodstone', ['血精']],
    ['item_bfury', ['狂战']],
    ['item_assault', ['强袭']],
    ['item_skadi', ['冰眼']],
    ['item_manta', ['分身斧']],
    ['item_ultimate_scepter', ['神杖', 'A杖', '蓝杖']],
    ['item_aghanims_shard', ['魔晶']],
    ['item_mjollnir', ['雷锤', '大电锤', '大电']],
    ['item_maelstrom', ['小电锤']],
    ['item_blink', ['跳刀']],
    ['item_force_staff', ['推推棒', '推推']],
    ['item_hurricane_pike', ['大推推']],
    ['item_ethereal_blade', ['虚灵']],
    ['item_guardian_greaves', ['大鞋']],
    ['item_vladmir', ['祭品']],
    ['item_pipe', ['烟斗']],
    ['item_mekansm', ['梅肯']],
    ['item_satanic', ['撒旦']],
    ['item_moon_shard', ['银月']],
    ['item_sange_and_yasha', ['散夜', '双刀']],
    ['item_yasha_and_kaya', ['慧夜']],
    ['item_kaya_and_sange', ['散慧']],
    ['item_rod_of_atos', ['阿托斯']],
  ];

  for (const [itemId, aliases] of itemAliasPairs) {
    if (!findItem(itemId)) continue;
    const target: InspectTarget = { kind: 'item', id: itemId };
    for (const alias of aliases) {
      register(alias, target);
    }
  }

  if (byLabel.size === 0) {
    return { lang, regex: null, byLabel };
  }

  // 按长度降序编译，避免短子串截断长实体名；纯 ASCII 词加词边界防护。
  const sortedLabels = [...byLabel.keys()].sort((a, b) => b.length - a.length);
  const parts = sortedLabels.map(label => {
    const esc = escapeRegExp(label);
    if (ASCII_LABEL_RE.test(label)) {
      return `(?<![A-Za-z0-9_])${esc}(?![A-Za-z0-9_])`;
    }
    if (/^[A-Za-z]/.test(label)) {
      return `(?<![A-Za-z0-9_])${esc}`;
    }
    return esc;
  });

  const lookup: EntityLookup = {
    lang,
    regex: new RegExp(parts.join('|'), 'gi'),
    byLabel,
  };
  LOWER_INDEX_CACHE.set(lookup, getLowerIndex(lookup));
  return lookup;
}

/**
 * 将任意中英文流派标签分类到 6 大视觉色系：crit / phys / magic / summon / ctrl / sustain。
 */
export function classifyStyleTag(tag: string): StyleCategory {
  const s = (tag || '').trim().toLowerCase();
  if (!s) return 'magic';

  if (/(暴击|爆杀|爆击|致命|斩杀|一刀|秒杀|单体秒|crit|execute|one-shot|boss killer)/.test(s)) {
    return 'crit';
  }
  if (/(召唤|炮台|分身|铺场|大军|幻象|镜像|召唤海|信标|summon|turret|illusion|ward army|swarm|clone)/.test(s)) {
    return 'summon';
  }
  if (/(续航|吸血|护盾|肉盾|坦克|法坦|稳健|稳通|容错|低成本|回血|治疗|奶坦|奶量|保人|保队|保镖|救主|救场|减伤|格挡|铁桶|反伤|硬抗|半肉|肉核|sustain|lifesteal|shield|barrier|tank|bruiser|safe clear|forgiving|heal|save|block|bulk|survival|reflect|thorns|tether|bloodstone|enrage|delay)/.test(s)) {
    return 'sustain';
  }
  if (/(控场|控制|减速|冰冻|冻结|冰霜|沉默|眩晕|击晕|永控|聚怪|击退|先手|风筝|打断|冲撞|缴械|驱散|减益|lockdown|permaroot|hard cc|frost|freeze|slow|stun|silence|root|pull|bash|interrupt|control|\bcc\b|kiting|kite|debuff|initiation|dispel)/.test(s)) {
    return 'ctrl';
  }
  if (/(物理|普攻|攻速|机枪|狙杀|弹射|分裂|破甲|减甲|点射|扫射|穿透|贯穿|溅射|主c|phys|ias|cleave|splash|bounce|volley|snipe|shred|arrow|machinegun|ranged carry|archer)/.test(s)) {
    return 'phys';
  }
  if (/(法术|法系|雷电|闪电|冷却|刷新|减cd|魔法|轰炸|灼烧|余烬|多重施法|技能|爆发|核爆|雷区|爆炸|法爆|光环|增伤|magic|spell|lightning|cooldown|cdr|refresh|barrage|burn|multicast|nuke|zap|storm|mine|blast|mortar|artillery|aura|amp)/.test(s)) {
    return 'magic';
  }
  if (/(输出|清波|清场|清屏|dps|carry|clear|wipe|mobility|speed|stealth|位移|移速|隐身)/.test(s)) {
    return 'phys';
  }
  return 'magic';
}

/**
 * 7 类原汁原味 Dota 2 语义词法高亮规则（严格按优先级排列，复合词优先于单词）。
 * 严禁注入原始 HTML；所有原文片段仅作为 Preact 纯文本节点渲染。
 */
const RULES: ReadonlyArray<{ group: string; cls: HighlightClass; pattern: string }> = [
  {
    group: 'tag',
    cls: 'mv-hl-tag',
    pattern:
      '(?:唯一主动|唯一被动|主动施法|主动|被动|光环|切换|触发)\\s*[：:]|(?<![A-Za-z0-9_])(?:Active|Passive|Aura|Toggle|Use)\\s*:',
  },
  {
    group: 'num',
    cls: 'mv-hl-num',
    pattern:
      // 阶梯数值如 0 / 0 / 30% / 45% 或 100/200/300/400
      '[+-]?\\d+(?:[.,]\\d+)?%?\\s*\\/\\s*[+-]?\\d+(?:[.,]\\d+)?%?(?:\\s*\\/\\s*[+-]?\\d+(?:[.,]\\d+)?%?)+'
      // 单值/百分比/秒数/倍数/千分位如 +25%、12 秒、5,500、1.5 倍、12s
      + '|(?<![A-Za-z0-9_])[+-]?\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?(?:%|秒|毫秒|倍|次|s\\b|ms\\b)?'
      + '|(?<![A-Za-z0-9_])[+-]?\\d+(?:\\.\\d+)?(?:\\s*(?:秒|毫秒|倍|次)|%|(?:s|ms)(?![A-Za-z]))',
  },
  {
    group: 'crit',
    cls: 'mv-hl-crit',
    pattern:
      '暴击伤害|暴击率|致命一击|暴击|爆杀|爆击|斩杀|秒杀|一刀'
      + '|\\b(?:Critical Strike|Critical Damage|Critical|Crit|Execute|One-Shot)\\b',
  },
  {
    group: 'sustain',
    cls: 'mv-hl-sustain',
    pattern:
      '法术吸血|生命窃取|生命恢复|最大生命值|生命值|伤害减免|回血|回蓝|吸血|恢复|回复|治疗|护盾|屏障|圣盾|格挡|减伤|免伤|复活|重生|续航|生命'
      + '|\\b(?:Spell Lifesteal|Health Regen|Max Health|Damage Reduction|Lifesteal|Healing|Heals?|Shields?|Barrier|Blocking|Blocks?|Regeneration|Regen|Restores?|Revive|Reincarnation|Sustain|Health|HP)\\b',
  },
  {
    group: 'status',
    cls: 'mv-hl-status',
    pattern:
      '减益免疫|技能免疫|破甲|减甲|眩晕|晕眩|击晕|沉默|冰冻|冻结|缴械|减速|中毒|流血|无敌|魔免|驱散|缠绕|禁锢|束缚|恐惧|变形|变羊|妖术|嘲讽|致盲|击退|击飞|拉拽|牵引|控制'
      + '|\\b(?:Debuff Immunity|Spell Immunity|Armor Reduction|Minus Armor|Stunned|Stunning|Stuns?|Silenced|Silences?|Freeze|Freezes|Freezing|Frozen|Disarmed|Disarms?|Slowed|Slowing|Slows?|Poisoned|Poisons?|Bleeding|Bleeds?|Invulnerable|Dispels?|Rooted|Roots?|Feared|Fears?|Hexed|Hexes?|Polymorph|Taunted|Taunts?|Blinded|Blinds?|Knockback|Control)\\b',
  },
  {
    group: 'summon',
    cls: 'mv-hl-summon',
    pattern:
      '召唤物|召唤|炮台|机枪|信标|分身|幻象|镜像|守卫|魔像|傀儡'
      + '|\\b(?:Turrets?|Beacons?|Summoned|Summons?|Illusions?|Clones?|Golems?|Wards?)\\b',
  },
  {
    group: 'phys',
    cls: 'mv-hl-phys',
    pattern:
      '物理伤害|物理爆发|物理输出|攻击速度|攻击距离|攻击力|分裂伤害|多重射击|多重攻击|攻击|分裂|护甲|闪避|多重|穿透|溅射|弹射|普攻|攻速|物攻'
      + '|\\b(?:Attack Speed|Attack Damage|Attack Range|Physical Damage|Split Shot|Multishot|Multi-shot|Cleave|Armor|Evasion|Pierce|Splash|Physical|Attack)\\b',
  },
  {
    group: 'magic',
    cls: 'mv-hl-magic',
    pattern:
      '魔法伤害|法术伤害|纯粹伤害|技能伤害|连环闪电|静电充能|闪电链|冷却时间|冷却缩减|施法距离|魔法恢复|魔法值|闪电|雷电|法术|冷却|刷新|技能|施法|魔法|伤害|魔耗|蓝耗|(?<![A-Za-z0-9_])CD(?![A-Za-z0-9_])'
      + '|\\b(?:Cooldown Reduction|Chain Lightning|Static Charge|Spell Amplification|Spell Amp|Spell Damage|Magical Damage|Magic Damage|Pure Damage|Cast Range|Mana Regen|Cooldown|Lightning|Refreshes?|Refresh|Ability|Spell|Magical|Magic|Damage|Mana|CD)\\b',
  },
];

const MASTER_RE = new RegExp(
  RULES.map(rule => `(?<${rule.group}>${rule.pattern})`).join('|'),
  'gi',
);

const GROUP_TO_CLASS: Record<string, HighlightClass> = Object.fromEntries(
  RULES.map(rule => [rule.group, rule.cls]),
);

// 导出单组规则供调试或扩展；模块内统一走单遍 MASTER_RE 扫描。
export const HIGHLIGHT_RULES: ReadonlyArray<TokenRule> = RULES.map(rule => ({
  cls: rule.cls,
  re: new RegExp(rule.pattern, 'gi'),
}));

export function tokenizeRichText(text: string): Array<{ text: string; cls?: HighlightClass }> {
  if (!text) return [];
  const tokens: Array<{ text: string; cls?: HighlightClass }> = [];
  MASTER_RE.lastIndex = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = MASTER_RE.exec(text)) !== null) {
    if (match[0].length === 0) {
      MASTER_RE.lastIndex += 1;
      continue;
    }
    if (match.index > lastIndex) {
      tokens.push({ text: text.slice(lastIndex, match.index) });
    }
    let matchedClass: HighlightClass | undefined;
    if (match.groups) {
      for (const [group, value] of Object.entries(match.groups)) {
        if (value !== undefined) {
          matchedClass = GROUP_TO_CLASS[group];
          break;
        }
      }
    }
    tokens.push({ text: match[0], cls: matchedClass });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    tokens.push({ text: text.slice(lastIndex) });
  }
  return tokens;
}

function renderHighlightedChunk(text: string, keyPrefix: string): Array<JSX.Element | string> {
  return tokenizeRichText(text).map((token, idx) =>
    token.cls
      ? <span key={`${keyPrefix}-${idx}`} class={token.cls}>{token.text}</span>
      : token.text,
  );
}

export function RichText({ text, className, entities, onInspect }: RichTextProps): JSX.Element {
  if (!text) {
    return className ? <span class={className} /> : <></>;
  }

  let children: Array<JSX.Element | string>;

  if (entities?.regex && onInspect) {
    const lowerMap = getLowerIndex(entities);
    const re = new RegExp(entities.regex.source, entities.regex.flags);
    children = [];
    let lastIndex = 0;
    let partIdx = 0;
    let match: RegExpExecArray | null;

    while ((match = re.exec(text)) !== null) {
      const raw = match[0];
      if (!raw) {
        re.lastIndex += 1;
        continue;
      }
      if (match.index > lastIndex) {
        children.push(...renderHighlightedChunk(text.slice(lastIndex, match.index), `t${partIdx}`));
        partIdx += 1;
      }
      const target = entities.byLabel.get(raw) ?? lowerMap.get(raw.toLowerCase());
      if (target) {
        children.push(
          <button
            key={`e${partIdx}`}
            type="button"
            class={`mv-inline-entity mv-inline-entity--${target.kind}`}
            onClick={event => {
              event.stopPropagation();
              onInspect(target);
            }}
          >
            {raw}
          </button>,
        );
      } else {
        children.push(...renderHighlightedChunk(raw, `u${partIdx}`));
      }
      partIdx += 1;
      lastIndex = match.index + raw.length;
    }

    if (lastIndex < text.length) {
      children.push(...renderHighlightedChunk(text.slice(lastIndex), `t${partIdx}`));
    }
  } else {
    children = renderHighlightedChunk(text, 'h');
  }

  if (className) {
    return <span class={className}>{children}</span>;
  }
  return <>{children}</>;
}
