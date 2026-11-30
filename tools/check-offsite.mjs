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
console.log('offsite OK', typeof pipe);
