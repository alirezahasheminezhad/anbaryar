// پشتیبان شبانه‌ی انبار یار (نسخه‌ی دوم، مستقل از Supabase).
// Bindings: KV «BACKUPS»، متغیر EXPORT_URL، Secret «EXPORT_TOKEN» (خودکار) و «DOWNLOAD_KEY» (خود کاربر، حداقل ۱۶ کاراکتر).
// Cron: «30 22,23 * * *» (۰۲:۰۰ تهران؛ اجرای دوم فقط اگر اولی ناموفق بوده کاری می‌کند).
import { driveAccount, driveCallback, driveConfigured, driveConnectUrl, driveStatus, driveSync, sha256 } from './drive.js';
import { PAGE } from './ui.js';

const DAY = 86400;
const day = () => new Date(Date.now() + 3.5 * 3600 * 1000).toISOString().slice(0, 10); // تاریخ تهران
const shamsi = (iso) => new Date(iso).toLocaleString('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', dateStyle: 'medium', timeStyle: 'short' });
const exportCall = async (env, query) => {
  const res = await fetch(env.EXPORT_URL + query, { method: 'POST', headers: { 'x-ay-offsite-token': env.EXPORT_TOKEN } });
  if (!res.ok) throw new Error('export ' + res.status);
  return res;
};

// force (دکمه‌ی دستی): نسخه‌ی امروز با داده‌ی تازه جایگزین می‌شود. step: گزارش درصد پیشرفت.
export async function runBackup(env, { force = false, step = () => {} } = {}) {
  const today = day();
  const results = [];
  let fresh; // نسخه‌ی تازه‌ی حساب اول؛ مستقیم به Drive می‌رود چون KV ممکن است چند ثانیه عقب باشد
  try {
    step(5, 'اتصال به سرور اصلی');
    const { owners } = await (await exportCall(env, '')).json();
    if (!owners.length) throw new Error('no owners');
    for (const [index, owner] of owners.entries()) {
      const at = (part) => 10 + Math.round(((index + part) / owners.length) * 45);
      try {
        const dailyKey = `daily/${owner}/${today}`;
        const exists = !!(await env.BACKUPS.list({ prefix: dailyKey })).keys.length;
        if (exists && !force) { results.push({ owner, ok: true, skipped: true }); continue; }
        step(at(0), 'دریافت آخرین داده');
        const res = await exportCall(env, '?owner=' + encodeURIComponent(owner));
        const body = await res.arrayBuffer();
        const metadata = { at: new Date().toISOString(), dataAt: res.headers.get('X-AY-Data-At'), locked: res.headers.get('X-AY-Locked') === '1', size: body.byteLength, sha: await sha256(body) };
        // «آخرین سالم» منقضی نمی‌شود؛ نسخه‌ای که ناگهان خیلی کوچک شده نه آن را جایگزین می‌کند نه نسخه‌ی موجود امروز را.
        const old = (await env.BACKUPS.list({ prefix: `latest/${owner}` })).keys[0]?.metadata;
        const shrank = !!old && body.byteLength < old.size * 0.4;
        if (shrank && exists) { results.push({ owner, ok: false, error: 'داده‌ی تازه خیلی کوچک‌تر از قبل است؛ نسخه‌ی قبلی نگه داشته شد' }); continue; }
        step(at(0.6), 'ذخیره در Cloudflare');
        await env.BACKUPS.put(dailyKey, body, { expirationTtl: 35 * DAY, metadata });
        if (index === 0) fresh = { day: today, body };
        const monthlyKey = `monthly/${owner}/${today.slice(0, 7)}`;
        if (!(await env.BACKUPS.list({ prefix: monthlyKey })).keys.length) await env.BACKUPS.put(monthlyKey, body, { expirationTtl: 400 * DAY, metadata });
        if (!shrank) await env.BACKUPS.put(`latest/${owner}`, body, { metadata });
        results.push({ owner, ok: true, shrank, locked: metadata.locked, size: metadata.size });
      } catch (e) { results.push({ owner, ok: false, error: String(e.message || e) }); }
    }
    // فقط حساب اول (قدیمی‌ترین = مالک) به Drive می‌رود؛ شکست آن کپی Cloudflare را خراب نمی‌کند.
    try {
      const drive = await driveSync(env, owners[0], today, { fresh, step });
      if (drive) results.push({ drive: drive.name, ok: true, skipped: !drive.uploaded });
    } catch (e) { results.push({ drive: true, ok: false, error: 'Google Drive: ' + String(e.message || e) }); }
  } catch (e) { results.push({ ok: false, error: String(e.message || e) }); }
  const ok = results.every((r) => r.ok);
  if (!(ok && results.every((r) => r.skipped))) await env.BACKUPS.put('status', JSON.stringify({ at: new Date().toISOString(), ok, results }));
  if (!ok) throw new Error('backup failed: ' + results.map((r) => r.error).filter(Boolean).join(', '));
  step(100, results.every((r) => r.skipped) ? 'نسخه‌ها به‌روز بودند' : 'پشتیبان‌گیری کامل شد');
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const SECURITY = { 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; connect-src 'self'; form-action 'self' https://accounts.google.com; base-uri 'none'; frame-ancestors 'none'" };
const html = (body, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY } });
const note = (body, status) => html(`<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>پشتیبان انبار یار</title><body style="font-family:Tahoma,sans-serif;max-width:520px;margin:40px auto;padding:16px;line-height:2.2">${body}`, status);
const json = (body, status = 200) => Response.json(body, { status, headers: SECURITY });
const same = async (a, b) => await sha256(new TextEncoder().encode(a)) === await sha256(new TextEncoder().encode(b));

async function statusData(env) {
  const status = await env.BACKUPS.get('status', 'json');
  const copies = [];
  for (const kind of ['latest', 'daily', 'monthly']) {
    for (const k of (await env.BACKUPS.list({ prefix: kind + '/' })).keys.reverse()) {
      const m = k.metadata || {};
      let sha = m.sha;
      if (!sha) { const body = await env.BACKUPS.get(k.name, 'arrayBuffer'); sha = body ? await sha256(body) : ''; } // نسخه‌های قبل از 10.36
      copies.push({ key: k.name, kind, owner: k.name.split('/')[1].slice(0, 8), date: k.name.split('/')[2] || '', size: m.size || 0, locked: !!m.locked, sha,
        at: m.at ? shamsi(m.at) : '؟', dataAt: m.dataAt ? shamsi(m.dataAt) : '؟' });
    }
  }
  return { now: shamsi(new Date().toISOString()), copies,
    last: status && { at: shamsi(status.at), ok: status.ok, error: (status.results || []).map((r) => r.error).filter(Boolean).join('، ') },
    kv: { used: copies.reduce((sum, c) => sum + c.size, 0), limit: 1024 ** 3 }, // سقف رایگان Workers KV
    drive: await driveStatus(env, copies) };
}

// اجرای دستی با گزارش زنده: هر خط یک JSON. بستن صفحه کار را قطع نمی‌کند.
function runStream(env, ctx) {
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const send = (o) => { writer.write(new TextEncoder().encode(JSON.stringify(o) + '\n')).catch(() => {}); };
  const work = runBackup(env, { force: true, step: (percent, text) => send({ percent, text }) })
    .then(() => send({ done: true, ok: true }), (e) => send({ done: true, ok: false, text: String(e.message || e) }))
    .then(() => writer.close().catch(() => {}));
  ctx?.waitUntil(work);
  return new Response(readable, { headers: { 'Content-Type': 'application/x-ndjson', ...SECURITY } });
}

export default {
  async scheduled(_event, env, ctx) { ctx.waitUntil(runBackup(env)); },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!env.DOWNLOAD_KEY || env.DOWNLOAD_KEY.length < 16) return note('کلید دانلود هنوز تنظیم نشده است. در Cloudflare یک Secret به نام <b dir="ltr">DOWNLOAD_KEY</b> با حداقل ۱۶ کاراکتر بسازید.', 503);
    if (url.pathname === '/google/callback') {
      try { await driveCallback(env, url); } catch (e) { return note(`❌ اتصال انجام نشد: ${esc(e.message)} <a href="/">برگشت</a>`, 400); }
      return note('✅ Google Drive وصل شد. <a href="/">برگشت</a>، کلید را وارد کنید و «پشتیبان‌گیری» را بزنید.');
    }
    if (request.method !== 'POST') return html(PAGE);
    const form = await request.formData();
    if (!await same(String(form.get('key') || ''), env.DOWNLOAD_KEY)) return json({ error: 'کلید نادرست است.' }, 401);
    const action = String(form.get('action') || '');
    if (action === 'status') return json(await statusData(env));
    if (action === 'run') return runStream(env, ctx);
    if (action === 'google' && driveConfigured(env)) return Response.redirect(await driveConnectUrl(env, url.origin), 303);
    const file = String(form.get('file') || '');
    const body = /^(daily|monthly|latest)\//.test(file) ? await env.BACKUPS.get(file, 'arrayBuffer') : null;
    if (!body) return note('فایل پیدا نشد. <a href="/">برگشت</a>', 404);
    return new Response(body, { encodeBody: 'manual', headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip', 'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="AnbarYar-Cloudflare-${file.replace(/[^\w-]+/g, '-')}.aybackup.json"` } });
  },
};
