        // کارت «سلامت سیستم»: وضعیت همه‌ی مقصدهای پشتیبان در یک نگاه (فقط نمایش؛ به داده دست نمی‌زند).
        const BackupHealthCard = ({ cloudAccount, cloudSyncedAt, cloudSyncStatus, backupEvents, cloudBackups, backupLock, saveError }) => {
            const HOUR = 3600000;
            const ago = (ms) => ms < HOUR ? 'کمتر از یک ساعت پیش' : ms < 48 * HOUR ? `${toPersianDigits(Math.floor(ms / HOUR))} ساعت پیش` : `${toPersianDigits(Math.floor(ms / (24 * HOUR)))} روز پیش`;
            const signedIn = !!cloudAccount?.user;
            const destRow = (dest, label) => {
                const last = backupEvents.find(e => e.dest === dest && e.text && !/پاک شد$/.test(e.text));
                if (!signedIn) return { label, tone: 'warn', text: 'ابتدا با Google وارد شو' };
                if (!last) return { label, tone: 'warn', text: 'هنوز رویدادی ثبت نشده' };
                const age = Date.now() - Date.parse(last.created_at);
                if (!last.ok) return { label, tone: 'bad', text: `آخرین تلاش ناموفق بود — ${ago(age)}` };
                return { label, tone: age > 36 * HOUR ? 'warn' : 'ok', text: `آخرین پشتیبان: ${ago(age)}` };
            };
            const newest = cloudBackups[0];
            const rows = [
                { label: 'ورود با Google', tone: signedIn ? 'ok' : 'bad', text: signedIn ? (cloudAccount.user.email || 'وارد شده') : 'وارد نشده؛ پشتیبان ابری کار نمی‌کند' },
                { label: 'ذخیره روی همین دستگاه', tone: saveError ? 'bad' : 'ok', text: saveError ? 'خطا در ذخیره؛ همین حالا یک بکاپ فایل بگیر' : 'سالم' },
                { label: 'همگام‌سازی ابری', tone: !signedIn ? 'warn' : cloudSyncStatus === 'error' ? 'bad' : (cloudSyncedAt && Date.now() - cloudSyncedAt < 2 * 24 * HOUR ? 'ok' : 'warn'),
                    text: cloudSyncedAt ? `آخرین همگام‌سازی: ${ago(Date.now() - cloudSyncedAt)}` : 'هنوز همگام‌سازی نشده' },
                destRow('cloudflare', 'Cloudflare (شبانه)'),
                destRow('drive', 'Google Drive'),
                { label: 'نسخه‌های Supabase', tone: newest ? 'ok' : 'warn', text: newest ? `${toPersianDigits(cloudBackups.length)} نسخه؛ تازه‌ترین: ${faDateTime(new Date(newest.created_at || newest.createdAt || Date.now()))}` : 'فهرست را دریافت کن' },
                { label: 'رمز فایل‌های بکاپ', tone: backupLock ? 'ok' : 'warn', text: backupLock ? 'فعال؛ بکاپ‌ها رمزدار هستند' : 'غیرفعال؛ بکاپ‌ها بدون رمز ذخیره می‌شوند' },
            ];
            const worst = rows.some(r => r.tone === 'bad') ? 'bad' : rows.some(r => r.tone === 'warn') ? 'warn' : 'ok';
            const palette = { ok: 'bg-emerald-500', warn: 'bg-amber-400', bad: 'bg-red-500' };
            const title = { ok: 'همه‌چیز سالم است', warn: 'چند مورد نیاز به توجه دارد', bad: 'مشکل جدی وجود دارد' }[worst];
            return (
                <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6" role="region" aria-label="سلامت سیستم پشتیبان">
                    <div className="flex items-center gap-3">
                        <span className={`w-3.5 h-3.5 rounded-full ${palette[worst]}`}/>
                        <div><h3 className="text-lg font-black text-slate-800">سلامت سیستم</h3><p className="text-xs text-slate-500 mt-0.5">{title}</p></div>
                    </div>
                    <ul className="mt-4 divide-y divide-slate-100">
                        {rows.map(r => <li key={r.label} className="flex items-center justify-between gap-3 py-2.5">
                            <span className="flex items-center gap-2 text-sm font-bold text-slate-700"><span className={`w-2 h-2 rounded-full ${palette[r.tone]}`}/>{r.label}</span>
                            <span className={`text-[11px] text-left ${r.tone === 'bad' ? 'text-red-600 font-bold' : r.tone === 'warn' ? 'text-amber-700' : 'text-slate-500'}`}>{r.text}</span>
                        </li>)}
                    </ul>
                </div>
            );
        };
