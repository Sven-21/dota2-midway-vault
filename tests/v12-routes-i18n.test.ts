// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  loadInitialLang,
  persistLang,
  pickList,
  pickName,
  pickText,
} from '../src/core/i18n';
import type { CatalogFull, CatalogLite } from '../src/types/schema';

const HTML_TAG_RE = /<[^>]+>/;
const CJK_RE = /[\u4e00-\u9fff]/;

describe('i18n helpers (v1.2)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('defaults to zh and persists lang switches in localStorage', () => {
    expect(loadInitialLang()).toBe('zh');
    persistLang('en');
    expect(window.localStorage.getItem('midway_lang')).toBe('en');
    expect(loadInitialLang()).toBe('en');
    persistLang('zh');
    expect(window.localStorage.getItem('midway_lang')).toBe('zh');
    expect(loadInitialLang()).toBe('zh');
  });

  it('falls back to zh when localStorage has invalid value', () => {
    window.localStorage.setItem('midway_lang', 'jp');
    expect(loadInitialLang()).toBe('zh');
  });

  it('picks localized names, text, and lists with safe fallback', () => {
    const hero = { name: '电炎绝手', nameEn: 'Snapfire' };
    expect(pickName('zh', hero)).toBe('电炎绝手');
    expect(pickName('en', hero)).toBe('Snapfire');
    expect(pickName('en', { name: '无英文名' })).toBe('无英文名');

    expect(pickText('zh', '中文说明', 'English desc')).toBe('中文说明');
    expect(pickText('en', '中文说明', 'English desc')).toBe('English desc');
    expect(pickText('en', '仅中文')).toBe('仅中文');
    expect(pickText('zh', undefined, 'Only EN')).toBe('Only EN');

    expect(pickList('zh', ['一', '二'], ['One', 'Two'])).toEqual(['一', '二']);
    expect(pickList('en', ['一', '二'], ['One', 'Two'])).toEqual(['One', 'Two']);
    expect(pickList('en', ['仅中文'])).toEqual(['仅中文']);
  });
});

const fullPath = 'data/catalog-full.json';
const litePath = 'data/catalog-lite.json';

function shouldCheckV12Data(): boolean {
  if (!existsSync(fullPath) || !existsSync(litePath)) return false;
  const full = JSON.parse(readFileSync(fullPath, 'utf8')) as CatalogFull;
  return Object.values(full.heroDetails).some(h => Array.isArray(h.buildRoutes) && h.buildRoutes.length > 0);
}

describe('v1.2 buildRoutes and Chinese localization contract', () => {
  it.skipIf(!shouldCheckV12Data())('covers all 31 heroes with valid routes, zero dangling IDs, and 100% clean zh descBlocks', () => {
    const lite = JSON.parse(readFileSync(litePath, 'utf8')) as CatalogLite;
    const full = JSON.parse(readFileSync(fullPath, 'utf8')) as CatalogFull;

    const antiqueIds = new Set([
      ...lite.antiques.map(a => a.id),
      ...Object.keys(full.antiqueDetails),
    ]);
    const souvenirIds = new Set([
      ...lite.souvenirs.map(s => s.id),
      ...Object.keys(full.souvenirDetails),
    ]);
    const itemIds = new Set(Object.keys(full.items));
    const componentIds = new Set(Object.keys(full.components));
    const knownSlotIds = new Set([...antiqueIds, ...itemIds, ...componentIds]);

    expect(lite.heroes.length).toBe(31);
    for (const hero of lite.heroes) {
      const detail = full.heroDetails[hero.id];
      expect(detail, `missing heroDetails for ${hero.id}`).toBeTruthy();
      const routes = detail.buildRoutes ?? [];
      expect(routes.length, `${hero.id} should have >= 2 buildRoutes`).toBeGreaterThanOrEqual(2);

      const heroAntiquePool = new Set(hero.antiques);
      for (const route of routes) {
        expect(route.name.trim().length, `${route.id} missing zh name`).toBeGreaterThan(0);
        expect(route.nameEn.trim().length, `${route.id} missing en name`).toBeGreaterThan(0);
        expect(route.stages.antiques.length, `${route.id} should have >= 2 antique slots`).toBeGreaterThanOrEqual(2);

        for (const slot of route.stages.antiques) {
          expect(antiqueIds.has(slot.id), `${route.id} antique slot ${slot.id} missing`).toBe(true);
          expect(
            heroAntiquePool.has(slot.id) || antiqueIds.has(slot.id),
            `${route.id} antique slot ${slot.id} invalid`,
          ).toBe(true);
        }

        const allSlots = [
          ...route.stages.early,
          ...route.stages.antiques,
          ...route.stages.late,
        ];
        for (const slot of allSlots) {
          expect(knownSlotIds.has(slot.id), `dangling BuildSlot.id "${slot.id}" in ${route.id}`).toBe(true);
        }

        for (const sid of route.keySouvenirs) {
          expect(souvenirIds.has(sid), `dangling keySouvenir "${sid}" in ${route.id}`).toBe(true);
        }
      }
    }

    const antiqueEntries = Object.entries(full.antiqueDetails);
    expect(antiqueEntries.length).toBe(31);
    for (const [id, detail] of antiqueEntries) {
      expect(detail.descBlocks.length, `antique ${id} empty descBlocks`).toBeGreaterThan(0);
      expect(
        detail.descBlocks.some(block => CJK_RE.test(block)),
        `antique ${id} descBlocks missing Chinese text`,
      ).toBe(true);
      for (const text of [detail.summary, ...detail.descBlocks, ...detail.notes]) {
        expect(HTML_TAG_RE.test(text), `antique ${id} contains raw HTML: ${text}`).toBe(false);
      }
    }

    const souvenirEntries = Object.entries(full.souvenirDetails);
    expect(souvenirEntries.length).toBe(186);
    for (const [id, detail] of souvenirEntries) {
      expect(detail.descBlocks.length, `souvenir ${id} empty descBlocks`).toBeGreaterThan(0);
      expect(
        detail.descBlocks.some(block => CJK_RE.test(block)),
        `souvenir ${id} descBlocks missing Chinese text`,
      ).toBe(true);
      for (const text of [detail.summary, ...detail.descBlocks]) {
        expect(HTML_TAG_RE.test(text), `souvenir ${id} contains raw HTML: ${text}`).toBe(false);
      }
      for (const aug of detail.augments) {
        expect(HTML_TAG_RE.test(aug.name), `souvenir ${id} augment name has HTML`).toBe(false);
        expect(HTML_TAG_RE.test(aug.desc), `souvenir ${id} augment desc has HTML`).toBe(false);
      }
    }
  });
});
