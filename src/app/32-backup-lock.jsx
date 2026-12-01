//## ═══ app/32-backup-lock.jsx ═══
//## رمز اختیاری فایل‌های بکاپ: قفل‌کردن، بازکردن، پنجره‌ی رمز و کارت تنظیم آن. همگام‌سازی ابری را رمز نمی‌کند.
        // کلید عمومی (در تنظیمات) برای قفل‌کردن بدون پرسیدن رمز است؛ کلید خصوصی فقط با رمز باز می‌شود و خود رمز هیچ‌جا ذخیره نمی‌شود.
        const AY_LOCKED_FORMAT = 'ANBARYAR_LOCKED';
        const AY_RSA = { name: 'RSA-OAEP', hash: 'SHA-256' };
        const backupPasswordKey = async (password, saltB64) => {
            const base = await crypto.subtle.importKey('raw', textEncoder.encode(password), 'PBKDF2', false, ['deriveKey']);
            return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: unb64(saltB64), iterations: 600000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        };
        const aesSeal = async (bytes, key) => {
            const iv = crypto.getRandomValues(new Uint8Array(12));
            return { iv: b64(iv), data: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes)) };
        };
        const aesOpen = (box, key) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.data));
        const pipeBytes = async (bytes, transform) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(transform)).arrayBuffer());

        const makeBackupLock = async (password) => {
            const pair = await crypto.subtle.generateKey({ ...AY_RSA, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['encrypt', 'decrypt']);
            const salt = randomB64(16);
            const box = await aesSeal(await crypto.subtle.exportKey('pkcs8', pair.privateKey), await backupPasswordKey(password, salt));
            return { v: 1, publicKey: b64(await crypto.subtle.exportKey('spki', pair.publicKey)), salt, iv: box.iv, privateKey: box.data };
        };
        // رمز نادرست → خطا
        const unlockBackupPrivateKey = async (lock, password) => {
            const key = await backupPasswordKey(password, lock.salt);
            let pkcs8;
            try { pkcs8 = await aesOpen({ iv: lock.iv, data: lock.privateKey }, key); }
            catch (_) { throw new Error('رمز بکاپ نادرست است.'); }
            return crypto.subtle.importKey('pkcs8', pkcs8, AY_RSA, false, ['decrypt']);
        };
        // اگر قفل تنظیم نشده باشد همان داده برمی‌گردد؛ اگر تنظیم شده و قفل‌کردن شکست بخورد خطا می‌دهد (هرگز نسخه‌ی بدون رمز نمی‌سازد).
        const sealBackup = async (backup, lock) => {
            if (!lock) return backup;
            const publicKey = await crypto.subtle.importKey('spki', unb64(lock.publicKey), AY_RSA, false, ['encrypt']);
            const rawKey = crypto.getRandomValues(new Uint8Array(32));
            const dataKey = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['encrypt']);
            let bytes = textEncoder.encode(JSON.stringify(backup));
            const gz = 'CompressionStream' in window;
            if (gz) bytes = await pipeBytes(bytes, new CompressionStream('gzip'));
            const box = await aesSeal(bytes, dataKey);
            return {
                format: AY_LOCKED_FORMAT, v: 1, appBuild: APP_BUILD + ' locked', schemaVersion: APP_SCHEMA_VERSION, date: new Date().toISOString(),
                lock: { salt: lock.salt, iv: lock.iv, privateKey: lock.privateKey },
                key: b64(await crypto.subtle.encrypt(AY_RSA, publicKey, rawKey)), gz, iv: box.iv, data: box.data
            };
        };
        const openLockedBackup = async (file, password) => {
            const privateKey = await unlockBackupPrivateKey(file.lock, password);
            try {
                const rawKey = await crypto.subtle.decrypt(AY_RSA, privateKey, unb64(file.key));
                const dataKey = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['decrypt']);
                let bytes = new Uint8Array(await aesOpen(file, dataKey));
                if (file.gz) bytes = await pipeBytes(bytes, new DecompressionStream('gzip'));
                return JSON.parse(textDecoder.decode(bytes));
            } catch (_) { throw new Error('فایل بکاپ خراب یا دست‌کاری شده است.'); }
        };

        // fields: [{key,label}] ؛ onSubmit(values) در صورت خطا throw می‌کند و پنجره باز می‌ماند.
        const BackupPasswordDialog = ({ title, hint, fields, submitLabel, onSubmit, onClose }) => {
            const [values, setValues] = useState({});
            const [error, setError] = useState('');
            const [busy, setBusy] = useState(false);
            const submit = async (e) => {
                e.preventDefault(); setError(''); setBusy(true);
                try { await onSubmit(values); }
                catch (err) { setError(err?.message || 'انجام نشد.'); setBusy(false); }
            };
            return <DialogFrame onClose={onClose} closeOnBackdrop={false} label={title} backdropClassName="fixed inset-0 z-[95] bg-slate-950/50 flex items-center justify-center p-4" panelClassName="w-full max-w-md bg-white rounded-3xl shadow-2xl p-6">
                <form onSubmit={submit} className="space-y-3" dir="rtl">
                    <h3 className="font-black text-slate-800">{title}</h3>
                    {hint && <p className="text-xs text-slate-500 leading-6">{hint}</p>}
                    {fields.map((f, i) => <label key={f.key} className="block text-xs font-bold text-slate-700">{f.label}
                        <input type="password" autoFocus={i === 0} autoComplete="off" value={values[f.key] || ''} onChange={e => setValues({ ...values, [f.key]: e.target.value })} className="mt-1 w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-indigo-500"/>
                    </label>)}
                    {error && <div role="alert" className="text-xs font-bold text-red-600 bg-red-50 border border-red-100 rounded-xl p-3">{error}</div>}
                    <div className="flex gap-2">
                        <button type="button" onClick={onClose} className="flex-1 border border-slate-200 rounded-xl py-2.5 font-bold text-slate-600 text-sm">انصراف</button>
                        <button type="submit" disabled={busy} className="flex-1 bg-indigo-600 text-white rounded-xl py-2.5 font-bold disabled:opacity-60 text-sm">{busy ? 'در حال انجام...' : submitLabel}</button>
                    </div>
                </form>
            </DialogFrame>;
        };

        const BackupLockCard = ({ lock, onChange }) => {
            const [mode, setMode] = useState(null); // 'set' | 'change' | 'remove'
            const confirmAction = useConfirm();
            const toast = useToast();
            const current = { key: 'current', label: 'رمز فعلی بکاپ' };
            const fresh = [{ key: 'next', label: 'رمز جدید (حداقل ۸ کاراکتر)' }, { key: 'again', label: 'تکرار رمز جدید' }];
            const submit = async (v) => {
                if (mode !== 'set') await unlockBackupPrivateKey(lock, v.current || '');
                if (mode === 'test') { toast.show('رمز درست است ✅'); setMode(null); return; }
                if (mode === 'remove') { onChange(null); toast.show('رمز بکاپ برداشته شد.'); }
                else {
                    if ((v.next || '').length < 8) throw new Error('رمز باید حداقل ۸ کاراکتر باشد.');
                    if (v.next !== v.again) throw new Error('تکرار رمز یکسان نیست.');
                    onChange(await makeBackupLock(v.next)); toast.show('رمز بکاپ ثبت شد. از این پس بکاپ‌ها قفل می‌شوند.');
                }
                setMode(null);
            };
            const forgot = async () => {
                if (await confirmAction('رمز فراموش‌شده قابل بازیابی نیست و بکاپ‌های قفل‌شده‌ی قبلی فقط با همان رمز باز می‌شوند. برای بکاپ‌های بعدی رمز تازه تعیین شود؟')) setMode('set');
            };
            const button = 'rounded-full border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700';
            return <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 mt-5">
                <div className="flex items-center justify-between gap-3">
                    <h3 className="text-lg font-black text-slate-800 flex items-center gap-2"><Lock size={18}/> رمز فایل بکاپ</h3>
                    <span className={`text-xs font-bold px-3 py-1.5 rounded-full ${lock ? 'text-emerald-700 bg-emerald-50' : 'text-amber-700 bg-amber-50'}`}>{lock ? 'فعال' : 'غیرفعال'}</span>
                </div>
                <p className="mt-3 text-xs text-slate-500 leading-6">اختیاری است. اگر فعال باشد، «ساخت پشتیبان کامل» و «ذخیره در فضای ابری» فایل قفل‌شده می‌سازند و بازیابی آن رمز می‌خواهد. ورود با Google و همگام‌سازی تغییری نمی‌کند و رمز نمی‌خواهد؛ خروجی اکسل، عکس فاکتور و نسخه‌های خودکار ابری قفل نمی‌شوند.</p>
                <p className="mt-2 text-xs text-rose-600 leading-6">اگر رمز را فراموش کنی، بکاپ‌های قفل‌شده باز نمی‌شوند. آن را جای امن نگه دار. بعد از تغییر رمز، بکاپ‌های قدیمی همچنان رمز قدیمی می‌خواهند.</p>
                <div className="flex flex-wrap gap-2 mt-4">
                    {lock ? <>
                        <button onClick={() => setMode('test')} className={button}>آزمایش رمز</button>
                        <button onClick={() => setMode('change')} className={button}>تغییر رمز</button>
                        <button onClick={() => setMode('remove')} className={button}>برداشتن رمز</button>
                        <button onClick={forgot} className={button}>رمز را فراموش کرده‌ام</button>
                    </> : <button onClick={() => setMode('set')} className="rounded-full bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white">تعیین رمز بکاپ</button>}
                </div>
                {mode && <BackupPasswordDialog key={mode} title={mode === 'set' ? 'تعیین رمز بکاپ' : mode === 'test' ? 'آزمایش رمز بکاپ' : mode === 'change' ? 'تغییر رمز بکاپ' : 'برداشتن رمز بکاپ'}
                    fields={mode === 'set' ? fresh : mode === 'change' ? [current, ...fresh] : [current]} submitLabel="ثبت" onSubmit={submit} onClose={() => setMode(null)}/>}
            </div>;
        };
