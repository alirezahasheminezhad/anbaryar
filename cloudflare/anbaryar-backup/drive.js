// پلن دوم: کپی هر پشتیبان در Google Drive خود کاربر (پوشه‌ی «AnbarYar Backups»).
// دسترسی فقط drive.file است: برنامه فقط فایل‌های ساخته‌ی خودش را می‌بیند و کاربر آن‌ها را مستقیم از Drive دانلود می‌کند.
// Secretها (خود کاربر در Cloudflare می‌سازد): GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3';
const FOLDER = 'AnbarYar Backups';
const TOKEN_KEY = 'google:token';

export const driveConfigured = (env) => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
export const driveAccount = async (env) => env.BACKUPS.get(TOKEN_KEY, 'json');
const redirectUri = (origin) => origin + '/google/callback';

export async function driveConnectUrl(env, origin) {
  const state = crypto.randomUUID();
  await env.BACKUPS.put('google:state:' + state, '1', { expirationTtl: 600 });
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri(origin), response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent select_account', state,
  });
}

const tokenRequest = async (env, params) => {
  const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST',
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, ...params }) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error === 'invalid_grant' ? 'اتصال Google منقضی شده؛ دوباره وصل کنید' : 'google token: ' + (data.error || res.status));
  return data;
};
const call = async (token, url, init = {}) => {
  const res = await fetch(url, { ...init, headers: { Authorization: 'Bearer ' + token, ...init.headers } });
  if (!res.ok) throw new Error('drive ' + res.status);
  return res;
};

// state فقط از فرمِ تأییدشده با کلید دانلود ساخته می‌شود و یک‌بارمصرف است.
export async function driveCallback(env, url) {
  const state = url.searchParams.get('state') || '';
  const code = url.searchParams.get('code');
  if (!code || !state || !(await env.BACKUPS.get('google:state:' + state))) throw new Error('درخواست اتصال نامعتبر یا منقضی است');
  await env.BACKUPS.delete('google:state:' + state);
  const data = await tokenRequest(env, { code, grant_type: 'authorization_code', redirect_uri: redirectUri(url.origin) });
  if (!data.refresh_token || !String(data.scope).includes(SCOPE)) throw new Error('دسترسی Drive داده نشد؛ دوباره وصل کنید و تیک دسترسی را بزنید');
  const about = await (await call(data.access_token, API + '/about?fields=user(emailAddress)')).json();
  await env.BACKUPS.put(TOKEN_KEY, JSON.stringify({ refresh: data.refresh_token, email: about.user?.emailAddress || '' }));
}

export const sha256 = async (body) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', body))].map((b) => b.toString(16).padStart(2, '0')).join('');

export const driveName = (isoDay) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' })
    .formatToParts(new Date(isoDay + 'T12:00:00Z')).map((x) => [x.type, x.value]));
  return `AnbarYar-${p.year}-${p.month}-${p.day}.aybackup.json.gz`;
};

// نگه می‌دارد: ۳۰ نسخه‌ی آخر + اولین نسخه‌ی هر ماه شمسی برای ۱۲ ماه آخر. خروجی: فایل‌های قابل حذف.
export function driveSurplus(files) {
  const mine = files.filter((f) => /^AnbarYar-\d{4}-\d\d-\d\d\.aybackup\.json\.gz$/.test(f.name)).sort((a, b) => b.name.localeCompare(a.name));
  const monthly = new Map();
  for (const f of mine) monthly.set(f.name.slice(0, 16), f.id);
  const keep = new Set([...mine.slice(0, 30).map((f) => f.id), ...[...monthly.values()].slice(0, 12)]);
  return mine.filter((f) => !keep.has(f.id));
}

// از ۸۵٪ سقف، از قدیمی‌ترین‌ها کم‌کم پاک می‌شود تا زیر ۸۰٪؛ keep نسخه‌ی تازه همیشه می‌ماند.
export function spaceSurplus(newestFirst, used, limit, keep, max = 5) {
  const out = [];
  if (!limit || used < limit * 0.85) return out;
  for (let i = newestFirst.length - 1; i >= keep && out.length < max && used > limit * 0.8; i--) {
    out.push(newestFirst[i]); used -= Number(newestFirst[i].size || 0);
  }
  return out;
}

const quota = async (token) => {
  const { storageQuota: q = {} } = await (await call(token, API + '/about?fields=storageQuota')).json();
  return { used: Number(q.usage || 0), limit: Number(q.limit || 0) };
};
const list = async (token, q) => (await (await call(token, API + '/files?' + new URLSearchParams({ q, fields: 'files(id,name,size,sha256Checksum)', pageSize: '200', orderBy: 'name desc' }))).json()).files;

const accessToken = async (env, account) => (await tokenRequest(env, { refresh_token: account.refresh, grant_type: 'refresh_token' })).access_token;
const findFolder = async (token) => (await list(token, `name='${FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`))[0]?.id;
const inFolder = (folder) => `'${folder}' in parents and trashed=false`;

// آخرین کپی روزانه را آپلود می‌کند؛ اگر فایل همان روز هست ولی محتوایش فرق دارد، جایگزینش می‌کند.
export async function driveSync(env, owner, today, { fresh, step = () => {} } = {}) {
  const account = await driveAccount(env);
  if (!driveConfigured(env) || !account) return null;
  let date = fresh?.day, body = fresh?.body;
  if (!body) {
    // کلید امروز مستقیم خوانده می‌شود چون list در KV ممکن است چند ثانیه عقب باشد.
    let newest = `daily/${owner}/${today}`;
    body = await env.BACKUPS.get(newest, 'arrayBuffer');
    if (!body) {
      newest = (await env.BACKUPS.list({ prefix: `daily/${owner}/` })).keys.map((k) => k.name).sort().pop();
      body = newest && await env.BACKUPS.get(newest, 'arrayBuffer');
    }
    if (!body) throw new Error('no daily copy');
    date = newest.split('/')[2];
  }
  const name = driveName(date);
  step(60, 'اتصال به Google Drive');
  const token = await accessToken(env, account);
  let folder = await findFolder(token);
  if (!folder) folder = (await (await call(token, API + '/files', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder' }) })).json()).id;
  const existing = (await list(token, inFolder(folder))).find((f) => f.name === name);
  const uploaded = !existing || (!!existing.sha256Checksum && existing.sha256Checksum !== await sha256(body));
  let freed = 0;
  if (uploaded) {
    // اگر حساب گوگل رو به پر شدن است، پیش از آپلود جا باز می‌شود؛ فقط از فایل‌های خود برنامه و با حفظ ۷ نسخه‌ی آخر.
    const { used, limit } = await quota(token);
    const mine = (await list(token, inFolder(folder))).filter((f) => /^AnbarYar-\d{4}-\d\d-\d\d\./.test(f.name)).sort((a, b) => b.name.localeCompare(a.name));
    const surplus = spaceSurplus(mine, used, limit, 7, 3);
    for (const f of surplus) await call(token, `${API}/files/${f.id}`, { method: 'DELETE' });
    freed = surplus.length;
    step(70, 'آپلود در Google Drive');
    const start = await call(token, `https://www.googleapis.com/upload/drive/v3/files${existing ? '/' + existing.id : ''}?uploadType=resumable`, {
      method: existing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(existing ? {} : { name, parents: [folder], mimeType: 'application/gzip' }) });
    await call(token, start.headers.get('Location'), { method: 'PUT', body });
    step(90, 'مرتب‌سازی نسخه‌های قدیمی');
    // حذف قدیمی‌ها فقط بعد از آپلود موفق
    for (const f of driveSurplus(await list(token, inFolder(folder))).slice(0, 10)) await call(token, `${API}/files/${f.id}`, { method: 'DELETE' });
  }
  return { name, uploaded, freed };
}

// وضعیت برای صفحه: فضای حساب و فهرست فایل‌ها با نتیجه‌ی مقایسه‌ی اثر انگشت با نسخه‌های Cloudflare.
export async function driveStatus(env, copies) {
  if (!driveConfigured(env)) return { configured: false };
  const account = await driveAccount(env);
  if (!account) return { configured: true, connected: false };
  const out = { configured: true, connected: true, email: account.email, files: [] };
  try {
    const token = await accessToken(env, account);
    out.quota = await quota(token);
    const folder = await findFolder(token);
    for (const f of folder ? await list(token, inFolder(folder)) : []) {
      const twin = copies.find((c) => c.sha && c.sha === f.sha256Checksum);
      const sameDay = copies.some((c) => c.kind === 'daily' && c.date && driveName(c.date) === f.name);
      out.files.push({ name: f.name, size: Number(f.size || 0), sha: f.sha256Checksum || '', match: twin ? 'same' : sameDay && f.sha256Checksum ? 'different' : 'only' });
    }
  } catch (e) { out.error = String(e.message || e); }
  return out;
}
