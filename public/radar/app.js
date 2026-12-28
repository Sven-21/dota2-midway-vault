(() => {
  'use strict';
  const byId = (id) => document.getElementById(id);
  const tiers = ['N1–3', 'N4', 'N5+'];
  const bands = new Map([['low', tiers[0]], ['mid', tiers[1]], ['high', tiers[2]]]);
  const allowed = [
    /^https:\/\/www\.bilibili\.com\/video\/BV[a-zA-Z0-9]{10}\/$/,
    /^https:\/\/riggola\.github\.io\/midway-of-madness\/$/,
    /^https:\/\/steamcommunity\.com\/sharedfiles\/filedetails\/\?id=\d{5,12}$/,
    /^https:\/\/midwaywiki\.com\/zh\/souvenirs$/,
  ];
  const node = (tag, cls, content) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (content !== undefined) el.textContent = content;
    return el;
  };
  const resetIds = ['q', 'hero', 'relic', 'tier', 'patch'];
  const options = (id, label, pairs) => {
    const select = byId(id);
    select.replaceChildren(new Option(label, ''));
    for (const [key, name] of pairs) select.append(new Option(name, key));
  };
  const byName = (list) => list.map((item) => [item.id, item.name]).sort((a, b) => a[1].localeCompare(b[1], 'zh-CN'));
  const exactKeys = (obj, list) => obj && typeof obj === 'object' && !Array.isArray(obj)
    && Object.keys(obj).sort().join('|') === list;
  const safeText = (s) => typeof s === 'string' && s.length > 0 && s.length <= 220 && !/[<>@\p{Cc}\p{Cf}]|https?:|\d{7,}/iu.test(s);
  const validDay = (day) => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
    && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
  const read = async (path) => {
    const res = await fetch(path, {credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer'});
    if (!res.ok) throw Error('Index unavailable');
    return res.json();
  };

  async function start() {
    const snapshot = await read('./snapshot.json');
    const catalog = await read('../data/catalog-lite.json');
    const heroes = new Map(catalog.heroes.map((row) => [row.id, row]));
    const relics = new Map(catalog.souvenirs.map((row) => [row.id, row]));
    const { cards, reviewedOn } = snapshot;
    const ids = (values, check) => Array.isArray(values) && values.length === new Set(values).size && values.every(check);
    if (!exactKeys(snapshot, 'cards|reviewedOn|schema') || snapshot.schema !== 'midway.guide-links/v1' || !validDay(reviewedOn)
      || !Array.isArray(cards) || !cards.length || cards.length > 250 || new Set(cards.map((c) => c.url)).size !== cards.length
      || !cards.every((c) => exactKeys(c, 'evidence|heroes|note|patch|publishedAt|relics|source|tiers|title|url')
        && [c.title, c.note, c.source, c.evidence].every(safeText)
        && (c.publishedAt === null || (validDay(c.publishedAt) && c.publishedAt <= reviewedOn))
        && (c.patch === null || (typeof c.patch === 'string' && /^\d{1,2}\.\d{1,2}[a-z]?$/.test(c.patch)))
        && typeof c.url === 'string' && !/\s/.test(c.url) && allowed.some((pattern) => pattern.test(c.url))
        && ids(c.heroes, (h) => heroes.has(h)) && ids(c.relics, (r) => relics.has(r))
        && ids(c.tiers, (tier) => tiers.includes(tier)))) throw Error('Invalid guide index');

    const age = Date.now() - Date.parse(reviewedOn);
    const dated = !Number.isFinite(age) || age < 0 || age > 14 * 86400000;
    byId('check').textContent = '人工选录 · ' + reviewedOn + (dated ? ' · 待复核' : '');
    const add = (card) => {
      const el = node('article', 'card');
      const byline = node('div', 'byline');
      const portrait = heroes.get(card.heroes[0]);
      if (portrait) {
        const pic = node('span', 'portrait');
        const sprite = node('span', 'cropper');
        const rect = portrait.sprite;
        const sheet = catalog.sheets.heroes;
        sprite.style.backgroundPosition = (100 * rect.x / (sheet.width - rect.w)) + '% '
          + (100 * rect.y / (sheet.height - rect.h)) + '%';
        pic.setAttribute('aria-hidden', 'true');
        pic.append(sprite);
        byline.append(pic);
      } else {
        const glyph = node('span', 'glyph', card.relics.length ? '藏' : '册');
        glyph.setAttribute('aria-hidden', 'true');
        byline.append(glyph);
      }
      const heading = node('div');
      heading.append(node('div', 'label', card.source), node('h2', '', card.title));
      byline.append(heading);
      const tags = node('div', 'tagline');
      for (const tag of [...card.heroes.map((h) => heroes.get(h).name), ...card.relics.map((r) => relics.get(r).name),
        ...card.tiers, card.patch || '补丁待核']) tags.append(node('span', 'tag', tag));
      const bottom = node('div', 'bottom');
      const link = node('a', 'out', '打开原文 ↗');
      link.href = card.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      bottom.append(node('span', 'meta', card.evidence + ' · ' + (card.publishedAt || '日期待核')), link);
      el.append(byline, tags, node('p', 'note', card.note), bottom);
      return el;
    };
    const reset = () => {
      for (const id of resetIds) byId(id).value = '';
      render();
    };
    function render() {
      const [q, hero, relic, tier, patch] = resetIds.map((id) => byId(id).value.trim());
      for (const id of resetIds.slice(1)) byId(id).classList.toggle('picked', !!byId(id).value);
      const found = cards.filter((card) => {
        if ((hero && !card.heroes.includes(hero)) || (relic && !card.relics.includes(relic))
          || (tier && !card.tiers.includes(tier)) || (patch && (card.patch || '?') !== patch)) return false;
        const terms = [card.title, card.source, card.note, card.patch || '', ...card.tiers,
          ...card.heroes.map((h) => heroes.get(h).name), ...card.relics.map((r) => relics.get(r).name)];
        return terms.join(' ').toLowerCase().includes(q.toLowerCase());
      });
      byId('count').textContent = found.length + ' / ' + cards.length + ' 条资料';
      const list = byId('cards');
      list.replaceChildren(...found.map(add));
      if (found.length) return;
      const empty = node('div', 'empty');
      const scope = [heroes.get(hero)?.name, relics.get(relic)?.name, tier, patch === '?' ? '补丁待核' : patch]
        .filter(Boolean).join(' · ');
      empty.append(node('b', '', (scope ? scope + ' ' : '') + '暂无收录'),
        node('p', '', patch ? '缺少补丁依据的资料不会归入指定版本。' : '未标难度的攻略只在「全部难度」中显示。'));
      if (tier && hero) {
        const relax = node('button', 'outline', '保留英雄，放宽难度');
        relax.onclick = () => { byId('tier').value = ''; render(); };
        empty.append(relax);
      }
      const all = node('button', 'text', '查看全部资料');
      all.onclick = reset;
      empty.append(all);
      list.append(empty);
    }
    options('hero', '全部英雄', byName(catalog.heroes));
    options('relic', '全部纪念品', byName(catalog.souvenirs));
    options('tier', '全部难度', tiers.map((t) => [t, t]));
    const patches = new Set(['7.42', ...cards.map((c) => c.patch).filter(Boolean)]);
    options('patch', '全部补丁', [['?', '补丁待核'], ...[...patches].map((p) => [p, p])]);
    const params = new URLSearchParams(location.hash.slice(1));
    if (heroes.has(params.get('hero'))) byId('hero').value = params.get('hero');
    if (relics.has(params.get('relic'))) byId('relic').value = params.get('relic');
    byId('tier').value = bands.get(params.get('band')) || '';
    for (const id of resetIds) byId(id).addEventListener(id === 'q' ? 'input' : 'change', render);
    byId('reset').onclick = reset;
    render();
    byId('controls').hidden = false;
  }

  start().catch(() => {
    byId('controls').hidden = true;
    byId('check').textContent = '资料暂不可用';
    byId('count').textContent = '';
    const retry = node('button', 'outline', '重新读取');
    retry.onclick = () => location.reload();
    const hint = node('div', 'empty');
    hint.append(node('p', '', '索引缺失或校验失败。请联网后再试。'), retry);
    byId('cards').replaceChildren(hint);
  });
})();
