import { defaultAvailable } from '../core/heroUnlock';
import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { pickList, pickName, pickText, t } from '../core/i18n';
import { RichText, type EntityLookup } from '../core/richText';
import { getSynergiesForTarget, type SynergyPartner, type TargetSynergies } from '../core/synergy';
import type {
  AntiqueDetail,
  AntiqueLite,
  CatalogFull,
  CatalogLite,
  HeroLite,
  InspectTarget,
  ItemDetail,
  Lang,
  RecipeBranch,
  SaveState,
  SouvenirDetail,
  SouvenirLite,
  SpriteRect,
} from '../types/schema';
import { FluidSprite, formatGold } from './CardTile';

export interface AppraisalDeskProps {
  guideNote?: string;
  target: InspectTarget | null;
  currentHero?: HeroLite | null;
  lang?: Lang;
  catalog: CatalogLite;
  catalogFull: CatalogFull | null;
  state: SaveState;
  flipped: boolean;
  entities?: EntityLookup | null;
  onToggleFlip: () => void;
  onClose: () => void;
  onStamp: (kind: 'antique' | 'souvenir', id: string) => void;
  onSelectHero: (heroId: string) => void;
  onInspectTarget: (target: InspectTarget) => void;
  onJumpToRoute?: (heroId: string, routeId: string) => void;
}

/** 与 cards.css 的抽屉断点一致：此宽度以下鉴赏台浮在页面之上。 */
const DRAWER_QUERY = '(max-width: 1199px)';
const HERO_PREVIEW = 9;
const TIER_HEADS = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ'] as const;

interface PartInfo {
  id: string;
  name: string;
  cost?: number;
  sprite?: SpriteRect;
  inspectKind: 'antique' | 'item' | null;
}

interface AffixRow {
  label: string;
  values: string[] | null;
}

/** 词缀描述形如「吸血比例：0 / 0 / 30% / 45% · …」，兼容中英文冒号。 */
function parseAffix(desc: string, lang: Lang): AffixRow[] {
  return desc.split(/\s*·\s*/).filter(Boolean).map(part => {
    const colonZh = part.indexOf('：');
    const colonEn = part.indexOf(': ');
    const split = colonZh >= 0 && (colonEn < 0 || colonZh < colonEn) ? colonZh : colonEn;
    const sepLen = split === colonZh && colonZh >= 0 ? 1 : 2;
    const values = split < 0
      ? []
      : part.slice(split + sepLen).split(/\s*\/\s*/).map(value => value.trim());
    if (values.length !== TIER_HEADS.length) return { label: part, values: null };
    const rawLabel = part.slice(0, split).trim();
    const label = rawLabel === 'AbilityCooldown'
      ? t(lang, 'desk.cooldown')
      : rawLabel;
    return { label, values };
  });
}

function formatSeconds(value: number | string, lang: Lang): string {
  const seconds = Number(value);
  return Number.isFinite(seconds)
    ? t(lang, 'desk.cooldownVal', { sec: Number(seconds.toFixed(2)) })
    : String(value);
}

function Fact({ label, value, wax = false }: { label: string; value: string; wax?: boolean }): JSX.Element {
  return (
    <div class={wax ? 'mv-fact mv-fact--wax' : 'mv-fact'}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function PaperSection({ title, children }: { title: string; children: ComponentChildren }): JSX.Element {
  return (
    <section class="mv-paper-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function HeroPills({ lang, label, heroIds, heroById, ownedHeroes, sheets, onSelectHero }: {
  lang: Lang;
  label: string;
  heroIds: string[];
  heroById: Map<string, HeroLite>;
  ownedHeroes: Set<string>;
  sheets: CatalogLite['sheets'];
  onSelectHero: (heroId: string) => void;
}): JSX.Element | null {
  const [showAll, setShowAll] = useState(false);
  const heroes = heroIds
    .map(id => heroById.get(id))
    .filter((hero): hero is HeroLite => hero !== undefined)
    .sort((a, b) => Number(ownedHeroes.has(b.id)) - Number(ownedHeroes.has(a.id)));
  if (heroes.length === 0) return null;
  const visible = showAll ? heroes : heroes.slice(0, HERO_PREVIEW);
  const hidden = heroes.length - visible.length;

  return (
    <section class="mv-desk-section">
      <h3>{label} <small>{t(lang, 'desk.heroCount', { count: heroes.length })}</small></h3>
      <div class="mv-hero-pills">
        {visible.map(hero => {
          const isOwned = ownedHeroes.has(hero.id);
          const heroName = pickName(lang, hero);
          return (
            <button
              key={hero.id}
              type="button"
              class={isOwned ? 'mv-hero-pill' : 'mv-hero-pill is-locked'}
              title={isOwned ? heroName : `${heroName} (${t(lang, 'nav.notOwned')})`}
              onClick={() => onSelectHero(hero.id)}
            >
              <span class="mv-hero-pill-face"><FluidSprite rect={hero.sprite} sheets={sheets} /></span>
              {heroName}
            </button>
          );
        })}
        {hidden > 0 && (
          <button type="button" class="mv-hero-pill mv-hero-pill--more" onClick={() => setShowAll(true)}>
            {t(lang, 'desk.moreHeroes', { count: hidden })}
          </button>
        )}
      </div>
    </section>
  );
}

function PartNode({ lang, part, sheets, onInspect }: {
  lang: Lang;
  part: PartInfo;
  sheets: CatalogLite['sheets'];
  onInspect: (target: InspectTarget) => void;
}): JSX.Element {
  const content = (
    <>
      <span class="mv-part-art"><FluidSprite rect={part.sprite} sheets={sheets} /></span>
      <span class="mv-part-name">{part.name}</span>
      {part.cost !== undefined && part.cost > 0 && <span class="mv-part-cost">{formatGold(part.cost)}</span>}
    </>
  );
  return part.inspectKind
    ? (
      <button
        type="button"
        class="mv-part is-link"
        title={`${part.name} · ${t(lang, 'desk.clickHint')}`}
        onClick={() => onInspect({ kind: part.inspectKind!, id: part.id })}
      >
        {content}
      </button>
    )
    : <span class="mv-part">{content}</span>;
}

function RecipeTree({ lang, branch, index, total, resultName, resultCost, resolvePart, sheets, onInspect }: {
  lang: Lang;
  branch: RecipeBranch;
  index: number;
  total: number;
  resultName: string;
  resultCost: number;
  resolvePart: (id: string) => PartInfo;
  sheets: CatalogLite['sheets'];
  onInspect: (target: InspectTarget) => void;
}): JSX.Element {
  const columns = branch.components.length + (branch.scrollCost > 0 ? 1 : 0);
  return (
    <div class="mv-tree" style={{ '--parts': String(Math.max(1, columns)) }}>
      {total > 1 && <p class="mv-tree-label">{t(lang, 'desk.recipeRoute', { idx: index + 1 })}</p>}
      <ul class="mv-tree-parts">
        {branch.components.map((id, position) => (
          <li key={`${id}-${position}`}>
            <PartNode lang={lang} part={resolvePart(id)} sheets={sheets} onInspect={onInspect} />
          </li>
        ))}
        {branch.scrollCost > 0 && (
          <li>
            <span class="mv-part mv-part--scroll">
              <span class="mv-part-art" aria-hidden="true">{t(lang, 'desk.scrollWord')}</span>
              <span class="mv-part-name">{t(lang, 'desk.scrollLabel')}</span>
              <span class="mv-part-cost">{formatGold(branch.scrollCost)}</span>
            </span>
          </li>
        )}
      </ul>
      <div class="mv-tree-result">
        <strong>{resultName}</strong>
        <span>{t(lang, 'desk.totalCost')} {formatGold(resultCost)}</span>
      </div>
    </div>
  );
}

function AffixTable({ lang, detail, entities, onInspect }: {
  lang: Lang;
  detail: SouvenirDetail;
  entities?: EntityLookup | null;
  onInspect?: (target: InspectTarget) => void;
}): JSX.Element {
  if (detail.augments.length === 0) return <p>{t(lang, 'desk.noAffixes')}</p>;
  return (
    <div class="mv-affixes">
      {detail.augments.map((augment, index) => {
        const augName = pickText(lang, augment.name, augment.nameEn);
        const augDesc = pickText(lang, augment.desc, augment.descEn);
        const rows = parseAffix(augDesc, lang);
        const tiered = rows.filter(row => row.values !== null);
        const plain = rows.filter(row => row.values === null);
        return (
          <div key={`${augment.tier}-${index}`} class="mv-affix">
            <h4>{augName}</h4>
            {tiered.length > 0 && (
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t(lang, 'desk.valueCol')}</th>
                    {TIER_HEADS.map((head, tier) => (
                      <th key={head} scope="col" aria-label={`Tier ${tier + 1}`}>{head}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tiered.map(row => (
                    <tr key={row.label}>
                      <th scope="row">{row.label}</th>
                      {row.values?.map((value, tier) => (
                        <td key={tier} class={value === '0' ? 'is-zero' : ''}>{value}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {plain.map(row => (
              <p key={row.label}>
                <RichText text={row.label} lang={lang} entities={entities} onInspect={onInspect} />
              </p>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function SynergyBox({
  lang,
  targetKind,
  synergies,
  antiquesById,
  souvenirsById,
  heroesById,
  catalogFull,
  sheets,
  entities,
  onInspectTarget,
  onSelectHero,
  onJumpToRoute,
}: {
  lang: Lang;
  targetKind: InspectTarget['kind'];
  synergies: TargetSynergies;
  antiquesById: Map<string, AntiqueLite>;
  souvenirsById: Map<string, SouvenirLite>;
  heroesById: Map<string, HeroLite>;
  catalogFull: CatalogFull | null;
  sheets: CatalogLite['sheets'];
  entities?: EntityLookup | null;
  onInspectTarget: (target: InspectTarget) => void;
  onSelectHero: (heroId: string) => void;
  onJumpToRoute?: (heroId: string, routeId: string) => void;
}): JSX.Element | null {
  const hasAny =
    synergies.partnerSouvenirs.length > 0
    || synergies.linkedAntiques.length > 0
    || synergies.linkedItems.length > 0
    || synergies.routes.length > 0;
  if (!hasAny) return null;

  const resolvePartnerMeta = (partner: SynergyPartner): { name: string; sprite?: SpriteRect } => {
    if (partner.kind === 'souvenir') {
      const s = souvenirsById.get(partner.id);
      return { name: s ? pickName(lang, s) : partner.id, sprite: s?.sprite };
    }
    if (partner.kind === 'antique') {
      const a = antiquesById.get(partner.id);
      return { name: a ? pickName(lang, a) : partner.id, sprite: a?.sprite };
    }
    const item = catalogFull?.items[partner.id] ?? catalogFull?.components[partner.id];
    return { name: item ? pickName(lang, item) : partner.id, sprite: item?.sprite };
  };

  const title = lang === 'en' ? 'Synergies & Links' : '相互羁绊与联动';
  const souvLabel = targetKind === 'souvenir'
    ? (lang === 'en' ? 'Golden Partner Souvenirs' : '黄金搭档纪念品')
    : (lang === 'en' ? 'Amplifying Souvenirs' : '强联动纪念品');
  const antLabel = lang === 'en' ? 'Linked Priority Antiques' : '关联优先古董';
  const itemLabel = lang === 'en' ? 'Paired Core Items' : '常配核心装';
  const routeLabel = lang === 'en' ? 'Linked Build Routes' : '关联英雄流派';

  const topNotePartner = synergies.partnerSouvenirs.find(p => pickText(lang, p.note, p.noteEn));
  const topNote = topNotePartner ? pickText(lang, topNotePartner.note, topNotePartner.noteEn) : '';

  return (
    <section class="mv-desk-section mv-synergy-box" aria-label={title}>
      <h3>{title}</h3>

      {synergies.partnerSouvenirs.length > 0 && (
        <div class="mv-synergy-group">
          <p class="mv-synergy-group-label">{souvLabel}</p>
          <div class="mv-synergy-chips">
            {synergies.partnerSouvenirs.map(partner => {
              const meta = resolvePartnerMeta(partner);
              const note = pickText(lang, partner.note, partner.noteEn);
              return (
                <button
                  key={`s:${partner.id}`}
                  type="button"
                  class="mv-synergy-chip"
                  title={note ? `${meta.name} · ${note}` : meta.name}
                  onClick={() => onInspectTarget({ kind: 'souvenir', id: partner.id })}
                >
                  {meta.sprite && (
                    <span class="mv-hero-pill-face"><FluidSprite rect={meta.sprite} sheets={sheets} /></span>
                  )}
                  <span>{meta.name}</span>
                  {targetKind === 'souvenir' && partner.count !== undefined && partner.count > 0 && (
                    <small>{t(lang, 'routes.gamesUnit', { count: partner.count })}</small>
                  )}
                </button>
              );
            })}
          </div>
          {topNote && (
            <p class="mv-synergy-note">
              <RichText text={topNote} lang={lang} entities={entities} onInspect={onInspectTarget} />
            </p>
          )}
        </div>
      )}

      {synergies.linkedAntiques.length > 0 && (
        <div class="mv-synergy-group">
          <p class="mv-synergy-group-label">{antLabel}</p>
          <div class="mv-synergy-chips">
            {synergies.linkedAntiques.map(partner => {
              const meta = resolvePartnerMeta(partner);
              const note = pickText(lang, partner.note, partner.noteEn);
              return (
                <button
                  key={`a:${partner.id}`}
                  type="button"
                  class="mv-synergy-chip is-antique"
                  title={note ? `${meta.name} · ${note}` : meta.name}
                  onClick={() => onInspectTarget({ kind: 'antique', id: partner.id })}
                >
                  {meta.sprite && (
                    <span class="mv-hero-pill-face"><FluidSprite rect={meta.sprite} sheets={sheets} /></span>
                  )}
                  <span>{meta.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {synergies.linkedItems.length > 0 && (
        <div class="mv-synergy-group">
          <p class="mv-synergy-group-label">{itemLabel}</p>
          <div class="mv-synergy-chips">
            {synergies.linkedItems.map(partner => {
              const meta = resolvePartnerMeta(partner);
              const note = pickText(lang, partner.note, partner.noteEn);
              return (
                <button
                  key={`i:${partner.id}`}
                  type="button"
                  class="mv-synergy-chip"
                  title={note ? `${meta.name} · ${note}` : meta.name}
                  onClick={() => onInspectTarget({ kind: 'item', id: partner.id })}
                >
                  {meta.sprite && (
                    <span class="mv-hero-pill-face"><FluidSprite rect={meta.sprite} sheets={sheets} /></span>
                  )}
                  <span>{meta.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {synergies.routes.length > 0 && (
        <div class="mv-synergy-group">
          <p class="mv-synergy-group-label">{routeLabel}</p>
          <div class="mv-synergy-chips">
            {synergies.routes.map(ref => {
              const hero = heroesById.get(ref.heroId);
              const heroName = hero ? pickName(lang, hero) : ref.heroId;
              const rName = pickText(lang, ref.routeName, ref.routeNameEn);
              return (
                <button
                  key={`${ref.heroId}:${ref.routeId}`}
                  type="button"
                  class="mv-synergy-chip is-route"
                  title={`${heroName} · ${rName}`}
                  onClick={() => (onJumpToRoute ? onJumpToRoute(ref.heroId, ref.routeId) : onSelectHero(ref.heroId))}
                >
                  {hero && (
                    <span class="mv-hero-pill-face"><FluidSprite rect={hero.sprite} sheets={sheets} /></span>
                  )}
                  <span>{heroName} · {rName}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

export function AppraisalDesk({ guideNote,
  target,
  currentHero,
  lang = 'zh',
  catalog,
  catalogFull,
  state,
  flipped,
  entities = null,
  onToggleFlip,
  onClose,
  onStamp,
  onSelectHero,
  onInspectTarget,
  onJumpToRoute,
}: AppraisalDeskProps): JSX.Element {
  const deskRef = useRef<HTMLElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const lookup = useMemo(() => ({
    antiques: new Map(catalog.antiques.map(item => [item.id, item])),
    souvenirs: new Map(catalog.souvenirs.map(item => [item.id, item])),
    heroes: new Map(catalog.heroes.map(item => [item.id, item])),
  }), [catalog]);

  const ownedHeroes = useMemo(() => {
    const ids = new Set(state.ownedHeroes);
    for (const hero of catalog.heroes) if (defaultAvailable(hero)) ids.add(hero.id);
    return ids;
  }, [catalog.heroes, state.ownedHeroes]);

  const antique: AntiqueLite | undefined = target?.kind === 'antique' ? lookup.antiques.get(target.id) : undefined;
  const souvenir: SouvenirLite | undefined = target?.kind === 'souvenir' ? lookup.souvenirs.get(target.id) : undefined;
  const itemDetail: ItemDetail | undefined = target?.kind === 'item' ? catalogFull?.items[target.id] : undefined;
  const compFallback = target?.kind === 'item' && !itemDetail ? catalogFull?.components[target.id] : undefined;

  const isOpen = Boolean(antique || souvenir || itemDetail || compFallback);
  const targetKey = target ? `${target.kind}:${target.id}` : '';

  // Compute heroes that recommend a regular item (for 'item' inspection).
  const itemHeroes = useMemo<string[]>(() => {
    if (target?.kind !== 'item' || !catalogFull) return [];
    const hits: string[] = [];
    for (const [heroId, hd] of Object.entries(catalogFull.heroDetails)) {
      const inCore = hd.coreItems.some(c => c.id === target.id);
      const inFlex = hd.flexItems.some(c => c.id === target.id);
      const inRoutes = hd.buildRoutes?.some(r => (
        r.stages.early.some(s => s.id === target.id)
        || r.stages.antiques.some(s => s.id === target.id)
        || r.stages.late.some(s => s.id === target.id)
      ));
      if (inCore || inFlex || inRoutes) hits.push(heroId);
    }
    return hits;
  }, [target, catalogFull]);

  // Antiques/items that build using this item/antique
  const itemBuildsInto = useMemo(() => {
    if (target?.kind !== 'item' || !catalogFull) return [] as string[];
    const targets: string[] = [];
    for (const [antId, ad] of Object.entries(catalogFull.antiqueDetails)) {
      if (ad.recipes.some(b => b.components.includes(target.id))) {
        targets.push(antId);
      }
    }
    return targets;
  }, [target, catalogFull]);

  // Compute bidirectional synergies from in-memory catalog + catalogFull (zero extra JSON).
  const synergies = useMemo<TargetSynergies>(() => {
    if (!target) {
      return { partnerSouvenirs: [], linkedAntiques: [], linkedItems: [], routes: [] };
    }
    return getSynergiesForTarget(target, catalog, catalogFull);
  }, [target, catalog, catalogFull]);

  // 仅抽屉形态接管焦点；聚焦面板本身而非按钮，好让 Space 盖章、F 翻面照常生效。
  useEffect(() => {
    if (!isOpen || typeof window.matchMedia !== 'function' || !window.matchMedia(DRAWER_QUERY).matches) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    deskRef.current?.focus({ preventScroll: true });
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [isOpen]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [targetKey, flipped]);

  if (!target || !isOpen) {
    const en = lang === 'en';
    const missing = (currentHero?.antiques ?? []).filter(id => !state.antiques.includes(id));
    const pins = state.pins.filter(id => lookup.antiques.has(id) || lookup.souvenirs.has(id));
    const list = (ids: string[]) => ids.map(id => {
      const item = lookup.antiques.get(id) ?? lookup.souvenirs.get(id);
      if (!item) return null;
      const kind = lookup.antiques.has(id) ? 'antique' : 'souvenir';
      return (
        <button class="mv-desk-pick" type="button" key={id} onClick={() => onInspectTarget({ kind, id })}>
          <span class="mv-desk-pick-art"><FluidSprite rect={item.sprite} sheets={catalog.sheets} /></span>
          <span><strong>{pickName(lang, item)}</strong>
            <small>{'scrollCost' in item
              ? (item.scrollCost ? (en ? 'Recipe ' : '卷轴 ') + formatGold(item.scrollCost) : (en ? 'No recipe' : '免卷轴'))
              : (en ? 'Souvenir' : '纪念品')}</small>
          </span>
          <span aria-hidden="true">›</span>
        </button>
      );
    });
    return (
      <aside class="mv-desk is-empty" aria-label={t(lang, 'desk.title')}>
        <div class="mv-desk-welcome">
          <h2>{t(lang, 'desk.title')}</h2>
          <p>{en ? 'Choose an item to see its effects and recipe.' : '点开藏品看效果，翻到背面查合成。'}</p>
          {pins.length > 0 && <><h3>{en ? 'Pinned' : '我的置顶'} <small>{pins.length}</small></h3>{list(pins)}</>}
          {currentHero && <>
            <h3>{en ? 'Missing antiques' : '本英雄待收古董'} <small>{missing.length}/{currentHero.antiques.length}</small></h3>
            {missing.length ? list(missing.slice(0, 4)) : <p>{en ? 'All collected' : '古董已集齐'}</p>}
          </>}
          <div class="mv-desk-keys"><kbd>/</kbd> {en ? 'Search' : '搜索'}　<kbd>F</kbd> {en ? 'Flip' : '翻面'}　<kbd>Z</kbd> {en ? 'Undo' : '撤销'}</div>
        </div>
      </aside>
    );
  }

  const { kind, id } = target;
  const collected = kind === 'antique'
    ? state.antiques.includes(id)
    : kind === 'souvenir'
      ? state.souvenirs.includes(id)
      : false;

  const antiqueDetail: AntiqueDetail | undefined = antique ? catalogFull?.antiqueDetails[id] : undefined;
  const souvenirDetail: SouvenirDetail | undefined = souvenir ? catalogFull?.souvenirDetails[id] : undefined;

  const primaryName = antique
    ? pickName(lang, antique)
    : souvenir
      ? pickName(lang, souvenir)
      : itemDetail
        ? pickName(lang, itemDetail)
        : compFallback
          ? pickName(lang, compFallback)
          : id;

  const secondaryName = antique
    ? (lang === 'en' ? antique.name : antique.nameEn)
    : souvenir
      ? (lang === 'en' ? souvenir.name : souvenir.nameEn)
      : itemDetail
        ? (lang === 'en' ? itemDetail.name : itemDetail.nameEn)
        : compFallback
          ? (lang === 'en' ? compFallback.name : compFallback.nameEn)
          : '';

  const sprite = antique?.sprite ?? souvenir?.sprite ?? itemDetail?.sprite ?? compFallback?.sprite;

  const blocks = antiqueDetail
    ? [...new Set([
        pickText(lang, antiqueDetail.summary, antiqueDetail.summaryEn),
        ...pickList(lang, antiqueDetail.descBlocks, antiqueDetail.descBlocksEn),
      ])].filter(Boolean)
    : souvenirDetail
      ? [...new Set([
          pickText(lang, souvenirDetail.summary, souvenirDetail.summaryEn),
          ...pickList(lang, souvenirDetail.descBlocks, souvenirDetail.descBlocksEn),
        ])].filter(Boolean)
      : itemDetail
        ? pickList(lang, itemDetail.descBlocks, itemDetail.descBlocksEn).filter(Boolean)
        : [];

  const stats = pickList(
    lang,
    antiqueDetail?.stats ?? souvenirDetail?.stats ?? itemDetail?.stats,
    antiqueDetail?.statsEn ?? souvenirDetail?.statsEn ?? itemDetail?.statsEn,
  );
  const itemNotes = itemDetail
    ? (lang === 'en' ? (itemDetail.notesEn ?? []) : itemDetail.notes).filter(Boolean)
    : [];
  const antiqueNotes = antiqueDetail
    ? (lang === 'en' ? (antiqueDetail.notesEn ?? []) : antiqueDetail.notes).filter(Boolean)
    : [];
  const exclusiveHero = souvenir?.exclusiveTo ? lookup.heroes.get(souvenir.exclusiveTo) : undefined;

  const resolvePart = (partId: string): PartInfo => {
    const known = lookup.antiques.get(partId);
    if (known) {
      return {
        id: partId,
        name: pickName(lang, known),
        cost: known.totalCost,
        sprite: known.sprite,
        inspectKind: 'antique',
      };
    }
    const regularItem = catalogFull?.items[partId];
    const component = catalogFull?.components[partId];
    const chosen = regularItem ?? component;
    return {
      id: partId,
      name: chosen ? pickName(lang, chosen) : partId,
      cost: chosen?.cost,
      sprite: chosen?.sprite,
      inspectKind: regularItem || component ? 'item' : null,
    };
  };

  // Recipes for antique or regular item
  const itemRecipes: RecipeBranch[] = itemDetail?.recipes && itemDetail.recipes.length > 0
    ? itemDetail.recipes
    : compFallback?.recipe && compFallback.recipe.length > 0
      ? [{ components: compFallback.recipe, scrollCost: 0 }]
      : [];

  // Antiques that build using this antique
  const antiqueBuildsInto = antiqueDetail?.buildsInto ?? [];

  // Sub-recipes for antique components
  const subRecipes = antiqueDetail
    ? [...new Set(antiqueDetail.recipes.flatMap(branch => branch.components))].flatMap(partId => {
      const own = catalogFull?.antiqueDetails[partId]?.recipes[0];
      const parts = own?.components ?? catalogFull?.components[partId]?.recipe ?? [];
      if (parts.length === 0) return [];
      const names = parts.map(sub => resolvePart(sub).name);
      if (own && own.scrollCost > 0) names.push(`${t(lang, 'desk.scrollLabel')} ${formatGold(own.scrollCost)}`);
      return [{ id: partId, name: resolvePart(partId).name, formula: names.join(' + ') }];
    })
    : [];

  const kindLabel = kind === 'antique'
    ? t(lang, 'desk.kindAntique')
    : kind === 'souvenir'
      ? t(lang, 'desk.kindSouvenir')
      : t(lang, 'desk.kindItem');

  const missingText = t(lang, catalogFull ? 'desk.noDetail' : 'desk.loading');
  const hasDetail = Boolean(antiqueDetail || souvenirDetail || itemDetail || compFallback);

  return (
    <>
      <div class="mv-desk-scrim" role="presentation" onClick={onClose} />
      <aside
        ref={deskRef}
        class={`mv-desk mv-desk--${kind}`}
        aria-label={`${t(lang, 'desk.title')}: ${primaryName}`}
        tabIndex={-1}
        onKeyDown={event => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }}
      >
        <div class="mv-desk-head">
          <span>{kindLabel}</span>
          <button type="button" class="mv-desk-close" aria-label={t(lang, 'desk.closeAria')} onClick={onClose}>×</button>
        </div>

        <div class="mv-desk-scroll" ref={scrollRef}>
          {guideNote && <p class="tv-desk-note">{lang==='en'?'Guide · ':'出装提示 · '}{guideNote}</p>}
          <div class={flipped ? 'mv-flip is-flipped' : 'mv-flip'}>
            <div
              key={`front:${targetKey}`}
              class={flipped ? 'mv-flip-face mv-flip-front is-away' : 'mv-flip-face mv-flip-front'}
              inert={flipped}
              aria-hidden={flipped}
            >
              <div class="mv-desk-hero">
                <span class={kind !== 'item' && !collected ? 'mv-desk-art is-missing' : 'mv-desk-art'}>
                  <FluidSprite rect={sprite} sheets={catalog.sheets} />
                </span>
                <div>
                  <h2>{primaryName}</h2>
                  {secondaryName && secondaryName !== primaryName && (
                    <p class="mv-desk-en" lang={lang === 'en' ? 'zh-CN' : 'en'}>{secondaryName}</p>
                  )}
                  <p class="mv-desk-tags">
                    {antique && (
                      <span class={antique.countsForAchievement ? 'mv-badge mv-badge-brass' : 'mv-badge'}>
                        {t(lang, antique.countsForAchievement ? 'desk.achYes' : 'desk.achNo')}
                      </span>
                    )}
                    {antique?.isNew && <span class="mv-badge">{t(lang, 'desk.isNew')}</span>}
                    {souvenir?.tier && (
                      <span class={`mv-tier mv-tier--${souvenir.tier}`}>
                        {souvenir.tier === 'trap' ? t(lang, 'card.trap') : souvenir.tier}
                      </span>
                    )}
                    {souvenir && !souvenir.inPool && <span class="mv-badge">{t(lang, 'desk.notInPool')}</span>}
                    {exclusiveHero && (
                      <span class="mv-badge mv-badge-brass">
                        {t(lang, 'desk.exclusive', { hero: pickName(lang, exclusiveHero) })}
                      </span>
                    )}
                    {kind === 'item' && (
                      <span class="mv-badge mv-badge-brass">{t(lang, 'desk.kindItem')}</span>
                    )}
                  </p>
                </div>
              </div>

              <dl class="mv-facts">
                {antique && <Fact label={t(lang, 'desk.totalCost')} value={formatGold(antique.totalCost)} />}
                {antique && (
                  <Fact
                    label={t(lang, 'desk.scroll')}
                    value={antique.scrollCost > 0 ? formatGold(antique.scrollCost) : t(lang, 'desk.scrollFree')}
                    wax={antique.scrollCost > 0}
                  />
                )}
                {souvenir && souvenir.cost > 0 && <Fact label={t(lang, 'desk.price')} value={formatGold(souvenir.cost)} />}
                {(itemDetail || compFallback) && (itemDetail?.cost ?? compFallback?.cost ?? 0) > 0 && (
                  <Fact label={t(lang, 'desk.totalCost')} value={formatGold(itemDetail?.cost ?? compFallback?.cost ?? 0)} />
                )}
                {(antiqueDetail?.cooldown ?? souvenirDetail?.cooldown) !== undefined && (
                  <Fact
                    label={t(lang, 'desk.cooldown')}
                    value={formatSeconds((antiqueDetail?.cooldown ?? souvenirDetail?.cooldown)!, lang)}
                  />
                )}
                {antiqueDetail?.manacost !== undefined && (
                  <Fact label={t(lang, 'desk.mana')} value={String(antiqueDetail.manacost)} />
                )}
              </dl>

              {hasDetail ? (
                <>
                  {(blocks.length > 0 || stats.length > 0) && (
                    <section class="mv-desk-section mv-desk-effect">
                      <h3>{t(lang, blocks.length > 0 ? 'desk.effect' : 'desk.stats')}</h3>
                      {blocks.map(block => (
                        <p key={block}>
                          <RichText text={block} lang={lang} entities={entities} onInspect={onInspectTarget} />
                        </p>
                      ))}
                      {stats.length > 0 && (
                        <ul class="mv-stats">
                          {stats.map(stat => (
                            <li key={stat}>
                              <RichText text={stat} lang={lang} entities={entities} onInspect={onInspectTarget} />
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  )}
                  {kind === 'item' && itemNotes.length > 0 && (
                    <section class="mv-desk-section mv-desk-effect">
                      <h3>{t(lang, 'desk.notes')}</h3>
                      <ul class="mv-desk-notes">
                        {itemNotes.map(note => (
                          <li key={note}>
                            <RichText text={note} lang={lang} entities={entities} onInspect={onInspectTarget} />
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                  {kind === 'item' && blocks.length === 0 && stats.length === 0 && itemNotes.length === 0 && (
                    <p class="mv-desk-pending">{t(lang, 'desk.noItemNotes')}</p>
                  )}
                </>
              ) : (
                <p class="mv-desk-pending">{missingText}</p>
              )}

              <SynergyBox
                lang={lang}
                targetKind={kind}
                synergies={synergies}
                antiquesById={lookup.antiques}
                souvenirsById={lookup.souvenirs}
                heroesById={lookup.heroes}
                catalogFull={catalogFull}
                sheets={catalog.sheets}
                entities={entities}
                onInspectTarget={onInspectTarget}
                onSelectHero={onSelectHero}
                onJumpToRoute={onJumpToRoute}
              />

              {antique && (
                <HeroPills
                  lang={lang}
                  label={t(lang, 'desk.availHeroes')}
                  heroIds={antique.heroes}
                  heroById={lookup.heroes}
                  ownedHeroes={ownedHeroes}
                  sheets={catalog.sheets}
                  onSelectHero={onSelectHero}
                />
              )}
              {souvenir && (
                <>
                  <HeroPills
                    lang={lang}
                    label={t(lang, 'desk.mainHeroes')}
                    heroIds={souvenir.mainHeroes}
                    heroById={lookup.heroes}
                    ownedHeroes={ownedHeroes}
                    sheets={catalog.sheets}
                    onSelectHero={onSelectHero}
                  />
                  <HeroPills
                    lang={lang}
                    label={t(lang, 'desk.flexHeroes')}
                    heroIds={souvenir.flexHeroes}
                    heroById={lookup.heroes}
                    ownedHeroes={ownedHeroes}
                    sheets={catalog.sheets}
                    onSelectHero={onSelectHero}
                  />
                </>
              )}
              {kind === 'item' && itemHeroes.length > 0 && (
                <HeroPills
                  lang={lang}
                  label={t(lang, 'desk.coreForHeroes')}
                  heroIds={itemHeroes}
                  heroById={lookup.heroes}
                  ownedHeroes={ownedHeroes}
                  sheets={catalog.sheets}
                  onSelectHero={onSelectHero}
                />
              )}
            </div>

            <div
              key={`back:${targetKey}`}
              class={flipped ? 'mv-flip-face mv-flip-back' : 'mv-flip-face mv-flip-back is-away'}
              inert={!flipped}
              aria-hidden={!flipped}
            >
              <h2 class="mv-paper-title">{primaryName}</h2>
              {!hasDetail && <p>{missingText}</p>}

              {antique && antiqueDetail && (
                <>
                  <PaperSection title={t(lang, 'desk.recipeTitle')}>
                    {antiqueDetail.recipes.length === 0 && <p>{t(lang, 'desk.recipeNone')}</p>}
                    {antiqueDetail.recipes.map((branch, index) => (
                      <RecipeTree
                        key={index}
                        lang={lang}
                        branch={branch}
                        index={index}
                        total={antiqueDetail.recipes.length}
                        resultName={pickName(lang, antique)}
                        resultCost={antique.totalCost}
                        resolvePart={resolvePart}
                        sheets={catalog.sheets}
                        onInspect={onInspectTarget}
                      />
                    ))}
                    {subRecipes.length > 0 && (
                      <ul class="mv-subrecipes">
                        {subRecipes.map(sub => <li key={sub.id}><strong>{sub.name}</strong> = {sub.formula}</li>)}
                      </ul>
                    )}
                  </PaperSection>

                  {antiqueBuildsInto.length > 0 && (
                    <PaperSection title={t(lang, 'desk.buildsInto')}>
                      <div class="mv-builds-into">
                        {antiqueBuildsInto.map(nextId => (
                          <PartNode
                            key={nextId}
                            lang={lang}
                            part={resolvePart(nextId)}
                            sheets={catalog.sheets}
                            onInspect={onInspectTarget}
                          />
                        ))}
                      </div>
                    </PaperSection>
                  )}

                  {antiqueNotes.length > 0 && (
                    <PaperSection title={t(lang, 'desk.notes')}>
                      <ul class="mv-notes">
                        {antiqueNotes.map(note => (
                          <li key={note}>
                            <RichText text={note} lang={lang} entities={entities} onInspect={onInspectTarget} />
                          </li>
                        ))}
                      </ul>
                    </PaperSection>
                  )}
                </>
              )}

              {souvenirDetail && (
                <PaperSection title={t(lang, 'desk.affixes')}>
                  <AffixTable lang={lang} detail={souvenirDetail} entities={entities} onInspect={onInspectTarget} />
                </PaperSection>
              )}

              {kind === 'item' && (
                <>
                  <PaperSection title={t(lang, 'desk.recipeTitle')}>
                    {itemRecipes.length === 0 ? (
                      <p>{t(lang, 'desk.recipeNone')}</p>
                    ) : (
                      itemRecipes.map((branch, index) => (
                        <RecipeTree
                          key={index}
                          lang={lang}
                          branch={branch}
                          index={index}
                          total={itemRecipes.length}
                          resultName={primaryName}
                          resultCost={itemDetail?.cost ?? compFallback?.cost ?? 0}
                          resolvePart={resolvePart}
                          sheets={catalog.sheets}
                          onInspect={onInspectTarget}
                        />
                      ))
                    )}
                  </PaperSection>

                  {itemBuildsInto.length > 0 && (
                    <PaperSection title={t(lang, 'desk.buildsInto')}>
                      <div class="mv-builds-into">
                        {itemBuildsInto.map(nextId => (
                          <PartNode
                            key={nextId}
                            lang={lang}
                            part={resolvePart(nextId)}
                            sheets={catalog.sheets}
                            onInspect={onInspectTarget}
                          />
                        ))}
                      </div>
                    </PaperSection>
                  )}

                  {itemNotes.length > 0 && (
                    <PaperSection title={t(lang, 'desk.notes')}>
                      <ul class="mv-notes">
                        {itemNotes.map(note => (
                          <li key={note}>
                            <RichText text={note} lang={lang} entities={entities} onInspect={onInspectTarget} />
                          </li>
                        ))}
                      </ul>
                    </PaperSection>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        <div class={kind === 'item' ? 'mv-desk-actions mv-desk-actions--item' : 'mv-desk-actions'}>
          <button type="button" class="mv-btn mv-btn-ghost" aria-pressed={flipped} onClick={onToggleFlip}>
            {flipped
              ? t(lang, 'desk.viewFront')
              : kind === 'antique' || (kind === 'item' && itemRecipes.length > 0)
                ? t(lang, 'desk.viewRecipe')
                : kind === 'souvenir'
                  ? t(lang, 'desk.viewAffix')
                  : t(lang, 'desk.viewNotes')}
          </button>
          {kind === 'item' ? (
            <span class="mv-desk-item-note">{t(lang, 'desk.itemFooter')}</span>
          ) : (
            <button
              type="button"
              class={collected ? 'mv-btn mv-btn-ghost' : 'mv-btn mv-btn-wax'}
              onClick={() => onStamp(kind, id)}
            >
              {collected ? t(lang, 'desk.unStampBtn') : t(lang, 'desk.stampBtn')}
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
