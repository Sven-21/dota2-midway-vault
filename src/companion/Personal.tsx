import type { CatalogFull, CatalogLite } from '../types/schema';
import { useState } from 'preact/hooks';
import { bySecond, asClock, type PersonalRow } from './evidence';
import { FluidSprite } from '../ui/CardTile';
export function Personal({
  cat,
  full,
  focus,
  rows: all,
  en,
}: {
  cat: CatalogLite;
  full?: CatalogFull | null;
  focus?: string;
  rows: PersonalRow[];
  en: boolean;
}) {
  const [filter, set] = useState(focus && cat.heroes.some((h) => h.id === focus) ? focus : '');
  const l = (zh: string, eng: string) => (en ? eng : zh);
  const [tiers, labelTier] = useState<Record<number, string>>({});
  const [band, setBand] = useState('');
  const [outcome, setOutcome] = useState('');
  const resultLabel = (flag: string) =>
    flag === 'flag'
      ? l('天辉判胜', 'Radiant win flag')
      : flag === 'other'
        ? l('天辉未判胜', 'Radiant flag off')
        : l('结果未知', 'Unknown outcome');
  const matches = (slot: number) =>
    !band ||
    (band === 'unknown'
      ? !tiers[slot]
      : band === 'low'
        ? ['N1', 'N2', 'N3'].includes(tiers[slot])
        : band === 'mid'
          ? tiers[slot] === 'N4'
          : ['N5', 'N6+'].includes(tiers[slot]));
  if (!all.length) return null;
  const heroes = cat.heroes.filter((h) => h.id === focus || all.some((r) => r.heroId === h.id));
  const visible = all
    .map((r, slot) => ({ ...r, slot }))
    .filter(
      (r) => (!filter || r.heroId === filter) && matches(r.slot) && (!outcome || outcome === r.preview.result)
    );
  function show(id: string | null) {
    if (id === 'item_dark_carnival_souvenir_activator')
      return <span>{l('纪念品激活器', 'Souvenir activator')}</span>;
    const info =
      id &&
      (cat.antiques.find((a) => a.id === id) ??
        cat.souvenirs.find((s) => s.id === id) ??
        full?.items[id] ??
        full?.components[id]);
    if (!info)
      return (
        <span>
          {!full && id ? l('等待完整图鉴', 'Catalog not loaded') : l('未识别物品', 'Unidentified item')}
        </span>
      );
    return (
      <span class="tv-mini">
        <i>
          <FluidSprite rect={info.sprite} sheets={cat.sheets} />
        </i>
        {en ? info.nameEn || info.name : info.name}
      </span>
    );
  }
  return (
    <section class="tv-evidence">
      <h3>{l('公开记录 · 购买时间', 'Public records · purchase times')}</h3>
      <p>
        {l(
          '只查看所选账号。活动房型符合筛选，具体玩法、N 档和专属商店覆盖未知。预览不计入排行，关闭即清除。',
          'Selected account only. Event filters matched. Mode, difficulty and event shop coverage are unverified. No ranking or saved preview.'
        )}
      </p>
      <div class="tv-filters">
        <select
          aria-label={l('按英雄筛选购买记录', 'Filter purchases by hero')}
          value={filter || ''}
          onChange={(e) => set(e.currentTarget.value)}
        >
          <option value="">{l('全部英雄', 'All heroes')}</option>
          {heroes.map((h) => (
            <option value={h.id}>{en ? h.nameEn : h.name}</option>
          ))}
        </select>
        <select
          value={band}
          aria-label={l('按自标难度筛选', 'Filter by my tier')}
          onChange={(e) => setBand(e.currentTarget.value)}
        >
          <option value="">{l('全部难度', 'All tiers')}</option>
          <option value="unknown">{l('未标难度', 'Unlabelled')}</option>
          <option value="low">N1–3</option>
          <option value="mid">N4</option>
          <option value="high">N5+</option>
        </select>
        <select
          value={outcome}
          aria-label={l('按天辉标志筛选', 'Filter by Radiant flag')}
          onChange={(e) => setOutcome(e.currentTarget.value)}
        >
          <option value="">{l('全部结果', 'All results')}</option>
          {['flag', 'other', 'unknown'].map((o) => (
            <option value={o}>{resultLabel(o)}</option>
          ))}
        </select>
      </div>
      <small>
        {l(
          '展开单局即可手动标记难度。标记仅供本次筛选，不会授予通关章。',
          'Set a tier inside a run. Labels only filter this preview and never award stamps.'
        )}
      </small>
      {!visible.length && (
        <p role="status">
          {l('暂无符合条件的记录。', 'No matching records.')}
          <button
            type="button"
            onClick={() => {
              set('');
              setOutcome('');
              setBand('');
            }}
          >
            {l('重置筛选', 'Reset filters')}
          </button>
        </p>
      )}
      <p>
        {l('筛选结果中有购买时间的对局', 'With purchase timestamps')} ·{' '}
        {visible.filter((r) => r.preview.records.length > 0).length} / {visible.length}
      </p>
      {visible.map(({ preview: t, heroId, day, slot }, i) => {
        const hero = heroes.find((h) => h.id === heroId)!;
        return (
          <details open={i === 0} key={slot + '-' + filter + '-' + band + '-' + outcome}>
            <summary>
              #{slot + 1} · {en ? hero.nameEn : hero.name} · {day} UTC · {resultLabel(t.result)}
              {tiers[slot] && ' · ' + tiers[slot] + l('（自标）', ' (manual)')}
            </summary>
            <label class="tv-proof-label">
              {l('本局难度 · 手动标记', 'Difficulty · manual')}
              <select
                value={tiers[slot] || ''}
                onChange={(e) => {
                  const value = e.currentTarget.value;
                  labelTier((prev) => ({ ...prev, [slot]: value }));
                }}
              >
                <option value="">{l('未知', 'Unknown')}</option>
                {['N1', 'N2', 'N3', 'N4', 'N5', 'N6+'].map((tier) => (
                  <option value={tier}>{tier}</option>
                ))}
              </select>
            </label>
            <p>
              {t.activator
                ? l(
                    '检测到纪念品激活器，支持活动识别。难度与通关仍需核实。',
                    'Souvenir activator detected. Supports event identification only.'
                  )
                : l(
                    '未观察到纪念品激活器，无法据此判定玩法。',
                    'No activator observed. Event identity remains uncertain.'
                  )}
            </p>
            {t.leaver === 'left' && (
              <p>
                {l('有离开标记，个人过程可能不完整。', 'Left the match. Individual data may be incomplete.')}
              </p>
            )}
            {t.leaver === 'flagged' && (
              <p>
                {l(
                  '有异常离场标记，个人过程可能不完整。',
                  'Leaver flag present. Individual data may be incomplete.'
                )}
              </p>
            )}
            {t.leaver === 'unknown' && <p>{l('离场状态未知。', 'Leave status unknown.')}</p>}
            <b>{l('OpenDota 已记录购买', 'Purchases recorded by OpenDota')}</b>
            {t.log === 'observed' ? (
              <ol>
                {bySecond(t.records).map(([time, ids]) => (
                  <li>
                    <time>{asClock(time)}</time>
                    <div>
                      {ids.map((id) => show(id))}
                      {ids.length > 1 && <small>{l('同秒，先后未知', 'Same second, order unknown')}</small>}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p>
                {t.log === 'missing'
                  ? l('未提供购买日志', 'Purchase log unavailable')
                  : t.log === 'empty'
                    ? l('日志为空，无法确认购买经过', 'Empty log, purchases unknown')
                    : l('购买日志不可用', 'Invalid purchase log')}
              </p>
            )}
            {t.excluded > 0 && (
              <p>
                {l('未纳入的异常行', 'Excluded rows')} · {t.excluded}
              </p>
            )}
            {t.outsideClock > 0 && (
              <p>
                {l(
                  '部分时间超过对局时长，两种时钟的关系未核实。',
                  'Some times exceed match duration. The clock alignment is unverified.'
                )}
              </p>
            )}
            <p>
              {l(
                '保留重复购买与负秒。记录可能缺配方、合成、商店选择、掉落或出售。',
                'Duplicates and negative times kept. Recipes, crafting, shop offers, drops and sales may be missing.'
              )}
            </p>
            <b>{l('终局六格 · 按槽位', 'Final inventory · slot order')}</b>
            <ol>
              {t.slots.map((s, n) => (
                <li>
                  <time>#{n + 1}</time>
                  {s.state === 'known'
                    ? show(s.id)
                    : s.state === 'empty'
                      ? l('空格', 'Empty')
                      : s.state === 'absent'
                        ? l('未返回', 'Missing')
                        : l('未识别', 'Unknown')}
                </li>
              ))}
            </ol>
          </details>
        );
      })}
      <p>
        {l(
          '终局格位无法还原先后。仅下方单独勾选的藏品和通关标记会在确认后写入。',
          'Slots cannot establish chronology. Only the selected collection entries below are saved on confirmation.'
        )}
      </p>
    </section>
  );
}
