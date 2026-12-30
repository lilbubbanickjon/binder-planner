// Picker: Dex export -> best card per binder pocket.
// Pure functions, no DOM. Loaded by the browser (window.Picker) and by the server/tests (require).
(function (root) {
'use strict';

const LOCALES = { International: 'en', English: 'en', Japanese: 'jp' };
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’`]/g, "'").replace(/\s+(?=[♀♂])/g, '').toLowerCase();

/* ---------- reading the export ---------- */
function decode(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b.subarray(2));
  if (b.length > 1 && b[1] === 0 && b[0] !== 0) return new TextDecoder('utf-16le').decode(b);
  return new TextDecoder('utf-8').decode(b).replace(/^\uFEFF/, '');
}
function parse(text) {
  const nl = text.indexOf('\n'), first = nl < 0 ? text : text.slice(0, nl);
  const d = first.split(';').length > first.split(',').length ? ';' : ',';
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++ } else q = false } else f += c }
    else if (c === '"') q = true;
    else if (c === d) { row.push(f); f = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); f = ''; if (row.length > 1 || row[0]) rows.push(row); row = [] }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row) }
  if (!rows.length) return [];
  const h = rows.shift().map(x => x.trim());
  return rows.map(r => Object.fromEntries(h.map((k, i) => [k, (r[i] || '').trim()])));
}
const NEED = ['Type', 'Locale', 'Set', 'Id', 'Number', 'Name', 'Variant', 'Rarity', 'Quantity'];
// Collection rows we keep: [loc, set, code, number, name, variant, rarity, qty]
function compact(rows) {
  if (!rows.length || !NEED.every(k => k in rows[0]))
    throw new Error('This doesn’t look like a Dex collection export (missing ' + NEED.filter(k => !(k in (rows[0] || {}))).join(', ') + ').');
  const out = [], skipped = {};
  for (const r of rows) {
    if (r.Type !== 'collection') continue;
    const loc = LOCALES[r.Locale];
    if (!loc) { skipped[r.Locale || '(blank)'] = (skipped[r.Locale || '(blank)'] || 0) + 1; continue }
    out.push([loc, r.Set, r.Id.replace(/-[^-]*$/, ''), r.Number, r.Name, r.Variant, r.Rarity, +r.Quantity || 0]);
  }
  out.skipped = skipped;
  return out;
}
// Dex folders ("standard" rows), e.g. Wishlist: {name: [[loc,set,code,num,name,variant,qtyOwned,inFolder]]}
function folders(rows) {
  const f = {};
  for (const r of rows) {
    if (r.Type === 'collection' || !r.Category) continue;
    const loc = LOCALES[r.Locale]; if (!loc) continue;
    (f[r.Category] || (f[r.Category] = [])).push([loc, r.Set, (r.Id || '').replace(/-[^-]*$/, ''), r.Number, r.Name, r.Variant, +r.Quantity || 0, +r['Folder Quantity'] || 0]);
  }
  return f;
}
// One call for the whole file: what the server stores and the browser keeps.
function readExport(buf) {
  const rows = parse(decode(buf)), all = compact(rows);
  const C = all.filter(r => r[7] > 0);
  // names for every numbered card Dex listed (owned or not) — labels missing cards
  const names = {};
  // and every version Dex lists for each numbered card, owned or not — the checklist for a master-set box
  const V = {};
  for (const r of all) { const m = r[3].match(/^(\d+)\s*\/\s*\d+$/); if (!m) continue; const k = r[0] + '|' + r[1] + '|' + (+m[1]); names[k] = r[4]; const l = V[k] || (V[k] = []); if (!l.includes(r[5])) l.push(r[5]) }
  return { C, folders: folders(rows), names, V, skipped: all.skipped, rows: rows.length };
}

/* ---------- ranking ---------- */
const SPECIAL = { 'Special Illustration Rare': 5, 'Special Art Rare': 5, 'Illustration Rare': 4, 'Art Rare': 4, 'Ultra Rare': 3, 'Hyper Rare': 3, 'Mega Hyper Rare': 3, 'Mega Attack Rare': 3, 'Shiny Rare': 3, 'Shiny Ultra Rare': 3, 'Super Rare': 3, 'Character Rare': 4, 'Character Super Rare': 5 };
const SHORT = { 'Special Illustration Rare': 'SIR', 'Special Art Rare': 'SAR', 'Illustration Rare': 'IR', 'Art Rare': 'AR', 'Ultra Rare': 'UR', 'Hyper Rare': 'HR', 'Mega Hyper Rare': 'MHR', 'Mega Attack Rare': 'MAR', 'Shiny Rare': 'S', 'Shiny Ultra Rare': 'SSR', 'Double Rare': 'RR', 'Triple Rare': 'RRR', 'Holo Rare': 'H', 'Rare': 'R', 'Uncommon': 'U', 'Common': 'C', 'ACE SPEC Rare': 'ACE', 'Promo': 'PR', 'Character Rare': 'CHR', 'Character Super Rare': 'CSR' };
const NOT_POKEMON = /\b(doll|energy|fossil|plush|figure)$/i;
// sets that live in the top-loader folders. Promos are numbered without a set total, so they match by number alone
const VINTAGE = { 'Base Set': 'BS', 'Jungle': 'JU', 'Fossil': 'FO', 'Team Rocket': 'TR', 'Gym Heroes': 'G1', 'Wizards Black Star Promos': 'PR', 'Wizards of the Coast Promos': 'PR', 'Wizards Promos': 'PR', 'WoTC Promo': 'PR' };
// Card quality points. Editable in Settings; these are the defaults.
// sets: points added to a set's regular cards (not its special rares), for sets that are rarer or nicer than their rarity says.
// A bonus never lifts a card above an ultra rare.
const WEIGHTS = { SIR: 100, IR: 92, UR: 88, SR: 86, master: 84, ex: 72, stamp: 64, holo: 58, ball: 50, rh: 45, normal: 30, bonus: 6, spare: 0.4, sets: { 'en|30th Celebration: Classic Collection': 30, 'en|30th Celebration': 10, 'jp|30th Celebration': 10 } };

// finish rank after special rares: ex > holo > ball > reverse holo > normal (rarity breaks ties)
function finish(name, rar, variant) {
  if (/\b(ex|EX|GX|V|VMAX|VSTAR|LV\.X|BREAK)$/.test(name) || /Double Rare|Triple Rare|Holo Rare (EX|GX|V)/.test(rar)) return 4;
  const t = /Rare/.test(rar) ? .2 : /Uncommon/.test(rar) ? .1 : 0;
  if (/^Reverse Holo$/i.test(variant)) return 2 + t;
  if (/Ball Holo/i.test(variant)) return 2.5 + t;
  if (/holo/i.test(variant) || /Holo Rare/.test(rar)) return 3 + t;
  return 1 + t;
}
function classOf(o, W) {
  if (o.spec) {
    if (['SIR', 'SAR', 'CSR'].includes(o.label)) return ['SIR', W.SIR, 'Special illustration rare'];
    if (['IR', 'AR', 'CHR'].includes(o.label)) return ['IR', W.IR, 'Illustration rare'];
    if (o.label && o.label !== 'SR') return [o.label, W.UR, o.rar || o.label];
    return ['SR', W.SR, 'Secret rare'];
  }
  const step = (base, from) => base + Math.round((o.rank - from) * 10);
  // Master Ball patterns are far rarer than the other ball patterns; 30th Anniversary stamped promos sit between a holo and an ex
  if (/Master Ball/i.test(o.variant)) return ['master', W.master, 'Master Ball pattern'];
  if (/30th Anniversary/i.test(o.variant) && o.rank < 4) return ['stamp', W.stamp, '30th Anniversary stamp'];
  if (o.rank >= 4) return ['ex', W.ex, 'ex / double rare'];
  if (o.rank >= 3) return ['holo', step(W.holo, 3), 'Holo'];
  if (o.rank >= 2.5) return ['ball', step(W.ball, 2.5), 'Ball pattern holo'];
  if (o.rank >= 2) return ['rh', step(W.rh, 2), 'Reverse holo'];
  return ['normal', step(W.normal, 1), 'Normal'];
}

function analyse(C, speciesEN, opts = {}) {
  const complete = new Set(opts.complete || []);
  const reserved = opts.reserved || {};            // 'loc|set|num|variant' -> Dex folder name

  const W = Object.assign({}, WEIGHTS, opts.weights || {});
  const sp = speciesEN.map((n, i) => [norm(n), i + 1]).sort((a, b) => b[0].length - a[0].length);
  const re = new RegExp('(?:^|[^a-z0-9])(' + sp.map(s => s[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?![a-z0-9])');
  const idx = Object.fromEntries(sp), cache = {};
  const species = name => { if (name in cache) return cache[name]; if (NOT_POKEMON.test(name)) return cache[name] = 0; const m = norm(name).match(re); return cache[name] = m ? idx[m[1]] : 0 };
  // set completion by number (any variant owned)
  const sets = {}, numOwned = {};
  for (const [loc, set, code, num, , , , qty] of C) {
    const m = num.match(/^(\d+)\s*\/\s*(\d+)$/), key = loc + '|' + set;
    const S = sets[key] || (sets[key] = { loc, set, code, total: 0, owned: new Set() });
    if (m) { S.total = Math.max(S.total, +m[2]); if (qty > 0 && +m[1] <= +m[2]) S.owned.add(+m[1]) }
    const nk = key + '|' + num; numOwned[nk] = (numOwned[nk] || 0) + qty;
  }
  const pct = k => { const S = sets[k]; return S && S.total ? Math.round(S.owned.size * 100 / S.total) : 0 };
  const out = { en: {}, jp: {}, vintage: {}, cards: {}, sets: Object.fromEntries(Object.entries(sets).map(([k, S]) => [k, { loc: S.loc, set: S.set, code: S.code, total: S.total, owned: S.owned.size, pct: pct(k), have: [...S.owned] }])) };
  for (const [loc, set, code, num, name, variant, rar, qty] of C) {
    if (qty <= 0 || /jumbo/i.test(variant)) continue;   // jumbo cards don't fit a pocket
    const m = num.match(/^(\d+)\s*\/\s*(\d+)$/), n = m ? +m[1] : 0, tot = m ? +m[2] : 0, key = loc + '|' + set;
    const vn = VINTAGE[set] === 'PR' ? (/ancient mew/i.test(name) ? 54 : parseInt(num, 10) || 0) : n;
    if (loc === 'en' && VINTAGE[set] && vn) { const k = VINTAGE[set] + vn; (out.vintage[k] || (out.vintage[k] = [])).push(variant) }
    if (loc === 'en' && VINTAGE[set] && qty < 2) continue; // lives in the vintage binders
    const s = species(name);
    const secret = !!m && n > tot, spec = SPECIAL[rar] || (secret ? 4 : 0);
    const spare = qty > 1 || numOwned[key + '|' + num] > qty, p = pct(key), inSet = complete.has(key) && !!m && n <= tot;
    const folder = reserved[[loc, set, num, variant].join('|')];
    let tier, why;
    if (folder && qty < 2) { tier = 2; why = `In your “${folder}” folder in Dex, so it belongs in that binder — use only if you have a spare` }
    else if (spec) { tier = 0; why = (SHORT[rar] || 'Secret rare') + (secret ? ' — outside the set’s number run, free to use' : '') }
    // the complete-set boxes hold one of every version, so only a second copy of this exact version is free
    else if (inSet && qty > 1) { tier = 1; why = `Duplicate of a complete-set card (Dex shows ${qty}): the spare is in your bulk box` }
    else if (inSet) { tier = 2; why = `${set} ${num} ${variant} is in your complete set box — use only if there’s a duplicate in bulk` }
    else { tier = 1; why = m ? `${set} isn’t one of your complete sets, so it’s free to use` : 'Promo / unnumbered — free to use' }
    const label = spec ? (SHORT[rar] || (secret ? 'SR' : '')) : (SHORT[rar] || '');
    const o = { folder: folder || '', id: [loc, code, num, variant].join('|'), key, loc, set, code, num, name, variant, rar, label, qty, tier, why, spec, rank: spec ? 10 + spec : finish(name, rar, variant), pct: p, spare, sp: s, secret };
    out.cards[o.id] = o;
    if (s) (out[loc][s] || (out[loc][s] = [])).push(o);
  }
  // fit score: how good each card is for its pocket, given what else you own
  for (const loc of ['en', 'jp']) {
    const count = {};
    for (const s in out[loc]) for (const o of out[loc][s]) { const c = classOf(o, W)[0]; count[c] = (count[c] || 0) + 1 }
    for (const s in out[loc]) {
      const L = out[loc][s];
      for (const o of L) {
        const [c, base, nm] = classOf(o, W), n = count[c];
        // smooth bonus: full bonus when you own 1–2 of that kind, fading to 0 at 20
        const bonus = Math.round(W.bonus * Math.max(0, Math.min(1, (20 - n) / 18)) * 10) / 10;
        const mult = o.tier === 2 ? W.spare : 1, lift = o.spec ? 0 : Math.max(0, Math.min(+((W.sets || {})[o.key] || 0), W.UR - base));
        o.cls = c; o.base = base; o.bonus = bonus; o.lift = lift;
        o.score = Math.round((base + lift + bonus) * mult * 10) / 10;
        o.parts = [`${nm} ${base}`, lift ? `+${lift}, ${o.set} set bonus` : '', bonus ? `+${bonus}, you own ${n} ${c === 'ex' ? 'ex' : c.toUpperCase()} card${n > 1 ? 's' : ''} in ${loc === 'jp' ? 'Japanese' : 'English'}` : '', mult < 1 ? (o.folder ? `×${mult}, belongs in your “${o.folder}” binder: use only if you have a spare` : `×${mult}, complete-set card: use only if you have a spare`) : 'free to use'].filter(Boolean);
      }
      L.sort((a, b) => b.score - a.score || (b.spare - a.spare) || a.pct - b.pct || a.name.localeCompare(b.name));
      const top = L[0].score || 1; for (const o of L) o.fit = Math.round(o.score * 100 / top);
    }
  }
  // wishlist: Dex folder rows matched to Pokémon, per language
  out.wish = { en: {}, jp: {} };
  for (const [loc, set, , num, name, variant] of (opts.wishlist || [])) { const s = species(name); if (s && out.wish[loc]) (out.wish[loc][s] || (out.wish[loc][s] = [])).push({ set, num, name, variant }) }
  out.speciesOf = species;
  return out;
}

// Weekly summary between two collections (rows as kept by compact()).
function diff(prev, next) {
  const key = r => [r[0], r[1], r[3], r[5]].join('|');
  const a = new Map((prev || []).map(r => [key(r), r])), b = new Map(next.map(r => [key(r), r]));
  const added = next.filter(r => !a.has(key(r))), removed = (prev || []).filter(r => !b.has(key(r)));
  const bySet = {}; for (const r of added) { const k = r[0] + '|' + r[1]; bySet[k] = (bySet[k] || 0) + 1 }
  return { added: added.length, removed: removed.length, bySet, removedCards: removed.slice(0, 50).map(r => ({ loc: r[0], set: r[1], num: r[3], name: r[4], variant: r[5] })) };
}

function reservedFrom(folders, skip = ['Wishlist']) { const r = {}; for (const [name, rows] of Object.entries(folders || {})) { if (skip.includes(name)) continue; for (const x of rows) r[[x[0], x[1], x[3], x[5]].join('|')] = name } return r }

const api = { reservedFrom, decode, parse, compact, folders, readExport, analyse, diff, norm, WEIGHTS, LOCALES, VINTAGE };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Picker = api;
})(typeof self !== 'undefined' ? self : this);
