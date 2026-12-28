import { useState } from 'preact/hooks';
import type { Band, VM, Window as Period } from './model';
import { Icon, Pic, SearchBox, Empty, Seg, Difficulty, digits, rate } from './ui';
import { validatedSnapshot, counts, ranks, interval, limit } from './stats';

function Periods({ v }: { v: VM }) {
  const { m, l } = v;
  return (
    <Seg<Period>
      items={[
        ['sample', l('历史快照', 'Snapshot')],
        ['recent', l('近7日', '7 days')],
        ['ever', l('全期', 'All time')],
        ['patch', l('按补丁', 'Patch')],
      ]}
      value={m.view.period}
      on={(period) => m.change({ period })}
      label={l('样本期间', 'Window')}
      kind="tv-period"
    />
  );
}
function Pool({ v }: { v: VM }) {
  const { m, l } = v;
  return (
    <Seg
      items={
        [
          ['all', l('全段位', 'All ranks')],
          ['highRank', l('高分段', 'High rank')],
        ] as const
      }
      label={l('玩家段位', 'Player rank')}
      value={m.view.pool}
      on={(pool) => m.change({ pool })}
      kind="tv-pool"
    />
  );
}
const utc = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 19).replace('T', ' ');
// Beijing time is fixed at UTC+8 for the match window in this archive.
const beijing = (seconds: number) => utc(seconds + 8 * 3600);
function missing(v: VM, band: Band) {
  const reasons: string[] = [];
  if (band !== 'all') reasons.push(v.bandName(band));
  const period = v.m.view.period;
  if (period !== 'sample')
    reasons.push(
      period === 'recent'
        ? v.l('最近 7 日', 'Last 7 days')
        : period === 'ever'
          ? v.l('全期', 'All time')
          : v.l('逐局补丁', 'Match patch')
    );
  return reasons.join(' · ');
}
function Domain({
  v,
  rank = false,
  show = false,
  toggle,
}: {
  v: VM;
  rank?: boolean;
  show?: boolean;
  toggle?: () => void;
}) {
  const { m, l } = v;
  if (!validatedSnapshot(v.cat.meta.matchSnapshot))
    return <Empty text={l('历史样本未加载，稍后重试', 'Historical sample unavailable')} />;
  return (
    <Empty
      text={
        missing(v, rank ? m.view.rBand : m.view.band) + l(' · 尚无可核实的分层数据', ' · No verified breakdown')
      }
    >
      <p>
        {l(
          '目前仅有短期历史汇总，无法按难度或补丁拆分。',
          'Only a short historical snapshot is available without tier or patch splits.'
        )}
      </p>
      <button
        class="tv-soft"
        onClick={() => (rank ? m.change({ rBand: 'all', period: 'sample' }) : toggle?.())}
      >
        {show ? l('收起未分层快照', 'Hide snapshot') : l('查看未分层快照', 'Show snapshot')}
      </button>
    </Empty>
  );
}
function Stamp({ v }: { v: VM }) {
  const { m, l } = v;
  const data = validatedSnapshot(v.cat.meta.matchSnapshot);
  if (!data) return null;
  const high = m.view.pool === 'highRank';
  const begin = beijing(data.start).slice(0, 10);
  const end = beijing(data.end).slice(0, 10);
  const range = begin.slice(0, 8) === end.slice(0, 8) ? begin + '–' + end.slice(8) : begin + ' – ' + end;
  return (
    <section class="cr-stamp" data-age="archive">
      <div>
        <b>{l('历史快照 · 已过期', 'Historical snapshot · stale')}</b>
        <button class="tv-link" onClick={() => m.open('source')}>
          {l('统计口径', 'Source')} <Icon id="info" size={15} />
        </button>
      </div>
      <p>
        {range} · {high ? l('高分段', 'High rank') : l('全段位', 'All ranks')} ·{' '}
        {digits(high ? data.highRankRuns : data.runs)} {l('队局', 'runs')}
      </p>
      <small>
        {l('天辉判胜标志，通关未知', 'Radiant flag only, clears unknown')}
        {!high && l(' · 判胜次数未收录', ' · No exact counts')}
      </small>
    </section>
  );
}
export function Source({ v }: { v: VM }) {
  const { l } = v;
  const stats = validatedSnapshot(v.cat.meta.matchSnapshot);
  if (!stats) return <Empty text={l('未找到可核实的样本版本', 'Snapshot unavailable')} />;
  return (
    <div class="tv-source tv-flow">
      <div class="tv-callout">
        <b>{l('历史样本，覆盖范围未核实', 'Historical sample · coverage unknown')}</b>
        <p>ImBIOS · OpenDota public_matches</p>
        <p>
          {l('北京时间', 'UTC+8')} {beijing(stats.start)} — {beijing(stats.end)}
        </p>
        <p>
          {utc(stats.start)} – {utc(stats.end)} UTC
        </p>
        <p>
          {l('生成于', 'Generated')} {beijing(Date.parse(stats.generated) / 1000)} UTC+8 ·{' '}
          {stats.revision.slice(0, 8)}
        </p>
      </div>
      <section>
        <h3>{l('样本范围', 'Coverage')}</h3>
        <p>
          {l(
            '上游在最近约 500 万个对局编号跨度内，筛选活动模式 19、房型 12、至少 180 秒且天辉有四个有效英雄位的记录。实际覆盖率未知，窗口不足两天。',
            'The upstream query spans roughly 5 million match IDs. It filters mode 19, lobby 12, 180+ seconds and four nonzero Radiant hero slots. Coverage unknown, under 2 days.'
          )}
        </p>
        <p>
          {digits(stats.runs)} {l('队局', 'runs')} · {digits(stats.highRankRuns)}{' '}
          {l('高分段队局（平均段位 ≥ 70）', 'high-rank runs (avg_rank_tier ≥ 70)')}
        </p>
      </section>
      <section>
        <h3>{l('判胜率与通关率', 'Win flag vs. clear rate')}</h3>
        <p>
          {l(
            '判胜率 = 天辉判胜的英雄出场次数 ÷ 英雄出场次数。未判胜包括结果未知。整局通关、退出与关卡完成的映射未核实，暂不计算通关率。',
            'Win flag rate = appearances with radiant_win true / appearances. Other results can include unknowns. Full clears, exits and stage completion are unverified.'
          )}
        </p>
      </section>
      <section>
        <h3>{l('出场率与选择率', 'Appearance vs. selection')}</h3>
        <p>
          {l(
            '英雄出场率 = 出场次数 ÷ 全部样本队局。四人同行，总和约 400%。同条件的装备选择率需要记录可选机会，只有终局背包时只能计算持有率。',
            'Hero appearance = appearances / team runs. Four players per run gives about 400% total. Offer-based picks need eligible offers. End slots only show ownership.'
          )}
        </p>
      </section>
      <section>
        <h3>{l('样本与排序', 'Small samples')}</h3>
        <p>
          {l(
            '至少 100 次出场才入榜。全段位未收录精确判胜次数，按图鉴保留的一位小数排序，同值并列，不倒推判胜场数。高分段按判胜场数与出场次数的比值排序，详情给出 95% Wilson 区间。区间不能消除重复玩家、组队和采样偏差。',
            'At least 100 appearances. All-rank flag rates use the catalog’s one decimal with tied ranks. High-rank rates use counts with 95% Wilson intervals. Repeated players, parties and selection bias remain.'
          )}
        </p>
      </section>
      <section>
        <h3>{l('数据缺口', 'Known gaps')}</h3>
        <p>
          {l(
            '总出场数比四倍队局少 11 次，沿用两项原始口径。高分段描述玩家段位，活动 N 档未知。队友提示沿用图鉴，未按难度或段位拆分。',
            'There are 11 fewer appearances than four times the team count. Both totals are preserved. Player rank and event tiers are independent. Teammate hints have no rank or tier breakdown.'
          )}
        </p>
      </section>
      <section>
        <h3>{l('个人记录如何识别', 'Personal records')}</h3>
        <p>
          {l(
            '从近期公开记录复核最多 10 条活动候选。核对时间、模式、房型、四人天辉和所选账号。勾选购买预览后，额外提示该账号有无纪念品激活器。激活器只辅助识别玩法。',
            'Up to 10 event candidates from the recent list. Checks time, mode, lobby, four Radiant players and the selected account. The opt-in preview shows the activator marker as supporting evidence only.'
          )}
        </p>
        <p>
          {l(
            '客户端 7052 的编号对照覆盖 31 件古董及 186 条纪念品定义。编号能对上，不代表接口实际返回。只使用终局六格确认古董候选。',
            'Build 7052 IDs cover 31 antiques and 186 relic definitions. API availability is separate. Only six final slots are used for antique review.'
          )}
        </p>
      </section>
      <a
        class="tv-link"
        href={
          'https://github.com/ImBIOS/midway-of-madness/blob/' +
          stats.revision +
          '/scripts/fetch-midway-data.mjs#L490-L526'
        }
        rel="noopener noreferrer"
        target="_blank"
      >
        {l('查看公开查询定义 ↗', 'Read upstream query ↗')}
      </a>
    </div>
  );
}

export function Rank({ v }: { v: VM }) {
  const { m, l, name, cat } = v;
  const { rBand, ranking, sort, rankQuery: q, guideSort } = m.view;
  const ok = !!validatedSnapshot(cat.meta.matchSnapshot) && !missing(v, rBand);
  const titles = { rate: l('天辉判胜率', 'Win flag'), games: l('出场次数', 'Games'), pick: l('出场率', 'Appear.') };
  const rows = ranks(cat, m.view.pool, sort);
  const filter = v.match(q, 'hero');
  const match = (id: string) => !filter || filter.has(id);
  const list = rows.filter((r) => match(r.id));
  const filtered = cat.heroes.filter((h) => match(h.id));
  const jump = (id: string, mode: 'observed' | 'guide', rid?: string) => {
    m.go({ tab: 'build', mode, band: rBand, stage: 'early', topic: 'order', result: 'all' }, id, rid);
  };
  return (
    <div class="tv-flow tv-ranking">
      <Seg
        items={
          [
            ['hero', l('英雄排行', 'Heroes')],
            ['guide', l('流派攻略', 'Builds')],
          ] as const
        }
        label={l('排行分类', 'Category')}
        value={ranking}
        on={(ranking) => m.change({ ranking })}
        kind="tv-lines"
      />
      <SearchBox
        value={q}
        set={(rankQuery) => m.change({ rankQuery })}
        label={l('搜索 31 位英雄', 'Find one of 31 heroes')}
      />
      <Difficulty v={v} rank />
      {ranking === 'hero' ? (
        <>
          {ok && <Stamp v={v} />}
          <Periods v={v} />
          {ok && <Pool v={v} />}
          <Seg
            items={
              [
                ['rate', titles.rate],
                ['games', titles.games],
                ['pick', titles.pick],
              ] as const
            }
            value={sort}
            label={l('排名方式', 'Rank by')}
            on={(sort) => m.change({ sort })}
            kind="tv-lines"
          />
          {ok ? (
            <section class="tv-flow">
              {filtered.length > 0 && !list.length && (
                <Empty text={l('没有达到样本门槛的英雄', 'No qualifying samples')} />
              )}
              <div class="tv-box tv-ranks">
                <div class="tv-rank-row tv-rank-key">
                  <span>#</span>
                  <span>{l('英雄', 'Hero')}</span>
                  <span>{sort === 'games' ? titles.rate : titles.games}</span>
                  <span>{titles[sort]}</span>
                </div>
                {list.map((r) => {
                  const h = v.heroes.get(r.id)!;
                  return (
                    <button
                      class="tv-rank-row"
                      data-ranked={r.id}
                      key={r.id}
                      onClick={() => jump(r.id, 'observed')}
                    >
                      <span class="tv-no">{r.position}</span>
                      <span class="tv-rank-name">
                        <Pic v={v} obj={h} size="hero" />
                        <b>{name(h)}</b>
                      </span>
                      <span>
                        <i>{sort === 'games' ? titles.rate : titles.games} </i>
                        {sort === 'games' ? r.percent.toFixed(m.view.pool === 'highRank' ? 2 : 1) + '%' : digits(r.games)}
                      </span>
                      <strong>
                        <i>{titles[sort]} </i>
                        {sort === 'games'
                          ? digits(r.games)
                          : sort === 'rate'
                            ? r.percent.toFixed(m.view.pool === 'highRank' ? 2 : 1) + '%'
                            : rate(r.games, r.runs)}
                      </strong>
                    </button>
                  );
                })}
              </div>
              <p class="tv-muted">
                {l(
                  '判胜率采用天辉标志，整局通关率待核。出场率按队局计算，四位英雄合计约 400%。',
                  'Radiant win flag only. Clear rate unverified. Four hero slots per team give about 400% total.'
                )}
              </p>
            </section>
          ) : (
            <>
              <Domain v={v} rank />
              <h3>{l('选择英雄继续查出装', 'Continue to a guide')}</h3>
              <div class="tv-hero-list">
                {filtered.map((h) => (
                  <button data-guide-hero={h.id} onClick={() => jump(h.id, 'guide')}>
                    <Pic v={v} obj={h} size="hero" />
                    {name(h)}
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <Seg
            items={
              [
                ['editor', l('编辑推荐', 'Editorial')],
                ['popularity', l('真实热度', 'Popularity')],
                ['effect', l('通关表现', 'Clears')],
              ] as const
            }
            label={l('流派依据', 'Build evidence')}
            value={guideSort}
            on={(guideSort) => m.change({ guideSort })}
          />
          {guideSort !== 'editor' ? (
            <Empty
              text={l(
                '未收录可复核的流派选择与整局结局，暂不排名。',
                'No verified selections and run outcomes. Unranked.'
              )}
            >
              <button class="tv-link" onClick={() => m.change({ guideSort: 'editor' })}>
                {l('看编辑推荐', 'See editorial guides')}
              </button>
            </Empty>
          ) : (rBand === 'low' || rBand === 'mid') && !m.view.general ? (
            <Empty text={v.bandName(rBand) + l(' 暂无专项攻略', ' · No tier-specific guides')}>
              <button class="tv-link" onClick={() => m.change({ general: true })}>
                {l('看通用攻略', 'General guides')}
              </button>
            </Empty>
          ) : (
            <>
              <small>
                {m.view.general && v.bandName(rBand) + l(' 仅展示通用路线。', ' · General routes only. ')}
                {l(
                  '各英雄下均按编辑顺序展示，热度和通关表现未知。',
                  'Editorial order within each hero. Popularity and clears unknown.'
                )}
              </small>
              {filtered.map((h) => (
                <section class="tv-box tv-inset" key={h.id}>
                  <div class="tv-line tv-lead">
                    <Pic v={v} obj={h} size="hero" />
                    <h3>{name(h)}</h3>
                  </div>
                  {v.full?.heroDetails[h.id].buildRoutes
                    ?.filter((r) => rBand === 'all' || m.view.general || v.direct(rBand, r))
                    .map((r) => (
                      <button class="tv-tool" data-guide={r.id} onClick={() => jump(h.id, 'guide', r.id)}>
                        <span>
                          {name(r)}
                          <small>{l(r.difficultyTag, r.difficultyTagEn)}</small>
                        </span>
                        <Icon id="arrow" size={16} />
                      </button>
                    ))}
                </section>
              ))}
            </>
          )}
        </>
      )}
      {!filtered.length && (
        <Empty text={l('没有匹配的英雄', 'No matching heroes')}>
          <button class="tv-link" onClick={() => m.change({ rankQuery: '' })}>
            {l('清空搜索', 'Clear')}
          </button>
        </Empty>
      )}
    </div>
  );
}
export function Partners({ v }: { v: VM }) {
  const { m, name, l } = v;
  const partners = (v.hero.partnerHints ?? []).filter((id) => v.heroes.has(id));
  return (
    <div class="tv-flow">
      <b>
        {name(v.hero)} · {l('图鉴队友推荐', 'Suggested teammates')}
      </b>
      <p class="tv-muted">
        {l(
          '沿用英雄图鉴中的队友提示，未按段位和难度细分。暂未收录可核实的组合榜。',
          'From the hero guide without rank or tier splits. Pair rankings unavailable.'
        )}
      </p>
      {!partners.length && <Empty text={l('暂无推荐', 'No suggestions')} />}
      {partners.map((id) => (
        <button
          key={id}
          class="tv-line tv-recipe"
          data-pair={id}
          onClick={() => m.go({ tab: 'build', mode: 'guide', stage: 'early' }, id)}
        >
          <Pic v={v} obj={v.heroes.get(id)} size="hero" />
          <span class="tv-expand">{name(v.heroes.get(id))}</span>
          <Icon id="arrow" size={16} />
        </button>
      ))}
    </div>
  );
}
export function Observed({ v }: { v: VM }) {
  const { m, l, name } = v;
  const { band, result, topic } = m.view;
  const [compare, setCompare] = useState(false);
  const gap = missing(v, band);
  const item = counts(v.hero, validatedSnapshot(v.cat.meta.matchSnapshot), m.view.pool);
  const reasons = {
    order: l(
      '缺逐次购买时间或事件序号。终局格位无法确定购买先后。',
      'Timestamps or event indices are needed. Final slots cannot establish purchase order.'
    ),
    gear: l(
      '缺装备选择记录。完整终局背包只能用于计算持有率。',
      'Equipment decisions unavailable. Full final inventories would only show ownership.'
    ),
    souvenir: l(
      '缺每轮提供的候选、重抽和实际选择，无法计算条件选择率。',
      'Offered options, rerolls and choices are missing. No conditional pick rate.'
    ),
    augment: l(
      '缺强化出现次数、等级和选择事件。图鉴数值只描述机制。',
      'No augment offers, levels or picks. Catalog values describe effects only.'
    ),
    trend: l(
      '只有一个时间窗，缺同补丁逐日样本和有序的阶段事件。',
      'Only one window. Missing daily samples and ordered stage events.'
    ),
  };
  return (
    <div class="tv-flow tv-observed">
      <Difficulty v={v} />
      <Periods v={v} />
      {gap && <Domain v={v} show={compare} toggle={() => setCompare(!compare)} />}
      {(!gap || compare) && <Pool v={v} />}
      {(!gap || compare) && !item && <Empty text={l('该英雄样本未收录', 'No sample for this hero')} />}
      {(!gap || compare) && item && (
        <section class="tv-box tv-inset tv-flow">
          {gap && (
            <b class="tv-gold">
              {l(
                '仅供对照 · 难度未分层，本局筛选保留',
                'For context only · All difficulties combined. Filters kept.'
              )}
            </b>
          )}
          <Stamp v={v} />
          <div class="tv-metrics">
            <div>
              <small>{l('出场', 'Games')}</small>
              <b>{digits(item.games)}</b>
            </div>
            <div>
              <small>{l('判胜率', 'Win flag')}</small>
              <b>{item.percent.toFixed(m.view.pool === 'highRank' ? 2 : 1) + '%'}</b>
            </div>
            <div>
              <small>{l('出场率', 'Appear.')}</small>
              <b>{rate(item.games, item.runs)}</b>
            </div>
          </div>
          {item.wins !== null ? (
            <small>
              {digits(item.wins)} / {digits(item.games)} · Wilson 95% {interval(item)}
            </small>
          ) : (
            <small>
              {l(
                '沿用图鉴的一位小数。高分段可查看判胜数和区间。',
                'Catalog precision is one decimal. Switch to high rank for counts and intervals.'
              )}
            </small>
          )}
          <p class="tv-muted">
            {l(
              '天辉判胜标志，整局通关与明确失败未核实。',
              'Radiant flag only. Clears and explicit failures are unverified.'
            )}
          </p>
          <button class="tv-soft" onClick={() => m.open('partners')}>
            {l('查看推荐队友', 'Suggested teammates')}
            <Icon id="arrow" size={16} />
          </button>
        </section>
      )}
      <button class="tv-primary" data-action="to-guide" onClick={() => m.go({ mode: 'guide' })}>
        {l('看', 'View ')}
        {name(v.hero)}
        {l('的编辑出装', ' guide')}
        <Icon id="arrow" size={16} />
      </button>
      {!window.__MIDWAY_INLINE_BUNDLE__ && (
        <section class="tv-box tv-inset tv-flow">
          <h3>{l('我的购买记录', 'Your purchase timeline')}</h3>
          <p class="tv-muted">
            {l(
              '手动查询本人公开记录，确认账号时勾选购买记录。如有日志，可按英雄查看秒级购买记录、手动标难度并筛选。关闭即清除，不计入榜单。',
              'Check your own public history. Opt in on confirmation. Filter records by hero and a tier you label yourself. Preview clears on close and stays off the leaderboard.'
            )}
          </p>
          <button class="tv-soft" data-action="sync" onClick={() => v.tool('sync')}>
            {l('查询本人公开对局', 'Check my public matches')} <Icon id="arrow" size={16} />
          </button>
          <button class="tv-link" onClick={() => m.open('source')}>
            {l('查看来源和口径', 'Data definitions')}
          </button>
        </section>
      )}
      <section class="tv-flow">
        <h2>{l('按整局结局查看', 'Explore by outcome')}</h2>
        <Seg
          items={
            [
              ['all', l('全部结局', 'All')],
              ['cleared', l('已通关', 'Cleared')],
              ['failed', l('明确失败', 'Failed')],
            ] as const
          }
          label={l('对局结果', 'Outcome')}
          value={result}
          on={(result) => m.change({ result })}
        />
        <Seg
          items={
            [
              ['order', l('顺序', 'Order')],
              ['gear', l('装备', 'Gear')],
              ['souvenir', l('纪念品', 'Relics')],
              ['augment', l('强化', 'Buffs')],
              ['trend', l('趋势', 'Trend')],
            ] as const
          }
          label={l('观察内容', 'Measure')}
          value={topic}
          on={(topic) => m.change({ topic })}
          kind="tv-lines"
        />
        <div class="tv-box tv-inset tv-flow" role="status">
          <b>
            {result === 'all'
              ? l('逐局样本未收录', 'Run details unavailable')
              : result === 'cleared'
                ? l('通关样本未收录', 'Clear samples unavailable')
                : l('失败样本未收录', 'Failure samples unavailable')}
          </b>
          <p class="tv-muted">{reasons[topic]}</p>
          <small>
            {l('有效样本量未知，少于 ', 'Sample size unknown. Under ')}
            {limit}
            {l(' 份不排名。', ' records stays unranked.')}
          </small>
        </div>
      </section>
    </div>
  );
}
