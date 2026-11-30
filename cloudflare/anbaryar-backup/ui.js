// صفحه‌ی پشتیبان (فقط ظاهر). داده از POST با کلید دانلود می‌آید و فقط با textContent نمایش داده می‌شود.
export const PAGE = `<!doctype html><html lang="fa" dir="rtl" translate="no"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="google" content="notranslate"><title>پشتیبان انبار یار</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;600;800&display=swap">
<style>
*{box-sizing:border-box;margin:0}[hidden]{display:none!important}
body{font-family:Vazirmatn,Tahoma,sans-serif;background:#eef2f9;color:#0f172a;font-size:14px;line-height:1.9;padding-bottom:40px}
header{background:linear-gradient(135deg,#0f172a,#1e3a8a 60%,#2563eb);color:#fff;padding:28px 16px 70px}
.wrap{max-width:960px;margin:auto}header h1{font-size:22px;font-weight:800}header p{opacity:.8}
main{max-width:960px;margin:-48px auto 0;padding:0 16px;display:grid;gap:16px}
.card{background:#fff;border-radius:20px;padding:18px;box-shadow:0 8px 30px rgba(15,23,42,.08)}
h2{font-size:15px;font-weight:800;margin-bottom:10px}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(260px,1fr))}
button,input{font:inherit;border-radius:12px;padding:10px 18px}
input{width:100%;border:1px solid #cbd5e1;margin:8px 0}
button{border:0;background:#1d4ed8;color:#fff;font-weight:600;cursor:pointer}button:hover{background:#1e40af}button:disabled{opacity:.5;cursor:wait}
button:focus-visible,input:focus-visible{outline:3px solid #93c5fd;outline-offset:2px}
.ghost{background:#eff6ff;color:#1d4ed8}.ghost:hover{background:#dbeafe}
.row{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.bar{height:10px;background:#e2e8f0;border-radius:99px;overflow:hidden;margin:8px 0}.bar i{display:block;height:100%;width:0;border-radius:99px;background:linear-gradient(90deg,#38bdf8,#2563eb);transition:width .6s}
.muted{color:#64748b;font-size:12px}
.badge{display:inline-block;border-radius:99px;padding:1px 10px;font-size:12px;font-weight:600;background:#f1f5f9;color:#475569}
.ok{background:#dcfce7;color:#166534}.bad{background:#fee2e2;color:#991b1b}.warn{background:#fef3c7;color:#92400e}
.item{border-top:1px solid #e2e8f0;padding:10px 0;display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}
bdi,.ltr{direction:ltr;unicode-bidi:isolate;overflow-wrap:anywhere}
</style>
<header><div class="wrap"><h1>پشتیبان‌های انبار یار</h1><p>Cloudflare و Google Drive</p></div></header>
<main>
<form id="login" class="card"><label for="key">کلید دانلود</label><input id="key" type="password" required autocomplete="current-password"><button>ورود</button><p id="loginMsg" role="alert"></p></form>
<div id="app" hidden style="display:grid;gap:16px">
 <section class="card"><div class="row"><div><h2>پشتیبان‌گیری</h2><div id="last"></div></div><div><button id="run">پشتیبان‌گیری همین حالا</button> <button id="refresh" class="ghost">تازه‌سازی</button></div></div>
  <div id="progress" hidden><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i id="fill"></i></div><div class="row"><span id="stepText" aria-live="polite"></span><b id="percent"></b></div></div></section>
 <div class="grid"><section class="card"><h2>فضای Supabase</h2><div id="supabase"></div></section><section class="card"><h2>فضای Cloudflare</h2><div id="kv"></div></section><section class="card"><h2>فضای Google Drive</h2><div id="quota"></div></section></div>
 <section class="card"><h2>زمان‌بندی</h2>
  <div class="item"><span>سرور اصلی (Supabase)</span><span class="badge ok">چند ثانیه بعد از هر تغییر، وقتی برنامه آنلاین است</span></div>
  <div class="item"><span>Cloudflare و Google Drive</span><span class="badge">هر شب ۰۲:۰۰ تهران؛ اگر ناموفق بود ۰۳:۰۰</span></div>
  <div class="item"><span>دکمه‌ی بالا</span><span class="badge">هر وقت بخواهید؛ نسخه‌ی امروز با آخرین داده جایگزین می‌شود</span></div>
  <div class="item"><span>پاک‌سازی خودکار</span><span class="badge">هر کدام از ۸۵٪ پر شد، قدیمی‌ترین‌ها کم‌کم پاک می‌شوند؛ نسخه‌های تازه می‌مانند</span></div></section>
 <section class="card"><h2>نسخه‌های Cloudflare</h2><p class="muted">اثر انگشت یکسان یعنی دو فایل دقیقاً یکی هستند.</p><div id="copies"></div></section>
 <section class="card"><div class="row"><h2>Google Drive</h2><form method="post" id="google"><input type="hidden" name="key"><input type="hidden" name="action" value="google"><button class="ghost" id="googleBtn">اتصال</button></form></div><div id="drive"></div></section>
</div></main>
<form id="download" method="post" hidden><input name="key"><input name="file"></form>
<script>
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const add = (parent, ...children) => { parent.append(...children); return parent; };
const fa = (n, d = 0) => n.toLocaleString('fa-IR', { maximumFractionDigits: d });
const size = (b) => b >= 1073741824 ? fa(b / 1073741824, 2) + ' گیگابایت' : fa(b / 1048576, 2) + ' مگابایت';
let key = '';
const api = async (action) => {
  const res = await fetch('/', { method: 'POST', body: new URLSearchParams({ key, action }) });
  if (!res.ok) throw new Error(res.status === 401 ? 'کلید نادرست است.' : 'خطای سرور ' + res.status);
  return res;
};
const meter = (box, used, limit, extra) => {
  box.replaceChildren();
  add(box, el('div', '', size(used) + (limit ? ' از ' + size(limit) : '')));
  if (limit) { const bar = el('div', 'bar'), i = el('i'); i.style.width = Math.max(1, Math.min(100, used / limit * 100)) + '%'; add(box, add(bar, i), el('div', 'muted', fa(used / limit * 100, 1) + '٪ پر شده')); }
  if (extra) add(box, el('div', 'muted', extra));
};
const print = (sha) => add(el('span', 'muted', 'اثر انگشت: '), el('bdi', '', sha.slice(0, 8) || '؟'));
async function load() {
  const s = await (await api('status')).json();
  $('last').replaceChildren(s.last ? el('span', 'badge ' + (s.last.ok ? 'ok' : 'bad'), (s.last.ok ? 'موفق — ' : 'ناموفق — ') + s.last.at) : el('span', 'badge', 'هنوز اجرا نشده'));
  if (s.last && s.last.error) add($('last'), el('div', 'muted', s.last.error));
  add($('last'), el('div', 'muted', 'ساعت فعلی (تهران): ' + s.now));
  if (s.supabase.error) $('supabase').replaceChildren(el('div', 'muted', 'خوانده نشد: ' + s.supabase.error));
  else meter($('supabase'), s.supabase.used, s.supabase.limit, fa(s.supabase.files) + ' فایل · سقف رایگان');
  meter($('kv'), s.kv.used, s.kv.limit, fa(s.copies.length) + ' فایل · سقف رایگان');
  const names = { latest: 'آخرین نسخه‌ی سالم', daily: 'روزانه', monthly: 'ماهانه' };
  $('copies').replaceChildren(...s.copies.map((c) => {
    const info = add(el('div'), add(el('div'), el('b', '', names[c.kind] + ' '), el('span', 'badge ' + (c.locked ? 'ok' : 'warn'), c.locked ? 'رمزدار' : 'بدون رمز')),
      el('div', 'muted', 'گرفته‌شده: ' + c.at), el('div', 'muted', 'آخرین تغییر داده: ' + c.dataAt), el('div', 'muted', size(c.size) + ' · حساب ' + c.owner), print(c.sha));
    const button = el('button', 'ghost', 'دانلود');
    button.onclick = () => { const f = $('download'); f.elements.key.value = key; f.elements.file.value = c.key; f.submit(); };
    return add(el('div', 'item'), info, button);
  }));
  const d = s.drive;
  $('google').hidden = !d.configured; $('googleBtn').textContent = d.connected ? 'اتصال دوباره' : 'اتصال Google Drive'; $('google').elements.key.value = key;
  if (d.quota) meter($('quota'), d.quota.used, d.quota.limit, 'کل حساب گوگل · پشتیبان‌ها: ' + size(d.files.reduce((a, f) => a + f.size, 0)));
  else $('quota').replaceChildren(el('div', 'muted', d.connected ? 'خوانده نشد' : 'وصل نیست'));
  const box = $('drive');
  box.replaceChildren(el('span', 'badge ' + (d.connected && !d.error ? 'ok' : 'warn'), !d.configured ? 'تنظیم نشده' : !d.connected ? 'وصل نیست' : d.error ? d.error : 'وصل به ' + d.email));
  const match = { same: ['ok', 'یکسان با Cloudflare'], different: ['warn', 'متفاوت با Cloudflare'], only: ['', 'فقط در Drive'] };
  for (const f of d.files || []) add(box, add(el('div', 'item'), add(el('div'), el('bdi', '', f.name), el('div', 'muted', size(f.size)), print(f.sha)), el('span', 'badge ' + match[f.match][0], match[f.match][1])));
}
const show = (percent, text) => { $('fill').style.width = percent + '%'; $('fill').parentNode.setAttribute('aria-valuenow', percent); $('percent').textContent = fa(percent) + '٪'; $('stepText').textContent = text; };
$('run').onclick = async () => {
  $('run').disabled = true; $('progress').hidden = false; show(0, 'شروع…');
  let percent = 0, final = null;
  try {
    const reader = (await api('run')).body.getReader(), decoder = new TextDecoder();
    let rest = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (rest + decoder.decode(value, { stream: true })).split('\\n'); rest = lines.pop();
      for (const line of lines) { const m = JSON.parse(line); if (m.done) final = m; else { percent = m.percent; show(percent, m.text); } }
    }
    if (!final) throw new Error('ارتباط قطع شد؛ چند دقیقه بعد «تازه‌سازی» را بزنید');
    if (final.ok) show(100, 'پشتیبان‌گیری کامل شد ✅'); else show(percent, '❌ ' + final.text);
    await load();
  } catch (e) { show(percent, '❌ ' + e.message); }
  $('run').disabled = false;
};
$('refresh').onclick = () => load().catch((e) => alert(e.message));
$('login').onsubmit = async (event) => {
  event.preventDefault(); key = $('key').value; $('loginMsg').textContent = 'در حال بررسی…';
  try { await load(); $('login').hidden = true; $('app').hidden = false; $('key').value = ''; } catch (e) { $('loginMsg').textContent = e.message; }
};
</script></html>`;
