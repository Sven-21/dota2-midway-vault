import type { BuildSlot, RecipeBranch } from '../types/schema';
import type { VM, Stage, ItemNote } from './model';
import { Icon, Pic, Difficulty, Seg, Empty, digits } from './ui';

function Add({ v, entry, label }: { v: VM; entry: ItemNote; label: string }) {
  const { m, l } = v;
  return (
    <button
      class="tv-add"
      data-add={entry.id}
      aria-label={l('记下', 'Record ') + label}
      onClick={() => m.record(entry)}
    >
      <Icon id="plus" size={16} />
    </button>
  );
}
export function Journal({ v }: { v: VM }) {
  const { m, l, name } = v;
  return (
    <section class="tv-flow">
      <div class="tv-line">
        <b>
          {name(v.hero)} · {v.bandName(m.view.band)}
        </b>
        <span>
          {m.notes.length} {l('项', 'entries')}
        </span>
      </div>
      <p class="tv-muted">
        {l(
          '手动记录，按点击先后排列。允许重复，刷新会清空。只保留本页的手记，不计入实战统计。',
          'Manually added in tap order. Duplicates allowed. Cleared on reload. Never added to stats.'
        )}
      </p>
      {m.notes.length ? (
        <>
          <ol class="tv-box tv-notes">
            {m.notes.map((e, i) => {
              const r = v.routes.find((r) => r.id === e.route);
              const obj = e.type === 'gear' ? v.gear(e.id) : v.souvenirs.get(e.id);
              const aug = e.type === 'augment' ? r?.augmentPriority[e.index ?? 0] : undefined;
              return (
                <li>
                  <button onClick={() => v.see(e.id)}>
                    <span class="tv-no">{String(i + 1).padStart(2, '0')}</span>
                    <Pic v={v} obj={obj} />
                    <span>
                      <b>{name(aug ?? obj)}</b>
                      <small>
                        {e.type === 'gear'
                          ? v.stageName(e.stage)
                          : e.type === 'augment'
                            ? l('强化', 'Augment')
                            : l('纪念品', 'Relic')}{' '}
                        · {name(r)}
                      </small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div class="tv-pair">
            <button class="tv-soft" onClick={m.undo}>
              <Icon id="undo" />
              {l('撤销最后一项', 'Undo last')}
            </button>
            <button class="tv-soft" onClick={() => m.open('clear')}>
              {l('开始新一局', 'New run')}
            </button>
          </div>
        </>
      ) : (
        <Empty
          text={l('点物品右侧的加号，记下实际拿到的顺序。', 'Use + beside an item to record what you took.')}
        />
      )}
      <button
        class="tv-primary"
        onClick={() => {
          if (m.view.mode === 'journal') m.change({ mode: 'guide' });
          m.open(null);
        }}
      >
        {l('继续出装', 'Continue')}
      </button>
    </section>
  );
}
function RecipeList({ v, slots }: { v: VM; slots: BuildSlot[] }) {
  const { full, route, name, l } = v;
  if (!full || !route) return null;
  const slotIds = new Set(slots.map((s) => s.id));
  const result: { id: string; recipe: RecipeBranch }[] = [];
  const all = [...route.stages.early, ...route.stages.antiques, ...route.stages.late];
  for (const id of new Set(all.map((x) => x.id))) {
    const branches = full.antiqueDetails[id]?.recipes ?? full.items[id]?.recipes ?? [];
    for (const recipe of branches) {
      if (recipe.components.length && (slotIds.has(id) || recipe.components.some((k) => slotIds.has(k))))
        result.push({ id, recipe });
    }
  }
  if (!result.length) return null;
  result.sort(
    (a, b) =>
      Number(b.recipe.components.some((id) => slotIds.has(id))) -
      Number(a.recipe.components.some((id) => slotIds.has(id)))
  );
  return (
    <section class="tv-box tv-inset">
      <h3>{l('合成路线', 'Recipe paths')}</h3>
      {result.map(({ id, recipe }) => (
        <button class="tv-line tv-recipe" data-recipe={id} onClick={() => v.see(id)}>
          <Pic v={v} obj={v.gear(id)} />
          <span class="tv-expand">
            <b>{name(v.gear(id))}</b>
            <small>
              {[
                ...recipe.components.map((id) => name(v.gear(id))),
                ...(recipe.scrollCost ? [l('卷轴 ', 'Scroll ') + digits(recipe.scrollCost)] : []),
              ].join(' ＋ ')}
            </small>
          </span>
          <Icon id="arrow" size={15} />
        </button>
      ))}
    </section>
  );
}

export function Build({ v }: { v: VM }) {
  const { m, l, name, route, gear } = v;
  const { band, stage } = m.view;
  if (!route)
    return (
      <Empty text={l('正在读取攻略与配方…', 'Reading guides and recipes…')}>
        <button class="tv-link" onClick={() => v.tool('retry')}>
          {l('重试', 'Retry')}
        </button>
      </Empty>
    );
  const slots = route.stages[stage];
  const record = { stage, route: route.id };
  const featured = route.keySouvenirs.map((id) => v.souvenirs.get(id)).filter((o) => !!o);
  return (
    <div class="tv-flow tv-build">
      <Difficulty v={v} />
      <section class="tv-route-top">
        <div>
          <button class="tv-evi-label" onClick={() => m.open('guide')}>
            {v.hint(band)} · {l('实战顺序未收录', 'No observed order')} <Icon id="info" size={14} />
          </button>
          <h1>{name(route)}</h1>
        </div>
        <button class="tv-link tv-neutral" data-action="routes" onClick={() => m.open('routes')}>
          {l('切换流派', 'Switch')}
          <Icon id="arrow" size={15} />
        </button>
      </section>
      {band !== 'all' && !v.direct(band) && (
        <p class="tv-muted tv-qualifier">
          {band === 'high' ? (
            <>
              {l('当前流派是通用路线。', 'This is a general guide. ')}
              {v.routes
                .filter((r) => v.direct('high', r))
                .slice(0, 1)
                .map((r) => (
                  <button
                    class="tv-link"
                    data-action="recommended"
                    onClick={() => m.go({ stage: 'early' }, v.hero.id, r.id)}
                  >
                    {l('切到 N5+ 主推', 'Use N5+ pick')}
                    <Icon id="arrow" size={14} />
                  </button>
                ))}
            </>
          ) : (
            <>
              {v.bandName(band)}{' '}
              {l(
                '未收录专项依据，以下沿用通用路线。',
                'lacks tier-specific evidence. Showing the general route.'
              )}
            </>
          )}
        </p>
      )}
      <section>
        <Seg<Stage>
          items={(['early', 'antiques', 'late'] as Stage[]).map((s) => [s, v.stageName(s)])}
          value={stage}
          on={(s) => m.change({ stage: s })}
          label={l('出装阶段', 'Guide stage')}
          kind="tv-lines"
        />
        <div class="tv-box tv-items">
          {slots.map((s, i) => {
            const obj = gear(s.id);
            const cost = obj && ('totalCost' in obj ? obj.totalCost : obj.cost);
            const note = l(s.note ?? '', s.noteEn);
            return (
              <div key={stage + i} class="tv-slot">
                <button class="tv-item" data-gear={s.id} onClick={() => v.see(s.id, s)}>
                  <Pic v={v} obj={obj} size="gear" />
                  <span class="tv-expand">
                    <span class="tv-item-top">
                      <b>{name(obj)}</b>
                      {cost != null && <data value={cost}>{digits(cost)}</data>}
                    </span>
                    {note && <small>{note}</small>}
                  </span>
                </button>
                <Add v={v} entry={{ ...record, type: 'gear', id: s.id }} label={name(obj)} />
              </div>
            );
          })}
        </div>
        {m.notes.length ? (
          <div class="tv-notebar">
            <button data-action="journal" onClick={() => m.open('note')}>
              <Icon id="pen" />
              <span aria-live="polite">
                {l('本局手记', 'Notes')} · {m.notes.length}
              </span>
              <Icon id="arrow" size={14} />
            </button>
            <button onClick={m.undo}>
              <Icon id="undo" size={16} />
              {l('撤销', 'Undo')}
            </button>
          </div>
        ) : (
          <button class="tv-guide-help" onClick={() => m.open('guide')}>
            {l('编辑顺序 · 点装备看配方，点 ＋ 记入本局', 'Guide order · Tap for recipes, + to log your run')}
          </button>
        )}
      </section>
      {!window.__MIDWAY_INLINE_BUNDLE__ && (
        <a
          class="tv-link tv-radar-guide"
          data-action="radar"
          href={'./radar/index.html#hero=' + encodeURIComponent(v.hero.id) + '&band=' + band}
          target="_blank"
          rel="noopener noreferrer"
        >
          {l('查这位英雄的外部攻略', 'Look up guides in Chinese')}
          <Icon id="arrow" size={15} />
        </a>
      )}
      {!window.__MIDWAY_INLINE_BUNDLE__ && (
        <a class="tv-link tv-radar-guide" data-action="r6-preview" href="./r6/index.html"
          target="_blank" rel="noopener noreferrer">
          {l('逐局复盘 · R6 试玩', 'Match review · R6 preview (Chinese)')}
          <Icon id="arrow" size={15} />
        </a>
      )}
      <RecipeList v={v} slots={slots} />
      <section class="tv-box tv-inset">
        <div class="tv-line">
          <h3>{l('核心纪念品', 'Core relics')}</h3>
          <button class="tv-link" onClick={() => m.go({ tab: 'now' })}>
            {l('本局三选一', 'Choose now')}
            <Icon id="arrow" size={14} />
          </button>
        </div>
        <div class="tv-rel-grid">
          {featured.map((o) => (
            <button onClick={() => v.see(o.id)}>
              <Pic v={v} obj={o} />
              <span>{name(o)}</span>
            </button>
          ))}
        </div>
        {route.bestCombos.length > 0 && (
          <p class="tv-muted">{l(route.bestCombos[0].note ?? '', route.bestCombos[0].noteEn)}</p>
        )}
      </section>
      <section class="tv-box tv-inset">
        <h3>{l('强化建议', 'Augment guide')}</h3>
        {route.augmentPriority.map((a, i) => (
          <div class="tv-slot">
            <button class="tv-item" onClick={() => v.see(a.souvenirId)} data-augment={a.souvenirId}>
              <Pic v={v} obj={v.souvenirs.get(a.souvenirId)} />
              <span class="tv-expand">
                <b>{name(a)}</b>
                <small>{l(a.desc, a.descEn)}</small>
              </span>
            </button>
            <Add v={v} entry={{ ...record, type: 'augment', id: a.souvenirId, index: i }} label={name(a)} />
          </div>
        ))}
      </section>
      <section class="tv-box tv-inset tv-flow">
        <h3>{l('流派思路', 'Playstyle')}</h3>
        <p>{l(route.tagline, route.taglineEn)}</p>
        <div class="tv-pair">
          <button
            class="tv-soft"
            data-action="track"
            aria-pressed={route.id === v.tracked}
            onClick={() => v.onTrack(route.id === v.tracked ? null : route.id)}
          >
            <Icon id="pin" size={16} />
            {route.id === v.tracked ? l('已追踪', 'Tracked') : l('追踪流派', 'Track')}
          </button>
          <button class="tv-soft" onClick={() => m.open('share')}>
            <Icon id="share" size={16} />
            {l('分享攻略', 'Share')}
          </button>
        </div>
        <button class="tv-link" onClick={() => m.go({ tab: 'collection' })}>
          <Icon id="diamond" />
          {l('去收藏，查看英雄与完整攻略', 'Vault · hero & full guide')}
          <Icon id="arrow" size={14} />
        </button>
      </section>
    </div>
  );
}
