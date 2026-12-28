import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');
const markup = read('public/radar/index.html');
const program = read('public/radar/app.js');
const catalog = JSON.parse(read('data/catalog-lite.json'));
const source = () => JSON.parse(read('public/radar/snapshot.json'));

// Run the distributed script as a static document. There is no browser profile or external service.
async function page(snapshot = source(), hash = '', missing = '', today = '2026-12-27') {
  const doc = new DOMParser().parseFromString(markup, 'text/html');
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    const value = url === './snapshot.json' ? snapshot : url === '../data/catalog-lite.json' ? catalog : null;
    return { ok: url !== missing && value !== null, json: async () => value };
  });
  const location = { hash };
  class Clock extends Date {
    static now() { return Date.parse(today); }
  }
  runInNewContext(program, { document: doc, Option: window.Option, URLSearchParams, location, Date: Clock, fetch });
  await vi.waitFor(() => expect(doc.querySelector('#cards > *')).toBeTruthy(), { interval: 8 });
  const get = (selector: string) => doc.querySelector<HTMLElement>(selector)!;
  const select = (id: string, value: string) => {
    const box = get('#' + id) as HTMLSelectElement;
    box.value = value;
    box.dispatchEvent(new Event(id === 'q' ? 'input' : 'change'));
  };
  return { doc, get, select, fetch };
}

it('shows only manually reviewed links and sends no credentials, parameters or player information', async () => {
  const { doc, fetch, get } = await page();
  expect(fetch.mock.calls).toEqual(['./snapshot.json', '../data/catalog-lite.json'].map(url => [
    url, { credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' },
  ]));
  expect(get('#controls').hidden).toBe(false);
  expect(doc.querySelectorAll('#hero option')).toHaveLength(catalog.heroes.length + 1);
  expect(doc.querySelectorAll('#relic option')).toHaveLength(catalog.souvenirs.length + 1);
  expect(doc.querySelectorAll('.card')).toHaveLength(4);
  expect(get('#check').textContent).toContain('人工选录');
  expect(get('#check').textContent).not.toContain('待复核');
  for (const a of doc.querySelectorAll('a[target="_blank"]')) {
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    expect(a.getAttribute('href')).toMatch(/^https:\/\//);
  }
  expect(get('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')).toContain("connect-src 'self'");
  expect(get('meta[name=referrer]').getAttribute('content')).toBe('no-referrer');
});

it('does not assign an unspecified guide to N4 or to a patch, and handles a deliberate scope change', async () => {
  const { get, doc, select } = await page(source(), '#hero=legion_commander&band=mid');
  expect(get('.empty').textContent).toContain('军团指挥官 · N4 暂无收录');
  get('.empty .outline').click();
  expect(doc.querySelectorAll('.card')).toHaveLength(2);
  select('tier', 'N5+');
  expect(doc.querySelectorAll('.card')).toHaveLength(1);
  select('patch', '7.42');
  expect(doc.querySelectorAll('.card')).toHaveLength(0);
  get('#reset').click();
  select('relic', 'item_dark_carnival_relic_stonehall_gauntlet');
  expect(doc.querySelectorAll('.card')).toHaveLength(1);
  select('q', '石堂城');
  expect(get('.card h2').textContent).toContain('石堂城');
  select('q', 'no-such-card');
  expect(doc.querySelectorAll('.card')).toHaveLength(0);
});

it('keeps search input inert and identifies old editorial review dates', async () => {
  const { doc, get, select, fetch } = await page(source(), '#hero=unknown&band=unknown', '', '2027-02-01');
  expect(get('#check').textContent).toContain('待复核');
  select('q', '<b>text</b>');
  expect(doc.querySelectorAll('.card')).toHaveLength(0);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it.each(['./snapshot.json', '../data/catalog-lite.json'])('does not mix an incomplete bundle when %s fails', async (file) => {
  const { doc, get } = await page(source(), '', file);
  expect(get('#controls').hidden).toBe(true);
  expect(get('.empty').textContent).toContain('校验失败');
  expect(doc.querySelectorAll('.card a')).toHaveLength(0);
});

it.each([
  { url: 'https://example.org/unapproved' },
  { url: 'https://midwaywiki.com/zh/souvenirs?unexpected=1' },
  { extra: 'not reviewed' },
  { heroes: ['nonexistent'] },
  { tiers: ['N5+', 'N5+'] },
  { note: '<span>markup</span>' },
  { patch: ['7.42'] },
  { publishedAt: '2026-02-30' },
])('does not display malformed or unreviewed content %#', async (change) => {
  const data = source();
  Object.assign(data.cards[0], change);
  const { doc, get } = await page(data);
  expect(get('#check').textContent).toContain('暂不可用');
  expect(doc.querySelectorAll('.card')).toHaveLength(0);
});

it('fails closed on an empty index, duplicate articles and unknown top-level data', async () => {
  const data = source();
  for (const entry of [{ ...data, cards: [] }, { ...data, cards: [...data.cards, data.cards[0]] }, { ...data, unknown: [] }]) {
    const { doc, get } = await page(entry);
    expect(get('#controls').hidden).toBe(true);
    expect(doc.querySelectorAll('.card')).toHaveLength(0);
  }
});
