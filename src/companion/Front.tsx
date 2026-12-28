import { useState } from 'preact/hooks';
import { guideUrl } from '../core/guide';
import { copyTextSafe } from '../core/share';
import { PrivacyDetails } from '../ui/PrivacyDetails';
import { tabs, createVM, type VM, type FrontProps, type Tool } from './model';
import { Icon, Panel, Pic, SearchBox, Empty } from './ui';
import { Build, Journal } from './GuidePanel';
import { Rank, Partners, Source, Observed } from './Rank';
import { Vault, Decision } from './Vault';
import './front.css';
import { version } from '../../package.json';
import './skin.css';
const offline = Boolean(window.__MIDWAY_INLINE_BUNDLE__);

function HeroList({ v, wide = false }: { v: VM; wide?: boolean }) {
  const [q, set] = useState('');
  const { cat, m, name, l } = v;
  const hits = v.match(q, 'hero');
  const list = cat.heroes.filter((h) => !hits || hits.has(h.id));
  const recent = v.recent
    .map((k) => v.heroes.get(k)!)
    .filter(Boolean)
    .slice(0, 4);
  function pick(id: string) {
    const at = m.view.tab;
    const tab = at === 'rank' ? 'build' : at;
    if (v.hero.id === id && tab === at) {
      m.open(null);
      return;
    }
    const next = at === 'rank' ? { band: m.view.rBand, mode: 'guide' as const } : {};
    m.go({ tab, stage: 'early', ...next }, id);
  }
  return (
    <>
      <SearchBox label={l('搜索英雄、简称或拼音', 'Find a hero or alias')} value={q} set={set} />
      {!hits && !wide && recent.length > 1 && (
        <div class="tv-recent">
          {recent.map((h) => (
            <button onClick={() => pick(h.id)}>
              <Pic v={v} obj={h} />
              {name(h)}
            </button>
          ))}
        </div>
      )}
      <div class="tv-hero-list">
        {list.map((h) => (
          <button key={h.id} data-hero={h.id} aria-pressed={v.hero.id === h.id} onClick={() => pick(h.id)}>
            <Pic v={v} obj={h} size="hero" />
            <span>{name(h)}</span>
            {v.state.n5Heroes.includes(h.id) && <small>N5</small>}
          </button>
        ))}
      </div>
      {!list.length && (
        <Empty text={l('没有匹配的英雄', 'No matches')}>
          <button class="tv-link" onClick={() => set('')}>
            {l('显示全部', 'Show all')}
          </button>
        </Empty>
      )}
    </>
  );
}
function Routes({ v }: { v: VM }) {
  const { m, l, name, routes } = v;
  return (
    <div class="tv-flow">
      <p class="tv-muted">
        {l('顺序来自编辑。仅点「追踪」会保存常用流派。', 'Editorial order. Use Track to save a default.')}
      </p>
      {routes.map((r, i) => (
        <button
          class="tv-route-card"
          data-route={r.id}
          aria-pressed={v.route?.id === r.id}
          key={r.id}
          onClick={() =>
            m.go(
              {
                tab: m.view.tab === 'now' || m.view.tab === 'vault' ? m.view.tab : 'build',
                mode: 'guide',
                stage: 'early',
              },
              v.hero.id,
              r.id
            )
          }
        >
          <small>
            {'0' + (i + 1)}　{l(r.difficultyTag, r.difficultyTagEn)}
            {r.id === v.tracked && l(' · 已追踪', ' · Tracked')}
          </small>
          <b>
            {name(r)}
            {v.route?.id === r.id && <Icon id="check" />}
          </b>
          <span>{l(r.tagline, r.taglineEn)}</span>
          <div class="tv-art-row">
            {r.keySouvenirs.map((id) => (
              <Pic v={v} obj={v.souvenirs.get(id)} />
            ))}
          </div>
        </button>
      ))}
    </div>
  );
}
function ToolList({ v }: { v: VM }) {
  const { m, l, tool } = v;
  const [warm, setWarm] = useState(() => document.documentElement.dataset.finish !== 'slate');
  const [scale, setScale] = useState(() => document.documentElement.dataset.reader || '100');
  const rows: [Tool, string, string][] = [
    ['sync', '本人 UID · 公开对局与收藏', 'My UID · matches & collection'],
    ['scan', '截图识别', 'Scan a screenshot'],
    ['overlay', '局内悬浮速查', 'Compact overlay'],
    ['search', '全局搜索', 'Search everything'],
    ['poster', '生成海报', 'Make a poster'],
    ['compare', '好友对卡', 'Compare collections'],
    ['backup', '导入与备份', 'Backup & restore'],
    ['data', '图鉴来源与查新', 'Catalog & updates'],
    ['help', '快捷键', 'Keyboard shortcuts'],
    ['sound', v.sound ? '音效已开' : '音效已关', v.sound ? 'Sound on' : 'Sound off'],
    ['lang', 'English', '简体中文'],
  ];
  return (
    <div class="tv-flow">
      <div class="tv-callout">
        <b>
          {l('奇珍藏馆', 'Midway Vault')} · v{version}
          {offline && l(' 离线版', ' offline')}
        </b>
        <p>
          {l(
            '收藏保存在本机。换浏览器或换设备前，请在「导入与备份」导出 JSON。手记和候选只保留到页面关闭或刷新。',
            'Your collection stays on this device. Back up before switching browsers. Run notes and choices clear on reload.'
          )}
        </p>
      </div>
      <div class="tv-box">
        <button
          class="tv-tool"
          data-tool="finish"
          onClick={() => {
            document.documentElement.dataset.finish = warm ? 'slate' : 'brass';
            setWarm(!warm);
          }}
        >
          <span>{warm ? l('切换到蓝灰配色', 'Use slate colors') : l('切换到黄铜配色', 'Use brass colors')}</span>
          <Icon id="swap" />
        </button>
        <div class="cr-size" role="group" aria-label={l('阅读字号', 'Reading size')}>
          <b>{l('阅读字号', 'Text size')}</b>
          {['100', '125', '150'].map((size) => (
            <button
              key={size}
              data-size={size}
              aria-pressed={scale === size}
              onClick={() => {
                document.documentElement.dataset.reader = size;
                setScale(size);
              }}
            >
              {size}%
            </button>
          ))}
        </div>
        <small class="tv-reader-hint">{l('配色和字号仅在本页生效', 'Display choices reset when reloaded')}</small>
        {!offline && (
          <a class="tv-tool" data-action="r6-review" href="./r6/index.html" target="_blank" rel="noopener noreferrer">
            <span>{l('逐局复盘 · R6 试玩', 'Match review · R6 preview (Chinese)')}</span>
            <Icon id="arrow" size={16} />
          </a>
        )}
        {rows
          .filter(([key]) => !offline || key !== 'sync')
          .map(([k, zh, eg]) => (
            <button class="tv-tool" data-tool={k} onClick={() => tool(k)}>
              <span>{offline && k === 'data' ? l('图鉴来源', 'Catalog sources') : l(zh, eg)}</span>
              <Icon id="arrow" size={16} />
            </button>
          ))}
        <button class="tv-tool" onClick={() => m.open('source')}>
          {l('对局统计口径', 'Match definitions')}
          <Icon id="arrow" size={16} />
        </button>
      </div>
      <PrivacyDetails en={v.en} />
    </div>
  );
}
function Share({ v }: { v: VM }) {
  const [copied, set] = useState(false);
  const { l, route, name } = v;
  if (!route) return null;
  const url = guideUrl(route.id);
  return (
    <div class="tv-flow">
      <b>
        {name(v.hero)} · {name(route)}
      </b>
      <p class="tv-muted">
        {l(
          '链接在正式站打开这套攻略。不会带上本局手记、选择的难度和本地文件路径。',
          'Opens this guide on the live site, without run notes, difficulty or file paths.'
        )}
      </p>
      <input class="tv-field" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
      <button class="tv-primary" onClick={async () => set(await copyTextSafe(url))}>
        {copied ? l('已复制', 'Copied') : l('复制攻略链接', 'Copy guide link')}
      </button>
      {!copied && (
        <small>
          {l('若浏览器阻止复制，可以长按上方链接手动复制。', 'If blocked, select and copy the text above.')}
        </small>
      )}
    </div>
  );
}
function Sheets({ v }: { v: VM }) {
  const { m, l } = v,
    s = m.sheet;
  if (!s) return null;
  const titles: Record<string, string> = {
    tools: l('藏馆工具', 'Tools'),
    heroes: l('切换英雄', 'Choose hero') + ' · 31',
    routes: l('切换流派', 'Switch build'),
    source: l('样本与统计口径', 'Data & definitions'),
    share: l('分享攻略', 'Share guide'),
    partners: l('推荐队友', 'Teammates'),
    clear: l('开始新一局', 'New run'),
    note: l('本局手记', 'Run notes'),
    compare: l('候选对比', 'Compare options'),
    guide: l('出装依据', 'Guide notes'),
    about: l('藏馆工具', 'Tools'),
  };
  return (
    <Panel key={s} v={v} title={titles[s] ?? l('详情', 'Details')}>
      {s === 'heroes' ? (
        <HeroList v={v} />
      ) : s === 'routes' ? (
        <Routes v={v} />
      ) : s === 'source' ? (
        <Source v={v} />
      ) : s === 'share' ? (
        <Share v={v} />
      ) : s === 'partners' ? (
        <Partners v={v} />
      ) : s === 'note' ? (
        <Journal v={v} />
      ) : s === 'compare' ? (
        <Decision v={v} simple />
      ) : s === 'clear' ? (
        <div class="tv-flow">
          <p>
            {l(
              '清空当前英雄和难度下的手记及候选？其他记录和收藏会保留。',
              'Clear notes and candidates for this hero and difficulty? Other notes and saves will stay.'
            )}
          </p>
          <button class="tv-primary" onClick={m.reset}>
            {l('确认清空手记', 'Clear notes')}
          </button>
          <button class="tv-soft" onClick={() => m.open(null)}>
            {l('取消', 'Cancel')}
          </button>
        </div>
      ) : s === 'guide' ? (
        <div class="tv-flow">
          <p>
            {l(
              '攻略来自藏馆现有的 93 套编辑路线，按前期、古董与后期分别展示。同一阶段按攻略列出，后期物品可能相互替换。',
              '93 editorial routes grouped by stage. Late items can be alternatives.'
            )}
          </p>
          <p>
            {l(
              '只有明确标注难 5+ 的流派可称 N5+ 编辑主推。N1–3 与 N4 没有单独校验。英雄段位和你的通关章不参与难度归类。',
              'Only explicitly tagged guides are N5+ picks. N1–3 and N4 lack separate evidence. Player ranks and personal stamps are independent.'
            )}
          </p>
          <p>
            {l(
              '点装备查看图鉴和配方。点加号，按实际拿到的顺序自己记一局。手记只留在当前页面，刷新会清空。',
              'Tap an item for details and recipes. Tap plus to record your own run. Notes clear on reload.'
            )}
          </p>
          <button class="tv-soft" onClick={() => v.tool('data')}>
            {l('查看图鉴来源', 'Catalog sources')}
          </button>
        </div>
      ) : (
        <ToolList v={v} />
      )}
    </Panel>
  );
}
function Header({ v }: { v: VM }) {
  const { l, m } = v;
  const labels = [
    l('排行', 'Ranks'),
    l('出装', 'Build'),
    l('纪念品', 'Relics'),
    l('局内快选', 'Choose'),
    l('收藏', 'Vault'),
  ];
  return (
    <header class="tv-head">
      <div class="tv-brand">
        <button
          class="tv-word"
          onClick={() => {
            v.closeInspection();
            m.go({ tab: 'build', mode: 'guide' });
          }}
        >
          <Icon id="mark" size={26} />
          <b>{l('奇珍藏馆', 'Midway Vault')}</b>
        </button>
        <span class="tv-version">
          {offline ? l('离线 ', 'Offline ') : ''}v{version}
        </span>
        {!offline && (
          <a class="cr-entry" href="./radar/index.html" data-action="radar-home" target="_blank" rel="noopener noreferrer"
            aria-label={l('攻略雷达，在新标签页打开', 'Guide radar in Chinese, opens in a new tab')}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M16.6 7.4l-2.7 6.5-6.5 2.7 2.7-6.5z" />
            </svg>
            {l('攻略雷达', 'Radar')}
          </a>
        )}
        <button
          class="tv-icon"
          data-action="search"
          aria-label={l('全局搜索', 'Search everything')}
          onClick={() => v.tool('search')}
        >
          <Icon id="search" size={20} />
        </button>
        <button
          class="tv-icon"
          data-action="tools"
          aria-label={l('藏馆工具', 'Tools')}
          onClick={() => m.open('tools')}
        >
          <Icon id="menu" size={21} />
        </button>
      </div>
      <nav aria-label={l('主导航', 'Main')}>
        {tabs.map((t, i) => (
          <button
            key={t}
            data-tab={t}
            aria-current={m.view.tab === t ? 'page' : undefined}
            onClick={() => {
              if (m.view.tab === t && t !== 'build') {
                scrollTo(0, 0);
                return;
              }
              v.closeInspection();
              m.go(t === 'build' ? { tab: t, mode: 'guide' } : { tab: t });
            }}
          >
            {labels[i]}
          </button>
        ))}
      </nav>
    </header>
  );
}
function Hero({ v }: { v: VM }) {
  const { m, l, name, hero } = v;
  const { tab, mode } = m.view;
  return (
    <div class="tv-current">
      <button class="tv-hero" data-action="heroes" onClick={() => m.open('heroes')}>
        <Pic v={v} obj={hero} size="hero" />
        <span class="cr-name">
          <small>{l('出战英雄', 'HERO')}</small>
          <strong>{name(hero)}</strong>
        </span>
        <Icon id="down" size={16} />
      </button>
      <div class="cr-hero-links">
        {!offline && (
          <button class="tv-link" data-action="uid" onClick={() => v.tool('sync')}>
            {l('本人 UID', 'My UID')} <Icon id="arrow" size={14} />
          </button>
        )}
        {tab === 'build' ? (
          <button
            class="tv-link"
            data-action="observed"
            onClick={() => {
              v.closeInspection();
              m.go({ mode: mode === 'guide' ? 'observed' : 'guide' });
            }}
          >
            {mode === 'guide' ? l('实战样本', 'Matches') : l('回到攻略', 'Guide')}
            <Icon id="arrow" size={14} />
          </button>
        ) : (
          <button class="tv-link" data-action="routes" onClick={() => m.open('routes')}>
            {l('切换流派', 'Builds')}
            <Icon id="arrow" size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
export function Front(p: FrontProps) {
  const v = createVM(p);
  const { m, l } = v;
  const { tab, mode } = m.view;
  return (
    <div class={'tv tv-frame ' + (tab === 'collection' ? 'tv-compact' : '')} data-location={tab}>
      <Header v={v} />
      {tab !== 'collection' && (
        <div class={'tv-grid ' + (tab === 'rank' ? 'tv-grid-rank' : '')}>
          {tab !== 'rank' && (
            <aside class="tv-rail">
              <h2>
                {l('英雄', 'Heroes')} <small>31</small>
              </h2>
              <HeroList v={v} wide />
            </aside>
          )}
          <main class="tv-main">
            {tab !== 'rank' && <Hero v={v} />}
            {tab === 'rank' ? (
              <Rank v={v} />
            ) : tab === 'vault' || tab === 'now' ? (
              <Vault v={v} quick={tab === 'now'} />
            ) : mode === 'observed' ? (
              <Observed key={p.hero.id + '|' + m.view.band + '|' + m.view.period} v={v} />
            ) : (
              <Build v={v} />
            )}
          </main>
          <div class="tv-end">
            <button onClick={() => m.open('tools')}>{l('工具与存档', 'Tools & saves')}</button>
            <button onClick={() => m.open('source')}>{l('数据说明', 'Data notes')}</button>
          </div>
        </div>
      )}
      <Sheets v={v} />
    </div>
  );
}
