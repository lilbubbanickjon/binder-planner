'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const P = require('../public/picker.js');
const { exportCSV, card } = require('./fixture.js');
const D = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'data', 'pokedex.json'), 'utf8'));
const SP = name => D.en.indexOf(name) + 1;

test('reads a UTF-16 Dex export and keeps owned cards only', () => {
  const x = P.readExport(exportCSV());
  assert.equal(x.C.length, 8);                                   // 10 collection rows: Haunter has qty 0, Korean is skipped
  assert.deepEqual(x.skipped, { Korean: 1 });
  assert.equal(x.names['en|Perfect Order|51'], 'Haunter');        // names include unowned cards
  assert.deepEqual(x.V['en|Perfect Order|51'], ['Normal']);       // versions Dex lists, owned or not
  assert.equal(x.folders['Master Set'].length, 2);
  assert.equal(x.folders.Wishlist.length, 1);
});

test('rejects files that are not Dex exports', () => {
  assert.throws(() => P.readExport(Buffer.from('a,b\n1,2')), /doesn’t look like a Dex/);
});

test('ranks IR above reverse holo above normal, best = 100%', () => {
  const x = P.readExport(exportCSV()), A = P.analyse(x.C, D.en);
  const L = A.en[SP('Pikachu')];
  assert.deepEqual(L.map(o => o.label + ' ' + o.variant), ['IR Holo', 'C Reverse Holo', 'C Normal']);
  assert.equal(L[0].fit, 100);
  assert.ok(L[1].fit < 100 && L[2].fit < L[1].fit);
});

test('a single option is always 100%', () => {
  const A = P.analyse(P.readExport(exportCSV()).C, D.en);
  assert.equal(A.en[SP('Gengar')][0].fit, 100);
});

test('vintage cards stay in the vintage binders, trainers never match a Pokémon', () => {
  const A = P.analyse(P.readExport(exportCSV()).C, D.en);
  assert.equal(A.en[SP('Charizard')], undefined);
  assert.ok(A.vintage.BS4 && A.vintage.BS70);
  assert.equal(A.en[SP('Clefairy')], undefined);
});

test('complete-set main cards become "if spare"; secret rares stay free', () => {
  const A = P.analyse(P.readExport(exportCSV()).C, D.en, { complete: ['en|Ascended Heroes'] });
  const L = A.en[SP('Pikachu')];
  assert.equal(L.find(o => o.label === 'IR').tier, 0);
  // the box holds one of every version, so normal + reverse holo of the same number are both in the box
  assert.ok(L.filter(o => o.label === 'C').every(o => o.tier === 2));
});

test('cards in a Dex folder are reserved for that folder', () => {
  const x = P.readExport(exportCSV());
  const A = P.analyse(x.C, D.en, { reserved: P.reservedFrom(x.folders) });
  const t = A.jp[SP('Tatsugiri')][0];
  assert.equal(t.tier, 2); assert.equal(t.folder, 'Master Set');
  assert.match(t.parts.join(' '), /Master Set/);
  assert.notEqual(A.jp[SP('Snorlax')][0].tier, 2);              // not in a folder → free
});

test('wishlist rows map to Pokémon', () => {
  const x = P.readExport(exportCSV());
  const A = P.analyse(x.C, D.en, { wishlist: x.folders.Wishlist });
  assert.equal(A.wish.en[SP('Blastoise')][0].set, 'Base Set');
});

test('custom weights change the order', () => {
  const C = P.readExport(exportCSV()).C;
  const A = P.analyse(C, D.en, { weights: { IR: 10 } });
  assert.equal(A.en[SP('Pikachu')][0].variant, 'Reverse Holo');
});

test('rarity bonus is smooth, not stepped', () => {
  const C = P.readExport(exportCSV()).C, A = P.analyse(C, D.en);
  const ir = A.en[SP('Pikachu')][0];
  assert.equal(ir.bonus, 6);                                    // owning 1 IR gets the full bonus
});

test('diff reports added and removed cards', () => {
  const a = P.readExport(exportCSV()).C;
  const b = P.readExport(exportCSV([card({ Locale: 'International', Set: 'Perfect Order', Id: 'me3-51', Number: '51/88', Name: 'Haunter', Variant: 'Normal', Rarity: 'Uncommon', Quantity: '1' })])).C;
  const d = P.diff(a, b);
  assert.equal(d.added, 1); assert.equal(d.removed, 0); assert.deepEqual(d.bySet, { 'en|Perfect Order': 1 });
});

test('set bonus lifts a set’s regular cards, not its special rares', () => {
  const x = P.readExport(exportCSV());
  const base = P.analyse(x.C, D.en, {}), key = Object.values(base.cards).find(o => !o.spec).key;
  const lifted = P.analyse(x.C, D.en, { weights: { sets: { [key]: 25 } } });
  for (const id in base.cards) {
    const a = base.cards[id], b = lifted.cards[id];
    if (a.score == null) continue;
    if (a.key === key && !a.spec) assert.ok(b.score > a.score, id);
    else assert.equal(b.score, a.score, id);
  }
});

test('Master Ball patterns and 30th Anniversary stamps get their own scores; jumbo cards are skipped', () => {
  const head = 'Type;Category;Locale;Series;Set;Id;Number;Name;Variant;Rarity;Illustrator;Quantity;Note 1;Note 2;Note 3;Note 4;Note 5;Folder Quantity;Position;Placeholder;Placeholder Kind;Rules';
  const row = (set, id, num, name, variant, rar) => ['collection', '', 'Japanese', 'S', set, id, num, name, variant, rar, '', '1', '', '', '', '', '', '', '', '', '', ''].join(';');
  const csv = [head, row('Terastal Festival ex', 'sv8a', '123/187', 'Miraidon', 'Master Ball Holo', 'No Rarity'), row('Terastal Festival ex', 'sv8a', '50/187', 'Miraidon', 'Holo', 'No Rarity'),
    row('MEGA Promos', 'mp', '101', 'Bulbasaur', '30th Anniversary', 'Promo'), row('Scarlet ex', 'sv1s', '1/78', 'Bulbasaur', 'Jumbo', 'Common')].join('\n');
  const A = P.analyse(P.readExport(Buffer.from('\ufeff' + csv, 'utf16le')).C, D.en, {});
  const M = A.jp[SP('Miraidon')], B = A.jp[SP('Bulbasaur')];
  assert.equal(M[0].variant, 'Master Ball Holo'); assert.equal(M[0].base, P.WEIGHTS.master);
  assert.equal(B.length, 1); assert.equal(B[0].base, P.WEIGHTS.stamp);       // the jumbo never shows up
});

test('Gym Heroes and Wizards promos are read into the vintage folders, promos by number alone', () => {
  const head = 'Type;Category;Locale;Series;Set;Id;Number;Name;Variant;Rarity;Illustrator;Quantity;Note 1;Note 2;Note 3;Note 4;Note 5;Folder Quantity;Position;Placeholder;Placeholder Kind;Rules';
  const row = (set, id, num, name, variant) => ['collection', '', 'International', 'Base', set, id, num, name, variant, 'Promo', '', '1', '', '', '', '', '', '', '', '', '', ''].join(';');
  const csv = [head, row('Wizards Black Star Promos', 'basep', '2', 'Electabuzz', 'Normal'), row('Wizards Black Star Promos', 'basep', '', 'Ancient Mew', 'Normal'),
    row('Gym Heroes', 'gym1', '6/132', "Lt. Surge's Electabuzz", 'Holo')].join('\n');
  const A = P.analyse(P.readExport(Buffer.from('\ufeff' + csv, 'utf16le')).C, D.en, {});
  assert.deepEqual(A.vintage.PR2, ['Normal']); assert.deepEqual(A.vintage.PR54, ['Normal']); assert.deepEqual(A.vintage.G16, ['Holo']);
});
