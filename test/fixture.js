// Builds a small Dex-style export (UTF-16 LE, semicolons) so tests never depend on a real collection.
'use strict';
const COLS = ['Type', 'Category', 'Locale', 'Series', 'Set', 'Id', 'Number', 'Name', 'Variant', 'Rarity', 'Illustrator', 'Quantity', 'Note 1', 'Note 2', 'Note 3', 'Note 4', 'Note 5', 'Folder Quantity', 'Position', 'Placeholder', 'Placeholder Kind', 'Rules'];
const card = (o) => ({ Type: 'collection', Category: '', Series: 'Test', Illustrator: '', 'Folder Quantity': '', ...o });
const BASE = [
  card({ Locale: 'International', Set: 'Ascended Heroes', Id: 'me25-55', Number: '55/217', Name: 'Pikachu', Variant: 'Normal', Rarity: 'Common', Quantity: '1' }),
  card({ Locale: 'International', Set: 'Ascended Heroes', Id: 'me25-55', Number: '55/217', Name: 'Pikachu', Variant: 'Reverse Holo', Rarity: 'Common', Quantity: '1' }),
  card({ Locale: 'International', Set: 'Ascended Heroes', Id: 'me25-230', Number: '230/217', Name: 'Pikachu', Variant: 'Holo', Rarity: 'Illustration Rare', Quantity: '1' }),
  card({ Locale: 'International', Set: 'Perfect Order', Id: 'me3-50', Number: '50/88', Name: 'Gengar', Variant: 'Holo', Rarity: 'Rare', Quantity: '1' }),
  card({ Locale: 'International', Set: 'Perfect Order', Id: 'me3-51', Number: '51/88', Name: 'Haunter', Variant: 'Normal', Rarity: 'Uncommon', Quantity: '0' }),
  card({ Locale: 'International', Set: 'Base Set', Id: 'base1-4', Number: '4/102', Name: 'Charizard', Variant: 'Holo', Rarity: 'Rare Holo', Quantity: '1' }),
  card({ Locale: 'International', Set: 'Base Set', Id: 'base1-70', Number: '70/102', Name: 'Clefairy Doll', Variant: 'Normal', Rarity: 'Rare', Quantity: '1' }),
  card({ Locale: 'Japanese', Set: 'MEGA Dream ex', Id: 'jpn_m2a-135', Number: '135/193', Name: 'Tatsugiri', Variant: 'Normal', Rarity: 'Common', Quantity: '1' }),
  card({ Locale: 'Japanese', Set: 'MEGA Dream ex', Id: 'jpn_m2a-136', Number: '136/193', Name: 'Snorlax', Variant: 'Normal', Rarity: '', Quantity: '1' }),
  card({ Locale: 'Korean', Set: 'Korean Set', Id: 'ko-1', Number: '1/100', Name: 'Pikachu', Variant: 'Normal', Rarity: 'Common', Quantity: '1' }),
  { Type: 'standard', Category: 'Master Set', Locale: 'Japanese', Series: 'Test', Set: 'MEGA Dream ex', Id: 'jpn_m2a-135', Number: '135/193', Name: 'Tatsugiri', Variant: 'Normal', Rarity: 'Common', Quantity: '1', 'Folder Quantity': '1' },
  { Type: 'standard', Category: 'Master Set', Locale: 'International', Series: 'Test', Set: 'Twilight Masquerade', Id: 'sv6-131', Number: '131/167', Name: 'Tatsugiri', Variant: 'Normal', Rarity: 'Rare', Quantity: '0', 'Folder Quantity': '1' },
  { Type: 'standard', Category: 'Wishlist', Locale: 'International', Series: 'Test', Set: 'Base Set', Id: 'base1-2', Number: '2/102', Name: 'Blastoise', Variant: 'Holo', Rarity: 'Rare Holo', Quantity: '0', 'Folder Quantity': '1' },
];
function exportCSV(extra = []) {
  const rows = [...BASE, ...extra].map(r => COLS.map(c => String(r[c] ?? '')).map(v => /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v).join(';'));
  const text = [COLS.join(';'), ...rows].join('\r\n');
  return Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(text, 'utf16le')]);
}
module.exports = { exportCSV, card };
