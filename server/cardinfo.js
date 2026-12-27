'use strict';
// Names and versions for cards Dex has never listed, from TCGdex (api.tcgdex.net, free, no key).
// Everything is cached under DATA/cardinfo, so each set is fetched once.
const path = require('path'), fsp = require('fs').promises;
const LANG = { en: 'en', jp: 'ja' };

// Dex codes vs TCGdex ids: sv8 ~ sv08, me25 ~ me02.5, sv3pt5 ~ sv03.5, jpn_sv6a ~ SV6a
const normId = s => String(s || '').toLowerCase().replace(/^jpn_/, '').replace(/pt|\./g, '').replace(/([a-z])0+(\d)/g, '$1$2');
const normName = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

module.exports = function cardinfo(dir, fetchFn = globalThis.fetch, api = process.env.CARDINFO_API || 'https://api.tcgdex.net/v2') {
  async function get(url) {
    const r = await fetchFn(url, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'binder-planner (self-hosted)' } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error('TCGdex answered ' + r.status);
    return r.json();
  }
  async function cached(file, maxAge, load) {
    const f = path.join(dir, file.replace(/[^\w.-]/g, '_'));
    try { const st = await fsp.stat(f); if (Date.now() - st.mtimeMs < maxAge) return JSON.parse(await fsp.readFile(f, 'utf8')) } catch {}
    const v = await load();
    await fsp.mkdir(dir, { recursive: true }); await fsp.writeFile(f, JSON.stringify(v));
    return v;
  }
  async function pool(list, n, fn) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) await fn(list[i++]) })) }

  async function findSet(lang, set, code, total) {
    const all = (await cached(`sets-${lang}.json`, 7 * 864e5, () => get(`${api}/${lang}/sets`))) || [];
    const cand = [...all.filter(s => normId(s.id) === normId(code)), ...all.filter(s => normName(s.name) === normName(set))];
    return cand.find(s => s.cardCount && s.cardCount.official === total) || cand[0] || null;
  }

  async function lookup({ loc, set, code, total, nums }) {
    const lang = LANG[loc];
    if (!lang || typeof set !== 'string' || !Array.isArray(nums)) throw new Error('Bad request');
    const s = await findSet(lang, set, code, +total || 0);
    if (!s) return { found: false };
    const full = await cached(`set-${lang}-${s.id}.json`, 3 * 864e5, () => get(`${api}/${lang}/sets/${encodeURIComponent(s.id)}`));
    const want = new Set(nums.map(Number)), cards = {};
    for (const c of (full && full.cards) || []) { const n = parseInt(c.localId, 10); if (want.has(n)) cards[n] = { name: c.name, image: c.image || '', id: c.id } }
    // rarity and versions need one request per card: a few at a time, cached for a month
    await pool(Object.values(cards), 6, async c => {
      try { const d = await cached(`card-${lang}-${c.id}.json`, 30 * 864e5, () => get(`${api}/${lang}/cards/${encodeURIComponent(c.id)}`)); if (d) { c.rarity = d.rarity || ''; c.variants = d.variants || null } } catch {}
    });
    return { found: true, id: s.id, name: s.name, cards };
  }
  return { lookup, normId };
};
