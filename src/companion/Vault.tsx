import type { SouvenirLite } from '../types/schema';
import type { VM } from './model';
import { Icon, Pic, SearchBox, Empty, Seg } from './ui';

function evidence(v: VM, s: SouvenirLite) {
  const { l, route, hero, detail, heroes, name } = v;
  const hint = detail?.souvenirHints?.[s.id];
  const hinted = v.routes.find((r) => r.id === hint?.recommendedRouteId);
  const core = !!route?.keySouvenirs.includes(s.id);
  const keyed = v.routes.find((r) => r.keySouvenirs.includes(s.id));
  const conflict = s.exclusiveTo && s.exclusiveTo !== hero.id;
  const main = hero.mainSouvenirs.includes(s.id);
  const flex = hero.flexSouvenirs.includes(s.id);
  const match = core || !!(hint && hinted && hinted.id === route?.id);
  const priority = !s.inPool ? 8 : conflict ? 7 : match ? 0 : keyed || hinted ? 1 : main ? 2 : flex ? 3 : 5;
  const label =
    priority === 8
      ? l('池外条目', 'Outside pool')
      : conflict
        ? name(heroes.get(s.exclusiveTo!)) + l('专属', ' only')
        : core
          ? l('本流派核心', 'Core relic')
          : match
            ? l('本流派提示', 'Guide note')
            : keyed || hinted
              ? l('其他流派', 'Other build')
              : main
                ? l('英雄主池', 'Main pool')
                : flex
                  ? l('英雄副池', 'Flex pool')
                  : l('适配未知', 'Fit unknown');
  const pairs = (route?.bestCombos ?? []).filter((c) => c.pair.includes(s.id));
  const synergy = pairs.find((c) => c.pair.every((id) => v.m.basket.includes(id))) ?? pairs[0];
  const partner = synergy?.pair.find((id) => id !== s.id);
  return { label, core, hint, hinted, keyed, priority, match, conflict, synergy, partner };
}
function decisionSummary(v: VM, items: SouvenirLite[]) {
  const { l, name } = v;
  if (!items.length)
    return l(
      '从下方添加两到三件，比较触发条件和流派搭配。',
      'Add two or three relics below to compare effects and build fit.'
    );
  if (items.length < 2) return l('再选一件就能比较，最多三件。', 'Pick at least two to compare, up to three.');
  const matches = items.filter((s) => evidence(v, s).priority === 0);
  if (matches.length === 1)
    return l(
      '只有「' + name(matches[0]) + '」有当前流派的直接依据。',
      'Only ' + name(matches[0]) + ' has direct support in this guide.'
    );
  if (matches.length > 1)
    return l(
      '有多件符合当前流派。按触发条件和已有搭配挑选，暂无优劣数据。',
      'Several fit this build. Check triggers and synergies. No measured winner.'
    );
  return l(
    '这些候选缺少当前流派的直接依据。先看机制，也可以切换流派。',
    'No direct support for this build. Check effects or switch builds.'
  );
}
export function Decision({ v, simple = false }: { v: VM; simple?: boolean }) {
  const { m, name, l, route, full } = v;
  const items = m.basket.map((k) => v.souvenirs.get(k)!).filter(Boolean);
  return (
    <section class="tv-flow">
      <div class="tv-line">
        <h3>
          {simple ? name(v.hero) : l('本局候选', 'Current options')} · {items.length}/3
        </h3>
        <button
          class="tv-link tv-neutral"
          disabled={!items.length}
          onClick={() => {
            m.basketSet([]);
            m.open(null);
          }}
        >
          {l('清空候选', 'Reset')}
        </button>
      </div>
      <div class="tv-three">
        {[0, 1, 2].map((i) => {
          const obj = items[i];
          return obj ? (
            <button
              class="tv-chosen"
              data-remove={obj.id}
              onClick={() => m.toggle(obj.id)}
              aria-label={l('移除', 'Remove ') + name(obj)}
            >
              <Pic v={v} obj={obj} />
              <b>{name(obj)}</b>
              <Icon id="close" size={14} />
            </button>
          ) : (
            <button
              class="tv-chosen is-blank"
              aria-label={l('搜索候选', 'Search options') + (i + 1)}
              onClick={() => {
                if (simple) m.open(null);
                if (m.view.tab !== 'now') m.go({ tab: 'now', vaultQuery: '', vaultScope: 'all' });
                requestAnimationFrame(() =>
                  document.querySelector<HTMLInputElement>('.tv-main .tv-search input')?.focus()
                );
              }}
            >
              <Icon id="plus" size={22} />
              <small>{l('添加', 'Add')}</small>
            </button>
          );
        })}
      </div>
      <p class="tv-muted" role="status">
        {decisionSummary(v, items)}
      </p>
      {items.length >= 2 &&
        items.map((s) => {
          const ev = evidence(v, s),
            d = full?.souvenirDetails[s.id];
          const alt = ev.keyed ?? ev.hinted;
          const text = d && (v.en && d.descBlocksEn?.length ? d.descBlocksEn : d.descBlocks);
          return (
            <div class="tv-box tv-inset tv-decision" key={s.id}>
              <button class="tv-line tv-full" onClick={() => v.see(s.id)}>
                <Pic v={v} obj={s} />
                <b class="tv-expand">{name(s)}</b>
                <small class="tv-gold">{ev.label}</small>
                <Icon id="arrow" size={14} />
              </button>
              <p>{text?.length ? text.join(' ') : l('触发机制未收录', 'Trigger unknown')}</p>
              {d?.cooldown != null && (
                <p>
                  {l('冷却', 'Cooldown')} · {String(d.cooldown)}
                </p>
              )}
              {ev.hint && (
                <p>
                  <b>{name(ev.hinted)} · </b>
                  {l(ev.hint.summary, ev.hint.summaryEn)}
                </p>
              )}
              {ev.match && ev.hint && ev.hinted?.id === route?.id && (
                <p>
                  {l('关联出装', 'Related gear')} ·{' '}
                  {[...ev.hint.priorityAntiques, ...ev.hint.priorityItems]
                    .map((k) => name(v.gear(k)))
                    .join(' / ')}
                </p>
              )}
              <p class="tv-muted">
                {ev.partner ? (
                  <>
                    {l('与', 'With ')}
                    {name(v.souvenirs.get(ev.partner))}
                    {l('搭配', '')} ·{' '}
                    {l(ev.synergy?.note ?? l('攻略收录组合', 'Guide pairing'), ev.synergy?.noteEn)}
                  </>
                ) : (
                  l('当前流派未收录协同。', 'No listed synergy for this build.')
                )}
              </p>
              <p class="tv-muted">
                {ev.conflict
                  ? l('英雄专属限制，需换英雄。', 'Restricted to another hero.')
                  : l(
                      '冲突未知。候选间的搭配需要同时持有才适用。',
                      'Conflicts unknown. A pairing requires owning both.'
                    )}
              </p>
              <div class="tv-pair">
                {!ev.match && alt ? (
                  <button
                    class="tv-soft"
                    onClick={() => m.go({ tab: 'build', mode: 'guide', stage: 'early' }, v.hero.id, alt.id)}
                  >
                    {l('看关联流派', 'Other guide')}
                  </button>
                ) : (
                  <button class="tv-soft" onClick={() => v.see(s.id)}>
                    {l('图鉴详情', 'Details')}
                  </button>
                )}
                {route && (
                  <button
                    class="tv-soft"
                    data-choose={s.id}
                    onClick={() => {
                      m.record({ id: s.id, route: route.id, type: 'souvenir', stage: m.view.stage });
                      m.open('note');
                    }}
                  >
                    {l('记入本局', 'Log choice')}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      {items.length >= 2 && (
        <small>
          {l(
            '依据藏馆图鉴与编辑攻略。主副池说明关联范围，不代表选择率。',
            'Catalog + guide notes. Pool links do not measure popularity.'
          )}
        </small>
      )}
    </section>
  );
}

export function Vault({ v, quick }: { v: VM; quick: boolean }) {
  const { m, cat, l, full, name, route } = v;
  const { vaultQuery: q, vaultScope: scope } = m.view;
  const matches = v.match(q, 'souvenir');
  const filtered = cat.souvenirs.filter((s) => {
    if (matches && !matches.has(s.id)) return false;
    if (quick) return s.inPool;
    if (scope === 'core') return route?.keySouvenirs.includes(s.id);
    if (scope === 'pool') return s.inPool;
    if (scope === 'missing') return s.inPool && !v.state.souvenirs.includes(s.id);
    if (scope === 'pinned') return v.state.pins.includes(s.id);
    return true;
  });
  if (quick) filtered.sort((a, b) => evidence(v, a).priority - evidence(v, b).priority);
  const n = m.basket.length;
  return (
    <div class="tv-flow">
      <button class="tv-line tv-subhead" onClick={() => m.open('routes')}>
        <span>{name(route)}</span>
        <span class="tv-muted">{v.bandName(m.view.band)}</span>
      </button>
      {quick && <Decision v={v} />}
      <div class="tv-flow tv-lookup">
        {!quick && (
          <Seg
            items={
              [
                ['all', l('全部', 'All')],
                ['core', l('核心', 'Core')],
                ['pool', l('池内', 'Pool')],
                ['missing', l('未藏', 'Missing')],
                ['pinned', l('置顶', 'Pins')],
              ] as const
            }
            value={scope}
            label={l('纪念品范围', 'Relic filter')}
            on={(x) => m.change({ vaultScope: x })}
          />
        )}
        <SearchBox
          value={q}
          set={(vaultQuery) => m.change({ vaultQuery })}
          label={l('搜纪念品、别名、效果', 'Name, alias or effect')}
        />
        <div class="tv-line">
          <small>
            {quick ? l('候选池', 'In pool') : l('纪念品图鉴', 'Relics')} · {filtered.length}
            {!quick && scope === 'all' && !q && l(' 件，含 2 件池外', ' incl. 2 outside pool')}
          </small>
          {!quick && n > 0 && (
            <button
              class="tv-link"
              onClick={() => (n >= 2 ? m.open('compare') : m.go({ tab: 'now', vaultQuery: '' }))}
            >
              {l('比较', 'Compare')} {n}/3
              <Icon id="arrow" size={14} />
            </button>
          )}
          {quick && n === 3 && <small>{l('移除一件后可换选', 'Remove to swap')}</small>}
        </div>
      </div>
      {!filtered.length && (
        <Empty text={l('没有符合条件的纪念品', 'No relics match')}>
          <button class="tv-link" onClick={() => m.change({ vaultQuery: '', vaultScope: 'all' })}>
            {l('清除筛选', 'Clear filters')}
          </button>
        </Empty>
      )}
      <div class="tv-box tv-catalog">
        {filtered.map((s) => {
          const d = full?.souvenirDetails[s.id];
          const selected = m.basket.includes(s.id);
          const saved = v.state.souvenirs.includes(s.id);
          const pinned = v.state.pins.includes(s.id);
          const hint = evidence(v, s);
          return (
            <article key={s.id} class="tv-entry" data-relic={s.id}>
              <div class="tv-line">
                <button class="tv-relic" onClick={() => v.see(s.id)}>
                  <Pic v={v} obj={s} />
                  <span class="tv-expand">
                    <b>{name(s)}</b>
                    <small class={hint.match ? 'tv-gold' : ''}>
                      {hint.label}
                      {saved && l(' · 已藏', ' · Saved')}
                    </small>
                  </span>
                </button>
                {s.inPool && (
                  <button
                    class="tv-add"
                    data-basket={s.id}
                    disabled={!selected && n === 3}
                    aria-label={(selected ? l('移除', 'Remove ') : l('加入对比', 'Compare ')) + name(s)}
                    aria-pressed={selected}
                    onClick={() => {
                      m.toggle(s.id);
                      if (quick) {
                        m.change({ vaultQuery: '' });
                        scrollTo(0, 0);
                      }
                    }}
                  >
                    <Icon id={selected ? 'check' : 'plus'} />
                  </button>
                )}
              </div>
              <button class="tv-desc" onClick={() => v.see(s.id)}>
                {d ? l(d.summary, d.summaryEn) : l('详情加载中…', 'Loading…')}
              </button>
              {!quick && (
                <div class="tv-relic-tools">
                  <button class="tv-link" aria-pressed={pinned} onClick={() => v.onPin(s.id)}>
                    <Icon id="pin" size={15} />
                    {pinned ? l('取消置顶', 'Unpin') : l('置顶', 'Pin')}
                  </button>
                  {s.inPool && (
                    <button
                      class="tv-link"
                      aria-pressed={saved}
                      data-stamp={s.id}
                      onClick={() => v.onStamp('souvenir', s.id)}
                    >
                      <Icon id="diamond" size={15} />
                      {saved ? l('取消入藏', 'Remove') : l('入藏', 'Save')}
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
