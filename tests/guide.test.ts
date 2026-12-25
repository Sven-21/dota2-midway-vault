import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { CatalogFull, CatalogLite } from '../src/types/schema';
import { chooseBuild, guideUrl, requestedGuide } from '../src/core/guide';
import { PUBLIC_HOME } from '../src/core/share';

const lite: CatalogLite = JSON.parse(readFileSync('data/catalog-lite.json', 'utf8'));
const full: CatalogFull = JSON.parse(readFileSync('data/catalog-full.json', 'utf8'));
const routes = full.heroDetails.arc_warden.buildRoutes!;

describe('Session builds and mobile links', () => {
  it('resolves all 93 build links to their own hero without leaking private paths, overlays or saves', () => {
    const seen = new Set<string>();
    for (const hero of lite.heroes) {
      const all = full.heroDetails[hero.id].buildRoutes!;
      for (const route of all) {
        const url = guideUrl(route.id, 'file:///private/my-collection.html?mode=overlay#c=private');
        expect(url).toBe(PUBLIC_HOME + '?build=' + route.id);
        expect(requestedGuide(url, lite.heroes)).toEqual({ hero: hero.id, id: route.id });
        expect(chooseBuild(all, route.id, all[0].id)).toBe(route);
        seen.add(route.id);
      }
    }
    expect(seen.size).toBe(93);
  });
  it('separates the build being read from the tracked build and falls back for an old link', () => {
    expect(chooseBuild(routes, routes[2].id, routes[1].id)).toBe(routes[2]);
    expect(chooseBuild(routes, 'old', routes[1].id)).toBe(routes[1]);
    expect(chooseBuild(routes, null, 'old')).toBe(routes[0]);
    expect(chooseBuild(undefined)).toBeNull();
  });
  it('gives read-only compare links precedence and rejects malformed or unknown heroes', () => {
    expect(requestedGuide(PUBLIC_HOME + '?build=' + routes[0].id + '#c=abc', lite.heroes)).toBeNull();
    for (const query of ['missing__build', 'arc_warden__%3C', 'arc_warden__x&build=arc_warden__y', '']) {
      expect(requestedGuide(PUBLIC_HOME + '?build=' + query, lite.heroes)).toBe(false);
    }
  });
  it('does not suggest unavailable limited offers', () => {
    const late = (hero: string, routeId: string) => full.heroDetails[hero].buildRoutes!
      .find(r => r.id === hero + '__' + routeId)!.stages.late.map(s => s.id);
    expect(late('muerta', 'calling_frost_control')).not.toContain('item_guardian_greaves');
    expect(late('troll_warlord', 'fervor_battle_cleave')).not.toContain('item_assault');
  });
});

it('lists only sourced event notes and separates rolled affixes from direct upgrades', () => {
  const notes = Object.values(full.heroDetails).flatMap(d => d.eventUpgrades ?? []);
  expect(notes).toHaveLength(40);
  expect(notes.every(n => n.text && n.textEn)).toBe(true);
  expect(full.heroDetails.kunkka.eventUpgrades?.find(n => n.kind === 'scepter')).toMatchObject({ affix: true });
  expect(full.heroDetails.legion_commander.eventUpgrades?.find(n => n.kind === 'shard')).toMatchObject({ affix: false });
  expect(full.heroDetails.void_spirit.eventUpgrades?.[0].text).toContain('共鸣脉冲');
});

it('retains three Power Treads branches and resolves English recipe and ability text', () => {
  const branches = full.items.item_power_treads.recipes!;
  expect(branches.map(b => b.components.at(-1))).toEqual(['item_belt_of_strength', 'item_robe', 'item_boots_of_elves']);
  expect(branches.every(b => b.scrollCost === 0)).toBe(true);
  const descriptions = Object.values(full.items).flatMap(i => i.descBlocksEn ?? []).join(' ');
  expect(descriptions).not.toMatch(/\b[A-Za-z]+_[A-Za-z]|%[A-Za-z_]+%/);
  expect(full.items.item_shivas_guard.descBlocksEn?.join(' ')).toContain('by 30%');
  expect(full.items.item_soul_ring.descBlocksEn?.join(' ')).toContain('170 health');
});
