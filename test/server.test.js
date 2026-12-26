'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const { exportCSV, card } = require('./fixture.js');

const PW = 'test-password-1';
let proc, base, dir, cookie = '';
const H = { 'X-Requested-With': 'binder-planner' };
const req = (p, o = {}) => fetch(base + p, { ...o, headers: { ...H, ...(cookie ? { Cookie: cookie } : {}), ...(o.headers || {}) } });

async function start(env = {}) {
  const port = 20000 + Math.floor(Math.random() * 20000);
  proc = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, APP_PASSWORD: PW, ...env }, stdio: 'pipe' });
  base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + '/api/health')).ok) return } catch {} await new Promise(r => setTimeout(r, 100)) }
  throw new Error('server did not start');
}
const stop = () => new Promise(r => { proc.once('exit', r); proc.kill('SIGTERM') });

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-'));
  // an old Python-server state file with the collection inside it — must be migrated
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ version: 3, data: { 'have-national-en': [25], coll: { date: 1, C: [['en', 'X', 'x', '1/1', 'Pikachu', 'Normal', 'Common', 1]] } } }));
  await start();
});
test.after(async () => { await stop(); fs.rmSync(dir, { recursive: true, force: true }) });

test('health is public; data is not', async () => {
  assert.equal((await fetch(base + '/api/health')).status, 200);
  assert.equal((await fetch(base + '/api/state')).status, 401);
  assert.equal((await fetch(base + '/api/collection')).status, 401);
});

test('POST without the app header is refused', async () => {
  const r = await fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ password: PW }) });
  assert.equal(r.status, 403);
});

test('wrong password is refused, right one sets an HttpOnly cookie', async () => {
  assert.equal((await req('/api/login', { method: 'POST', body: JSON.stringify({ password: 'nope' }) })).status, 401);
  const r = await req('/api/login', { method: 'POST', body: JSON.stringify({ password: PW }) });
  assert.equal(r.status, 200);
  const sc = r.headers.get('set-cookie'); assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Lax/);
  cookie = sc.split(';')[0];
  assert.equal((await (await req('/api/me')).json()).authed, true);
});

test('old state.json is migrated: collection moved out, ticks kept', async () => {
  const st = await (await req('/api/state')).json();
  assert.deepEqual(st.data['have-national-en'], [25]);
  assert.equal(st.data.coll, undefined);
  const c = await (await req('/api/collection')).json();
  assert.equal(c.source, 'migrated');
});

test('ops apply one change at a time', async () => {
  const ops = [
    { t: 'have', key: 'have-national-en', k: 1, on: true },
    { t: 'have', key: 'have-national-en', k: 25, on: false },
    { t: 'map', key: 'pick-national-en', field: '1', v: 'a' },
    { t: 'map', key: 'pick-national-en', field: '4', v: 'b' },
    { t: 'map', key: 'pick-national-en', field: '4', v: null },
    { t: 'set', key: 'complete', v: ['en|X'] },
    { t: 'set', key: 'tmp', v: 1 }, { t: 'del', key: 'tmp' },
  ];
  const r = await req('/api/ops', { method: 'POST', body: JSON.stringify({ ops }) });
  assert.equal(r.status, 200);
  const st = await (await req('/api/state')).json();
  assert.deepEqual(st.data['have-national-en'], [1]);
  assert.deepEqual(st.data['pick-national-en'], { 1: 'a' });
  assert.deepEqual(st.data.complete, ['en|X']);
  assert.equal('tmp' in st.data, false);
  assert.equal((await req('/api/ops', { method: 'POST', body: JSON.stringify({ ops: [{ t: 'set', key: '__proto__', v: 1 }] }) })).status, 400);
});

test('upload imports a CSV and returns the weekly summary', async () => {
  const r = await req('/api/import', { method: 'POST', body: exportCSV(), headers: { 'X-File-Name': 'dex.csv' } });
  const s = await r.json();
  assert.equal(r.status, 200, JSON.stringify(s));
  assert.equal(s.cards, 8); assert.deepEqual(s.skipped, { Korean: 1 });
  const c = await (await req('/api/collection')).json();
  assert.equal(c.C.length, 8); assert.ok(c.folders['Master Set']); assert.ok(c.names); assert.ok(c.V);
  const r2 = await req('/api/import', { method: 'POST', body: Buffer.from('not,a,dex\n1,2,3') });
  assert.equal(r2.status, 400);
});

test('collection supports If-None-Match', async () => {
  const r = await req('/api/collection'), tag = r.headers.get('etag');
  assert.ok(tag);
  assert.equal((await req('/api/collection', { headers: { 'If-None-Match': tag } })).status, 304);
});

test('a CSV dropped in the inbox imports by itself', async () => {
  const f = path.join(dir, 'inbox', 'week.csv');
  fs.writeFileSync(f, exportCSV([card({ Locale: 'International', Set: 'Perfect Order', Id: 'me3-51', Number: '51/88', Name: 'Haunter', Variant: 'Normal', Rarity: 'Uncommon', Quantity: '1' })]));
  const old = new Date(Date.now() - 60e3); fs.utimesSync(f, old, old);
  await stop(); await start();                                   // the inbox is scanned at start-up
  for (let i = 0; i < 30 && fs.existsSync(f); i++) await new Promise(r => setTimeout(r, 100));
  const hist = await (await req('/api/imports')).json();
  assert.equal(hist[0].added, 1); assert.match(hist[0].source, /inbox/);
  assert.equal(fs.readdirSync(path.join(dir, 'inbox', 'processed')).length, 1);
});

test('sessions survive a restart; sign-out ends them', async () => {
  assert.equal((await (await req('/api/me')).json()).authed, true);
  await req('/api/logout', { method: 'POST' });
  assert.equal((await (await req('/api/me')).json()).authed, false);
});

test('serves the app, blocks path traversal, sends security headers', async () => {
  const r = await fetch(base + '/');
  assert.equal(r.status, 200); assert.match(await r.text(), /Binder Planner/);
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  for (const evil of ['/..%2f..%2fetc%2fpasswd', '/../../etc/passwd', '/%2e%2e/%2e%2e/etc/hosts', '/..%5c..%5cserver%5cserver.js']) {
    const body = await (await fetch(base + evil)).text();
    assert.doesNotMatch(body, /root:|localhost|require\(/, evil);   // never a file outside public/
  }
  assert.equal((await fetch(base + '/../server/server.js')).status !== 200 || !(await (await fetch(base + '/../server/server.js')).text()).includes('require('), true);
  assert.equal((await fetch(base + '/missing.js')).status, 404);
  assert.equal((await fetch(base + '/app.js')).status, 200);
});

test('daily backup is written', () => {
  const b = fs.readdirSync(path.join(dir, 'backups'));
  assert.equal(b.length, 1);
  assert.ok(fs.existsSync(path.join(dir, 'backups', b[0], 'collection.json')));
});
