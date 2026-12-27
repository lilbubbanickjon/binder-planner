'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const CardInfo = require('../server/cardinfo.js');

// a pretend TCGdex: one English set, one Japanese set
const DB = {
  '/en/sets': [{ id: 'me06', name: 'Delta Reign', cardCount: { official: 103, total: 130 } }, { id: 'sv08', name: 'Surging Sparks', cardCount: { official: 191, total: 252 } }],
  '/en/sets/me06': { id: 'me06', cards: [{ id: 'me06-029', localId: '029', name: 'Snorunt', image: 'https://assets.tcgdex.net/en/me/me06/029' }, { id: 'me06-030', localId: '030', name: 'Froslass' }] },
  '/en/cards/me06-029': { rarity: 'Common', variants: { normal: true, reverse: true, holo: false } },
  '/ja/sets': [{ id: 'SV6a', name: 'ナイトワンダラー', cardCount: { official: 64 } }],
  '/ja/sets/SV6a': { cards: [{ id: 'SV6a-012', localId: '012', name: 'ヤミラミ' }] },
};
const calls = [];
const fakeFetch = async url => { const p = url.replace('https://x/v2', ''); calls.push(p); const b = DB[p]; return { ok: !!b, status: b ? 200 : 404, json: async () => b } };

test('ids match across Dex and TCGdex spellings', () => {
  const { normId } = CardInfo('/tmp');
  assert.equal(normId('sv8'), normId('sv08'));
  assert.equal(normId('me25'), normId('me02.5'));
  assert.equal(normId('sv3pt5'), normId('sv03.5'));
  assert.equal(normId('jpn_sv6a'), normId('SV6a'));
});

test('looks up names, rarity and versions, and caches them', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-'));
  const ci = CardInfo(dir, fakeFetch, 'https://x/v2');
  const r = await ci.lookup({ loc: 'en', set: 'Delta Reign', code: 'me6', total: 103, nums: [29, 84] });
  assert.equal(r.found, true); assert.equal(r.id, 'me06');
  assert.equal(r.cards[29].name, 'Snorunt'); assert.equal(r.cards[29].rarity, 'Common');
  assert.deepEqual(r.cards[29].variants, { normal: true, reverse: true, holo: false });
  assert.equal(r.cards[84], undefined);                      // not in the set list: stays unknown
  const n = calls.length;
  await ci.lookup({ loc: 'en', set: 'Delta Reign', code: 'me6', total: 103, nums: [29] });
  assert.equal(calls.length, n);                             // second time comes from disk
  const j = await ci.lookup({ loc: 'jp', set: 'Night Wanderer', code: 'jpn_sv6a', total: 64, nums: [12] });
  assert.equal(j.cards[12].name, 'ヤミラミ');
  assert.equal((await ci.lookup({ loc: 'en', set: 'Nope', code: 'zz9', total: 10, nums: [1] })).found, false);
});
