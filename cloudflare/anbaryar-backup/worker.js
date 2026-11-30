// پشتیبان شبانه‌ی انبار یار (نسخه‌ی دوم، مستقل از Supabase).
// Bindings: KV «BACKUPS»، متغیر EXPORT_URL، Secret «EXPORT_TOKEN» (خودکار) و «DOWNLOAD_KEY» (خود کاربر، حداقل ۱۶ کاراکتر).
// Cron: «30 22,23 * * *» (۰۲:۰۰ تهران؛ اجرای دوم فقط اگر اولی ناموفق بوده کاری می‌کند).
import { driveAccount, driveCallback, driveConfigured, driveConnectUrl, driveSync } from './drive.js';

const DAY = 86400;
const day = () => new Date(Date.now() + 3.5 * 3600 * 1000).toISOString().slice(0, 10); // تاریخ تهران
const shamsi = (iso) => new Date(iso).toLocaleString('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', dateStyle: 'medium', timeStyle: 'short' });
const exportCall = async (env, query) => {
  const res = await fetch(env.EXPORT_URL + query, { method: 'POST', headers: { 'x-ay-offsite-token': env.EXPORT_TOKEN } });
  if (!res.ok) throw new Error('export ' + res.status);
  return res;
};

export async function runBackup(env) {
  const today = day();
  const results = [];
  try {
    const { owners } = await (await exportCall(env, '')).json();
    if (!owners.length) throw new Error('no owners');
    for (const owner of owners) {
      try {
        const dailyKey = `daily/${owner}/${today}`;
        if ((await env.BACKUPS.list({ prefix: dailyKey })).keys.length) { results.push({ owner, ok: true, skipped: true }); continue; }
        const res = await exportCall(env, '?owner=' + encodeURIComponent(owner));
        const body = await res.arrayBuffer();
        const metadata = { at: new Date().toISOString(), dataAt: res.headers.get('X-AY-Data-At'), locked: res.headers.get('X-AY-Locked') === '1', size: body.byteLength };
        await env.BACKUPS.put(dailyKey, body, { expirationTtl: 35 * DAY, metadata });
        const monthlyKey = `monthly/${owner}/${today.slice(0, 7)}`;
        if (!(await env.BACKUPS.list({ prefix: monthlyKey })).keys.length) await env.BACKUPS.put(monthlyKey, body, { expirationTtl: 400 * DAY, metadata });
        // «آخرین سالم» منقضی نمی‌شود و با نسخه‌ای که ناگهان خیلی کوچک شده جایگزین نمی‌شود.
        const old = (await env.BACKUPS.list({ prefix: `latest/${owner}` })).keys[0]?.metadata;
        const shrank = !!old && body.byteLength < old.size * 0.4;
        if (!shrank) await env.BACKUPS.put(`latest/${owner}`, body, { metadata });
        results.push({ owner, ok: true, shrank, locked: metadata.locked, size: metadata.size });
      } catch (e) { results.push({ owner, ok: false, error: String(e.message || e) }); }
    }
    // فقط حساب اول (قدیمی‌ترین = مالک) به Drive می‌رود؛ شکست آن کپی Cloudflare را خراب نمی‌کند.
    try {
      const drive = await driveSync(env, owners[0], today);
      if (drive) results.push({ drive: drive.name, ok: true, skipped: !drive.uploaded });
    } catch (e) { results.push({ drive: true, ok: false, error: 'Google Drive: ' + String(e.message || e) }); }
  } catch (e) { results.push({ ok: false, error: String(e.message || e) }); }
  const ok = results.every((r) => r.ok);
  if (!(ok && results.every((r) => r.skipped))) await env.BACKUPS.put('status', JSON.stringify({ at: new Date().toISOString(), ok, results }));
  if (!ok) throw new Error('backup failed: ' + results.map((r) => r.error).filter(Boolean).join(', '));
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (body, status = 200) => new Response(`<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>پشتیبان انبار یار</title>
<style>body{font-family:Tahoma,sans-serif;background:#f1f5f9;color:#0f172a;max-width:560px;margin:auto;padding:16px;line-height:2}form,.card{background:#fff;border-radius:16px;padding:12px;margin:10px 0}input,button{font:inherit;padding:8px 14px;border-radius:10px;border:1px solid #cbd5e1;box-sizing:border-box}input{width:100%;margin-bottom:8px}button{background:#1d4ed8;color:#fff;border:0}</style>
<h2>پشتیبان‌های Cloudflare انبار یار</h2>${body}`, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' } });
const sha = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).join(',');
const loginForm = (message = '') => `<form method="post"><label>کلید دانلود<input type="password" name="key" required autocomplete="current-password"></label><button>نمایش پشتیبان‌ها</button><p>${message}</p></form>`;

export default {
  async scheduled(_event, env, ctx) { ctx.waitUntil(runBackup(env)); },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!env.DOWNLOAD_KEY || env.DOWNLOAD_KEY.length < 16) return page('<div class="card">کلید دانلود هنوز تنظیم نشده است. در Cloudflare یک Secret به نام <b dir="ltr">DOWNLOAD_KEY</b> با حداقل ۱۶ کاراکتر بسازید.</div>', 503);
    if (url.pathname === '/google/callback') {
      try { await driveCallback(env, url); } catch (e) { return page(`<div class="card">❌ اتصال انجام نشد: ${esc(e.message)}</div>`, 400); }
      return page('<div class="card">✅ Google Drive وصل شد. <a href="/">برگشت</a>، کلید را وارد کنید و «اجرای پشتیبان‌گیری» را بزنید.</div>');
    }
    if (request.method !== 'POST') return page(loginForm());
    const form = await request.formData();
    const key = String(form.get('key') || '');
    if (await sha(key) !== await sha(env.DOWNLOAD_KEY)) return page(loginForm('کلید نادرست است.'), 401);
    const action = String(form.get('action') || '');
    if (action === 'google' && driveConfigured(env)) return Response.redirect(await driveConnectUrl(env, url.origin), 303);
    if (action === 'run') await runBackup(env).catch(() => {}); // نتیجه در «آخرین اجرا» نمایش داده می‌شود
    const file = String(form.get('file') || '');
    if (file) {
      const body = /^(daily|monthly|latest)\//.test(file) ? await env.BACKUPS.get(file, 'arrayBuffer') : null;
      if (!body) return page('<div class="card">فایل پیدا نشد.</div>', 404);
      return new Response(body, { encodeBody: 'manual', headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip', 'Cache-Control': 'no-store',
        'Content-Disposition': `attachment; filename="AnbarYar-Cloudflare-${file.replace(/[^\w-]+/g, '-')}.aybackup.json"` } });
    }
    const status = await env.BACKUPS.get('status', 'json');
    const names = { latest: 'آخرین نسخه‌ی سالم', daily: 'روزانه', monthly: 'ماهانه' };
    const errors = (status?.results || []).map((r) => r.error).filter(Boolean).join('، ');
    const button = (name, label) => `<form method="post"><input type="hidden" name="key" value="${esc(key)}"><input type="hidden" name="action" value="${name}"><button>${label}</button></form>`;
    let html = `<div class="card">آخرین اجرا: ${status ? `${shamsi(status.at)} — ${status.ok ? '✅ موفق' : '❌ ناموفق: ' + esc(errors)}` : 'هنوز اجرا نشده'}</div>`;
    html += button('run', 'اجرای پشتیبان‌گیری');
    const google = await driveAccount(env);
    if (!driveConfigured(env)) html += '<div class="card">Google Drive: هنوز تنظیم نشده (Secretهای <b dir="ltr">GOOGLE_CLIENT_ID</b> و <b dir="ltr">GOOGLE_CLIENT_SECRET</b>).</div>';
    else html += `<div class="card">Google Drive: ${google ? '✅ وصل به <b dir="ltr">' + esc(google.email) + '</b>' : 'وصل نیست'}</div>` + button('google', google ? 'اتصال دوباره‌ی Google Drive' : 'اتصال Google Drive');
    for (const kind of ['latest', 'daily', 'monthly']) {
      const keys = (await env.BACKUPS.list({ prefix: kind + '/' })).keys.reverse();
      for (const k of keys) html += `<form method="post"><input type="hidden" name="key" value="${esc(key)}"><input type="hidden" name="file" value="${esc(k.name)}"><b>${names[kind]}</b> — حساب ${esc(k.name.split('/')[1].slice(0, 8))}<br>داده‌ی ${k.metadata?.dataAt ? shamsi(k.metadata.dataAt) : '؟'} · ${((k.metadata?.size || 0) / 1048576).toFixed(2)} مگابایت · ${k.metadata?.locked ? '🔒 رمزدار' : 'بدون رمز'}<br><button>دانلود</button></form>`;
    }
    return page(html);
  },
};
