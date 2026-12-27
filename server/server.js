#!/usr/bin/env node
// Binder Planner server — Node standard library only.
// Serves the app, stores all data on disk, and imports Dex CSV exports.
'use strict';
const http = require('http'), fs = require('fs'), fsp = fs.promises, path = require('path'), crypto = require('crypto');
const Picker = require('../public/picker.js');
const pkg = require('../package.json');

const env = process.env;
const PORT = +env.PORT || 8080;
const DATA = path.resolve(env.DATA_DIR || '/data');
const PUBLIC = path.resolve(env.PUBLIC_DIR || path.join(__dirname, '..', 'public'));
const AUTH = (env.AUTH_MODE || 'password').toLowerCase();        // password | proxy
const PASSWORD = env.APP_PASSWORD || '';
const SESSION_DAYS = +env.SESSION_DAYS || 180;
const KEEP = +env.KEEP_BACKUPS || 14;
const INBOX = path.join(DATA, 'inbox');
const MAX_IMPORT = 25 * 1024 * 1024, MAX_JSON = 4 * 1024 * 1024;
const F = { state: path.join(DATA, 'state.json'), coll: path.join(DATA, 'collection.json'), imports: path.join(DATA, 'imports.json'), sessions: path.join(DATA, 'sessions.json') };

if (AUTH === 'password' && PASSWORD.length < 8) { console.error('Set APP_PASSWORD (8+ characters) in .env, or AUTH_MODE=proxy if your reverse proxy handles login.'); process.exit(1) }
if (!['password', 'proxy'].includes(AUTH)) { console.error('AUTH_MODE must be "password" or "proxy".'); process.exit(1) }
for (const d of [DATA, INBOX, path.join(INBOX, 'processed'), path.join(DATA, 'backups')]) fs.mkdirSync(d, { recursive: true });

const log = (...a) => console.log(new Date().toISOString(), ...a);
const CardInfo = require('./cardinfo.js')(path.join(DATA, 'cardinfo'));

/* ---------- storage: atomic writes, one at a time ---------- */
let queue = Promise.resolve();
const serial = fn => (queue = queue.then(fn, fn));
async function readJSON(file, fallback) { try { return JSON.parse(await fsp.readFile(file, 'utf8')) } catch (e) { if (e.code === 'ENOENT') return fallback; throw e } }
async function writeJSON(file, obj) {
  const tmp = file + '.' + process.pid + '.tmp', fh = await fsp.open(tmp, 'w');
  try { await fh.writeFile(JSON.stringify(obj)); await fh.sync() } finally { await fh.close() }
  await fsp.rename(tmp, file);
}
async function backup() {
  const day = new Date().toISOString().slice(0, 10), dir = path.join(DATA, 'backups', day);
  if (fs.existsSync(dir)) return;
  await fsp.mkdir(dir, { recursive: true });
  for (const f of [F.state, F.coll, F.imports]) if (fs.existsSync(f)) await fsp.copyFile(f, path.join(dir, path.basename(f)));
  const all = (await fsp.readdir(path.join(DATA, 'backups'))).filter(n => /^\d{4}-\d\d-\d\d$/.test(n)).sort();
  for (const old of all.slice(0, -KEEP)) await fsp.rm(path.join(DATA, 'backups', old), { recursive: true, force: true });
}

// One-time migration from the earlier Python sync server (collection was stored inside state.json).
async function migrate() {
  const st = await readJSON(F.state, null);
  if (st && st.data && st.data.coll && !fs.existsSync(F.coll)) {
    const c = st.data.coll; delete st.data.coll;
    await writeJSON(F.coll, { date: c.date || Date.now(), source: 'migrated', C: c.C || [], folders: {}, skipped: {} });
    await writeJSON(F.state, st);
    log('migrated collection out of state.json');
  }
}

/* ---------- state ops ---------- */
function applyOps(state, ops) {
  const d = state.data;
  for (const op of ops) {
    const key = op && op.key;
    if (typeof key !== 'string' || !key || key.length > 120 || key === '__proto__') throw new Error('bad key');
    switch (op.t) {
      case 'set': d[key] = op.v; break;
      case 'del': delete d[key]; break;
      case 'have': { const cur = Array.isArray(d[key]) ? d[key] : []; const next = cur.filter(x => x !== op.k); if (op.on) next.push(op.k); d[key] = next; break }
      case 'map': { if (typeof op.field !== 'string' || op.field === '__proto__') throw new Error('bad field'); const m = d[key] && typeof d[key] === 'object' && !Array.isArray(d[key]) ? d[key] : {}; if (op.v === null || op.v === undefined) delete m[op.field]; else m[op.field] = op.v; d[key] = m; break }
      default: throw new Error('bad op');
    }
  }
  state.version = (state.version || 0) + 1;
  state.updated = Date.now();
}

/* ---------- import ---------- */
async function importCSV(buf, source) {
  const x = Picker.readExport(buf);
  if (!x.C.length) throw new Error('No owned cards found in that file.');
  return serial(async () => {
    const prev = await readJSON(F.coll, null);
    const coll = { date: Date.now(), source, C: x.C, folders: x.folders, names: x.names, V: x.V, skipped: x.skipped };
    const summary = { date: coll.date, source, cards: x.C.length, skipped: x.skipped, ...Picker.diff(prev && prev.C, x.C), first: !prev };
    await writeJSON(F.coll, coll);
    const hist = await readJSON(F.imports, []); hist.unshift(summary); await writeJSON(F.imports, hist.slice(0, 52));
    await backup();
    log(`imported ${x.C.length} cards from ${source}: +${summary.added} −${summary.removed}`);
    return summary;
  });
}
async function scanInbox() {
  let names; try { names = await fsp.readdir(INBOX) } catch { return }
  for (const n of names.filter(n => /\.csv$/i.test(n))) {
    const p = path.join(INBOX, n), st = await fsp.stat(p);
    if (Date.now() - st.mtimeMs < 15000) continue;                // still being written / synced
    try { await importCSV(await fsp.readFile(p), 'inbox: ' + n) }
    catch (e) { log('inbox import failed', n, e.message); }
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
    await fsp.rename(p, path.join(INBOX, 'processed', stamp + '_' + n)).catch(() => {});
  }
}

/* ---------- auth ---------- */
const sha = s => crypto.createHash('sha256').update(s).digest();
let sessions = {};
const loadSessions = async () => { sessions = await readJSON(F.sessions, {}); const now = Date.now(); for (const [k, s] of Object.entries(sessions)) if (s.exp < now) delete sessions[k] };
const saveSessions = () => serial(() => writeJSON(F.sessions, sessions));
function cookies(req) { const o = {}; for (const p of (req.headers.cookie || '').split(';')) { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()) } return o }
function authed(req) {
  if (AUTH === 'proxy') return true;
  const t = cookies(req).bp_session; if (!t) return false;
  const s = sessions[sha(t).toString('hex')]; return !!s && s.exp > Date.now();
}
const tries = new Map();
function rateLimited(ip) { const now = Date.now(), a = (tries.get(ip) || []).filter(t => now - t < 10 * 60e3); tries.set(ip, a); return a.length >= 8 }
const isHttps = req => req.headers['x-forwarded-proto'] === 'https' || env.COOKIE_SECURE === '1';

/* ---------- http helpers ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const SEC = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob: https://assets.tcgdex.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" };
function send(res, code, body, headers = {}) {
  const b = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(code, { ...SEC, 'Content-Type': typeof body === 'object' && !Buffer.isBuffer(body) ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(b);
}
function body(req, max) {
  return new Promise((ok, no) => {
    const chunks = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > max) { no(Object.assign(new Error('That file is too large.'), { code: 413 })); req.destroy() } else chunks.push(c) });
    req.on('end', () => ok(Buffer.concat(chunks))); req.on('error', no);
  });
}
async function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath); if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.join(PUBLIC, path.normalize(rel).replace(/^([/\\])+/, ''));
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 404, 'Not found');
  let st; try { st = await fsp.stat(file) } catch { st = null }
  if (!st || !st.isFile()) {   // unknown paths fall back to the app (hash routing)
    if (path.extname(rel)) return send(res, 404, 'Not found');
    return serveStatic(req, res, '/index.html');
  }
  const ext = path.extname(file), etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  const cache = ['.html', '.webmanifest'].includes(ext) || path.basename(file) === 'sw.js' ? 'no-cache' : 'public, max-age=3600';
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag, 'Cache-Control': cache }); return res.end() }
  res.writeHead(200, { ...SEC, 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': cache, ETag: etag });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

/* ---------- routes ---------- */
async function api(req, res, p) {
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if (req.method === 'POST' && req.headers['x-requested-with'] !== 'binder-planner') return send(res, 403, { error: 'Missing request header' });
  if (p === '/api/health') return send(res, 200, { ok: true, version: pkg.version });
  if (p === '/api/me') return send(res, 200, { authed: authed(req), mode: AUTH, version: pkg.version });
  if (p === '/api/login' && req.method === 'POST') {
    if (AUTH !== 'password') return send(res, 200, { ok: true });
    if (rateLimited(ip)) return send(res, 429, { error: 'Too many attempts — wait 10 minutes.' });
    let pw = ''; try { pw = String(JSON.parse(await body(req, 4096)).password || '') } catch {}
    if (!crypto.timingSafeEqual(sha(pw), sha(PASSWORD))) { tries.get(ip).push(Date.now()); await new Promise(r => setTimeout(r, 600)); return send(res, 401, { error: 'Wrong password' }) }
    const t = crypto.randomBytes(32).toString('base64url');
    sessions[sha(t).toString('hex')] = { created: Date.now(), exp: Date.now() + SESSION_DAYS * 864e5, ua: String(req.headers['user-agent'] || '').slice(0, 120) };
    await saveSessions();
    return send(res, 200, { ok: true }, { 'Set-Cookie': `bp_session=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${isHttps(req) ? '; Secure' : ''}` });
  }
  if (p === '/api/logout' && req.method === 'POST') {
    const t = cookies(req).bp_session; if (t) { delete sessions[sha(t).toString('hex')]; await saveSessions() }
    return send(res, 200, { ok: true }, { 'Set-Cookie': 'bp_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' });
  }
  if (!authed(req)) return send(res, 401, { error: 'Sign in first' });

  if (p === '/api/state' && req.method === 'GET') return send(res, 200, await readJSON(F.state, { version: 0, data: {} }));
  if (p === '/api/ops' && req.method === 'POST') {
    let ops; try { ops = JSON.parse(await body(req, MAX_JSON)).ops; if (!Array.isArray(ops)) throw 0 } catch { return send(res, 400, { error: 'Bad request' }) }
    try {
      const v = await serial(async () => { const st = await readJSON(F.state, { version: 0, data: {} }); applyOps(st, ops); await writeJSON(F.state, st); return st.version });
      backup().catch(e => log('backup failed', e.message));
      return send(res, 200, { version: v });
    } catch (e) { return send(res, 400, { error: e.message }) }
  }
  if (p === '/api/collection' && req.method === 'GET') {
    let st; try { st = await fsp.stat(F.coll) } catch { return send(res, 200, null) }
    const etag = `"c${Math.floor(st.mtimeMs).toString(16)}-${st.size.toString(16)}"`;
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag }); return res.end() }
    return send(res, 200, await fsp.readFile(F.coll), { 'Content-Type': 'application/json; charset=utf-8', ETag: etag, 'Cache-Control': 'no-cache' });
  }
  if (p === '/api/import' && req.method === 'POST') {
    try { const name = String(req.headers['x-file-name'] || 'upload.csv').slice(0, 120); return send(res, 200, await importCSV(await body(req, MAX_IMPORT), 'upload: ' + name)) }
    catch (e) { return send(res, e.code === 413 ? 413 : 400, { error: e.message }) }
  }
  if (p === '/api/imports' && req.method === 'GET') return send(res, 200, await readJSON(F.imports, []));
  if (p === '/api/setinfo' && req.method === 'POST') {
    let q; try { q = JSON.parse(await body(req, 65536)); if (!q || !Array.isArray(q.nums) || q.nums.length > 600) throw 0 } catch { return send(res, 400, { error: 'Bad request' }) }
    try { return send(res, 200, await CardInfo.lookup(q)) } catch (e) { log('setinfo', q.set, e.message); return send(res, 502, { error: 'Card lookup unavailable' }) }
  }
  return send(res, 404, { error: 'Not found' });
}

const server = http.createServer(async (req, res) => {
  const p = (req.url || '/').split('?')[0];
  try {
    if (p.startsWith('/api/')) return await api(req, res, p);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    return await serveStatic(req, res, p);
  } catch (e) { log('error', p, e.stack || e.message); if (!res.headersSent) send(res, 500, { error: 'Server error' }) }
});

(async () => {
  await migrate(); await loadSessions();
  setInterval(() => scanInbox().catch(e => log('inbox', e.message)), 30e3); scanInbox().catch(() => {});
  setInterval(() => backup().catch(e => log('backup', e.message)), 6 * 3600e3);
  server.listen(PORT, () => log(`Binder Planner ${pkg.version} on :${PORT} · data ${DATA} · auth ${AUTH}`));
})();
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { log('stopping'); server.close(() => queue.then(() => process.exit(0))); setTimeout(() => process.exit(0), 5000).unref() });
module.exports = { applyOps };
