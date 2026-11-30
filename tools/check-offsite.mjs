// تست Worker و قفل‌کردن سمت سرور با داده‌ی ساختگی: node tools/check-offsite.mjs
import assert from 'node:assert';
import worker, { runBackup } from '../cloudflare/anbaryar-backup/worker.js';
import { sealSnapshot, pipe } from '../supabase/functions/anbaryar-offsite-export/seal.js';

const plain = { format: 'ANBARYAR_FULL_BACKUP', data: { items: [{ name: 'زیره' }] }, settings: {} };
assert.strictEqual(await sealSnapshot(plain), plain);
await assert.rejects(sealSnapshot({ ...plain, settings: { backupLock: { publicKey: 'AAAA' } } }));

const store = new Map();
const BACKUPS = {
  async list({ prefix }) { return { keys: [...store].filter(([k]) => k.startsWith(prefix)).map(([name, v]) => ({ name, metadata: v.o?.metadata })) }; },
  async put(k, v, o) { store.set(k, { v, o }); },
  async get(k, type) { const v = store.get(k)?.v ?? null; return v && type === 'json' ? JSON.parse(v) : v; },
};
let size = 1000, fail = false;
globalThis.fetch = async (url) => fail ? new Response('', { status: 500 }) : /usage=|cleanup=/.test(url) ? Response.json({ used: 1, limit: 2, files: 1, removed: 0 }) : url.includes('owner=') ? new Response(new Uint8Array(size), { headers: { 'X-AY-Locked': '1' } }) : Response.json({ owners: ['u1'] });
const env = { BACKUPS, EXPORT_URL: 'https://x.test/f', EXPORT_TOKEN: 't', DOWNLOAD_KEY: 'k'.repeat(16) };
await runBackup(env);
assert.equal(store.size, 4); // daily, monthly, latest, status
const forget = () => [...store.keys()].filter((k) => k.startsWith('daily/')).forEach((k) => store.delete(k));
forget(); size = 100; await runBackup(env); assert.equal(store.get('latest/u1').v.byteLength, 1000); // کوچک‌شدن ناگهانی
forget(); fail = true; await assert.rejects(runBackup(env)); assert.equal(JSON.parse(store.get('status').v).ok, false); assert.ok(store.has('latest/u1'));
const post = (body) => worker.fetch(new Request('https://w.test/', { method: 'POST', body: new URLSearchParams(body) }), env);
assert.equal((await post({ key: 'wrong', file: 'latest/u1' })).status, 401);
assert.equal((await post({ key: env.DOWNLOAD_KEY, file: 'status' })).status, 404);
const st = await (await post({ key: env.DOWNLOAD_KEY, action: 'status' })).json();
assert(st.copies.length === 2 && st.copies[0].sha.length === 64 && st.kv.used === 2000 && st.drive.configured === false);
fail = false; size = 1500;
const lines = async (r) => (await r.text()).trim().split('\n').map((l) => JSON.parse(l));
await runBackup(env); const run = await lines(await post({ key: env.DOWNLOAD_KEY, action: 'run' }));
assert(run.at(-1).ok && run.some((m) => m.percent === 100)); assert([...store].find(([k]) => k.startsWith('daily/'))[1].v.byteLength === 1500);
size = 100; assert.equal((await lines(await post({ key: env.DOWNLOAD_KEY, action: 'run' }))).at(-1).ok, false);
assert([...store].find(([k]) => k.startsWith('daily/'))[1].v.byteLength === 1500); // داده‌ی کوچک‌شده جایگزین نمی‌شود
assert.equal((await worker.fetch(new Request('https://w.test/'), { ...env, DOWNLOAD_KEY: 'short' })).status, 503);
// Google Drive
const { driveName, driveSurplus, sha256 } = await import('../cloudflare/anbaryar-backup/drive.js');
assert.equal(driveName('2026-11-30'), 'AnbarYar-1405-09-09.aybackup.json.gz');
const days = Array.from({ length: 500 }, (_, i) => ({ id: String(i), name: driveName(new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10)) }));
const gone = new Set(driveSurplus([...days, { id: 'other', name: 'notes.txt' }]).map((f) => f.id));
const kept = days.filter((f) => !gone.has(f.id));
assert(!gone.has('499') && !gone.has('470') && !gone.has('other')); assert(kept.length >= 40 && kept.length <= 42, kept.length);

const drive = []; let gsize = 1000; let grant = true; const calls = [];
globalThis.fetch = async (url, init = {}) => {
  url = String(url); calls.push((init.method || 'GET') + ' ' + url);
  if (url.includes('oauth2.googleapis.com')) return grant ? Response.json({ access_token: 'a', refresh_token: 'r', scope: 'https://www.googleapis.com/auth/drive.file' }) : Response.json({ error: 'invalid_grant' }, { status: 400 });
  if (url.includes('/about')) return Response.json({ user: { emailAddress: 'me@x.test' } });
  if (url.includes('uploadType=resumable')) {
    if (init.method === 'POST') drive.push({ id: 'f' + drive.length, name: JSON.parse(init.body).name });
    return new Response(null, { headers: { Location: 'https://up.test/1' } });
  }
  if (url.startsWith('https://up.test')) { drive[0].sha256Checksum = await sha256(init.body); drive[0].size = String(init.body.byteLength); return new Response('{}'); }
  if (url.includes('drive/v3/files')) return init.method === 'POST' ? Response.json({ id: 'dir' }) : Response.json({ files: url.includes('mimeType') ? (drive.length ? [{ id: 'dir' }] : []) : drive });
  if (url.includes('usage=') || url.includes('cleanup=')) return Response.json({ used: 1, limit: 2, files: 1, removed: 0 });
  return url.includes('owner=') ? new Response(new Uint8Array(gsize)) : Response.json({ owners: ['u1'] });
};
store.clear(); BACKUPS.get = async (k, type) => { const v = store.get(k)?.v ?? null; return v && type === 'json' ? JSON.parse(v) : v; }; BACKUPS.delete = async (k) => store.delete(k);
const genv = { ...env, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'sec' };
const get = (path) => worker.fetch(new Request('https://w.test' + path), genv);
assert.equal((await get('/google/callback?code=c&state=forged')).status, 400);
const gpost = (body) => worker.fetch(new Request('https://w.test/', { method: 'POST', body: new URLSearchParams(body) }), genv);
assert.equal((await gpost({ key: 'wrong', action: 'google' })).status, 401);
const go = await gpost({ key: env.DOWNLOAD_KEY, action: 'google' }); assert.equal(go.status, 303);
const state = new URL(go.headers.get('Location')).searchParams.get('state');
assert.equal((await get('/google/callback?code=c&state=' + state)).status, 200);
assert.equal((await get('/google/callback?code=c&state=' + state)).status, 400); // یک‌بارمصرف
assert.equal((await gpost({ key: env.DOWNLOAD_KEY, file: 'google:token' })).status, 404);
await runBackup(genv); assert.equal(drive.length, 1); await runBackup(genv); assert.equal(drive.length, 1);
const gstatus = async () => (await (await gpost({ key: env.DOWNLOAD_KEY, action: 'status' })).json()).drive;
assert.equal((await gstatus()).files[0].match, 'same');
gsize = 1200; await runBackup(genv, { force: true }); assert.equal(drive.length, 1); assert.equal(drive[0].size, '1200');
assert(calls.some((c) => c.startsWith('PATCH ') && c.includes('/files/f0?uploadType=resumable')));
assert.equal((await gstatus()).files[0].match, 'same');
grant = false; await assert.rejects(runBackup(genv), /Google Drive/); assert(store.has('latest/u1'));
assert((await gstatus()).error.includes('دوباره وصل کنید'));
// پاک‌سازی بر اساس فضا
const { spaceSurplus: sbSurplus } = await import('../supabase/functions/anbaryar-offsite-export/prune.js');
const rows = Array.from({ length: 20 }, (_, i) => ({ id: i, owner_id: 'u', size_bytes: 50, is_sync_state: i === 19 }));
assert.equal(sbSurplus(rows, 2000).length, 0); // ۵۰٪
assert.deepEqual(sbSurplus(rows, 1100).map((f) => f.id), [18, 17, 16]); // قدیمی‌ترین‌ها، تا زیر ۸۰٪، بدون رکورد همگام‌سازی
assert.equal(sbSurplus(rows, 100).length, 5); assert.equal(sbSurplus(rows.slice(0, 5), 100).length, 0);
const { spaceSurplus } = await import('../cloudflare/anbaryar-backup/drive.js');
const fs10 = Array.from({ length: 10 }, (_, i) => ({ id: i, size: 10 }));
assert.deepEqual(spaceSurplus(fs10, 90, 100, 7, 3).map((f) => f.id), [9]); assert.equal(spaceSurplus(fs10, 99, 100, 7, 9).length, 2); assert.equal(spaceSurplus(fs10.slice(0, 7), 100, 100, 7).length, 0);
const { pruneKv } = await import('../cloudflare/anbaryar-backup/worker.js');
store.clear(); const put = (k, at) => store.set(k, { v: 1, o: { metadata: { size: 10, at } } });
put('latest/u', '9'); for (let i = 10; i < 22; i++) put('daily/u/' + i, String(i)); for (let i = 1; i < 5; i++) put('monthly/u/' + i, '0' + i);
assert.equal(await pruneKv(env, 1000), 0); assert.equal(await pruneKv(env, 100), 5);
assert(store.has('latest/u') && store.has('daily/u/21') && store.has('daily/u/15') && !store.has('monthly/u/1') && !store.has('daily/u/10') && store.has('monthly/u/3'));
console.log('offsite + drive OK', typeof pipe);
