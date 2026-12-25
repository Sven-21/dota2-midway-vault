// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { h, render, type ComponentChild } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkUpstreamFreshness,
  computeDataAgeDays,
  loadSourceManifest,
  type SourceManifestData,
} from '../src/core/freshness';
import {
  buildEntityLookup,
  classifyStyleTag,
  RichText,
  tokenizeRichText,
} from '../src/core/richText';
import type { CatalogFull, CatalogLite, SaveState } from '../src/types/schema';
import { AppraisalDesk } from '../src/ui/AppraisalDesk';
import { BuildRoutePanel } from '../src/ui/BuildRoutePanel';
import { DataFreshnessModal } from '../src/ui/DataFreshnessModal';

const lite = JSON.parse(readFileSync('data/catalog-lite.json', 'utf8')) as CatalogLite;
const full = JSON.parse(readFileSync('data/catalog-full.json', 'utf8')) as CatalogFull;
const rawManifest = JSON.parse(readFileSync('data/source_manifest.json', 'utf8'));

function makeEmptyState(): SaveState {
  return {
    version: 1,
    profileId: 'test',
    seasonId: 's1',
    revision: 0,
    nickname: 'Tester',
    ownedHeroes: ['arc_warden'],
    n5Heroes: [],
    clearedHeroes: [],
    antiques: [],
    souvenirs: [],
    pins: [],
    updatedAt: '2026-12-25T00:00:00Z',
    evidence: {},
  };
}

let container: HTMLDivElement | null = null;

function mount(node: ComponentChild): HTMLDivElement {
  container = document.createElement('div');
  document.body.appendChild(container);
  act(() => {
    render(node, container!);
  });
  return container;
}

afterEach(() => {
  if (container) {
    act(() => {
      render(null, container!);
    });
    container.remove();
    container = null;
  }
  vi.restoreAllMocks();
  delete window.__MIDWAY_INLINE_BUNDLE__;
});

describe('v1.4 RichText 7-class Dota 2 semantic highlighting', () => {
  it('highlights all 7 semantic classes plus mechanism tag and numbers (zh + en)', () => {
    const zh = '主动：暴击伤害斩杀触发，攻击速度与分裂伤害提升，魔法伤害冷却 12 秒，眩晕沉默冰冻缴械减速破甲中毒流血无敌魔免驱散，吸血护盾续航，召唤炮台分身，阶梯 0 / 0 / 30% / 45%。';
    const root = mount(h(RichText, { text: zh, lang: 'zh', className: 'rt-v14' }));

    expect(root.querySelector('.rt-v14')).not.toBeNull();
    expect([...root.querySelectorAll('.mv-hl-tag')].map(n => n.textContent)).toContain('主动：');
    expect([...root.querySelectorAll('.mv-hl-num')].map(n => n.textContent?.trim())).toEqual(
      expect.arrayContaining(['12 秒', '0 / 0 / 30% / 45%']),
    );
    expect([...root.querySelectorAll('.mv-hl-crit')].map(n => n.textContent)).toEqual(
      expect.arrayContaining(['暴击伤害', '斩杀']),
    );
    expect([...root.querySelectorAll('.mv-hl-phys')].map(n => n.textContent)).toEqual(
      expect.arrayContaining(['攻击速度', '分裂伤害']),
    );
    expect([...root.querySelectorAll('.mv-hl-magic')].map(n => n.textContent)).toEqual(
      expect.arrayContaining(['魔法伤害', '冷却']),
    );
    expect([...root.querySelectorAll('.mv-hl-status')].map(n => n.textContent)).toEqual(
      expect.arrayContaining(['眩晕', '沉默', '冰冻', '缴械', '减速', '破甲', '中毒', '流血', '无敌', '魔免', '驱散']),
    );
    expect([...root.querySelectorAll('.mv-hl-sustain')].map(n => n.textContent)).toEqual(
      expect.arrayContaining(['吸血', '护盾', '续航']),
    );
    expect([...root.querySelectorAll('.mv-hl-summon')].map(n => n.textContent)).toEqual(
      expect.arrayContaining(['召唤', '炮台', '分身']),
    );

    const en = 'Passive: Critical Strike and Execute, Attack Speed cleave, Magic Damage cooldown 2.5s, Stun Silence Freeze Disarm Poison Bleed Dispel, Lifesteal Shield, Summon Turret Illusion.';
    const enRoot = mount(h(RichText, { text: en, lang: 'en' }));
    expect([...enRoot.querySelectorAll('.mv-hl-crit')].map(n => n.textContent)).toEqual(
      expect.arrayContaining(['Critical Strike', 'Execute']),
    );
    expect([...enRoot.querySelectorAll('.mv-hl-status')].map(n => n.textContent)).toEqual(
      expect.arrayContaining(['Stun', 'Silence', 'Freeze', 'Disarm', 'Poison', 'Bleed', 'Dispel']),
    );
    expect([...enRoot.querySelectorAll('.mv-hl-summon')].map(n => n.textContent)).toEqual(
      expect.arrayContaining(['Summon', 'Turret', 'Illusion']),
    );
  });

  it('gives compound phrases accurate semantic class priority', () => {
    const tokens = tokenizeRichText('暴击伤害 物理伤害 法术吸血 魔法伤害');
    expect(tokens.find(t => t.text === '暴击伤害')?.cls).toBe('mv-hl-crit');
    expect(tokens.find(t => t.text === '物理伤害')?.cls).toBe('mv-hl-phys');
    expect(tokens.find(t => t.text === '法术吸血')?.cls).toBe('mv-hl-sustain');
    expect(tokens.find(t => t.text === '魔法伤害')?.cls).toBe('mv-hl-magic');
  });

  it('escapes HTML/script payloads safely (zero XSS) with or without entities', () => {
    const lookup = buildEntityLookup(lite, full, 'zh');
    const payload = '<script>alert(1)</script><img src=x onerror=alert(2)> 法术棱镜 +30% 暴击';
    const onInspect = vi.fn();
    const root = mount(h(RichText, { text: payload, lang: 'zh', entities: lookup, onInspect }));

    expect(root.querySelector('script')).toBeNull();
    expect(root.querySelector('img')).toBeNull();
    expect(root.textContent).toBe(payload);
    expect(root.querySelector('.mv-inline-entity--antique')?.textContent).toBe('法术棱镜');
    expect(root.querySelector('.mv-hl-crit')?.textContent).toBe('暴击');
  });
});

describe('v1.4 classifyStyleTag', () => {
  it('classifies zh & en tags into the 6 canonical visual buckets', () => {
    expect(classifyStyleTag('暴击物理')).toBe('crit');
    expect(classifyStyleTag('一刀清屏')).toBe('crit');
    expect(classifyStyleTag('Phys Crit')).toBe('crit');

    expect(classifyStyleTag('物理爆发')).toBe('phys');
    expect(classifyStyleTag('高攻速')).toBe('phys');
    expect(classifyStyleTag('Ranged Carry')).toBe('phys');

    expect(classifyStyleTag('雷电爆发')).toBe('magic');
    expect(classifyStyleTag('极致减CD')).toBe('magic');
    expect(classifyStyleTag('Spell Barrage')).toBe('magic');

    expect(classifyStyleTag('召唤清场')).toBe('summon');
    expect(classifyStyleTag('远程炮台')).toBe('summon');
    expect(classifyStyleTag('Illusion Storm')).toBe('summon');

    expect(classifyStyleTag('冰霜控场')).toBe('ctrl');
    expect(classifyStyleTag('风筝减速')).toBe('ctrl');
    expect(classifyStyleTag('Hard CC')).toBe('ctrl');

    expect(classifyStyleTag('稳健通关')).toBe('sustain');
    expect(classifyStyleTag('法术吸血')).toBe('sustain');
    expect(classifyStyleTag('前排坦克')).toBe('sustain');
    expect(classifyStyleTag('Shield Sustain')).toBe('sustain');
  });
});

describe('v1.4 buildEntityLookup & inline entity click-to-inspect', () => {
  it('indexes real souvenirs/antiques/items with zero dangling IDs and skips 1-char traps', () => {
    const validSouvenirs = new Set(lite.souvenirs.map(s => s.id));
    const validAntiques = new Set(lite.antiques.map(a => a.id));
    const validItems = new Set(Object.keys(full.items));

    const lookup = buildEntityLookup(lite, full, 'zh');
    expect(lookup.regex).not.toBeNull();
    expect(lookup.byLabel.size).toBeGreaterThan(300);

    for (const [label, target] of lookup.byLabel.entries()) {
      expect(label.length, `label too short: ${label}`).toBeGreaterThanOrEqual(2);
      if (target.kind === 'souvenir') expect(validSouvenirs.has(target.id), `bad souvenir ${target.id}`).toBe(true);
      if (target.kind === 'antique') expect(validAntiques.has(target.id), `bad antique ${target.id}`).toBe(true);
      if (target.kind === 'item') expect(validItems.has(target.id), `bad item ${target.id}`).toBe(true);
    }

    // Verified high-frequency aliases point to exact real IDs
    expect(lookup.byLabel.get('猎枪')).toEqual({ kind: 'souvenir', id: 'item_dark_carnival_relic_boomstick' });
    expect(lookup.byLabel.get('军团战旗')).toEqual({ kind: 'souvenir', id: 'item_dark_carnival_relic_legion_standard' });
    expect(lookup.byLabel.get('战旗')).toEqual({ kind: 'souvenir', id: 'item_dark_carnival_relic_legion_standard' });
    expect(lookup.byLabel.get('信标')).toEqual({ kind: 'souvenir', id: 'item_dark_carnival_relic_deploy_turrets' });
    expect(lookup.byLabel.get('法术棱镜')).toEqual({ kind: 'antique', id: 'item_dc_spell_prism' });
    expect(lookup.byLabel.get('雷神之锤')).toEqual({ kind: 'item', id: 'item_mjollnir' });
    expect(lookup.byLabel.has('极')).toBe(false);
  });

  it('triggers onInspect with stopPropagation when clicking inline entities and protects EN word boundaries', () => {
    const lookup = buildEntityLookup(lite, full, 'zh');
    const onInspect = vi.fn();
    const outerClick = vi.fn();

    const root = mount(
      h(
        'div',
        { onClick: outerClick },
        h(RichText, {
          text: '前期拿猎枪配战旗，中期合成法术棱镜与雷神之锤，极致减CD；relaxed wording stays plain.',
          lang: 'zh',
          entities: lookup,
          onInspect,
        }),
      ),
    );

    const buttons = [...root.querySelectorAll<HTMLButtonElement>('.mv-inline-entity')];
    const labels = buttons.map(b => b.textContent);
    expect(labels).toEqual(['猎枪', '战旗', '法术棱镜', '雷神之锤']);

    // "极致" must NOT be hijacked by item_dc_apex ("极"), and "relaxed" must NOT match "Axe"
    expect(labels).not.toContain('极');
    expect(labels).not.toContain('axe');

    for (const btn of buttons) {
      act(() => {
        btn.click();
      });
    }

    expect(outerClick).not.toHaveBeenCalled();
    expect(onInspect).toHaveBeenCalledTimes(4);
    expect(onInspect.mock.calls.map(c => c[0])).toEqual([
      { kind: 'souvenir', id: 'item_dark_carnival_relic_boomstick' },
      { kind: 'souvenir', id: 'item_dark_carnival_relic_legion_standard' },
      { kind: 'antique', id: 'item_dc_spell_prism' },
      { kind: 'item', id: 'item_mjollnir' },
    ]);
  });
});

describe('v1.4 BuildRoutePanel & AppraisalDesk integration', () => {
  it('renders classified style pills, clickable inline entities, and one-click route copy', async () => {
    const lookup = buildEntityLookup(lite, full, 'zh');
    const hero = lite.heroes.find(h => h.id === 'arc_warden') ?? lite.heroes[0];
    const heroDetail = full.heroDetails[hero.id] ?? null;
    const onInspect = vi.fn();

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const root = mount(
      h(BuildRoutePanel, {
        lang: 'zh',
        hero,
        heroDetail,
        catalog: lite,
        catalogFull: full,
        state: makeEmptyState(),
        trackedRouteId: null,
        entities: lookup,
        onTrackRoute: () => {},
        onInspect,
        onStamp: () => {},
        onOpenOverlay: () => {},
      }),
    );

    const pills = root.querySelectorAll('.mv-style-pill');
    expect(pills.length).toBeGreaterThan(0);
    expect(pills[0].className).toMatch(/mv-style-pill--(crit|phys|magic|summon|ctrl|sustain)/);

    const inlineEntity = root.querySelector<HTMLButtonElement>('.mv-route-body .mv-inline-entity');
    expect(inlineEntity).not.toBeNull();
    act(() => {
      inlineEntity!.click();
    });
    expect(onInspect).toHaveBeenCalledTimes(1);

    const copyBtn = root.querySelector<HTMLButtonElement>('.mv-copy-route-btn');
    expect(copyBtn).not.toBeNull();
    await act(async () => {
      copyBtn!.click();
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain(hero.name);
    expect(copyBtn!.textContent).toContain('已复制');
  });

  it('passes entities through AppraisalDesk so inline entity text inspects target', () => {
    const lookup = buildEntityLookup(lite, full, 'zh');
    const onInspectTarget = vi.fn();

    const root = mount(
      h(AppraisalDesk, {
        target: { kind: 'antique', id: 'item_dc_spell_prism' },
        lang: 'zh',
        catalog: lite,
        catalogFull: full,
        state: makeEmptyState(),
        flipped: false,
        entities: lookup,
        onToggleFlip: () => {},
        onClose: () => {},
        onStamp: () => {},
        onSelectHero: () => {},
        onInspectTarget,
      }),
    );

    const inlineBtn = root.querySelector<HTMLButtonElement>('.mv-desk .mv-inline-entity');
    expect(inlineBtn).not.toBeNull();
    act(() => {
      inlineBtn!.click();
    });
    expect(onInspectTarget).toHaveBeenCalledTimes(1);
  });
});

describe('v1.4 freshness helper & DataFreshnessModal', () => {
  it('computes data age days safely', () => {
    const today = new Date().toISOString().slice(0, 10);
    expect(computeDataAgeDays(today)).toBe(0);
    expect(computeDataAgeDays('')).toBeNull();
    expect(computeDataAgeDays('not-a-date')).toBeNull();
    expect(computeDataAgeDays('2020-01-01')).toBeGreaterThan(365);
  });

  it('loads source manifest from inline bundle and normalizes commitSha', async () => {
    window.__MIDWAY_INLINE_BUNDLE__ = {
      data: { 'source_manifest.json': rawManifest },
      sprites: {},
    };
    const manifest = await loadSourceManifest();
    expect(manifest).not.toBeNull();
    expect(manifest?.gameVersion).toBe('7052');
    expect(manifest?.upstreamCommit).toBe('e191b762894441f1742a056d0c7ea36ea74cc3f0');
    expect(manifest?.sources?.find(s => s.repo === 'ImBIOS/midway-of-madness')?.commit).toBeTruthy();
  });

  it('checks upstream commits (up_to_date, update_available, rate-limited offline_or_blocked) & hosted version', async () => {
    const manifest: SourceManifestData = {
      catalogVersion: '2026.12.25-v1.2',
      generatedAt: '2026-12-25T11:00:00Z',
      gameVersion: '7026',
      dataUpdated: '2026-12-25',
      upstreamCommit: 'e191b762894441f1742a056d0c7ea36ea74cc3f0',
      sources: [
        {
          name: 'SteamDatabase/GameTracking-Dota2',
          repo: 'SteamDatabase/GameTracking-Dota2',
          commit: 'e191b762894441f1742a056d0c7ea36ea74cc3f0',
        },
        {
          name: 'ImBIOS/midway-of-madness',
          repo: 'ImBIOS/midway-of-madness',
          commit: '7c33bb55f1b240d4483369d529d63f6377a26ed3',
        },
        {
          name: 'JOA0O/midway-of-madness',
          repo: 'JOA0O/midway-of-madness',
          commit: 'b3a836d96fe19ee4e2bf13ca22ed22aab0c83947',
        },
      ],
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('source_manifest.json')) {
        return new Response(
          JSON.stringify({ catalogVersion: '2026.12.26-v1.3', generatedAt: '2026-12-26T03:00:00Z' }),
          { status: 200 },
        );
      }
      if (url.includes('GameTracking-Dota2')) {
        return new Response(
          JSON.stringify([{ sha: 'e191b762894441f1742a056d0c7ea36ea74cc3f0', commit: { committer: { date: '2026-12-25T10:00:00Z' } } }]),
          { status: 200 },
        );
      }
      if (url.includes('ImBIOS')) {
        return new Response(
          JSON.stringify([{ sha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', commit: { committer: { date: '2026-12-26T01:00:00Z' } } }]),
          { status: 200 },
        );
      }
      return new Response('rate limit', { status: 403 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await checkUpstreamFreshness(manifest);
    expect(res.hostedVersionChanged).toBe(true);
    expect(res.items.find(i => i.id === 'gametracking')?.status).toBe('up_to_date');
    expect(res.items.find(i => i.id === 'imbios')?.status).toBe('update_available');
    expect(res.items.find(i => i.id === 'joa0o')?.status).toBe('offline_or_blocked');
  });

  it('gracefully returns offline_or_blocked when network fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const res = await checkUpstreamFreshness(null);
    expect(res.hostedVersionChanged).toBe(false);
    expect(res.items.every(i => i.status === 'offline_or_blocked')).toBe(true);
  });

  it('renders DataFreshnessModal and displays live check results and refresh alert', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('source_manifest.json')) {
        return new Response(JSON.stringify({ catalogVersion: '9999.01.01' }), { status: 200 });
      }
      return new Response(
        JSON.stringify([{ sha: 'e191b762894441f1742a056d0c7ea36ea74cc3f0', commit: { committer: { date: '2026-12-25T00:00:00Z' } } }]),
        { status: 200 },
      );
    }));

    const root = mount(
      h(DataFreshnessModal, {
        open: true,
        onClose: () => {},
        lang: 'zh',
        catalog: lite,
        manifest: {
          catalogVersion: '2026.12.25-v1.2',
          gameVersion: '7026',
          dataUpdated: '2026-12-25',
          upstreamCommit: 'e191b762894441f1742a056d0c7ea36ea74cc3f0',
        },
      }),
    );

    expect(root.querySelector('.mv-freshness-modal')).not.toBeNull();
    expect(root.textContent).toContain('SteamDatabase/GameTracking-Dota2');
    expect(root.textContent).toContain('编辑推荐');
    expect(root.textContent).toContain('odota/dotaconstants');
    expect(root.textContent).not.toContain('AUTO_PUSH_DAILY_DATA=true');

    const checkBtn = [...root.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent?.includes('检查上游更新'));
    expect(checkBtn).toBeTruthy();

    await act(async () => {
      checkBtn!.click();
      await new Promise(r => setTimeout(r, 20));
    });

    expect(root.querySelector('.mv-freshness-alert')?.textContent).toContain('发现站点新版本');
    expect(root.textContent).toContain('已是最新');
    expect(root.textContent).toContain('发现上游新提交');
  });
});
