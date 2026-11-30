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
globalThis.fetch = async (url) => fail ? new Response('', { status: 500 }) : url.includes('owner=') ? new Response(new Uint8Array(size), { headers: { 'X-AY-Locked': '1' } }) : Response.json({ owners: ['u1'] });
const env = { BACKUPS, EXPORT_URL: 'https://x.test/f', EXPORT_TOKEN: 't', DOWNLOAD_KEY: 'k'.repeat(16) };
await runBackup(env);
assert.equal(store.size, 4); // daily, monthly, latest, status
const forget = () => [...store.keys()].filter((k) => k.startsWith('daily/')).forEach((k) => store.delete(k));
forget(); size = 100; await runBackup(env); assert.equal(store.get('latest/u1').v.byteLength, 1000); // کوچک‌شدن ناگهانی
forget(); fail = true; await assert.rejects(runBackup(env)); assert.equal(JSON.parse(store.get('status').v).ok, false); assert.ok(store.has('latest/u1'));
const post = (body) => worker.fetch(new Request('https://w.test/', { method: 'POST', body: new URLSearchParams(body) }), env);
assert.equal((await post({ key: 'wrong', file: 'latest/u1' })).status, 401);
assert.equal((await post({ key: env.DOWNLOAD_KEY, file: 'status' })).status, 404);
assert.equal((await post({ key: env.DOWNLOAD_KEY })).status, 200);
assert.equal((await worker.fetch(new Request('https://w.test/'), { ...env, DOWNLOAD_KEY: 'short' })).status, 503);
// Google Drive
const { driveName, driveSurplus } = await import('../cloudflare/anbaryar-backup/drive.js');
assert.equal(driveName('2026-11-30'), 'AnbarYar-1405-09-09.aybackup.json.gz');
const days = Array.from({ length: 500 }, (_, i) => ({ id: String(i), name: driveName(new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10)) }));
const gone = new Set(driveSurplus([...days, { id: 'other', name: 'notes.txt' }]).map((f) => f.id));
const kept = days.filter((f) => !gone.has(f.id));
assert(!gone.has('499') && !gone.has('470') && !gone.has('other')); assert(kept.length >= 40 && kept.length <= 42, kept.length);

const drive = []; let grant = true; const calls = [];
globalThis.fetch = async (url, init = {}) => {
  url = String(url); calls.push((init.method || 'GET') + ' ' + url);
  if (url.includes('oauth2.googleapis.com')) return grant ? Response.json({ access_token: 'a', refresh_token: 'r', scope: 'https://www.googleapis.com/auth/drive.file' }) : Response.json({ error: 'invalid_grant' }, { status: 400 });
  if (url.includes('/about')) return Response.json({ user: { emailAddress: 'me@x.test' } });
  if (url.includes('uploadType=resumable')) { drive.push({ id: 'f' + drive.length, name: JSON.parse(init.body).name }); return new Response(null, { headers: { Location: 'https://up.test/1' } }); }
  if (url.startsWith('https://up.test')) return new Response('{}');
  if (url.includes('drive/v3/files')) return init.method === 'POST' ? Response.json({ id: 'dir' }) : Response.json({ files: url.includes('mimeType') ? [] : drive });
  return url.includes('owner=') ? new Response(new Uint8Array(1000)) : Response.json({ owners: ['u1'] });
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
grant = false; await assert.rejects(runBackup(genv), /Google Drive/); assert(store.has('latest/u1'));
assert((await (await gpost({ key: env.DOWNLOAD_KEY })).text()).includes('دوباره وصل کنید'));
console.log('offsite + drive OK', typeof pipe);
