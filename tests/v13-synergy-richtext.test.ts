// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { h, render, type ComponentChild } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RichText, tokenizeRichText } from '../src/core/richText';
import { countSynergiesForId, getSynergiesForTarget } from '../src/core/synergy';
import type { CatalogFull, CatalogLite, SaveState } from '../src/types/schema';
import { AppraisalDesk } from '../src/ui/AppraisalDesk';
import { BuildRoutePanel } from '../src/ui/BuildRoutePanel';

const lite = JSON.parse(readFileSync('data/catalog-lite.json', 'utf8')) as CatalogLite;
const full = JSON.parse(readFileSync('data/catalog-full.json', 'utf8')) as CatalogFull;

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
});

describe('RichText lexical highlighter', () => {
  it('highlights mechanism prefixes, numbers, tiered ratios, and all 4 semantic keyword classes (zh + en)', () => {
    const zhSample = '主动：暴击攻击分裂并减甲，触发连环闪电减少冷却 12 秒，造成 5,500 魔法伤害，附带 +25% 吸血与护盾，眩晕并召唤炮台；阶梯 0 / 0 / 30% / 45%。';
    const root = mount(h(RichText, { text: zhSample, lang: 'zh', className: 'test-rt' }));

    expect(root.querySelector('.test-rt')).not.toBeNull();
    expect(root.querySelectorAll('.mv-hl-tag').length).toBeGreaterThanOrEqual(1);
    expect([...root.querySelectorAll('.mv-hl-tag')].map(n => n.textContent)).toContain('主动：');

    const nums = [...root.querySelectorAll('.mv-hl-num')].map(n => n.textContent?.trim());
    expect(nums).toContain('12 秒');
    expect(nums).toContain('5,500');
    expect(nums).toContain('+25%');
    expect(nums).toContain('0 / 0 / 30% / 45%');

    const crit = [...root.querySelectorAll('.mv-hl-crit')].map(n => n.textContent);
    expect(crit).toEqual(expect.arrayContaining(['暴击']));

    const phys = [...root.querySelectorAll('.mv-hl-phys')].map(n => n.textContent);
    expect(phys).toEqual(expect.arrayContaining(['攻击', '分裂']));

    const magic = [...root.querySelectorAll('.mv-hl-magic')].map(n => n.textContent);
    expect(magic).toEqual(expect.arrayContaining(['连环闪电', '冷却', '魔法伤害']));

    const sustain = [...root.querySelectorAll('.mv-hl-sustain')].map(n => n.textContent);
    expect(sustain).toEqual(expect.arrayContaining(['吸血', '护盾']));

    const status = [...root.querySelectorAll('.mv-hl-status')].map(n => n.textContent);
    expect(status).toEqual(expect.arrayContaining(['减甲', '眩晕']));

    const summon = [...root.querySelectorAll('.mv-hl-summon')].map(n => n.textContent);
    expect(summon).toEqual(expect.arrayContaining(['召唤', '炮台']));

    const enSample = 'Passive: Grants Crit, Cleave, and Armor reduction. Active: Spell cooldown reduced by 20%, grants Lifesteal Shield, and Turret Stun for 2.5s.';
    const enRoot = mount(h(RichText, { text: enSample, lang: 'en' }));
    expect([...enRoot.querySelectorAll('.mv-hl-tag')].map(n => n.textContent)).toEqual(
      expect.arrayContaining(['Passive:', 'Active:']),
    );
    expect([...enRoot.querySelectorAll('.mv-hl-crit')].map(n => n.textContent)).toEqual(
      expect.arrayContaining(['Crit']),
    );
    expect([...enRoot.querySelectorAll('.mv-hl-phys')].map(n => n.textContent)).toEqual(
      expect.arrayContaining(['Cleave']),
    );
    expect([...enRoot.querySelectorAll('.mv-hl-magic')].map(n => n.textContent?.toLowerCase())).toEqual(
      expect.arrayContaining(['spell', 'cooldown']),
    );
    expect([...enRoot.querySelectorAll('.mv-hl-sustain')].map(n => n.textContent)).toEqual(
      expect.arrayContaining(['Lifesteal', 'Shield']),
    );
    expect([...enRoot.querySelectorAll('.mv-hl-status')].map(n => n.textContent)).toEqual(
      expect.arrayContaining(['Armor reduction', 'Stun']),
    );
    expect([...enRoot.querySelectorAll('.mv-hl-summon')].map(n => n.textContent)).toEqual(
      expect.arrayContaining(['Turret']),
    );
    expect([...enRoot.querySelectorAll('.mv-hl-num')].map(n => n.textContent)).toEqual(
      expect.arrayContaining(['20%', '2.5s']),
    );
  });

  it('gives compound phrases accurate semantic class priority', () => {
    const tokens = tokenizeRichText('物理伤害 与 法术吸血 与 魔法伤害');
    expect(tokens.find(t => t.text === '物理伤害')?.cls).toBe('mv-hl-phys');
    expect(tokens.find(t => t.text === '法术吸血')?.cls).toBe('mv-hl-sustain');
    expect(tokens.find(t => t.text === '魔法伤害')?.cls).toBe('mv-hl-magic');
  });

  it('escapes HTML/script payloads safely (zero XSS)', () => {
    const payload = '<script>alert(1)</script><img src=x onerror=alert(2)> +30% 暴击';
    const root = mount(h(RichText, { text: payload, lang: 'zh' }));

    expect(root.querySelector('script')).toBeNull();
    expect(root.querySelector('img')).toBeNull();
    expect(root.textContent).toBe(payload);
    expect([...root.querySelectorAll('.mv-hl-num')].map(n => n.textContent)).toContain('+30%');
    expect([...root.querySelectorAll('.mv-hl-crit')].map(n => n.textContent)).toContain('暴击');
  });

  it('handles empty text and plain text without errors', () => {
    const empty = mount(h(RichText, { text: '' }));
    expect(empty.textContent).toBe('');
    expect(empty.querySelectorAll('span').length).toBe(0);

    const plain = tokenizeRichText('纯文字无词条');
    expect(plain).toEqual([{ text: '纯文字无词条' }]);
  });
});

describe('Bidirectional synergy engine', () => {
  it('returns empty synergies and 0 count when catalogFull is null', () => {
    const syn = getSynergiesForTarget({ kind: 'antique', id: 'item_dc_spell_prism' }, lite, null);
    expect(syn).toEqual({ partnerSouvenirs: [], linkedAntiques: [], linkedItems: [], routes: [] });
    expect(countSynergiesForId('antique', 'item_dc_spell_prism', lite, null)).toBe(0);
  });

  it('computes real bidirectional synergies for souvenirs, antiques, and regular items', () => {
    const souvId = 'item_dark_carnival_relic_deploy_turrets';
    const souvSyn = getSynergiesForTarget({ kind: 'souvenir', id: souvId }, lite, full);
    expect(souvSyn.partnerSouvenirs.length).toBeGreaterThan(0);
    expect(souvSyn.linkedAntiques.some(a => a.id === 'item_dc_spell_prism')).toBe(true);
    expect(souvSyn.linkedItems.length).toBeGreaterThan(0);
    expect(souvSyn.routes.length).toBeGreaterThan(0);

    expect(countSynergiesForId('souvenir', souvId, lite, full)).toBe(
      souvSyn.partnerSouvenirs.length + souvSyn.linkedAntiques.length + souvSyn.linkedItems.length,
    );

    const antId = 'item_dc_spell_prism';
    const antSyn = getSynergiesForTarget({ kind: 'antique', id: antId }, lite, full);
    expect(antSyn.partnerSouvenirs.some(s => s.id === souvId)).toBe(true);
    expect(antSyn.linkedItems.length).toBeGreaterThan(0);
    expect(antSyn.routes.length).toBeGreaterThan(0);
    expect(countSynergiesForId('antique', antId, lite, full)).toBeGreaterThan(0);

    const itemSyn = getSynergiesForTarget({ kind: 'item', id: 'item_mjollnir' }, lite, full);
    expect(itemSyn.linkedAntiques.length).toBeGreaterThan(0);
    expect(itemSyn.routes.length).toBeGreaterThan(0);
  });

  it('emits zero dangling IDs across all catalog entities', () => {
    const validSouvenirs = new Set(lite.souvenirs.map(s => s.id));
    const validAntiques = new Set([
      ...lite.antiques.map(a => a.id),
      ...Object.keys(full.antiqueDetails),
    ]);
    const validItems = new Set([...Object.keys(full.items), ...Object.keys(full.components)]);
    const validHeroes = new Set(lite.heroes.map(h => h.id));

    const targets = [
      ...lite.souvenirs.map(s => ({ kind: 'souvenir' as const, id: s.id })),
      ...lite.antiques.map(a => ({ kind: 'antique' as const, id: a.id })),
      ...Object.keys(full.items).slice(0, 40).map(id => ({ kind: 'item' as const, id })),
    ];

    for (const target of targets) {
      const syn = getSynergiesForTarget(target, lite, full);
      for (const s of syn.partnerSouvenirs) expect(validSouvenirs.has(s.id), `bad souvenir ${s.id}`).toBe(true);
      for (const a of syn.linkedAntiques) expect(validAntiques.has(a.id), `bad antique ${a.id}`).toBe(true);
      for (const i of syn.linkedItems) expect(validItems.has(i.id), `bad item ${i.id}`).toBe(true);
      for (const r of syn.routes) expect(validHeroes.has(r.heroId), `bad hero ${r.heroId}`).toBe(true);
    }
  });
});

describe('AppraisalDesk and BuildRoutePanel v1.3 UI integration', () => {
  it('renders RichText highlights, synergy box, and triggers onJumpToRoute', () => {
    const onJumpToRoute = vi.fn();
    const root = mount(
      h(AppraisalDesk, {
        target: { kind: 'antique', id: 'item_dc_spell_prism' },
        lang: 'zh',
        catalog: lite,
        catalogFull: full,
        state: makeEmptyState(),
        flipped: false,
        onToggleFlip: () => {},
        onClose: () => {},
        onStamp: () => {},
        onSelectHero: () => {},
        onInspectTarget: () => {},
        onJumpToRoute,
      }),
    );

    const synergyBoxes = root.querySelectorAll('.mv-synergy-box');
    expect(synergyBoxes.length).toBe(1);
    expect(synergyBoxes[0].closest('p')).toBeNull();
    expect(synergyBoxes[0].closest('dl')).toBeNull();
    expect(root.querySelector('.mv-desk-effect .mv-hl-num')).not.toBeNull();
    const routeBtn = root.querySelector<HTMLButtonElement>('.mv-synergy-chip.is-route');
    expect(routeBtn).not.toBeNull();
    act(() => {
      routeBtn!.click();
    });
    expect(onJumpToRoute).toHaveBeenCalledTimes(1);
    expect(onJumpToRoute.mock.calls[0][0]).toBeTruthy();
    expect(onJumpToRoute.mock.calls[0][1]).toBeTruthy();
  });

  it('renders synergy pair linkage cards and highlights linked timeline slots on chip select', () => {
    const hero = lite.heroes.find(h => h.id === 'arc_warden') ?? lite.heroes[0];
    const heroDetail = full.heroDetails[hero.id] ?? null;

    const root = mount(
      h(BuildRoutePanel, {
        lang: 'zh',
        hero,
        heroDetail,
        catalog: lite,
        catalogFull: full,
        state: makeEmptyState(),
        trackedRouteId: null,
        onTrackRoute: () => {},
        onInspect: () => {},
        onStamp: () => {},
        onOpenOverlay: () => {},
      }),
    );

    expect(root.querySelector('.mv-synergy-pair')).not.toBeNull();
    expect(root.querySelector('.mv-synergy-link-icon')?.textContent).toContain('⟷');

    const chip = root.querySelector<HTMLButtonElement>('.mv-souv-chip');
    expect(chip).not.toBeNull();
    act(() => {
      chip!.click();
    });

    expect(root.querySelectorAll('.mv-rslot.is-synergy-linked').length).toBeGreaterThan(0);
  });
});
