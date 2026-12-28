// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { JSDOM, VirtualConsole } from 'jsdom';
import { afterEach, expect, it } from 'vitest';

const html = readFileSync('public/r6/index.html', 'utf8');
const pages = [];
afterEach(() => {
  for (const { window, errors } of pages.splice(0)) {
    window.close();
    expect(errors).toEqual([]);
  }
});

function load(hash = '') {
  const errors = [];
  const console = new VirtualConsole();
  console.on('jsdomError', e => errors.push(e.message));
  const { window } = new JSDOM(html, {
    url: 'https://example.org/dota2-midway-vault/r6/index.html' + hash,
    runScripts: 'outside-only', virtualConsole: console
  });
  pages.push({ window, errors });
  const doc = window.document;
  window.TextDecoder = TextDecoder;
  const q = key => doc.querySelector(key);
  const all = key => [...doc.querySelectorAll(key)];
  const script = q('script:not([type])').textContent;
  const hash64 = createHash('sha256').update(script).digest('base64');
  expect(q('[http-equiv]').content).toContain("script-src 'sha256-" + hash64 + "'");
  window.eval(script);
  const click = key => q(key).click();
  const change = (key, value) => {
    q(key).value = String(value);
    q(key).dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  const stage = async data => {
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    const file = { name: 'test.json', size: bytes.length, arrayBuffer: async () => bytes.buffer };
    const e = new window.Event('drop', { cancelable: true, bubbles: true });
    Object.defineProperty(e, 'dataTransfer', { value: { files: [file] } });
    q('#drop').dispatchEvent(e);
    await new Promise(resolve => setImmediate(resolve));
  };
  return { q, all, click, change, stage };
}

it('publishes only synthetic examples and blocks outbound report or storage access', () => {
  const { q, all } = load();
  expect(q('[http-equiv]').content).toContain("connect-src 'none'");
  expect(q('[http-equiv]').content).toContain("form-action 'none'");
  expect(html).not.toMatch(/https?:|fetch\s*\(|WebSocket|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|indexedDB|document\.cookie|itemClock|account_id|steam_id|[0-9]{10,}/i);
  expect(all('form,iframe,object,embed,[src]')).toHaveLength(0);
  expect(all('a').map(a => a.getAttribute('href'))).toEqual(['../', '../credits.txt']);
  const sample = JSON.parse(q('#demoData').textContent);
  const trace = JSON.parse(q('#traces').textContent);
  expect(sample.source).toBe('synthetic');
  expect(trace.kind).toBe('synthetic');
  expect(trace.rows).toHaveLength(2);
  expect(JSON.stringify([sample, trace])).not.toMatch(/match_id|nickname|steam|friend|account|uid|token|password/i);
  expect(Object.keys(JSON.parse(q('#book').textContent).heroes)).toHaveLength(31);
});

it('starts without login and keeps filtered teams and same-second events separate', () => {
  const { q, all, change, click } = load();
  expect(q('#scope').textContent).toContain('模拟对局');
  expect(q('#roster').textContent).toContain('523,987');
  expect(q('#events').textContent).toContain('同秒');
  change('#heroFilter', 104);
  change('#diffFilter', 'mid');
  expect(all('[data-at]')).toHaveLength(1);
  change('#diffFilter', 'high');
  expect(q('.faces b').textContent).toBe('军团指挥官');
  click('[data-metric="1"]');
  expect(q('#roster').textContent).toContain('治疗合计 未采集');
  change('#diffFilter', 'low');
  expect(q('#events')).toBeNull();
  click('#resetFilter');
  expect(all('[data-at]')).toHaveLength(2);
});

it('shows synthetic N4 deltas and first sighting without guessing purchases', () => {
  const { q, click, change } = load('#n4');
  expect(q('#scope').textContent).toContain('模拟快照');
  expect(q('#added').textContent).toContain('闪烁匕首');
  click('[data-slot="2"]');
  expect(q('#pin').textContent).toContain('R5 首见');
  change('#record', 1);
  expect(q('#added').textContent).toContain('未观察到');
  expect(q('[data-slot="5"]').disabled).toBe(true);
  expect(q('#events')).toBeNull();
});

it('keeps only selected members after explicit consent and clears on request', async () => {
  const { q, all, stage, click } = load('#mine');
  click('#trySample');
  expect(all('[data-game]:checked')).toHaveLength(0);
  const players = [{ player_slot: 0, hero_id: 104, deaths: 0, item_0: 0,
    purchase_log: [{ time: -9, key: 'boots' }, { time: 120, key: 'blink' }] },
    { player_slot: 1, hero_id: 2 }];
  const game = { game_mode: 19, lobby_type: 12, duration: 100, players };
  await stage(game);
  click('[data-game]');
  click('#confirm');
  expect(q('#info').textContent).toContain('授权');
  click('#auth');
  q('#mid0').value = '01';
  click('#confirm');
  expect(q('#info').textContent).toContain('无效');
  q('#mid0').value = '7';
  click('#confirm');
  expect(q('#events').textContent).toContain('开局前');
  expect(q('#events').textContent).toContain('超出局长');
  expect(q('#gear').textContent).toContain('空格');
  expect(q('#results').textContent).not.toContain('斧王');
  expect(q('#choices').textContent).toBe('');
  const good = q('#results').textContent;
  await stage({ ...game, nickname: 'synthetic' });
  expect(q('#results').textContent).toBe(good);
  expect(q('#pending').hidden).toBe(true);
  click('#clear');
  expect(q('#results').textContent).toBe('');
});
