import type { JSX } from 'preact';
import { getSpriteStyle } from '../core/catalog';
import { pickName, t } from '../core/i18n';
import { RichText, type EntityLookup } from '../core/richText';
import type { CatalogLite, EvidenceSource, InspectTarget, Lang, SpriteRect } from '../types/schema';

export interface CardTileProps {
  kind: 'antique' | 'souvenir';
  id: string;
  name: string;
  nameEn?: string;
  lang?: Lang;
  sprite: SpriteRect;
  sheets: CatalogLite['sheets'];
  collected: boolean;
  evidenceSource?: EvidenceSource;
  pinned?: boolean;
  sampleLow?: boolean;
  tier?: 'T0' | 'T1' | 'T2' | 'T3' | 'trap';
  totalCost?: number;
  scrollCost?: number;
  heroCount?: number;
  justStamped?: boolean;
  summary?: string;
  synergyCount?: number;
  entities?: EntityLookup | null;
  onInspect: (kind: 'antique' | 'souvenir', id: string) => void;
  onInspectEntity?: (target: InspectTarget) => void;
  onStamp: (kind: 'antique' | 'souvenir', id: string) => void;
  onTogglePin?: (id: string) => void;
}

const SOURCE_LABEL_ZH: Record<string, string> = {
  manual: '手动盖章',
  recognizer: '识图入藏',
  openDota: '战绩入藏',
  import: '导入存档',
};

const SOURCE_LABEL_EN: Record<string, string> = {
  manual: 'Manual',
  recognizer: 'Scan',
  openDota: 'OpenDota',
  import: 'Import',
};

export function formatGold(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

/** 尺寸由 CSS 决定的雪碧图；URL、越界与缺图回退沿用 getSpriteStyle。 */
export function FluidSprite({ rect, sheets }: {
  rect: SpriteRect | undefined;
  sheets: CatalogLite['sheets'];
}): JSX.Element {
  if (!rect) return <span class="mv-sprite-fluid mv-sprite-missing" aria-hidden="true" />;
  const { width: _width, height: _height, display: _display, ...style } = getSpriteStyle(rect, sheets, 64);
  style.aspectRatio = rect.w > 0 && rect.h > 0 ? `${rect.w} / ${rect.h}` : '1 / 1';
  const sheet = sheets[rect.sheet];
  if (sheet && style.backgroundSize) {
    const spanX = sheet.width - rect.w;
    const spanY = sheet.height - rect.h;
    style.backgroundSize = `${(sheet.width / rect.w) * 100}% ${(sheet.height / rect.h) * 100}%, cover`;
    style.backgroundPosition =
      `${spanX > 0 ? (rect.x / spanX) * 100 : 0}% ${spanY > 0 ? (rect.y / spanY) * 100 : 0}%, center`;
  }
  return <span class="mv-sprite-fluid" style={style} aria-hidden="true" />;
}

export function CardTile({
  kind,
  id,
  name,
  nameEn,
  lang = 'zh',
  sprite,
  sheets,
  collected,
  evidenceSource,
  pinned = false,
  sampleLow = false,
  tier,
  totalCost,
  scrollCost,
  heroCount,
  justStamped = false,
  summary,
  synergyCount,
  entities,
  onInspect,
  onInspectEntity,
  onStamp,
  onTogglePin,
}: CardTileProps): JSX.Element {
  const isEn = lang === 'en';
  const displayName = pickName(lang, { name, nameEn });
  const classes = ['mv-card', `mv-card--${kind}`, collected ? 'is-collected' : 'is-missing'];
  if (pinned) classes.push('is-pinned');
  if (justStamped) classes.push('is-just-stamped');
  const sourceLabels = isEn ? SOURCE_LABEL_EN : SOURCE_LABEL_ZH;
  const sourceLabel = collected && evidenceSource ? sourceLabels[evidenceSource] ?? evidenceSource : null;
  const trimmedSummary = summary?.trim();
  const hasSynergy = synergyCount !== undefined && synergyCount > 0;

  return (
    <article class={classes.join(' ')} data-card-id={id}>
      <div
        role="button"
        tabIndex={0}
        class="mv-card-face"
        onClick={() => onInspect(kind, id)}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onInspect(kind, id);
          }
        }}
      >
        <span class="mv-card-art">
          <FluidSprite rect={sprite} sheets={sheets} />
        </span>
        <span class="mv-card-text">
          <span class="mv-card-name">{displayName}</span>
          {totalCost !== undefined && totalCost > 0 && (
            <span class="mv-card-cost">{isEn ? `Cost ${formatGold(totalCost)}` : `总价 ${formatGold(totalCost)}`}</span>
          )}
          {heroCount !== undefined && heroCount > 0 && (
            <span class="mv-card-rarity">
              {isEn
                ? (heroCount === 1 ? '1 hero only' : `${heroCount} heroes`)
                : (heroCount === 1 ? '仅 1 位英雄可出' : `${heroCount} 位英雄可出`)}
            </span>
          )}
        </span>
        {trimmedSummary && (
          <span class="mv-card-summary">
            <RichText
              text={trimmedSummary}
              lang={lang}
              entities={entities}
              onInspect={onInspectEntity}
            />
          </span>
        )}
        <span class="mv-card-tags">
          {tier && (
            <span class={`mv-tier mv-tier--${tier}`} title={isEn ? 'Community tier' : '社区梯度'}>
              {tier === 'trap' ? (isEn ? 'Trap' : '陷阱') : tier}
            </span>
          )}
          {hasSynergy && (
            <span
              class="mv-card-synergy-badge"
              title={t(lang, 'card.synergyTitle', { count: synergyCount })}
            >
              {t(lang, 'card.synergyCount', { count: synergyCount })}
            </span>
          )}
          {scrollCost !== undefined && (scrollCost > 0
            ? <span class="mv-scroll-tag">{isEn ? `Scroll ${formatGold(scrollCost)}` : `卷轴 ${formatGold(scrollCost)}`}</span>
            : <span class="mv-tag">{isEn ? 'No Scroll' : '免卷轴'}</span>)}
          {sampleLow && (
            <span class="mv-tag mv-tag--low" title={isEn ? 'Fewer than 30 high-rank games' : '高分段对局不足 30，仅供参考'}>
              {isEn ? 'Low Sample' : '样本少'}
            </span>
          )}
          {sourceLabel && evidenceSource !== 'manual' && <span class="mv-tag mv-tag--source">{sourceLabel}</span>}
        </span>
      </div>

      {onTogglePin && (
        <button
          type="button"
          class="mv-card-pin"
          aria-pressed={pinned}
          aria-label={isEn ? `${pinned ? 'Unpin' : 'Pin'} ${displayName}` : `${pinned ? '取消置顶' : '置顶'} ${displayName}`}
          title={isEn ? (pinned ? 'Unpin' : 'Pin') : (pinned ? '取消置顶' : '置顶')}
          onClick={() => onTogglePin(id)}
        >
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M5 1.5h6l-.8 4.6 2.3 2.4v1H8.7V14L8 15.2 7.3 14V9.5H3.5v-1l2.3-2.4z" fill="currentColor" />
          </svg>
        </button>
      )}

      <button
        type="button"
        class="mv-card-seal"
        aria-pressed={collected}
        aria-label={isEn
          ? (collected ? `${displayName} collected, click to remove` : `Stamp ${displayName}`)
          : (collected ? `${displayName} 已入藏，点按取消` : `盖章入藏 ${displayName}`)}
        title={isEn
          ? (collected ? `${sourceLabel ?? 'Collected'}, click to remove` : 'Stamp collected')
          : (collected ? `${sourceLabel ?? '已入藏'}，点按取消` : '盖章入藏')}
        onClick={() => onStamp(kind, id)}
      >
        <span class="mv-seal" aria-hidden="true">{isEn ? (collected ? '✓' : '+') : (collected ? '藏' : '盖')}</span>
      </button>
    </article>
  );
}
