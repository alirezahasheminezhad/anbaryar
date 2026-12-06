//## ═══ app/28-app-root.jsx ═══
//## کامپوننت ریشه‌ی App: state سراسری، handlerهای ثبت/ویرایش/حذف و مسیریابی بین view‌ها.
//## ترتیب فایل‌ها در build.py مهم است؛ همه‌ی بخش‌ها یک scope مشترک دارند.
        // فهرست نماهای معتبر برای همگام‌سازی سبک با location.hash (بدون router سنگین).
        const AY_VIEWS = ['dashboard','pos','history','purchases','processing','consignments','estelam','backup','notes','docs','reminders','check-rass','inventory-master','today-exits','partial-shipments','item-flow','settings','critical','mahak-import','mother-bag-stock'];
        const App = () => {
            const [view, setView] = useState(() => { const h = (window.location.hash || '').replace(/^#/, ''); return AY_VIEWS.includes(h) ? h : 'dashboard'; });
            const [items, setItems] = useState([]);
            const [invoices, setInvoices] = useState([]);
            const [notes, setNotes] = useState([]);
            const [transactions, setTransactions] = useState([]);
            const [purchases, setPurchases] = useState([]);
            const [processingOrders, setProcessingOrders] = useState([]);
            const [consignments, setConsignments] = useState([]);
            const [consignFocus, setConsignFocus] = useState(''); // نام طرفی که از «خروجی‌های در انتظار» به صفحه‌ی امانی می‌رویم تا لیست روی همان فیلتر شود
            const [lastSaved, setLastSaved] = useState(null);
            const [saveError, setSaveError] = useState(false);
            const [securityNudgeDismissed, setSecurityNudgeDismissed] = useState(false);
            const [loading, setLoading] = useState(true);
            const [cloudBackups, setCloudBackups] = useState([]);
            const [cloudBusy, setCloudBusy] = useState(false);
            const [cloudError, setCloudError] = useState('');
            const [cloudAccount, setCloudAccount] = useState(null);
            const [cloudSyncStatus, setCloudSyncStatus] = useState('idle');
            const [cloudSyncedAt, setCloudSyncedAt] = useState(() => { try { return Number(localStorage.getItem('anbary_cloud_last_ok')) || 0; } catch (_) { return 0; } });
            const [backupEvents, setBackupEvents] = useState([]);
            useEffect(() => {
                if (cloudSyncStatus !== 'synced') return;
                const now = Date.now(); setCloudSyncedAt(now);
                try { localStorage.setItem('anbary_cloud_last_ok', String(now)); } catch (_) {}
            }, [cloudSyncStatus]);
            // اعلان‌های پشتیبان شبانه: هنگام ورود و هر ۱۰ دقیقه؛ نبودن شبکه یا ورود بی‌صدا نادیده گرفته می‌شود.
            useEffect(() => {
                if (!cloudAccount?.user) { setBackupEvents([]); return; }
                let alive = true;
                const load = () => AY_CLOUD.events().then(rows => { if (alive) setBackupEvents(rows); }).catch(() => {});
                load(); const timer = setInterval(load, 600000);
                return () => { alive = false; clearInterval(timer); };
            }, [cloudAccount?.user?.id]);
            const [cloudSyncRevision, setCloudSyncRevision] = useState(() => Number(localStorage.getItem('anbary_cloud_sync_revision') || 0));
            const [cloudSyncConflict, setCloudSyncConflict] = useState(null);
            const [searchTerm, setSearchTerm] = useState('');
            const [editingItem, setEditingItem] = useState(null);
            const [historyItem, setHistoryItem] = useState(null);
            const [mergeItem, setMergeItem] = useState(null); // بار پایه‌ای که ادغام از کنارش شروع شده
            const [excelPreview, setExcelPreview] = useState(null); // پیش‌نمایش ورود اکسل قبل از اعمال روی موجودی
            const [countingItem, setCountingItem] = useState(null); // کالایی که در حال شمارش فیزیکی موجودی آن هستیم
            const [editingInvoice, setEditingInvoice] = useState(null);
            const [viewInvoice, setViewInvoice] = useState(null); const [viewDocument, setViewDocument] = useState(null);
            // رفتن به یک صفحه‌ی «معمولی» (نه از مسیر صریح «ویرایش فاکتور»)؛ همیشه ابتدا editingInvoice پاک می‌شود.
            // باگ مهم قبلی: چون سایدبار مستقیماً setView خام را صدا می‌زد، اگر کاربر وارد ویرایش یک فاکتور می‌شد و
            // بدون ذخیره از طریق سایدبار جای دیگری می‌رفت، editingInvoice ست‌شده باقی می‌ماند. بعد با کلیک روی
            // «فاکتور فروش (وزنی)» برای صدور یک فاکتور کاملاً جدید، در واقع بی‌خبر همان فاکتور قدیمی در حال ویرایش بود
            // و ذخیره‌ی «فاکتور جدید» به‌جای ثبت مستقل، به‌عنوان ویرایش همان فاکتور قدیمی اعمال و باعث محاسبه‌ی
            // نادرست موجودی (برگشت/کسر اشتباه) می‌شد. navigateTo تضمین می‌کند هر پیمایش عادی این حالت را ریست کند.
            const navigateTo = (v) => { setEditingInvoice(null); setView(v); };
            // همگام‌سازی سبک view با location.hash تا Back/Refresh/Deep-link کار کند. تغییرِ برنامه‌ایِ
            // hash (که از خودِ view می‌آید) در listener نادیده گرفته می‌شود تا editingInvoice هنگام ویرایش فاکتور پاک نشود.
            const lastProgHashRef = useRef(null);
            useEffect(() => {
                // Supabase باید callback ورود را بخواند؛ تغییر زودهنگام hash می‌تواند token/code را پاک کند.
                const search = new URLSearchParams(window.location.search);
                const hash = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
                const isAuthCallback =
                    search.has('code') || search.has('token_hash') || search.has('ay_auth_bridge') ||
                    search.has('access_token') || hash.has('access_token') || hash.has('code') ||
                    hash.has('error') || hash.has('error_description');
                if (isAuthCallback) return;
                const target = '#' + view;
                if (window.location.hash !== target) { lastProgHashRef.current = target; window.location.hash = view; }
            }, [view]);
            useEffect(() => {
                const onHash = () => {
                    if (window.location.hash === lastProgHashRef.current) return;
                    const h = (window.location.hash || '').replace(/^#/, '');
                    navigateTo(AY_VIEWS.includes(h) ? h : 'dashboard');
                };
                window.addEventListener('hashchange', onHash);
                return () => window.removeEventListener('hashchange', onHash);
            }, []);
            const [appSettings, setAppSettings] = useState(loadSettings());
            const [inventoryViewMode, setInventoryViewMode] = useState('table'); // 'card' | 'table'
            const [showAddForm, setShowAddForm] = useState(false); // فرم افزودن کالا فقط با دکمه‌ی «+ افزودن کالا» باز می‌شود
            const [showSecurityCenter, setShowSecurityCenter] = useState(false);
            useEffect(()=>{
                const fn=()=>setShowSecurityCenter(true);
                window.addEventListener('anbaryar:open-security',fn);
                return ()=>window.removeEventListener('anbaryar:open-security',fn);
            },[]);
            const toast = useToast();
            const confirmAction = useConfirm();

            // وضعیت ورود ابری با تغییر نشست Supabase همگام می‌ماند؛ در حالت آفلاین کتابخانه‌ی ابری اصلاً بارگذاری نمی‌شود.
            useEffect(() => {
                if (new URLSearchParams(window.location.search).has('ay_auth_bridge')) return;
                let alive = true;
                let starting = false;
                let subscription = null;
                const startWatching = () => {
                    if (!alive || !navigator.onLine || starting || subscription) return;
                    starting = true;
                    AY_CLOUD.watchAuth((event, session) => {
                        if (!alive) return;
                        if (event === 'SIGNED_OUT') {
                            setCloudAccount(null);
                            setCloudSyncStatus('idle');
                            return;
                        }
                        if (!session?.user) return;
                        setCloudAccount(prev => ({
                            user: session.user,
                            identities: prev?.user?.id === session.user.id ? (prev.identities || []) : []
                        }));
                        if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'USER_UPDATED') {
                            // فراخوانی account را از callback رویداد خارج می‌کنیم تا قفل داخلی Auth ایجاد نشود.
                            setTimeout(() => {
                                AY_CLOUD.account().then(account => {
                                    if (alive) setCloudAccount(account);
                                }).catch(err => console.warn('Cloud account refresh failed:', err));
                            }, 0);
                        }
                    }).then(next => {
                        starting = false;
                        subscription = next;
                        if (!alive) subscription?.unsubscribe();
                    }).catch(err => {
                        starting = false;
                        console.warn('Cloud auth listener failed:', err);
                    });
                };
                startWatching();
                window.addEventListener('online', startWatching);
                return () => {
                    alive = false;
                    window.removeEventListener('online', startWatching);
                    subscription?.unsubscribe();
                };
            }, []);

            // نسل داده: هر بازیابی پشتیبان آن را جلو می‌برد تا اگر بارگذاری اولیه هنوز در جریان بود،
            // نتیجه‌ی قدیمیِ آن روی داده‌ی تازه بازیابی‌شده نوشته نشود (باگ پریدن داده بعد از رفرش).
            const ayDataGenRef = useRef(0);
            const ayInitialSaveRef = useRef(true);
            const ayCloudSyncBusyRef = useRef(false);
            const ayCloudSyncStartupRef = useRef(false);
            const ayCloudMutationSeqRef = useRef(0);
            const ayCloudLiveStateRef = useRef(null);
            ayCloudLiveStateRef.current = { items, invoices, notes, transactions, purchases, processingOrders, consignments, appSettings };
            useEffect(() => {
                let alive = true;
                const gen = ayDataGenRef.current;
                (async () => {
                    const d = await loadDataSecure();
                    if (!alive || gen !== ayDataGenRef.current) return;
                    setItems(d.items); setInvoices(d.invoices); setNotes(d.notes); setTransactions(d.transactions);
                    setPurchases(d.purchases); setProcessingOrders(d.processingOrders); setConsignments(d.consignments);
                    setLoading(false);
                })();
                return () => { alive = false; };
            }, []);


            useEffect(() => {
                if (loading) return;
                // اولین اجرا فقط داده‌ی موجود را hydrate کرده است؛ ذخیره‌ی مجدد لازم نیست.
                if (ayInitialSaveRef.current) { ayInitialSaveRef.current = false; return; }
                // debounce کوتاه: تغییرهای پشت‌سرهم (تایپ/چند setState) یک‌بار ذخیره شوند.
                const t = setTimeout(async () => {
                    try {
                        await saveData(items, invoices, notes, transactions, purchases, processingOrders, consignments);
                        setLastSaved(new Date());
                        setSaveError(false);
                    } catch (e) {
                        console.error('ذخیره‌سازی ناموفق:', e);
                        setSaveError(true);
                        notifyToast('ذخیره‌سازی ناموفق بود؛ تغییرات ممکن است حفظ نشوند. از بخش پشتیبان‌گیری یک نسخه‌ی خارجی بگیرید.', null, 8000);
                    }
                }, 400);
                return () => clearTimeout(t);
            }, [items, invoices, notes, transactions, purchases, processingOrders, consignments, loading]);


            // پشتیبان‌گیری خودکار روزانه‌ی ابری حذف شد: رکورد همگام‌سازی خودش نسخه‌ی ابری حساب است (پشتیبان دستی همچنان در دسترس است).

            // همگام‌سازی خودکار: ذخیره‌ی محلی همیشه اول انجام می‌شود؛ بعد از آن نسخه‌ی کامل به ابر می‌رود.
            // شروع اولیه از داده‌ی محلی/ابری تشخیص داده می‌شود و تغییرات بعدی با تأخیر کوتاه تجمیع می‌شوند.
            useEffect(() => {
                if (loading || new URLSearchParams(window.location.search).has('ay_auth_bridge')) return;
                ayCloudMutationSeqRef.current += 1;
            }, [loading, items, invoices, notes, transactions, purchases, processingOrders, consignments, appSettings]);

            useEffect(() => {
                if (loading || new URLSearchParams(window.location.search).has('ay_auth_bridge')) return;
                const reason = ayCloudSyncStartupRef.current ? 'local-change' : 'startup';
                ayCloudSyncStartupRef.current = true;
                const timer = setTimeout(() => handleCloudSync(reason), reason === 'startup' ? 2400 : 1600);
                return () => clearTimeout(timer);
            }, [loading, items, invoices, notes, transactions, purchases, processingOrders, consignments, appSettings, cloudSyncConflict]);

            useEffect(() => {
                if (loading || new URLSearchParams(window.location.search).has('ay_auth_bridge')) return;
                const retry = () => {
                    if (navigator.onLine && document.visibilityState === 'visible') {
                        handleCloudSync('poll');
                    }
                };
                window.addEventListener('online', retry);
                window.addEventListener('focus', retry);
                document.addEventListener('visibilitychange', retry);
                const timer = setInterval(retry, 15000);
                return () => {
                    window.removeEventListener('online', retry);
                    window.removeEventListener('focus', retry);
                    document.removeEventListener('visibilitychange', retry);
                    clearInterval(timer);
                };
            }, [loading, items, invoices, notes, transactions, purchases, processingOrders, consignments, appSettings, cloudSyncConflict]);

            // ابزار استعلام در iframe هم‌مبدأ است؛ تغییر localStorage آن از پنجره‌ی اصلی با storage event دیده می‌شود.
            useEffect(() => {
                const embeddedKeys = new Set(['freightAppData_v2', 'autoBackup', 'theme']);
                const onStorage = (event) => {
                    if (event.key && embeddedKeys.has(event.key)) {
                        localStorage.setItem('anbary_cloud_sync_force_dirty', String(Date.now()) + ':' + Math.random().toString(36).slice(2));
                        handleCloudSync('embedded-change');
                    }
                };
                window.addEventListener('storage', onStorage);
                return () => window.removeEventListener('storage', onStorage);
            }, [items, invoices, notes, transactions, purchases, processingOrders, consignments, appSettings, cloudSyncConflict]);

            const logTransaction = (item, type, quantity, newStock, invoiceId, recipient, desc, txId) => {
                const id = txId || generateId();
                const newTx = { id, itemId: item.id, itemName: item.name, type, quantity, currentStock: newStock, date: Date.now(), invoiceId, recipient, description: desc };
                setTransactions(prev => [newTx, ...prev]);
                return id;
            };

            // افزودن یک دسته کالا به انبار (خرید دریافت‌شده / بازگشت از پردازش) - کالای موجود را افزایش می‌دهد یا کالای جدید می‌سازد
            const addItemsToInventory = (baseItems, incomingItems, refId, refName, txType, note, meta) => {
                const newItems = [...baseItems];
                // meta (اختیاری): از یک خرید/بار می‌آید — منبع (خرید/آسیاب)، انبار مقصد، وزن کیسه و کسری هر کیسه
                // این‌ها روی کالای موجود/جدید هم اعمال می‌شوند تا اطلاعات آخرین محموله همراه کالا ثبت بماند
                const metaFields = meta ? {
                    ...(meta.warehouseId ? { warehouseId: meta.warehouseId } : {}),
                    ...(meta.bagWeight != null ? { bagWeight: meta.bagWeight } : {}),
                    ...(meta.deductionPerBag != null ? { deductionPerBag: meta.deductionPerBag } : {}),
                    ...(meta.source ? { lastSource: meta.source } : {}),
                } : {};
                incomingItems.forEach(c => {
                    let idx = c.itemId ? newItems.findIndex(i => i.id === c.itemId) : -1;
                    if (idx === -1) idx = newItems.findIndex(i => i.name === c.name && i.brand === (c.brand || '') && i.tag === (c.tag || ''));
                    if (idx > -1) {
                        const newStock = newItems[idx].quantity + c.qty;
                        logTransaction(newItems[idx], txType, c.qty, newStock, refId, refName, note);
                        newItems[idx] = { ...newItems[idx], ...metaFields, quantity: newStock, lastUpdated: Date.now() };
                    } else {
                        const newItem = { id: generateId(), name: c.name, brand: c.brand || '', tag: c.tag || 'عمومی', quantity: c.qty, unit: c.unit || 'عدد', lastUpdated: Date.now(), ...metaFields };
                        logTransaction(newItem, txType, c.qty, c.qty, refId, refName, note);
                        newItems.unshift(newItem);
                    }
                });
                return newItems;
            };

            // کسر یک دسته کالا از انبار (ارسال به پردازش)
            const deductItemsFromInventory = (baseItems, outgoingItems, refId, refName, txType, note) => {
                const newItems = [...baseItems];
                outgoingItems.forEach(c => {
                    const idx = newItems.findIndex(i => i.id === c.itemId);
                    if (idx > -1) {
                        const newStock = newItems[idx].quantity - c.qty;
                        logTransaction(newItems[idx], txType, -c.qty, newStock, refId, refName, note);
                        newItems[idx] = { ...newItems[idx], quantity: newStock, lastUpdated: Date.now() };
                    }
                });
                return newItems;
            };

            // برگرداندن اقلامی که قبلاً به انبار اضافه شده بودند (برای لغو/حذف یک خرید دریافت‌شده یا یک بازگشت از پردازش)
            // برخلاف deductItemsFromInventory، اینجا اگر itemId نبود (کالای دستیِ خریدِ خارج از انبار) از روی نام/برند/تگ هم پیدا می‌شود
            const reverseItemsFromInventory = (baseItems, addedItems, refId, refName, txType, note) => {
                const newItems = [...baseItems];
                addedItems.forEach(c => {
                    let idx = c.itemId ? newItems.findIndex(i => i.id === c.itemId) : -1;
                    if (idx === -1) idx = newItems.findIndex(i => i.name === c.name && i.brand === (c.brand || '') && i.tag === (c.tag || ''));
                    if (idx > -1) {
                        const newStock = newItems[idx].quantity - c.qty;
                        logTransaction(newItems[idx], txType, -c.qty, newStock, refId, refName, note);
                        newItems[idx] = { ...newItems[idx], quantity: newStock, lastUpdated: Date.now() };
                    }
                });
                return newItems;
            };

            // --- خرید و کالای در راه ---
            const handleAddPurchase = (p) => {
                if (p.status === 'received') {
                    setItems(prev => addItemsToInventory(prev, p.items, p.id, p.supplier, 'PURCHASE_RECEIVE', 'خرید و دریافت فوری', p));
                    setPurchases(prev => [{ ...p, receivedDate: faDate(new Date()) }, ...prev]);
                } else {
                    setPurchases(prev => [p, ...prev]);
                }
            };
            const handleReceivePurchase = (id) => {
                const p = purchases.find(x => x.id === id);
                if (!p) return;
                // محافظ ضد تکرار: اگر این خرید قبلاً دریافت شده (مثلاً به‌خاطر کلیک دوباره یا اجرای همزمان از دو تب)،
                // دوباره به موجودی اضافه نشود؛ چون هر خرید فقط یک‌بار مجاز است «دریافت» شود.
                if (p.status === 'received') return;
                setItems(prev => addItemsToInventory(prev, p.items, p.id, p.supplier, 'PURCHASE_RECEIVE', 'دریافت خرید (در راه)', p));
                setPurchases(prev => prev.map(x => x.id === id ? { ...x, status: 'received', receivedDate: faDate(new Date()) } : x));
            };
            const handleCancelPurchase = async (id) => {
                const p = purchases.find(x => x.id === id);
                if (!p) return;
                if (p.status === 'received') { toast.show('خریدهای دریافت‌شده قابل لغو نیستند.'); return; }
                if (await confirmAction('لغو این خرید؟')) setPurchases(prev => prev.filter(x => x.id !== id));
            };
            // ویرایش خرید: اگر هنوز «در راه» است (وارد انبار نشده)، آزادانه قابل ویرایش (اقلام هم)؛
            // اگر «دریافت‌شده» است، فقط فروشنده/تاریخ/توضیحات قابل ویرایش‌اند تا موجودی به‌هم نریزد (خودِ EditPurchaseModal این محدودیت را اعمال می‌کند)
            const handleEditPurchase = (updated) => {
                const old = purchases.find(x => x.id === updated.id);
                if (!old) return;
                if (old.status === 'received') {
                    // اقلام دست‌نخورده می‌ماند (توسط مودال قفل شده)، فقط متادیتا ذخیره می‌شود
                    setPurchases(prev => prev.map(x => x.id === updated.id ? { ...x, supplier: updated.supplier, date: updated.date, description: updated.description } : x));
                } else {
                    setPurchases(prev => prev.map(x => x.id === updated.id ? { ...updated } : x));
                }
            };
            // حذف خرید: اگر قبلاً دریافت شده و وارد انبار شده، همان مقدار از انبار کم می‌شود تا موجودی درست بماند
            const handleDeletePurchase = async (id) => {
                const p = purchases.find(x => x.id === id);
                if (!p) return;
                if (p.status === 'received') {
                    if (!(await confirmAction(`این خرید قبلاً دریافت و وارد انبار شده است. با حذف آن، همان مقدار از موجودی انبار کم می‌شود. ادامه می‌دهید؟`))) return;
                    setItems(prev => reverseItemsFromInventory(prev, p.items, p.id, p.supplier, 'PURCHASE_DELETE_REVERSAL', 'حذف خرید دریافت‌شده (برگشت موجودی)'));
                } else {
                    if (!(await confirmAction('این خرید حذف شود؟'))) return;
                }
                setPurchases(prev => prev.filter(x => x.id !== id));
            };
            // تسویه (پرداخت) یک یا چند خرید به‌صورت هم‌زمان — برای «تسویه گروهی» در لیست خریدها
            const handleSettlePurchase = (ids, status) => {
                const idSet = new Set(ids);
                setPurchases(prev => prev.map(x => idSet.has(x.id) ? { ...x, paymentStatus: status, settledDate: status === 'settled' ? faDate(new Date()) : undefined } : x));
            };
            // تسویه فاکتور فروش با مشتری — برای گزارش تطبیق خرید/فروش هر طرف‌حساب
            const handleSettleInvoice = (ids, status) => {
                const idSet = new Set(ids);
                setInvoices(prev => prev.map(x => idSet.has(x.id) ? { ...x, paymentStatus: status, settledDate: status === 'settled' ? faDate(new Date()) : undefined } : x));
            };

            // --- آنالیز / پردازش ---
            // کیسه‌های خالیِ هر کالا: با ارسال بار به پردازش، همان تعداد کیسه‌ی همان نام (بدون رنگ و بدون کیسه‌ی مادر) خالی می‌شود
            // و باید برگردد. این تعداد فقط «در انتظار برگشت» است و تا وقتی برگشتنش ثبت نشده، به موجودی اضافه نمی‌شود.
            const computeExpectedEmptyBags = (orderItems) => {
                const map = {};
                (orderItems || []).forEach(it => {
                    const name = String(it.name || '').trim();
                    const qty = Number(it.qty) || 0;
                    if (!name || qty <= 0) return;
                    if (!map[name]) map[name] = { name, unit: it.unit || 'کیسه', qty: 0 };
                    map[name].qty += qty;
                });
                return Object.values(map);
            };
            const handleAddProcessing = (o) => {
                if (o.status === 'sent') {
                    setItems(prev => deductItemsFromInventory(prev, o.items, o.id, o.recipient, 'PROCESS_SEND', 'ارسال به پردازش (آنالیز)'));
                    setProcessingOrders(prev => [{ ...o, sentDate: faDate(new Date()), emptyBagsExpected: computeExpectedEmptyBags(o.items) }, ...prev]);
                } else {
                    setProcessingOrders(prev => [o, ...prev]);
                }
            };
            const handleSendProcessing = (id) => {
                const o = processingOrders.find(x => x.id === id);
                if (!o) return;
                // محافظ ضد تکرار: مثل دریافت خرید، این سفارش نباید دوباره ارسال (و دوباره از انبار کسر) شود
                if (o.status !== 'reserved') return;
                setItems(prev => deductItemsFromInventory(prev, o.items, o.id, o.recipient, 'PROCESS_SEND', 'ارسال به پردازش (آنالیز)'));
                setProcessingOrders(prev => prev.map(x => x.id === id ? { ...x, status: 'sent', sentDate: faDate(new Date()), emptyBagsExpected: computeExpectedEmptyBags(o.items) } : x));
            };
            const handleCancelProcessing = async (id) => {
                const o = processingOrders.find(x => x.id === id);
                if (!o) return;
                if (o.status !== 'reserved') { toast.show('فقط سفارش‌های رزروشده (هنوز ارسال‌نشده) قابل لغو هستند.'); return; }
                if (await confirmAction('لغو این سفارش پردازش؟')) setProcessingOrders(prev => prev.filter(x => x.id !== id));
            };
            const handleReturnProcessing = (id, returnedItems, bagsReturned) => {
                const o = processingOrders.find(x => x.id === id);
                if (!o) return;
                setItems(prev => addItemsToInventory(prev, returnedItems, o.id, o.recipient, 'PROCESS_RETURN', 'بازگشت از پردازش (آنالیز)'));
                setProcessingOrders(prev => prev.map(x => x.id === id ? { ...x, status: 'returned', returnedItems, returnedDate: faDate(new Date()), emptyBagsReturned: Array.isArray(bagsReturned) ? bagsReturned : [] } : x));
                // کیسه‌های خالیِ برگشتیِ هر نام به موجودی کیسه‌های خالیِ همان نام اضافه می‌شود
                if (Array.isArray(bagsReturned) && bagsReturned.length) {
                    const next = [...(appSettings.emptyBagStock || [])];
                    bagsReturned.forEach(b => {
                        const i = next.findIndex(x => x.name === b.name);
                        if (i >= 0) next[i] = { ...next[i], qty: (Number(next[i].qty) || 0) + (Number(b.qty) || 0) };
                        else next.push({ name: b.name, qty: Number(b.qty) || 0 });
                    });
                    const mergedSettings = { ...appSettings, emptyBagStock: next };
                    setAppSettings(mergedSettings);
                    saveSettings(mergedSettings);
                }
            };
            // ویرایش سفارش پردازش: اگر هنوز «رزرو» است (از انبار کسر نشده)، آزادانه قابل ویرایش؛
            // اگر ارسال/برگشت شده، فقط مقصد/تاریخ/توضیحات قابل ویرایش‌اند (مودال این را اعمال می‌کند)
            const handleEditProcessing = (updated) => {
                const old = processingOrders.find(x => x.id === updated.id);
                if (!old) return;
                if (old.status !== 'reserved') {
                    setProcessingOrders(prev => prev.map(x => x.id === updated.id ? { ...x, recipient: updated.recipient, date: updated.date, description: updated.description } : x));
                } else {
                    setProcessingOrders(prev => prev.map(x => x.id === updated.id ? { ...updated } : x));
                }
            };
            // حذف سفارش پردازش: بسته به وضعیت، اثرات آن روی انبار به‌طور کامل برگردانده می‌شود
            const handleDeleteProcessing = async (id) => {
                const o = processingOrders.find(x => x.id === id);
                if (!o) return;
                if (o.status === 'reserved') {
                    if (!(await confirmAction('این سفارش حذف شود؟'))) return;
                } else if (o.status === 'sent') {
                    if (!(await confirmAction('این سفارش قبلاً ارسال و از انبار کسر شده است. با حذف آن، همان مقدار به موجودی انبار برمی‌گردد. ادامه می‌دهید؟'))) return;
                    setItems(prev => addItemsToInventory(prev, o.items, o.id, o.recipient, 'PROCESS_DELETE_REVERSAL', 'حذف سفارش ارسال‌شده (برگشت موجودی مواد اولیه)'));
                } else if (o.status === 'returned') {
                    if (!(await confirmAction('این سفارش قبلاً ارسال و بازگشت داده شده است. با حذف آن، محصولِ بازگشتی از انبار کم و موادِ اولیه ارسالی به انبار برمی‌گردد. ادامه می‌دهید؟'))) return;
                    setItems(prev => {
                        let next = reverseItemsFromInventory(prev, o.returnedItems || [], o.id, o.recipient, 'PROCESS_DELETE_REVERSAL', 'حذف سفارش برگشته (کسر محصول بازگشتی)');
                        next = addItemsToInventory(next, o.items, o.id, o.recipient, 'PROCESS_DELETE_REVERSAL', 'حذف سفارش برگشته (برگشت مواد اولیه)');
                        return next;
                    });
                    // کیسه‌های خالیِ برگشت‌خورده‌ی این سفارش هم از موجودی کیسه‌های خالیِ همان نام کم می‌شوند
                    if (Array.isArray(o.emptyBagsReturned) && o.emptyBagsReturned.length) {
                        const next = [...(appSettings.emptyBagStock || [])];
                        o.emptyBagsReturned.forEach(b => {
                            const i = next.findIndex(x => x.name === b.name);
                            if (i >= 0) next[i] = { ...next[i], qty: (Number(next[i].qty) || 0) - (Number(b.qty) || 0) };
                        });
                        const mergedSettings = { ...appSettings, emptyBagStock: next };
                        setAppSettings(mergedSettings);
                        saveSettings(mergedSettings);
                    }
                }
                setProcessingOrders(prev => prev.filter(x => x.id !== id));
            };

            const handleMergeProcessing = async (ids) => {
                const uniqueIds=[...new Set(ids||[])]; if(uniqueIds.length<2) return;
                const selected=processingOrders.filter(o=>uniqueIds.includes(o.id)); if(selected.length!==uniqueIds.length) return;
                const first=selected[0];
                const sameRecipient=selected.every(o=>String(o.recipient||'').trim().toLocaleLowerCase('fa-IR')===String(first.recipient||'').trim().toLocaleLowerCase('fa-IR'));
                const sameStatus=selected.every(o=>o.status===first.status);
                if(!sameRecipient || !sameStatus){ toast.show('فقط آنالیزهای هم‌مقصد و هم‌وضعیت قابل ادغام هستند.'); return; }
                if(!(await confirmAction(`این ${selected.length} سند آنالیز با هم ادغام شوند؟ موجودی انبار دوباره تغییر نمی‌کند.`))) return;
                const mergeItems=(rows)=>{ const map=new Map(); (rows||[]).forEach(it=>{ const k=it.itemId||`${it.name}|${it.brand||''}|${it.tag||''}`; const old=map.get(k); if(!old) map.set(k,{...it,qty:Number(it.qty)||0,weight:Number(it.weight)||0}); else map.set(k,{...old,qty:(Number(old.qty)||0)+(Number(it.qty)||0),weight:(Number(old.weight)||0)+(Number(it.weight)||0)}); }); return [...map.values()]; };
                const merged={...first,id:generateId(),date:selected.map(o=>o.date).sort()[0]||first.date,description:`ادغام ${selected.length} سند آنالیز — ${first.recipient}`,items:mergeItems(selected.flatMap(o=>o.items||[])),returnedItems:first.status==='returned'?mergeItems(selected.flatMap(o=>o.returnedItems||[])):undefined,timestamp:Date.now(),mergedFromIds:selected.map(o=>o.id),mergedAt:faDate(new Date())};
                setProcessingOrders(prev=>[merged,...prev.filter(o=>!uniqueIds.includes(o.id))]);
                toast.show(`آنالیزها ادغام شدند؛ ${selected.length} سند به یک سند تجمیعی تبدیل شد.`);
            };

            // --- امانی (قرض بار): گرفتن امانی مثل دریافت خرید (افزایش فوری) و دادن امانی مثل ارسال به پردازش (کسر فوری) رفتار می‌کند ---
            const handleAddConsignment = (c) => {
                if (c.direction === 'borrowed') {
                    setItems(prev => addItemsToInventory(prev, c.items, c.id, c.party, 'CONSIGN_BORROW_IN', 'دریافت امانی (باید برگردد)'));
                } else {
                    setItems(prev => deductItemsFromInventory(prev, c.items, c.id, c.party, 'CONSIGN_LEND_OUT', 'ارسال امانی (باید برگردد)'));
                }
                setConsignments(prev => [c, ...prev]);
            };
            // برگشت امانی می‌تواند چندمرحله‌ای باشد و با تعداد کمتر/بیشتر از حد ثبت‌شده انجام شود؛
            // این تابع فقط همان محموله‌ای که همین الان رد و بدل شده را روی موجودی اعمال می‌کند و آن را به برگشتی‌های قبلی این رکورد اضافه (تجمیع) می‌کند.
            // وقتی جمع برگشتی‌ها برای همه ردیف‌ها به مقدار ثبت‌شده رسید (یا بیشتر شد)، رکورد کامل/برگشته حساب می‌شود؛ در غیر این صورت همچنان «در جریان» می‌ماند تا بعداً هم بشود برگشت زد.
            // نکته‌ی کلیدیِ داینامیک بودن: اگر جمعِ برگشتی از مقدار ثبت‌شده‌ی اولیه بیشتر شود («مازاد»)، این مازاد دیگر فقط یک برچسب نیست —
            // به‌صورت خودکار یک سند امانیِ جدید و مستقل در جهتِ معکوس (بدهکار⇄بستانکار) ساخته می‌شود که خودش هم می‌تواند بعداً دادوستد/برگشت جزئی داشته باشد
            // (و اگر آن هم روزی مازاد پیدا کند، همین منطق دوباره برایش اجرا و یک سند جدیدِ دیگر در جهت معکوس ساخته می‌شود — یعنی زنجیره‌ای از تسویه‌های متوالی).
            // اثر فیزیکیِ کل مقدار رد و بدل‌شده (حتی مازاد) همین‌جا و یک‌بار روی انبار اعمال می‌شود؛ سند جدید صرفاً دفترداریِ آن مازاد است و دوباره روی انبار اثر نمی‌گذارد.
            const handleReturnConsignment = (id, returnedItems) => {
                const c = consignments.find(x => x.id === id);
                if (!c) return;
                if (c.direction === 'borrowed') {
                    setItems(prev => deductItemsFromInventory(prev, returnedItems, c.id, c.party, 'CONSIGN_BORROW_RETURN', 'برگشت امانیِ گرفته‌شده به طرف'));
                } else {
                    setItems(prev => addItemsToInventory(prev, returnedItems, c.id, c.party, 'CONSIGN_LEND_RETURN', 'برگشت امانیِ داده‌شده از طرف'));
                }
                const itemKey = (it) => it.itemId || `${it.name}|${it.brand || ''}|${it.tag || ''}`;
                const prevCumulative = (c.returnedItems || []).map(it => ({ ...it }));
                const rawCumulative = prevCumulative.map(it => ({ ...it }));
                returnedItems.forEach(r => {
                    const idx = rawCumulative.findIndex(it => itemKey(it) === itemKey(r));
                    if (idx > -1) {
                        rawCumulative[idx] = { ...rawCumulative[idx], qty: (Number(rawCumulative[idx].qty) || 0) + (Number(r.qty) || 0), weight: (Number(rawCumulative[idx].weight) || 0) + (Number(r.weight) || 0) };
                    } else {
                        rawCumulative.push({ ...r });
                    }
                });
                // نسخه‌ی «سقف‌خورده» که روی خودِ سند اصلی ذخیره می‌شود: هیچ‌وقت از مقدار ثبت‌شده‌ی همان قلم بیشتر نمی‌شود
                // (چون هر چه بیشتر از سقف باشد، به سند جدیدِ جهت‌معکوس منتقل شده است)
                const cappedCumulative = rawCumulative.map(it => {
                    const orig = c.items.find(o => itemKey(o) === itemKey(it));
                    const origQty = orig ? (Number(orig.qty) || 0) : 0;
                    return { ...it, qty: Math.min(Number(it.qty) || 0, origQty) };
                });
                // مازادِ تازه‌ایجادشده در همین برگشت (نه کل مازاد تاریخی) به تفکیک قلم
                const surplusItems = [];
                c.items.forEach(orig => {
                    const key = itemKey(orig);
                    const origQty = Number(orig.qty) || 0;
                    if (origQty <= 0) return;
                    const rawQty = (rawCumulative.find(it => itemKey(it) === key)?.qty) || 0;
                    const prevQty = (prevCumulative.find(it => itemKey(it) === key)?.qty) || 0;
                    const newSurplusTotal = Math.max(0, rawQty - origQty);
                    const prevSurplusTotal = Math.max(0, prevQty - origQty);
                    const deltaSurplus = newSurplusTotal - prevSurplusTotal;
                    if (deltaSurplus > 0) {
                        const unitWeight = orig.weight ? (Number(orig.weight) || 0) / origQty : 0;
                        surplusItems.push({ itemId: orig.itemId || null, name: orig.name, brand: orig.brand || '', tag: orig.tag || 'عمومی', unit: orig.unit || 'عدد', qty: deltaSurplus, weight: +(unitWeight * deltaSurplus).toFixed(3) });
                    }
                });
                const fullyReturned = c.items.every(orig => {
                    const capped = cappedCumulative.find(it => itemKey(it) === itemKey(orig));
                    return (capped ? Number(capped.qty) || 0 : 0) >= (Number(orig.qty) || 0);
                });
                const todayFa = faDate(new Date());
                setConsignments(prev => {
                    let next = prev.map(x => x.id === id ? { ...x, status: fullyReturned ? 'returned' : 'pending', returnedItems: cappedCumulative, returnedDate: todayFa } : x);
                    if (surplusItems.length > 0) {
                        const newDirection = c.direction === 'borrowed' ? 'lent' : 'borrowed';
                        const surplusTotal = surplusItems.reduce((s, it) => s + (Number(it.weight) || 0) * (Number(it.price) || 0), 0);
                        const newRecord = {
                            id: generateId(),
                            direction: newDirection,
                            party: c.party,
                            date: todayFa,
                            description: `ایجاد خودکار از مازادِ برگشتِ امانی «${c.party}» (سند مبدأ #${c.id.slice(-6)})`,
                            items: surplusItems,
                            status: 'pending',
                            timestamp: Date.now(),
                            returnedItems: [],
                            sourceConsignmentId: c.id,
                            autoGenerated: true,
                        };
                        next = [newRecord, ...next];
                    }
                    return next;
                });
            };
            // ویرایش امانی: طرف‌حساب/تاریخ/توضیحات/تسویه آزادانه ویرایش می‌شوند. اگر تعداد/وزن ردیف‌ها هم تغییر کند
            // (برای اصلاح مقداری که در لحظه ثبت اشتباه بوده)، فقط مابه‌التفاوت (نه کل عدد) روی موجودی انبار اعمال می‌شود
            // تا صحت موجودی حفظ شود؛ اقلام حذف‌شده یا اضافه‌شده هم به همین ترتیب با کل مقدارشان لحاظ می‌شوند.
            const handleEditConsignment = (updated) => {
                const original = consignments.find(x => x.id === updated.id);
                if (!original) return;
                const itemKey = (it) => it.itemId || `${it.name}|${it.brand || ''}|${it.tag || ''}`;
                const oldMap = {}; (original.items || []).forEach(it => { oldMap[itemKey(it)] = it; });
                const newMap = {}; (updated.items || []).forEach(it => { newMap[itemKey(it)] = it; });
                const allKeys = new Set([...Object.keys(oldMap), ...Object.keys(newMap)]);
                setItems(prev => {
                    let next = prev;
                    allKeys.forEach(k => {
                        const oldIt = oldMap[k], newIt = newMap[k];
                        const oldQty = oldIt ? (Number(oldIt.qty) || 0) : 0;
                        const newQty = newIt ? (Number(newIt.qty) || 0) : 0;
                        const delta = newQty - oldQty;
                        if (delta === 0) return;
                        const base = newIt || oldIt;
                        const deltaItem = { ...base, qty: Math.abs(delta) };
                        if (original.direction === 'borrowed') {
                            // امانی گرفته‌شده در ثبت اولیه موجودی را افزایش داده بود؛ اصلاح به همان جهت دنبال می‌شود
                            next = delta > 0
                                ? addItemsToInventory(next, [deltaItem], updated.id, updated.party, 'CONSIGN_EDIT_ADJUST', 'اصلاح تعداد امانی گرفته‌شده (افزایش)')
                                : deductItemsFromInventory(next, [deltaItem], updated.id, updated.party, 'CONSIGN_EDIT_ADJUST', 'اصلاح تعداد امانی گرفته‌شده (کاهش)');
                        } else {
                            // امانی داده‌شده در ثبت اولیه موجودی را کم کرده بود؛ اصلاح برعکس آن دنبال می‌شود
                            next = delta > 0
                                ? deductItemsFromInventory(next, [deltaItem], updated.id, updated.party, 'CONSIGN_EDIT_ADJUST', 'اصلاح تعداد امانی داده‌شده (افزایش)')
                                : addItemsToInventory(next, [deltaItem], updated.id, updated.party, 'CONSIGN_EDIT_ADJUST', 'اصلاح تعداد امانی داده‌شده (کاهش)');
                        }
                    });
                    return next;
                });
                setConsignments(prev => prev.map(x => x.id === updated.id ? { ...x, party: updated.party, date: updated.date, description: updated.description, items: updated.items } : x));
            };
            // حذف امانی: اثرات آن روی انبار (چه اثر ابتدایی، چه اثر هر برگشتی/برگشت‌های جزئی که تاکنون ثبت شده) به‌طور کامل خنثی می‌شود.
            // چون برگشت می‌تواند چندمرحله‌ای باشد، ملاک وجود یا نبود برگشتی، خودِ آرایه returnedItems است، نه صرفاً status
            const handleDeleteConsignment = async (id) => {
                const c = consignments.find(x => x.id === id);
                if (!c) return;
                const hasReturns = (c.returnedItems || []).length > 0;
                if (!hasReturns) {
                    if (!(await confirmAction('این امانی حذف شود؟ اثر آن روی موجودی انبار برگردانده می‌شود.', { countdown: 5 }))) return;
                    setItems(prev => c.direction === 'borrowed'
                        ? deductItemsFromInventory(prev, c.items, c.id, c.party, 'CONSIGN_DELETE_REVERSAL', 'حذف امانیِ گرفته‌شده (برگشت موجودی)')
                        : addItemsToInventory(prev, c.items, c.id, c.party, 'CONSIGN_DELETE_REVERSAL', 'حذف امانیِ داده‌شده (برگشت موجودی)'));
                } else {
                    if (!(await confirmAction('برای این امانی، برگشت (کامل یا جزئی) تاکنون ثبت شده است. با حذف آن، اثر ثبت اولیه و هر برگشتی خنثی می‌شود. ادامه می‌دهید؟', { countdown: 5 }))) return;
                    setItems(prev => {
                        let next = c.direction === 'borrowed'
                            ? addItemsToInventory(prev, c.returnedItems, c.id, c.party, 'CONSIGN_DELETE_REVERSAL', 'حذف امانی برگشته (خنثی‌سازی برگشت)')
                            : reverseItemsFromInventory(prev, c.returnedItems, c.id, c.party, 'CONSIGN_DELETE_REVERSAL', 'حذف امانی برگشته (خنثی‌سازی برگشت)');
                        next = c.direction === 'borrowed'
                            ? reverseItemsFromInventory(next, c.items, c.id, c.party, 'CONSIGN_DELETE_REVERSAL', 'حذف امانی برگشته (خنثی‌سازی ثبت اولیه)')
                            : addItemsToInventory(next, c.items, c.id, c.party, 'CONSIGN_DELETE_REVERSAL', 'حذف امانی برگشته (خنثی‌سازی ثبت اولیه)');
                        return next;
                    });
                }
                setConsignments(prev => prev.filter(x => x.id !== id));
            };
            // ادغام چند سند امانی هم‌طرف‌حساب و هم‌جهت؛ چون اسناد از قبل روی موجودی اثر گذاشته‌اند،
            // در ادغام هیچ تغییر جدیدی روی موجودی اعمال نمی‌شود و فقط دفتر امانی به یک سند تجمیعی تبدیل می‌شود.
            const handleMergeConsignments = async (ids) => {
                const uniqueIds = [...new Set(ids || [])];
                if (uniqueIds.length < 2) return;
                const selected = consignments.filter(c => uniqueIds.includes(c.id));
                if (selected.length !== uniqueIds.length) return;
                const first = selected[0];
                const sameParty = selected.every(c => normalizePartyName(c.party).toLocaleLowerCase('fa-IR') === normalizePartyName(first.party).toLocaleLowerCase('fa-IR'));
                const sameDirection = selected.every(c => c.direction === first.direction);
                if (!sameParty || !sameDirection) { toast.show('فقط امانی‌های هم‌طرف‌حساب و هم‌جهت قابل ادغام هستند.'); return; }
                if (!(await confirmAction(`این ${selected.length} سند امانی با هم ادغام شوند؟ موجودی انبار دوباره تغییر نمی‌کند.`))) return;

                const mergeItems = (rows) => {
                    const map = new Map();
                    rows.forEach(it => {
                        const k = consignmentItemKey(it);
                        const old = map.get(k);
                        if (!old) map.set(k, { ...it, qty: Number(it.qty)||0, weight: Number(it.weight)||0 });
                        else {
                            const oldQty = Number(old.qty)||0, newQty = Number(it.qty)||0;
                            const totalQty = oldQty + newQty;
                            const totalWeight = (Number(old.weight)||0) + (Number(it.weight)||0);
                            map.set(k, { ...old, qty: totalQty, weight: totalWeight });
                        }
                    });
                    return [...map.values()];
                };
                const merged = {
                    ...first,
                    id: generateId(),
                    party: first.party,
                    date: selected.map(c=>c.date).sort()[0] || first.date,
                    description: `ادغام ${selected.length} سند امانی — ${first.party}`,
                    items: mergeItems(selected.flatMap(c => c.items || [])),
                    returnedItems: mergeItems(selected.flatMap(c => c.returnedItems || [])),
                    status: 'pending',
                    timestamp: Date.now(),
                    mergedFromIds: selected.map(c=>c.id),
                    mergedAt: faDate(new Date())
                };
                // وضعیت را از روی برگشتی‌ها دوباره محاسبه می‌کنیم تا سند تجمیعی درست باشد.
                const returnedMap = {};
                (merged.returnedItems || []).forEach(it => { returnedMap[consignmentItemKey(it)] = (returnedMap[consignmentItemKey(it)]||0) + (Number(it.qty)||0); });
                merged.status = (merged.items || []).every(it => (returnedMap[consignmentItemKey(it)]||0) >= (Number(it.qty)||0)) ? 'returned' : 'pending';
                setConsignments(prev => [merged, ...prev.filter(c => !uniqueIds.includes(c.id))]);
                toast.show(`امانی‌ها ادغام شدند؛ ${selected.length} سند به یک سند تجمیعی تبدیل شد.`);
            };

            const handleAdd = (name, brand, tag, qty, unit, deductionPerBag, bagWeight, warehouseId) => {
                const norm = s => (s || '').trim();
                setItems(prev => {
                    const idx = prev.findIndex(i => i.name === norm(name) && i.brand === norm(brand) && i.tag === norm(tag));
                    if (idx > -1) {
                        const newItems = [...prev]; const old = newItems[idx];
                        const newStock = old.quantity + qty;
                        logTransaction(old, 'ADD', qty, newStock, undefined, undefined, 'افزایش دستی');
                        newItems[idx] = { ...old, quantity: newStock, lastUpdated: Date.now(), ...(deductionPerBag !== null && { deductionPerBag, deductionDate: faDate(new Date()) }), ...(bagWeight !== null && { bagWeight }), ...(warehouseId !== undefined && warehouseId !== '' && { warehouseId }) };
                        return newItems;
                    }
                    const newItem = { id: generateId(), name: norm(name), brand: norm(brand), tag: norm(tag), quantity: qty, unit, warehouseId: warehouseId || '', lastUpdated: Date.now(), ...(deductionPerBag !== null && { deductionPerBag, deductionDate: faDate(new Date()) }), ...(bagWeight !== null && { bagWeight }) };
                    logTransaction(newItem, 'ADD', qty, qty, undefined, undefined, 'تعریف جدید');
                    return [newItem, ...prev];
                });
            };

            const handleUpdateQuantity = (id, delta) => {
                const item = items.find(i => i.id === id);
                if (!item) return;
                // موجودی می‌تواند منفی شود؛ دیگر به صفر محدود نمی‌شود چون گاهی آمار واقعی انبار منفی است
                const newStock = item.quantity + delta;
                const appliedDelta = delta;
                if (appliedDelta !== 0) {
                    logTransaction(item, appliedDelta > 0 ? 'ADD' : 'SALE', appliedDelta, newStock, undefined, undefined, 'تغییر سریع');
                    setItems(prev => prev.map(i => i.id === id ? { ...i, quantity: newStock, lastUpdated: Date.now() } : i));
                }
            };

            const handleDelete = (id, name) => {
                const item = items.find(i => i.id === id);
                if (!item) return;
                // Soft delete with undo
                const deletedItem = { ...item };
                const deleteTxId = generateId();
                logTransaction(item, 'DELETE', -item.quantity, 0, undefined, undefined, 'حذف کالا', deleteTxId);
                setItems(prev => prev.filter(i => i.id !== id));
                toast && toast.show(`کالای "${name || item.name}" حذف شد`, {
                    label: '↩ بازگردانی',
                    fn: () => {
                        setItems(prev => [deletedItem, ...prev]);
                        // فقط همان تراکنشِ «حذف»ی که همین الان ساختیم را برمی‌داریم؛ نه هر چیز دیگری که
                        // ممکن است در همین فاصله (۵ ثانیه‌ای نمایش Toast) به آرایه تراکنش‌ها اضافه شده باشد.
                        setTransactions(prev => prev.filter(t => t.id !== deleteTxId));
                    }
                }, 5000);
            };

            const handleSaveItem = (upd) => {
                const orig = items.find(i => i.id === upd.id);
                const { _changeReason, ...cleanUpd } = upd;
                if (orig) {
                    if (orig.quantity !== cleanUpd.quantity) logTransaction(cleanUpd, 'UPDATE', cleanUpd.quantity - orig.quantity, cleanUpd.quantity, undefined, undefined, _changeReason || 'ویرایش دستی موجودی');
                    else logTransaction(cleanUpd, 'EDIT', 0, cleanUpd.quantity, undefined, undefined, 'ویرایش مشخصات');
                }
                setItems(prev => prev.map(i => i.id === cleanUpd.id ? { ...cleanUpd, lastUpdated: Date.now() } : i));
            };

            // شمارش فیزیکی موجودی: برخلاف ویرایش دستی معمولی، این تراکنش با نوع مجزای ADJUSTMENT ثبت می‌شود
            // تا در گزارش‌ها و تاریخچه از سایر تغییرات (فروش، خرید، ویرایش دستی و...) قابل تفکیک باشد.
            const handleAdjustInventory = (itemId, countedQty, reason) => {
                const item = items.find(i => i.id === itemId);
                if (!item) return;
                const diff = countedQty - (Number(item.quantity) || 0);
                if (diff !== 0) {
                    logTransaction(item, 'ADJUSTMENT', diff, countedQty, undefined, undefined, reason);
                    setItems(prev => prev.map(i => i.id === itemId ? { ...i, quantity: countedQty, lastUpdated: Date.now() } : i));
                    toast.show(`✓ شمارش ثبت شد — اختلاف ${diff > 0 ? '+' : ''}${formatNumber(diff)} اصلاح شد`);
                } else {
                    toast.show('موجودی سیستم با شمارش مطابقت داشت — تغییری اعمال نشد');
                }
                setCountingItem(null);
            };

            // ادغام/ترکیب چند بار انبار در یک بار نهایی.
            // - بارهای دارای رزرو اصلاً به این تابع نمی‌رسند (در پاپ‌آپ فیلتر شده‌اند)؛ اینجا هم دوباره برای اطمینان بررسی می‌شود.
            // - تاریخچه‌ی تراکنش‌های بارهای حذف‌شده، به بار نهایی منتقل می‌شود تا سابقه از دست نرود.
            const handleMergeInventory = ({ baseId, groupIds, qtyMode, manualQty, weightMode, manualWeight, selectedWeightId, finalName, finalBrand, finalTag, finalWarehouseId }) => {
                const group = groupIds.map(id => items.find(i => i.id === id)).filter(Boolean);
                if (group.length < 2) { toast.show('حداقل ۲ بار برای ادغام لازم است'); return; }
                const reservedOne = group.find(it => (reservedCounts[it.id] || 0) > 0);
                if (reservedOne) { toast.show(`بار «${reservedOne.name}» رزرو دارد و قابل ادغام نیست`); return; }
                const base = items.find(i => i.id === baseId);
                if (!base) return;

                const totalQty = qtyMode === 'manual' ? parseDecimal(manualQty) : group.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
                let totalWeightKg;
                if (weightMode === 'manual') totalWeightKg = parseDecimal(manualWeight);
                else if (weightMode === 'selected') { const wi = items.find(i => i.id === selectedWeightId); totalWeightKg = wi ? getInventoryWeightKg(wi) : 0; }
                else totalWeightKg = group.reduce((s, it) => s + getInventoryWeightKg(it), 0);

                const unit = String(base.unit || '').trim().toLowerCase();
                const isKgUnit = unit === 'کیلو' || unit === 'کیلوگرم' || unit === 'kg';
                // اگر واحد کیسه/کارتن/عدد است و هم تعداد و هم وزن نهایی مشخص است، وزن هر کیسه از روی همین دو مقدار بازمحاسبه می‌شود
                // تا داده‌ی موجودی خراب نشود؛ اگر تعداد صفر بود (مثلاً کیسه‌شماری این بار خالی/نامعلوم بود)، وزنِ کیسه‌ی قبلیِ بار نهایی حفظ می‌شود.
                let bagWeightG = base.bagWeight || null;
                if (!isKgUnit && totalQty > 0 && totalWeightKg > 0) {
                    bagWeightG = Math.round((totalWeightKg * 1000) / totalQty);
                }

                const mergedFromInfo = group.filter(it => it.id !== baseId).map(it => ({ id: it.id, name: it.name, brand: it.brand || '', tag: it.tag || '', quantity: it.quantity, weightKg: getInventoryWeightKg(it) }));

                const mergedItem = {
                    ...base,
                    name: finalName || base.name,
                    brand: finalBrand !== undefined ? finalBrand : base.brand,
                    tag: finalTag !== undefined ? finalTag : base.tag,
                    quantity: totalQty,
                    ...(bagWeightG ? { bagWeight: bagWeightG } : {}),
                    warehouseId: finalWarehouseId !== undefined ? finalWarehouseId : base.warehouseId,
                    lastUpdated: Date.now(),
                    mergeHistory: [...(base.mergeHistory || []), { mergedAt: faDateTime(new Date()), sources: mergedFromInfo }],
                };

                const removedIds = group.filter(it => it.id !== baseId).map(it => it.id);

                logTransaction(base, 'UPDATE', totalQty - (Number(base.quantity) || 0), totalQty, undefined, undefined, `ادغام با ${removedIds.length} بار دیگر`);
                removedIds.forEach(id => {
                    const it = items.find(i => i.id === id);
                    if (it) logTransaction(it, 'DELETE', -(Number(it.quantity) || 0), 0, undefined, undefined, `ادغام‌شده در «${mergedItem.name}»`);
                });

                setItems(prev => prev.filter(i => !removedIds.includes(i.id)).map(i => i.id === baseId ? mergedItem : i));
                // تاریخچه‌ی تراکنش‌های بارهای حذف‌شده هم به بار نهایی منتقل می‌شود تا از گزارش کامل کالا حذف نشود.
                // برای اینکه سند اصلی از دید حسابرسی خراب نشود، itemId اصلی هر تراکنش در originalItemId نگه داشته می‌شود
                // (فقط بار اول که ادغام می‌شود؛ اگر تراکنش قبلاً از یک ادغام دیگر آمده، originalItemId قبلی حفظ می‌شود).
                setTransactions(prev => prev.map(t => removedIds.includes(t.itemId) ? { ...t, itemId: baseId, itemName: mergedItem.name, originalItemId: t.originalItemId || t.itemId, mergeEventId: mergedItem.mergeHistory[mergedItem.mergeHistory.length - 1] ? `${baseId}-${mergedItem.mergeHistory.length}` : undefined } : t));

                // رفع باگ مهم: تا اینجا فقط «انبار» و «تاریخچه» به بار نهایی اشاره می‌کردند، ولی اسناد امانی/خرید/پردازش
                // که قبلاً به بارهای حذف‌شده اشاره می‌کردند، عوض نمی‌شدند. همین باعث می‌شد گزارش‌هایی که بر اساس
                // itemId گروه‌بندی می‌کنند (مثل «گزارش کلی امانی») بارِ ادغام‌شده را گم کنند یا اشتباه محاسبه کنند.
                // اینجا itemId داخل اقلامِ همه‌ی این اسناد هم به baseId منتقل می‌شود، دقیقاً مثل کاری که با تراکنش‌ها شد.
                const remapItemId = (arr) => (arr || []).map(it => removedIds.includes(it.itemId) ? { ...it, itemId: baseId, originalItemId: it.originalItemId || it.itemId } : it);
                setConsignments(prev => prev.map(c => ({ ...c, items: remapItemId(c.items), returnedItems: remapItemId(c.returnedItems) })));
                setPurchases(prev => prev.map(p => ({ ...p, items: remapItemId(p.items) })));
                setProcessingOrders(prev => prev.map(o => ({ ...o, items: remapItemId(o.items), returnedItems: remapItemId(o.returnedItems) })));

                toast.show(`✓ ${group.length} بار با موفقیت در «${mergedItem.name}» ادغام شدند`);
                setMergeItem(null);
            };

            // ابزار تعمیر یک‌بارِ داده‌های قدیمی: ادغام‌هایی که قبل از رفع باگ بالا انجام شده بودند،
            // هنوز در امانی/خرید/پردازش به itemId قدیمیِ حذف‌شده اشاره می‌کنند. این تابع از روی
            // mergeHistory هر بار (که مشخص می‌کند کدام بارهای قدیمی داخل آن ادغام شده‌اند) یک نقشه
            // «itemId قدیمی → itemId فعلی» می‌سازد و سراغ اسناد قدیمی می‌رود تا آن‌ها را هم اصلاح کند.
            const buildMergeIdMap = () => {
                const map = {};
                items.forEach(it => { (it.mergeHistory || []).forEach(ev => { (ev.sources || []).forEach(src => { if (src?.id) map[src.id] = it.id; }); }); });
                return map;
            };
            const handleRepairMergedReferences = async () => {
                const idMap = buildMergeIdMap();
                const currentIds = new Set(items.map(i => i.id));
                const isOrphan = (it) => it?.itemId && !currentIds.has(it.itemId) && idMap[it.itemId];
                const remap = (arr) => (arr || []).map(it => isOrphan(it) ? { ...it, itemId: idMap[it.itemId], originalItemId: it.originalItemId || it.itemId } : it);

                let previewCount = 0;
                consignments.forEach(c => { (c.items||[]).forEach(it => { if (isOrphan(it)) previewCount++; }); (c.returnedItems||[]).forEach(it => { if (isOrphan(it)) previewCount++; }); });
                purchases.forEach(p => { (p.items||[]).forEach(it => { if (isOrphan(it)) previewCount++; }); });
                processingOrders.forEach(o => { (o.items||[]).forEach(it => { if (isOrphan(it)) previewCount++; }); (o.returnedItems||[]).forEach(it => { if (isOrphan(it)) previewCount++; }); });

                if (previewCount === 0) { toast.show('هیچ مرجع خراب/قدیمی پیدا نشد — چیزی برای تعمیر نبود'); return; }
                if (!(await confirmAction(`${previewCount} مرجع قدیمی (مربوط به ادغام‌های قبلی) در امانی/خرید/پردازش پیدا شد. اصلاح شوند؟ موجودی انبار تغییر نمی‌کند، فقط ارجاع‌های داخلی درست می‌شوند.`))) return;

                setConsignments(prev => prev.map(c => ({ ...c, items: remap(c.items), returnedItems: remap(c.returnedItems) })));
                setPurchases(prev => prev.map(p => ({ ...p, items: remap(p.items) })));
                setProcessingOrders(prev => prev.map(o => ({ ...o, items: remap(o.items), returnedItems: remap(o.returnedItems) })));
                toast.show(`✓ ${previewCount} مرجع قدیمی اصلاح شد`);
            };


            // منطق واحد اثر فاکتور روی موجودی: فقط وضعیت «completed» موجودی فیزیکی را تغییر می‌دهد.
            // رزرو/pending صرفاً موجودی آزاد را محدود می‌کند و هیچ کسر فیزیکی ندارد.
            // در ویرایش، فقط اختلاف اثر فاکتور قبلی و جدید اعمال می‌شود؛ بنابراین کسر دوباره اتفاق نمی‌افتد.
            const reconcileInvoiceStock = (baseItems, oldInvoice, newInvoice) => {
                const oldMap = {};
                const newMap = {};
                // اگر بخشی از یک ردیف قبلاً با «ثبت ارسال» جداگانه از انبار کسر شده (shippedQty)، همان بخش اینجا
                // دوباره کسر نشود؛ فقط مابقیِ هنوز کسرنشده (qty - shippedQty) به‌عنوان اثرِ «تکمیل‌شدن» فاکتور لحاظ می‌شود.
                (oldInvoice?.status === 'completed' ? (oldInvoice.items || []) : []).forEach(i => {
                    if (i?.isManual || !i?.itemId) return;
                    oldMap[i.itemId] = (oldMap[i.itemId] || 0) + ((Number(i.qty) || 0) - (Number(i.shippedQty) || 0));
                });
                (newInvoice?.status === 'completed' ? (newInvoice.items || []) : []).forEach(i => {
                    if (i?.isManual || !i?.itemId) return;
                    newMap[i.itemId] = (newMap[i.itemId] || 0) + ((Number(i.qty) || 0) - (Number(i.shippedQty) || 0));
                });
                const allIds = new Set([...Object.keys(oldMap), ...Object.keys(newMap)]);
                const txs = [];
                const nextItems = baseItems.map(item => {
                    if (!allIds.has(item.id)) return item;
                    const oldQty = Number(oldMap[item.id]) || 0;
                    const newQty = Number(newMap[item.id]) || 0;
                    const delta = oldQty - newQty;
                    if (!delta) return item;
                    const nextStock = Number(item.quantity || 0) + delta;
                    txs.push({
                        id: generateId(), itemId: item.id, itemName: item.name,
                        type: delta > 0 ? 'ADD' : 'SALE', quantity: delta, currentStock: nextStock, date: Date.now(),
                        invoiceId: newInvoice?.id || oldInvoice?.id, recipient: newInvoice?.customer || oldInvoice?.customer,
                        description: oldInvoice ? 'اصلاح اثر موجودی فاکتور پس از ویرایش' : 'فروش مستقیم'
                    });
                    return { ...item, quantity: nextStock, lastUpdated: Date.now() };
                });
                return { items: nextItems, transactions: txs };
            };

            const handleFinalize = (inv) => {
                const finalInvoice = (!inv.snapshotLoadingCostPerTon && inv.status === 'completed')
                    ? { ...inv, snapshotLoadingCostPerTon: appSettings.loadingCostPerTon }
                    : inv;
                const previousInvoice = editingInvoice ? invoices.find(x => x.id === finalInvoice.id) || editingInvoice : null;
                const reconciled = reconcileInvoiceStock(items, previousInvoice, finalInvoice);
                setItems(reconciled.items);
                if (reconciled.transactions.length) setTransactions(prev => [...reconciled.transactions, ...prev]);
                setInvoices(prev => {
                    const filtered = editingInvoice ? prev.filter(i => i.id !== finalInvoice.id) : prev;
                    return [...filtered, finalInvoice];
                });
                setEditingInvoice(null);
                setView('dashboard');
            };

            const handleCancelPending = async (id) => {
                // تایمر ۵ ثانیه‌ای روی دکمه‌ی تایید تا حذف بارِ در انتظار ارسال، تصادفی/عجولانه انجام نشود
                if (await confirmAction('این بار حذف شود؟ این عملیات قابل بازگشت نیست.', { countdown: 5 })) setInvoices(prev => prev.filter(i => i.id !== id));
            };

            // «تایید نهایی / ثبت ارسال»ِ یک فاکتورِ رزرو — به‌صورت یک‌جا (batch) روی همه‌ی ردیف‌ها اعمال می‌شود
            // (نه با چند فراخوانی جدا که به‌خاطر state بسته‌شده‌ی قدیمی باعث از دست رفتن تغییرات می‌شد).
            // decisions: آرایه‌ای هم‌طول با invoice.items؛ برای هر ردیف: { ship: مقدار ارسالی الان (عدد),
            // cancelRemainder: باقی‌مانده‌ی بعد از این ارسال لغو/حذف شود؟, weight?, price?: قیمت/وزن جایگزین برای همین بخش }.
            // dueDateOverride (اختیاری): اگر کاربر در پاپ‌آپ تصمیم گرفت مبنای سررسید عوض شود، سررسید جدید (ISO) اینجا می‌آید.
            const handleFinalizeInvoiceWithShipments = async (invoiceId, decisions, dueDateOverride, motherBagConsumptions) => {
                const inv = invoices.find(i => i.id === invoiceId);
                if (!inv) return;

                let nextItemsPool = items;
                let nextTransactions = transactions;

                const nextInvoiceItems = inv.items.map((it, idx) => {
                    const dec = decisions[idx] || {};
                    let out = { ...it };
                    const already = Number(it.shippedQty) || 0;
                    const totalQty = Number(it.qty) || 0;
                    const remaining = totalQty - already;
                    const shipQty = Math.min(Math.max(0, Number(dec.ship) || 0), remaining);

                    if (shipQty > 0) {
                        // وزن/قیمتِ همین بخشِ ارسالی: پیش‌فرض به‌نسبت سهم از وزن/قیمت کل ردیف، مگر کاربر
                        // به‌خاطر تغییر واقعی وزن/قیمت هنگام تحویل، مقدار دیگری وارد کرده باشد
                        const ratio = totalQty > 0 ? (shipQty / totalQty) : 0;
                        const defaultWeight = (Number(it.weight) || 0) * ratio;
                        const shipmentWeight = (dec.weight !== undefined && dec.weight !== null && dec.weight !== '') ? Number(dec.weight) : defaultWeight;
                        const shipmentPrice = (dec.price !== undefined && dec.price !== null && dec.price !== '') ? Number(dec.price) : (Number(it.price) || 0);
                        // پرچم‌های وزن/قیمتِ دستی — تا در گزارش‌ها بشود دید کدام ارسال واقعاً دست‌کاری‌شده بوده، نه فقط
                        // نسبتِ خودکار (بند ۳: تفاوت وزن محاسبه‌شده / وزن دستی / وزن نهایی مورد استفاده)
                        const shipmentRecord = { id: generateId(), qty: shipQty, weight: shipmentWeight, price: shipmentPrice, date: faDate(new Date()), weightManual: !!dec.weightManual, priceManual: !!dec.priceManual, calculatedWeight: defaultWeight };
                        out.shippedQty = already + shipQty;
                        out.shipments = [...(it.shipments || []), shipmentRecord];

                        // کسر فیزیکی از انبار فقط برای ردیف‌های متصل به یک کالای واقعی (نه ردیف دستی/متفرقه)
                        if (!it.isManual && it.itemId) {
                            const invItem = nextItemsPool.find(i2 => i2.id === it.itemId);
                            if (invItem) {
                                const nextStock = (Number(invItem.quantity) || 0) - shipQty;
                                nextItemsPool = nextItemsPool.map(i2 => i2.id === invItem.id ? { ...i2, quantity: nextStock, lastUpdated: Date.now() } : i2);
                                const tx = { id: generateId(), itemId: invItem.id, itemName: invItem.name, type: 'SALE', quantity: -shipQty, currentStock: nextStock, date: Date.now(), invoiceId, recipient: inv.customer, description: `ارسال بار فاکتور (${formatNumber(shipQty)} از ${formatNumber(totalQty)})` };
                                nextTransactions = [tx, ...nextTransactions];
                            }
                        }
                    }

                    // انصراف از باقی‌مانده: چیزی که ارسال نشده هیچ‌وقت حساب/فاکتور نمی‌شود (چون واقعاً رفته
                    // نبوده)؛ به‌جای دستکاری وزن/تعداد کل ردیف (که باعث محاسبه‌ی نادرست می‌شد)، فقط از حالت
                    // «رزرو» خارجش می‌کنیم. اگر اصلاً چیزی از این ردیف نرفته باشد، کل ردیف از فاکتور حذف می‌شود.
                    const shippedNow = Number(out.shippedQty) || 0;
                    const remainingAfterShip = totalQty - shippedNow;
                    let removeRow = false;
                    if (dec.cancelRemainder && remainingAfterShip > 0.0001) {
                        if (shippedNow <= 0.0001) {
                            removeRow = true;
                        } else {
                            out.shippedQty = totalQty; // دیگر چیزی از این ردیف رزرو باقی نمی‌ماند
                            out.remainderCancelledQty = (Number(it.remainderCancelledQty) || 0) + remainingAfterShip;
                        }
                    }
                    return removeRow ? null : out;
                }).filter(Boolean);

                const itemsSubtotal = nextInvoiceItems.reduce((s, it) => s + getItemEffectiveTotal(it), 0);
                const totalWeight = nextInvoiceItems.reduce((s, it) => s + getItemEffectiveWeight(it), 0);
                const incrementKg = appSettings.loadingWeightIncrementKg ?? 1000;
                const threshold = appSettings.loadingWeightRoundUpThreshold ?? 0.9;
                const minWeightKg = appSettings.loadingMinWeightEnabled ? (appSettings.loadingMinWeightKg || 0) : 0;
                const loadingCostAmount = inv.includeLoadingCost ? calculateLoadingCost(totalWeight, appSettings.loadingCostPerTon, incrementKg, threshold, minWeightKg) : (inv.loadingCostAmount || 0);
                const totalPrice = itemsSubtotal + (inv.includeLoadingCost ? loadingCostAmount : 0);
                // قبلاً ردیف‌های دستی/متفرقه همیشه «رفته» فرض می‌شدند چون در پاپ‌آپ ثبت ارسال قابل تصمیم‌گیری نبودند؛
                // حالا که همان ردیف‌ها هم وارد گردش کار ارسال جزئی شده‌اند، باید مثل بقیه بر اساس باقی‌مانده‌ی واقعی‌شان سنجیده شوند.
                const allShipped = nextInvoiceItems.length > 0 && nextInvoiceItems.every(it => ((Number(it.qty) || 0) - (Number(it.shippedQty) || 0)) <= 0.0001);
                // تاریخ فاکتور (زمانی که ثبتش کردی) با تاریخِ واقعیِ ارسال فرق دارد و باید جدا از هم ذخیره و
                // نشان داده شوند؛ چون معمول است که فاکتور امروز زده شود ولی بار چند روز بعد برود. اینجا،
                // فقط وقتی این بار واقعاً چیزی «رفته» (نه فقط لغو شده)، تاریخ ارسال ثبت/به‌روزرسانی می‌شود؛
                // اولین باری که چیزی می‌رود firstShipmentDate ثابت می‌ماند، و هر ارسال بعدی lastShipmentDate را جلو می‌برد.
                const prevShippedTotal = (inv.items || []).reduce((s, it) => s + (Number(it.shippedQty) || 0), 0);
                const nextShippedTotal = nextInvoiceItems.reduce((s, it) => s + (Number(it.shippedQty) || 0), 0);
                const shippedSomethingNow = nextShippedTotal > prevShippedTotal + 0.0001;
                const todayFa = faDate(new Date());

                const nextInvoice = {
                    ...inv,
                    items: nextInvoiceItems,
                    loadingCostAmount,
                    totalPrice,
                    ...(dueDateOverride !== undefined ? { dueDate: dueDateOverride } : {}),
                    ...(shippedSomethingNow ? { firstShipmentDate: inv.firstShipmentDate || todayFa, lastShipmentDate: todayFa } : {}),
                    ...(allShipped ? { status: 'completed', snapshotLoadingCostPerTon: inv.snapshotLoadingCostPerTon !== undefined ? inv.snapshotLoadingCostPerTon : appSettings.loadingCostPerTon } : {}),
                };
                const nextInvoices = invoices.map(i => i.id === invoiceId ? nextInvoice : i);

                setItems(nextItemsPool);
                setTransactions(nextTransactions);
                setInvoices(nextInvoices);
                await saveData(nextItemsPool, nextInvoices, notes, nextTransactions, purchases, processingOrders, consignments);

                // کسرِ موجودی کیسه‌ی مادر (خالی): همان مقداری که در پاپ‌آپ «تأیید مصرف کیسه‌ی مادر» تأیید شد،
                // از موجودیِ همان رنگ/محصول در appSettings.motherBagStock کم می‌شود. اگر کافی نبود هم مثل
                // خودِ انبار اجازه‌ی منفی‌شدن داده می‌شود (چون کاربر قبلاً در همان پاپ‌آپ هشدار را دیده و تأیید کرده).
                if (Array.isArray(motherBagConsumptions) && motherBagConsumptions.length) {
                    const currentStock = appSettings.motherBagStock || [];
                    const nextStock = currentStock.map(s => {
                        const match = motherBagConsumptions.find(c => c.stockId === s.id);
                        return match ? { ...s, qty: (Number(s.qty) || 0) - (Number(match.motherBags) || 0) } : s;
                    });
                    const mergedSettings = { ...appSettings, motherBagStock: nextStock };
                    setAppSettings(mergedSettings);
                    saveSettings(mergedSettings);
                }

                setLastSaved(new Date());
                toast.show(allShipped ? '✓ بار نهایی شد؛ اثر موجودی و مبلغ اعمال شد.' : 'بخشی از بار ثبت شد؛ باقی‌مانده همچنان رزرو است.');
            };


            // File & Backup Logic
            // ورود اکسل دیگر مستقیم روی موجودی اعمال نمی‌شود؛ ابتدا یک پیش‌نمایش (Preview) ساخته می‌شود
            // که کاربر برای هر ردیف تصمیم می‌گیرد: جمع بزند، جایگزین کند یا نادیده بگیرد.
            const handleFileUpload = async (e) => {
                if (e.target.files?.[0]) {
                try {
                    const parsed = await parseExcelFile(e.target.files[0]);
                    const rows = parsed.filter(p => p.name && p.quantity !== undefined).map(p => {
                        const existing = items.find(i => i.name === p.name?.trim() && i.brand === (p.brand||'').trim() && i.tag === (p.tag||'عمومی').trim());
                        return {
                            key: generateId(),
                            parsed: p,
                            existingId: existing ? existing.id : null,
                            oldQty: existing ? Number(existing.quantity) || 0 : null,
                            newQty: Number(p.quantity) || 0,
                            // پیش‌فرض: اگر کالا از قبل وجود دارد، جمع زده شود (رفتار قبلی)؛ اگر جدید است، اضافه شود
                            action: existing ? 'sum' : 'add',
                        };
                    });
                    if (rows.length === 0) { toast.show('ردیف معتبری در فایل پیدا نشد'); }
                    else setExcelPreview(rows);
                } catch(e) { toast.show('خطا در فایل'); }
                e.target.value = '';
                }
            };

            const handleConfirmExcelImport = (rows) => {
                setItems(prev => {
                    const next = [...prev];
                    rows.forEach(r => {
                        if (r.action === 'ignore') return;
                        const p = r.parsed;
                        const idx = r.existingId ? next.findIndex(i => i.id === r.existingId) : -1;
                        if (idx > -1) {
                            const item = next[idx];
                            const finalQty = r.action === 'replace' ? r.newQty : (Number(item.quantity) || 0) + r.newQty;
                            logTransaction(item, 'IMPORT', finalQty - (Number(item.quantity) || 0), finalQty, undefined, undefined, r.action === 'replace' ? 'اکسل (جایگزینی)' : 'اکسل (جمع)');
                            next[idx] = { ...item, quantity: finalQty, lastUpdated: Date.now() };
                        } else {
                            const newItem = { id: generateId(), name: p.name.trim(), brand: (p.brand||'').trim(), tag: (p.tag||'عمومی').trim(), quantity: r.newQty, unit: p.unit||'عدد', lastUpdated: Date.now() };
                            logTransaction(newItem, 'IMPORT', r.newQty, r.newQty, undefined, undefined, 'اکسل (جدید)');
                            next.unshift(newItem);
                        }
                    });
                    return next;
                });
                setExcelPreview(null);
                toast.show('اکسل با موفقیت اعمال شد');
            };

            const getIDBAll = async (dbName, storeName) => {
                try {
                    if (!window.indexedDB) return [];
                    const db = await new Promise((resolve, reject) => { const req=indexedDB.open(dbName); req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error); });
                    if (!db.objectStoreNames.contains(storeName)) { db.close(); return []; }
                    const values = await new Promise((resolve, reject) => { const tx=db.transaction(storeName,'readonly'); const req=tx.objectStore(storeName).getAll(); req.onsuccess=()=>resolve(req.result||[]); req.onerror=()=>reject(req.error); });
                    db.close(); return values;
                } catch(err) { console.warn('Backup IDB read failed', dbName, storeName, err); return []; }
            };
            const restoreIDBAll = async (dbName, storeName, values) => {
                try {
                    if(!window.indexedDB || !Array.isArray(values)) return;
                    const db=await new Promise((resolve,reject)=>{const req=indexedDB.open(dbName);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
                    if(!db.objectStoreNames.contains(storeName)){db.close();return;}
                    await new Promise((resolve,reject)=>{const tx=db.transaction(storeName,'readwrite'); const st=tx.objectStore(storeName); st.clear(); values.forEach(v=>st.put(v)); tx.oncomplete=resolve; tx.onerror=()=>reject(tx.error);});
                    db.close();
                }catch(err){console.warn('Backup IDB restore failed',dbName,storeName,err);}
            };
            // شناسه‌ی کالاهایی که یک سند فعال (فاکتور در انتظار، سفارش پردازشِ رزرو/ارسال‌شده، امانیِ در انتظار، خریدِ در راه) به آن‌ها وصل است
            const getActiveDocItemIds = () => {
                const ids = new Set();
                const add = (docs, ok) => (docs || []).filter(ok).forEach(d => (d.items || []).forEach(it => { if (it.itemId) ids.add(it.itemId); }));
                add(invoices, d => d.status === 'pending');
                add(processingOrders, d => d.status === 'reserved' || d.status === 'sent');
                add(consignments, d => d.status === 'pending');
                add(purchases, d => d.status === 'in_transit');
                return [...ids];
            };
            const handleMahakApplySync = async (preparedRowsIn, nextMappings, syncMeta, itemsToRemove = [], removeMode = 'delete') => {
                const finalMappings = {...nextMappings};
                let preparedRows = preparedRowsIn;
                setItems(prev => {
                    let next = [...prev];
                    // پاک‌کردن کاملِ بارهای قبلی (اختیاری): کالاهای وصل‌نبه‌فاکتور/رزرو حذف می‌شوند و محک آن‌ها را از نو می‌سازد؛
                    // کالاهای وصل‌به‌فاکتور/رزرو فقط صفر می‌شوند تا رزروها نشکنند. ردیف‌هایی که به کالای حذف‌شده وصل بودند، کالای جدید می‌سازند.
                    const delSet = new Set(syncMeta?.wipeDeleteIds || []);
                    const zeroSet = new Set(syncMeta?.wipeKeepZeroIds || []);
                    const deletedOld = new Map();
                    if (delSet.size || zeroSet.size) {
                        const kept = [];
                        next.forEach(it => {
                            if (delSet.has(it.id)) {
                                logTransaction(it, 'MAHAK_REMOVED', -(Number(it.quantity) || 0), 0, undefined, undefined, 'حذف هنگام پاک‌کردن کاملِ بارهای قبلی (همگام‌سازی محک)');
                                deletedOld.set(it.id, it);
                                return;
                            }
                            if (zeroSet.has(it.id) && (Number(it.quantity) || 0) !== 0) {
                                logTransaction(it, 'IMPORT', -(Number(it.quantity) || 0), 0, undefined, undefined, 'همگام‌سازی محک — پاک‌کردن موجودی قبلی (وصل به فاکتور/رزرو)');
                                kept.push({...it, quantity:0, lastUpdated:Date.now()});
                                return;
                            }
                            kept.push(it);
                        });
                        next = kept;
                        Object.keys(finalMappings).forEach(k => { if (deletedOld.has(finalMappings[k]?.itemId)) delete finalMappings[k]; });
                        preparedRows = preparedRows.map(r => {
                            const old = r.existingItemId ? deletedOld.get(r.existingItemId) : null;
                            return old ? {...r, existingItemId:null, finalName:old.name, targetWarehouseId:old.warehouseId || r.targetWarehouseId} : r;
                        });
                    }
                    preparedRows.forEach(r => {
                        const convertedQty = Number(r.converted.value) || 0;
                        if (r.existingItemId) {
                            const idx = next.findIndex(i => i.id === r.existingItemId);
                            if (idx < 0) return;
                            const old = next[idx];
                            const delta = convertedQty - (Number(old.quantity) || 0);
                            logTransaction(old, 'IMPORT', delta, convertedQty, undefined, undefined, `همگام‌سازی محک — ${r.mahakName}`);
                            next[idx] = {...old, quantity:convertedQty, ...(r.saveBagWeight && r.converted.weightKg > 0 ? { bagWeight: r.converted.weightKg * 1000 } : {}), lastUpdated:Date.now()};
                        } else {
                            // گارد نهایی ضد تکراری: اگر کالایی با همین نام (نرمال‌شده) از قبل هست — حتی اگر در همین Sync
                            // ساخته شده باشد — به‌جای ساختن کپی، موجودی همان کالا جایگزین و لینک به آن ذخیره می‌شود.
                            const normName = normalizeMahakName(r.finalName);
                            const twinIdx = next.findIndex(i => normalizeMahakName(i.name) === normName);
                            if (twinIdx > -1) {
                                const old = next[twinIdx];
                                const delta = convertedQty - (Number(old.quantity) || 0);
                                logTransaction(old, 'IMPORT', delta, convertedQty, undefined, undefined, `همگام‌سازی محک — ${r.mahakName} (لینک به کالای هم‌نام)`);
                                next[twinIdx] = {...old, quantity:convertedQty, lastUpdated:Date.now()};
                                finalMappings[r.normalized] = { mahakName:r.mahakName, itemId:old.id, mode:'existing', targetName:old.name, targetUnit:old.unit || r.targetUnit || 'کیسه', weightKg:old.bagWeight ? Number(old.bagWeight)/1000 : 0, updatedAt:Date.now() };
                                return;
                            }
                            const defaultMahakWarehouseId = appSettings?.mahakDefaultWarehouseId || (appSettings?.warehouses || [])[0]?.id || '';
                            const newItem = {
                                id: generateId(), name:r.finalName, brand:'', tag:'عمومی',
                                warehouseId: r.targetWarehouseId || defaultMahakWarehouseId,
                                quantity:convertedQty, unit:r.targetUnit || 'کیلوگرم',
                                bagWeight: r.converted.weightKg > 0 ? r.converted.weightKg * 1000 : null,
                                lastUpdated:Date.now()
                            };
                            logTransaction(newItem, 'IMPORT', convertedQty, convertedQty, undefined, undefined, `همگام‌سازی محک — کالای جدید: ${r.mahakName}`);
                            next.unshift(newItem);
                            finalMappings[r.normalized] = {
                                mahakName:r.mahakName, itemId:newItem.id, mode:'existing', targetName:newItem.name,
                                targetUnit:newItem.unit, weightKg:newItem.bagWeight ? newItem.bagWeight/1000 : 0, updatedAt:Date.now()
                            };
                        }
                    });
                    // حذف بارهایی که کاربر در همگام‌سازی محک صریحاً تأیید کرده (چون دیگر در محک نیستند).
                    // قبل از حذفِ واقعی، یک تراکنش MAHAK_REMOVED با موجودیِ لحظه‌ی حذف ثبت می‌شود تا در
                    // تاریخچه‌ی کالا همیشه معلوم باشد چرا و با چه موجودی‌ای حذف شده — نه یک حذفِ بی‌اثر.
                    (itemsToRemove || []).forEach(rem => {
                        const idx = next.findIndex(i => i.id === rem.id);
                        if (idx < 0) return;
                        if (removeMode === 'zero') {
                            const oldQ = Number(next[idx].quantity) || 0;
                            if (oldQ === 0) return;
                            logTransaction(next[idx], 'IMPORT', -oldQ, 0, undefined, undefined, 'همگام‌سازی محک — در محک موجودی صفر است یا در فایل نیست');
                            next[idx] = {...next[idx], quantity:0, lastUpdated:Date.now()};
                            return;
                        }
                        logTransaction(next[idx], 'MAHAK_REMOVED', -(Number(next[idx].quantity) || 0), 0, undefined, undefined, 'حذف‌شده از محک هنگام همگام‌سازی');
                        next.splice(idx, 1);
                    });
                    // کالاهای حذف‌شده‌ای که فاکتور/رزرو/امانی/خرید دارند: اگر کالای هم‌نامی (بدون توجه به فاصله) دوباره از محک ساخته شد،
                    // سندها به آن وصل می‌شوند تا رزروها روی کالای جدید بمانند. اگر نبود، فقط نامِ ثبت‌شده در سند می‌ماند
                    // و ارسال/تحویل بدون کسر از انبار کار می‌کند.
                    if (deletedOld.size) {
                        const byKey = new Map();
                        next.forEach(i => { const k = compactMahakName(i.name); if (!byKey.has(k)) byKey.set(k, i); });
                        const remap = new Map();
                        deletedOld.forEach((old, id) => { const n = byKey.get(compactMahakName(old.name)); if (n) remap.set(id, n.id); });
                        if (remap.size) {
                            const fix = docs => (docs || []).map(d => (d.items || []).some(it => remap.has(it.itemId)) ? {...d, items:d.items.map(it => remap.has(it.itemId) ? {...it, itemId:remap.get(it.itemId)} : it)} : d);
                            setTimeout(() => { setInvoices(fix); setProcessingOrders(fix); setConsignments(fix); setPurchases(fix); }, 0);
                        }
                    }
                    return next;
                });
                const mergedSettings = {...appSettings, mahakMappings:finalMappings, mahakLastSync:syncMeta?.importedAt || new Date().toISOString(), mahakLastAutoCreatedCount:Number(syncMeta?.autoCreatedCount||0)};
                setAppSettings(mergedSettings); saveSettings(mergedSettings);
                const createdCount = Number(syncMeta?.autoCreatedCount||0);
                const removedCount = (itemsToRemove || []).length;
                const wipedCount = (syncMeta?.wipeDeleteIds || []).length + (syncMeta?.wipeKeepZeroIds || []).length;
                toast.show(`همگام‌سازی محک انجام شد: ${preparedRows.length} ردیف${createdCount ? ` | ${createdCount} کالای جدید خودکار ساخته شد` : ''}${wipedCount ? ` | بارهای قبلیِ ${wipedCount} کالا پاک شد` : ''}${removedCount ? ` | ${removedCount} کالا چون در محک نبود ${removeMode === 'zero' ? 'صفر شد' : 'حذف شد'}` : ''}`);
            };
            const handleSystemBackup = async () => {
                try {
                    const local = {};
                    for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i); if(k && !isDeviceOnlyKey(k)) local[k]=localStorage.getItem(k); }
                    let secureEnvelope=null; try { secureEnvelope=await idbGet(IDB_DATA_KEY); } catch(e) {}
                    const data = {
                        format:'ANBARYAR_FULL_BACKUP', version:2, appBuild:APP_BUILD, schemaVersion:APP_SCHEMA_VERSION, date:new Date().toISOString(),
                        data:{items,invoices,notes,transactions,purchases,processingOrders,consignments},
                        settings:appSettings, localStorage:local, securityConfig:getSecurityConfig(), secureEnvelope,
                        embedded:{
                            estelamLocal:localStorage.getItem('freightAppData_v2'),
                            userPurchasesLocal:{autoBackup:localStorage.getItem('autoBackup'),theme:localStorage.getItem('theme')},
                            invDb:{products:await getIDBAll('InvDB_v4','products'),history:await getIDBAll('InvDB_v4','history')}
                        }
                    };
                    const blob=new Blob([JSON.stringify(await sealBackup(data, appSettings.backupLock))],{type:'application/json'}); const url=URL.createObjectURL(blob); const a=document.createElement('a');
                    a.href=url; a.download=`AnbarYar-Full-Backup-${faDate(new Date()).replace(/\//g,'-')}-${new Date().toTimeString().slice(0,5).replace(/:/g,'-')}.aybackup.json`;
                    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url); toast.show('پشتیبان کامل تمام برنامه ساخته شد'); return true;
                } catch(err){ console.error(err); toast.show('ساخت پشتیبان کامل ناموفق بود'); return false; }
            };


            const makeCloudBackupSnapshot = async () => {
                const local = {};
                for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i); if(k && !isDeviceOnlyKey(k)) local[k]=localStorage.getItem(k); }
                let secureEnvelope=null; try { secureEnvelope=await idbGet(IDB_DATA_KEY); } catch(e) {}
                return {
                    format:'ANBARYAR_FULL_BACKUP', version:2, appBuild:APP_BUILD, schemaVersion:APP_SCHEMA_VERSION, date:new Date().toISOString(),
                    data:{items,invoices,notes,transactions,purchases,processingOrders,consignments},
                    settings:appSettings, localStorage:local, securityConfig:getSecurityConfig(), secureEnvelope,
                    embedded:{
                        estelamLocal:localStorage.getItem('freightAppData_v2'),
                        userPurchasesLocal:{autoBackup:localStorage.getItem('autoBackup'),theme:localStorage.getItem('theme')},
                        invDb:{products:await getIDBAll('InvDB_v4','products'),history:await getIDBAll('InvDB_v4','history')}
                    }
                };
            };
            const handleCloudUpload = async (automatic=false) => {
                if(cloudBusy) return;
                setCloudBusy(true); setCloudError('');
                try {
                    if (!(items.length || invoices.length || notes.length || transactions.length || purchases.length || processingOrders.length || consignments.length)) {
                        if (!automatic) toast.show('اطلاعاتی برای پشتیبان‌گیری وجود ندارد؛ پشتیبان خالی ساخته نمی‌شود.');
                        return;
                    }
                    const snapshot = await makeCloudBackupSnapshot();
                    const result = await AY_CLOUD.upload(await sealBackup(snapshot, appSettings.backupLock));
                    localStorage.setItem('anbaryar_cloud_last_backup', new Date().toISOString());
                    const list = await AY_CLOUD.list();
                    setCloudBackups(list.backups || []);
                    if(!automatic) toast.show('پشتیبان ابری با موفقیت ذخیره شد');
                    return result;
                } catch(err) {
                    setCloudError(err?.message || 'پشتیبان ابری انجام نشد');
                    if(!automatic) toast.show('پشتیبان ابری ناموفق بود: ' + (err?.message || 'خطای نامشخص'));
                } finally { setCloudBusy(false); }
            };
            const refreshCloudBackups = async () => {
                setCloudBusy(true); setCloudError('');
                try { const [list,account]=await Promise.all([AY_CLOUD.list(),AY_CLOUD.account()]); setCloudBackups(list.backups || []); setCloudAccount(account); }
                catch(err) { setCloudError(err?.message || 'دریافت فهرست پشتیبان‌ها ناموفق بود'); }
                finally { setCloudBusy(false); }
            };

            const getCloudDeviceId = () => {
                let id = localStorage.getItem('anbaryar_cloud_device_id_v2');
                if (!id) {
                    id = (window.crypto?.randomUUID ? crypto.randomUUID() : 'ay-' + Date.now() + '-' + Math.random().toString(36).slice(2));
                    localStorage.setItem('anbaryar_cloud_device_id_v2', id);
                }
                return id;
            };

            const applyCloudSyncRecord = async (record, ownerId) => {
                const raw = record?.snapshot || {};
                const source = raw?.format === 'ANBARYAR_FULL_BACKUP'
                    ? (raw.data || {})
                    : (raw?.data && (raw.data.items || raw.data.invoices) ? raw.data : raw);
                if (!Array.isArray(source?.items)) throw new Error('ساختار نسخه‌ی ابری معتبر نیست.');
                const restored = normalizeData(JSON.parse(JSON.stringify(source)));
                if (!Array.isArray(restored.items) || !Array.isArray(restored.invoices)) throw new Error('ساختار نسخه‌ی ابری معتبر نیست.');

                ayDataGenRef.current++;
                setItems(restored.items);
                setInvoices(restored.invoices);
                setNotes(restored.notes);
                setTransactions(restored.transactions);
                setPurchases(restored.purchases);
                setProcessingOrders(restored.processingOrders);
                setConsignments(restored.consignments);

                if (raw?.settings && typeof raw.settings === 'object') {
                    const previousOwner = localStorage.getItem('anbary_cloud_sync_owner') || '';
                    // رمز بکاپ یک حساب به حساب دیگر منتقل نشود
                    const merged = { ...appSettings, ...(previousOwner && previousOwner !== ownerId ? { backupLock: null } : {}), ...raw.settings };
                    setAppSettings(merged);
                    saveSettings(merged);
                }
                if (raw?.localStorage && typeof raw.localStorage === 'object') {
                    Object.entries(raw.localStorage).forEach(([key, value]) => {
                        if (key === SECURITY_KEY || key === STORAGE_KEY || (key === SETTINGS_KEY && raw.settings) || isDeviceOnlyKey(key)) return;
                        try { localStorage.setItem(key, value); } catch(e) {}
                    });
                }
                if (raw?.embedded?.estelamLocal != null) {
                    try { localStorage.setItem('freightAppData_v2', raw.embedded.estelamLocal); } catch(e) {}
                }
                if (raw?.embedded?.userPurchasesLocal) {
                    Object.entries(raw.embedded.userPurchasesLocal).forEach(([key, value]) => {
                        if (value != null) try { localStorage.setItem(key, value); } catch(e) {}
                    });
                }
                if (raw?.embedded?.invDb) {
                    await restoreIDBAll('InvDB_v4', 'products', raw.embedded.invDb.products || []);
                    await restoreIDBAll('InvDB_v4', 'history', raw.embedded.invDb.history || []);
                }

                await saveData(restored.items, restored.invoices, restored.notes, restored.transactions, restored.purchases, restored.processingOrders, restored.consignments);
                await new Promise(resolve => setTimeout(resolve, 900));
                const localUpdated = localStorage.getItem('anbary_local_updated_at') || '';
                localStorage.setItem('anbary_cloud_sync_revision', String(record.revision || 0));
                localStorage.setItem('anbary_cloud_sync_owner', ownerId || '');
                localStorage.setItem('anbary_cloud_sync_local_updated_at', localUpdated);
                localStorage.removeItem('anbary_cloud_sync_force_dirty');
                setCloudSyncRevision(Number(record.revision || 0));
                setCloudSyncConflict(null);
                setCloudSyncStatus('synced');
            };

            const handleCloudSync = async (reason = 'manual') => {
                if (ayCloudSyncBusyRef.current) return;
                if (!navigator.onLine) { setCloudSyncStatus('offline'); return; }
                if (cloudSyncConflict) return;
                ayCloudSyncBusyRef.current = true;
                setCloudSyncStatus('syncing');
                let retryAfterSync = false;
                const startState = ayCloudLiveStateRef.current;
                const startDirtyMarker = localStorage.getItem('anbary_cloud_sync_force_dirty') || '';
                const startLocalUpdated = localStorage.getItem('anbary_local_updated_at') || '';
                const localChangedDuringRequest = () => {
                    const current = ayCloudLiveStateRef.current;
                    return !current ||
                        current.items !== startState.items ||
                        current.invoices !== startState.invoices ||
                        current.notes !== startState.notes ||
                        current.transactions !== startState.transactions ||
                        current.purchases !== startState.purchases ||
                        current.processingOrders !== startState.processingOrders ||
                        current.consignments !== startState.consignments ||
                        current.appSettings !== startState.appSettings ||
                        (localStorage.getItem('anbary_cloud_sync_force_dirty') || '') !== startDirtyMarker ||
                        (localStorage.getItem('anbary_local_updated_at') || '') !== startLocalUpdated;
                };
                try {
                    const account = await AY_CLOUD.account();
                    setCloudAccount(account);
                    const ownerId = account?.user?.id || '';
                    if (!ownerId) { setCloudSyncStatus('idle'); return; }
                    const sameOwner = !!ownerId && localStorage.getItem('anbary_cloud_sync_owner') === ownerId;
                    const localRevision = sameOwner ? Number(localStorage.getItem('anbary_cloud_sync_revision') || 0) : 0;
                    const currentLocalUpdated = localStorage.getItem('anbary_local_updated_at') || '';
                    const lastSyncedLocalUpdated = sameOwner ? (localStorage.getItem('anbary_cloud_sync_local_updated_at') || '') : '';
                    const forceDirty = !!localStorage.getItem('anbary_cloud_sync_force_dirty');
                    const localHasData = !!(items.length || invoices.length || notes.length || transactions.length || purchases.length || processingOrders.length || consignments.length || currentLocalUpdated || forceDirty);
                    const localDirty = forceDirty || (currentLocalUpdated && currentLocalUpdated !== lastSyncedLocalUpdated);
                    const remoteMeta = await AY_CLOUD.syncMeta();
                    if (localChangedDuringRequest()) {
                        retryAfterSync = true;
                        return;
                    }
                    const deviceId = getCloudDeviceId();
                    const pushLocal = async (baseRevision) => {
                        const mutationAtStart = ayCloudMutationSeqRef.current;
                        const snapshot = await makeCloudBackupSnapshot();
                        // اگر داده هنگام انتظار برای شبکه یا آماده‌سازی snapshot عوض شد، نسخه‌ی قدیمی را نفرست.
                        if (localChangedDuringRequest() || mutationAtStart !== ayCloudMutationSeqRef.current) {
                            retryAfterSync = true;
                            return null;
                        }
                        const snapshotUpdatedAt = localStorage.getItem('anbary_local_updated_at') || '';
                        const snapshotForceMarker = localStorage.getItem('anbary_cloud_sync_force_dirty') || '';
                        const result = await AY_CLOUD.syncPush(snapshot, baseRevision, deviceId);
                        localStorage.setItem('anbary_cloud_sync_revision', String(result.revision));
                        localStorage.setItem('anbary_cloud_sync_owner', ownerId);
                        localStorage.setItem('anbary_cloud_sync_local_updated_at', snapshotUpdatedAt);
                        if ((localStorage.getItem('anbary_cloud_sync_force_dirty') || '') === snapshotForceMarker) {
                            localStorage.removeItem('anbary_cloud_sync_force_dirty');
                        }
                        setCloudSyncRevision(Number(result.revision));
                        setCloudSyncConflict(null);
                        const changedDuringUpload =
                            localChangedDuringRequest() ||
                            mutationAtStart !== ayCloudMutationSeqRef.current ||
                            (localStorage.getItem('anbary_local_updated_at') || '') !== snapshotUpdatedAt ||
                            (localStorage.getItem('anbary_cloud_sync_force_dirty') || '') !== '';
                        retryAfterSync = retryAfterSync || changedDuringUpload;
                        setCloudSyncStatus(changedDuringUpload ? 'syncing' : 'synced');
                        return result;
                    };

                    // ───── مدل ساده (مثل Google Drive): ابر همیشه «آخرین ذخیره‌ی حساب» است. ─────
                    // ۱) دستگاه خالی هرگز روی ابر نوشته نمی‌شود. ۲) هر داده‌ی محلی که قرار است جایگزین شود، قبلش نگه‌داری می‌شود.
                    // ۳) هیچ دیالوگ «انتخاب نسخه‌ی مبنا» وجود ندارد.
                    const localHasRealData = !!(items.length || invoices.length || notes.length || transactions.length || purchases.length || processingOrders.length || consignments.length);
                    const markerOwner = localStorage.getItem('anbary_cloud_sync_owner') || '';
                    const markerIsOtherRealAccount = !!markerOwner && markerOwner !== ownerId && AY_LIVE.isRealOwner(markerOwner);
                    const emptyRecord = { snapshot: { settings: { backupLock: null }, data: { items: [], invoices: [], notes: [], transactions: [], purchases: [], processingOrders: [], consignments: [] }, embedded: { invDb: { products: [], history: [] } } }, revision: 0 };
                    const startFromNothing = async () => {
                        if (markerIsOtherRealAccount) {
                            // داده‌های این دستگاه مال حساب دیگری بوده؛ حساب جدید خالی شروع می‌شود.
                            if (localHasRealData) await AY_LIVE.stashLocal(markerOwner);
                            await applyCloudSyncRecord(emptyRecord, ownerId);
                            toast.show('این حساب هنوز اطلاعاتی در فضای ابری ندارد؛ با اطلاعات خالی شروع شد. نسخه‌ی قبلی این دستگاه نگه‌داری شد.');
                        } else if (localHasRealData) {
                            await pushLocal(0);
                        } else {
                            setCloudSyncStatus('synced');
                        }
                    };

                    // poll عادی: revision یکی است و فقط متادیتا کافی است.
                    if (sameOwner && localRevision > 0 && remoteMeta.exists && Number(remoteMeta.revision) === localRevision) {
                        if (localDirty) await pushLocal(localRevision);
                        else setCloudSyncStatus('synced');
                        return;
                    }
                    if (!remoteMeta.exists) { await startFromNothing(); return; }

                    const remote = await AY_CLOUD.syncGet();
                    if (localChangedDuringRequest()) { retryAfterSync = true; return; }
                    if (!remote) { await startFromNothing(); return; }

                    // دستگاهی که هنوز با این حساب همگام نشده: ابر مرجع است (داده‌ی محلیِ موجود قبلش نگه‌داری می‌شود).
                    if (!(sameOwner && localRevision > 0)) {
                        if (localHasRealData) {
                            await AY_LIVE.stashLocal(markerOwner || 'local');
                            toast.show('اطلاعات حساب شما از فضای ابری بارگذاری شد؛ نسخه‌ی قبلی این دستگاه نگه‌داری شد.');
                        }
                        await applyCloudSyncRecord(remote, ownerId);
                        return;
                    }

                    const remoteRevision = Number(remote.revision);
                    if (remoteRevision === localRevision) {
                        if (localDirty) await pushLocal(localRevision);
                        else setCloudSyncStatus('synced');
                        return;
                    }
                    if (!localDirty) { await applyCloudSyncRecord(remote, ownerId); return; }

                    // هر دو طرف تغییر کرده‌اند: آخرین ذخیره برنده است و نسخه‌ی بازنده کنار گذاشته می‌شود.
                    const localTime = Date.parse(localStorage.getItem('anbary_local_updated_at') || '') || 0;
                    const remoteTime = Date.parse(remote.updatedAt || remoteMeta.updatedAt || '') || 0;
                    if (localTime > remoteTime) {
                        await pushLocal(remoteRevision);
                    } else {
                        await AY_LIVE.stashLocal(markerOwner || 'local');
                        await applyCloudSyncRecord(remote, ownerId);
                        toast.show('هم‌زمان در دو دستگاه تغییر ثبت شده بود؛ آخرین ذخیره حفظ شد و نسخه‌ی قبلی این دستگاه نگه‌داری شد.');
                    }
                } catch (err) {
                    console.warn('Cloud sync did not complete:', err);
                    setCloudSyncStatus(navigator.onLine ? 'error' : 'offline');
                    setCloudError(err?.message || 'همگام‌سازی ابری انجام نشد؛ اطلاعات محلی محفوظ است.');
                } finally {
                    ayCloudSyncBusyRef.current = false;
                    if (typeof retryAfterSync !== 'undefined' && retryAfterSync) {
                        setTimeout(() => handleCloudSync('queued-change'), 700);
                    }
                }
            };

            const handleResolveCloudUseRemote = async () => {
                if (!cloudSyncConflict?.remote) return;
                try {
                    setCloudBusy(true);
                    const startState = ayCloudLiveStateRef.current;
                    const startDirtyMarker = localStorage.getItem('anbary_cloud_sync_force_dirty') || '';
                    const startLocalUpdated = localStorage.getItem('anbary_local_updated_at') || '';
                    const changedBeforeApply = () => {
                        const current = ayCloudLiveStateRef.current;
                        return !current ||
                            current.items !== startState.items ||
                            current.invoices !== startState.invoices ||
                            current.notes !== startState.notes ||
                            current.transactions !== startState.transactions ||
                            current.purchases !== startState.purchases ||
                            current.processingOrders !== startState.processingOrders ||
                            current.consignments !== startState.consignments ||
                            current.appSettings !== startState.appSettings ||
                            (localStorage.getItem('anbary_cloud_sync_force_dirty') || '') !== startDirtyMarker ||
                            (localStorage.getItem('anbary_local_updated_at') || '') !== startLocalUpdated;
                    };
                    const account = await AY_CLOUD.account();
                    if (changedBeforeApply()) {
                        setCloudError('اطلاعات این دستگاه هنگام آماده‌سازی بازیابی تغییر کرد؛ نسخه‌ی انتخاب‌شده را دوباره بررسی کن.');
                        return;
                    }
                    await applyCloudSyncRecord(cloudSyncConflict.remote, account?.user?.id || '');
                    toast.show('نسخه‌ی ابری دریافت و روی این دستگاه اعمال شد.');
                } catch (err) {
                    setCloudError(err?.message || 'دریافت نسخه‌ی ابری ناموفق بود.');
                } finally { setCloudBusy(false); }
            };

            const handleResolveCloudUseLocal = async () => {
                if (!cloudSyncConflict) return;
                try {
                    setCloudBusy(true);
                    setCloudError('');
                    const startState = ayCloudLiveStateRef.current;
                    const startDirtyMarker = localStorage.getItem('anbary_cloud_sync_force_dirty') || '';
                    const startLocalUpdated = localStorage.getItem('anbary_local_updated_at') || '';
                    const changedBeforeSnapshot = () => {
                        const current = ayCloudLiveStateRef.current;
                        return !current ||
                            current.items !== startState.items ||
                            current.invoices !== startState.invoices ||
                            current.notes !== startState.notes ||
                            current.transactions !== startState.transactions ||
                            current.purchases !== startState.purchases ||
                            current.processingOrders !== startState.processingOrders ||
                            current.consignments !== startState.consignments ||
                            current.appSettings !== startState.appSettings ||
                            (localStorage.getItem('anbary_cloud_sync_force_dirty') || '') !== startDirtyMarker ||
                            (localStorage.getItem('anbary_local_updated_at') || '') !== startLocalUpdated;
                    };
                    const account = await AY_CLOUD.account();
                    const ownerId = account?.user?.id || '';
                    if (changedBeforeSnapshot()) {
                        setCloudError('اطلاعات این دستگاه هنگام آماده‌سازی ثبت نسخه تغییر کرد؛ برای جلوگیری از ارسال نسخه‌ی قدیمی، دوباره تلاش کن.');
                        return;
                    }
                    const mutationAtStart = ayCloudMutationSeqRef.current;
                    const snapshot = await makeCloudBackupSnapshot();
                    if (changedBeforeSnapshot() || mutationAtStart !== ayCloudMutationSeqRef.current) {
                        setCloudError('هنگام آماده‌سازی نسخه، اطلاعات تغییر کرد؛ همگام‌سازی دوباره تلاش می‌شود.');
                        setTimeout(() => handleCloudSync('queued-change'), 700);
                        return;
                    }
                    const updatedAt = localStorage.getItem('anbary_local_updated_at') || '';
                    const forceMarker = localStorage.getItem('anbary_cloud_sync_force_dirty') || '';
                    const result = await AY_CLOUD.syncPush(snapshot, Number(cloudSyncConflict.revision || 0), getCloudDeviceId());
                    localStorage.setItem('anbary_cloud_sync_revision', String(result.revision));
                    localStorage.setItem('anbary_cloud_sync_owner', ownerId);
                    localStorage.setItem('anbary_cloud_sync_local_updated_at', updatedAt);
                    if ((localStorage.getItem('anbary_cloud_sync_force_dirty') || '') === forceMarker) localStorage.removeItem('anbary_cloud_sync_force_dirty');
                    setCloudSyncRevision(Number(result.revision));
                    setCloudSyncConflict(null);
                    const changedDuringUpload =
                        mutationAtStart !== ayCloudMutationSeqRef.current ||
                        (localStorage.getItem('anbary_local_updated_at') || '') !== updatedAt ||
                        !!localStorage.getItem('anbary_cloud_sync_force_dirty');
                    setCloudSyncStatus(changedDuringUpload ? 'syncing' : 'synced');
                    if (changedDuringUpload) setTimeout(() => handleCloudSync('queued-change'), 700);
                    toast.show('نسخه‌ی همین دستگاه روی فضای ابری ثبت شد.');
                } catch (err) {
                    setCloudError(err?.message || 'ثبت نسخه‌ی این دستگاه ناموفق بود.');
                    if (err?.code === 'SYNC_CONFLICT') {
                        try {
                            const remote = await AY_CLOUD.syncGet();
                            setCloudSyncConflict({ remote, revision: remote?.revision || 0, reason: 'changed-again' });
                            setCloudSyncStatus('conflict');
                        } catch (_) {}
                    }
                } finally { setCloudBusy(false); }
            };

            useEffect(() => {
                if (view === 'backup') refreshCloudBackups();
            }, [view]);

            const handleCloudLinkGoogle = async () => {
                try {
                    setCloudBusy(true); setCloudError('');
                    await AY_CLOUD.linkGoogle();
                    const account = await AY_CLOUD.account();
                    setCloudAccount(account);
                    toast.show('حساب Google به همین دستگاه متصل شد.');
                    await handleCloudSync('google-link');
                } catch(err) {
                    setCloudError(err?.message || 'اتصال گوگل انجام نشد');
                } finally { setCloudBusy(false); }
            };
            const handleCloudSignOut = async () => {
                const ok = await confirmAction('از حساب خارج می‌شوی؟ اطلاعات همین دستگاه پاک نمی‌شود، اما تا ورود دوباره، همگام‌سازی ابری متوقف است.');
                if (!ok) return;
                try {
                    setCloudBusy(true); setCloudError('');
                    await AY_CLOUD.signOut();
                    setCloudAccount(null);
                    setCloudSyncStatus('idle');
                    toast.show('از حساب خارج شدی.');
                } catch(err) {
                    setCloudError(err?.message || 'خروج از حساب انجام نشد');
                } finally { setCloudBusy(false); }
            };
            const handleCloudGoogleLogin = async () => {
                try {
                    setCloudBusy(true); setCloudError('');
                    await AY_CLOUD.signInGoogle();
                    const account = await AY_CLOUD.account();
                    setCloudAccount(account);
                    toast.show('ورود با Google انجام شد؛ همگام‌سازی بررسی می‌شود.');
                    await handleCloudSync('google-login');
                } catch(err) {
                    setCloudError(err?.message || 'ورود با گوگل انجام نشد');
                } finally { setCloudBusy(false); }
            };

            const handleCloudRestore = async (id) => {
                const ok=await confirmAction('این نسخه ابری جایگزین اطلاعات فعلی انباریار می‌شود. قبل از ادامه یک فایل پشتیبان محلی بسازید. ادامه می‌دهید؟');
                if(!ok) return;
                try {
                    setCloudBusy(true);
                    const backup=await AY_CLOUD.restore(id);
                    const file=new File([JSON.stringify(backup)],'anbaryar-cloud-restore.aybackup.json',{type:'application/json'});
                    handleSystemRestore({target:{files:[file]}});
                } catch(err) { toast.show('بازیابی ابری ناموفق بود: '+(err?.message||'خطای نامشخص')); }
                finally { setCloudBusy(false); }
            };

            // فایل «AccountSwitch» (نسخه‌ی نجات پیش از جایگزینی با ابر) ساختار خودش را دارد؛ به قالب بکاپ کامل تبدیل می‌شود.
            const fromDeviceSafetyCopy = (raw) => {
                if (!(raw?.v === 1 && raw.localStorage && raw.invDb)) return raw;
                if (raw.secure) throw new Error('این نسخه‌ی نجات رمزنگاری‌شده است و از این دکمه قابل بازیابی نیست.');
                const parse = (t) => { try { return JSON.parse(t); } catch (_) { return null; } };
                const data = [raw.fallback, parse(raw.localStorage[STORAGE_KEY])].filter(d => Array.isArray(d?.items))
                    .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))[0];
                return { format: 'ANBARYAR_FULL_BACKUP', data, settings: parse(raw.localStorage[SETTINGS_KEY]), localStorage: raw.localStorage, embedded: { invDb: raw.invDb } };
            };

            const [lockedBackup, setLockedBackup] = useState(null); // { file, resolve }
            const askBackupPassword = (file) => new Promise(resolve => setLockedBackup({ file, resolve }));
            const closeLockedBackup = (opened) => { lockedBackup.resolve(opened); setLockedBackup(null); };
            const handleBackupLockChange = (backupLock) => {
                const next = { ...appSettings, backupLock };
                setAppSettings(next); saveSettings(next);
            };

            const handleSystemRestore = (e) => {
                const file = e.target.files?.[0];
                if(!file) return;
                const run = async () => {
                    try {
                        // فایل‌های .gz (مثل نسخه‌ی Google Drive) هم مستقیم باز می‌شوند
                        const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
                        const stream = head[0] === 0x1f && head[1] === 0x8b ? file.stream().pipeThrough(new DecompressionStream('gzip')) : file.stream();
                        let parsed = JSON.parse(await new Response(stream).text() || 'null');
                        if (parsed?.format === AY_LOCKED_FORMAT) {
                            parsed = await askBackupPassword(parsed);
                            if (!parsed) return;
                        }
                        const raw = fromDeviceSafetyCopy(parsed);
                        // پشتیبانی از چند نسل فرمت بکاپ: بکاپ کامل جدید، payload مستقیم،
                        // و فایل‌هایی که داده‌ها را داخل data قرار داده‌اند.
                        const source = raw?.format === 'ANBARYAR_FULL_BACKUP'
                            ? (raw.data || {})
                            : (raw?.data && (raw.data.items || raw.data.invoices) ? raw.data : raw);
                        if(!Array.isArray(source?.items)) throw new Error('ساختار بکاپ شناخته نشد یا فایل داده‌های اصلی را ندارد.');
                        const restored = normalizeData(JSON.parse(JSON.stringify(source)));

                        const ok = await confirmAction(`فایل شامل ${restored.items.length} کالا و ${restored.invoices.length} فاکتور است (الان: ${items.length} کالا و ${invoices.length} فاکتور). ` + 'بازگردانی پشتیبان انجام شود؟ اطلاعات فعلی جایگزین می‌شود. قبل از جایگزینی یک پشتیبان خودکار ساخته می‌شود.');
                        if(!ok) return;

                        // ابتدا یک نسخه از وضعیت فعلی نگه می‌داریم؛ خرابی بکاپ خارجی نباید
                        // باعث از دست رفتن اطلاعات فعلی شود.
                        const preBackupOk = await handleSystemBackup();
                        if(preBackupOk === false) throw new Error('ساخت بکاپ قبل از بازیابی ناموفق بود.');

                        // داده خام بکاپ را با ساختار نرمال‌شده وارد state می‌کنیم.
                        // نسل داده را جلو ببر تا بارگذاری اولیه‌ی احتمالاً در جریان، داده‌ی بازیابی‌شده را overwrite نکند.
                        ayDataGenRef.current++;
                        setLoading(false);
                        setItems(restored.items);
                        setInvoices(restored.invoices);
                        setNotes(restored.notes);
                        setTransactions(restored.transactions);
                        setPurchases(restored.purchases);
                        setProcessingOrders(restored.processingOrders);
                        setConsignments(restored.consignments);

                        if(raw?.format === 'ANBARYAR_FULL_BACKUP' && raw.settings && typeof raw.settings === 'object') {
                            const merged = { ...appSettings, ...raw.settings, backupLock: appSettings.backupLock !== undefined ? appSettings.backupLock : raw.settings.backupLock };
                            setAppSettings(merged);
                            saveSettings(merged);
                        } else if(raw?.settings && typeof raw.settings === 'object') {
                            const merged = { ...appSettings, ...raw.settings, backupLock: appSettings.backupLock !== undefined ? appSettings.backupLock : raw.settings.backupLock };
                            setAppSettings(merged);
                            saveSettings(merged);
                        }

                        // نکته مهم: secureEnvelope و securityConfig بکاپ خارجی الزاماً با
                        // کلید/رمز همین اجرای برنامه ساخته نشده‌اند. بنابراین آن‌ها را کورکورانه
                        // جایگزین نمی‌کنیم؛ داده بازیابی‌شده را با کلید امنیتی فعلی دوباره ذخیره می‌کنیم.
                        await saveData(
                            restored.items,
                            restored.invoices,
                            restored.notes,
                            restored.transactions,
                            restored.purchases,
                            restored.processingOrders,
                            restored.consignments
                        );

                        // ورود موقت را تازه کن تا قفل خودکار بلافاصله بعد از بازیابی فعال نشود
                        // و کاربر مجبور به ورود مجددِ فوری پس از بازیابی نباشد (تجربه‌ی «پریدن داده بعد از رفرش»).
                        if (AY_SECURITY.key) {
                            try { await rememberTrustedUnlock(AY_SECURITY.key, loadSettings().autoLockMinutes); window.dispatchEvent(new Event('anbaryar:trusted-unlock-refreshed')); } catch(e) {}
                        }

                        // ابزارهای داخلیِ بکاپ کامل همچنان برگردانده شوند، ولی کلید امنیتی/ورود موقت دست‌نخورده بماند.
                        if(raw?.localStorage && typeof raw.localStorage === 'object') {
                            Object.entries(raw.localStorage).forEach(([k,v]) => {
                                if(k === SECURITY_KEY || k === STORAGE_KEY || (k === SETTINGS_KEY && raw.settings) || isDeviceOnlyKey(k)) return;
                                try { localStorage.setItem(k,v); } catch(e) {}
                            });
                        }
                        if(raw?.embedded?.estelamLocal != null) {
                            try { localStorage.setItem('freightAppData_v2', raw.embedded.estelamLocal); } catch(e) {}
                        }
                        if(raw?.embedded?.userPurchasesLocal) {
                            Object.entries(raw.embedded.userPurchasesLocal).forEach(([k,v]) => {
                                if(v != null) try { localStorage.setItem(k,v); } catch(e) {}
                            });
                        }
                        if(raw?.embedded?.invDb) {
                            await restoreIDBAll('InvDB_v4','products',raw.embedded.invDb.products || []);
                            await restoreIDBAll('InvDB_v4','history',raw.embedded.invDb.history || []);
                        }

                        toast.show('✓ بازیابی کامل انجام شد و اطلاعات با امنیت فعلی برنامه ذخیره شد. برای اطمینان یک بار برنامه را بازخوانی کنید.');
                    } catch(err) {
                        console.error('System restore failed:', err);
                        toast.show('✕ بازیابی انجام نشد: ' + (err?.message || 'فایل نامعتبر یا خراب است'));
                    } finally {
                        e.target.value = '';
                    }
                };
                run();
            };

            const [warehouseFilter, setWarehouseFilter] = useState('');
            const filteredItems = useMemo(() => items.filter(i => smartItemMatch(i, searchTerm) && (!warehouseFilter || (warehouseFilter === '__none__' ? !i.warehouseId : i.warehouseId === warehouseFilter))), [items, searchTerm, warehouseFilter]);
            const grouped = useMemo(() => {
                const g = {}; filteredItems.forEach(i => { if(!g[i.name]) g[i.name]=[]; g[i.name].push(i); });
                return g;
            }, [filteredItems]);

            const reservedCounts = useMemo(() => {
                const c = {};
                // فقط بخشِ «نرفته»‌ی هر ردیف (qty - shippedQty) رزرو محسوب می‌شود؛ بخشی که با «ثبت ارسال» رفته، دیگر رزرو نیست
                invoices.filter(inv => inv.status === 'pending').forEach(inv => inv.items.forEach(i => { if(!i.isManual) { const remain = (Number(i.qty)||0) - (Number(i.shippedQty)||0); if (remain > 0) c[i.itemId] = (c[i.itemId]||0) + remain; } }));
                // رزرو ناشی از سفارش‌های آنالیز/پردازش که هنوز ارسال نشده‌اند (status: reserved)
                const processingReservedMap = getProcessingReservedMap(processingOrders);
                Object.keys(processingReservedMap).forEach(id => { c[id] = (c[id]||0) + processingReservedMap[id]; });
                return c;
            }, [invoices, processingOrders]);

            // شناسایی بارهای کاملاً تکراری (هم‌نام، هم‌برند، هم‌تگ) که معمولاً باید با «ادغام کالا» یکی شوند؛
            // مثلاً وقتی یک کالا چند بار به‌اشتباه دستی یا از اکسل دوباره ثبت شده باشد.
            const duplicateItemGroups = useMemo(() => {
                const map = {};
                items.forEach(it => {
                    const key = normalizeMahakName(`${it.name}|${it.brand || ''}|${it.tag || ''}`);
                    if (!map[key]) map[key] = [];
                    map[key].push(it);
                });
                return Object.values(map).filter(g => g.length > 1);
            }, [items]);

            const getTitle = () => {
                switch(view) {
                    case 'mahak-import': return 'همگام‌سازی موجودی محک';
                    case 'mother-bag-stock': return 'موجودی کیسه مادر';
                    case 'pos': return editingInvoice ? 'ویرایش فاکتور' : 'صدور فاکتور';
                    case 'history': return 'گزارش فاکتورها';
                    case 'purchases': return 'خرید کالا (در راه)';
                    case 'processing': return 'آنالیز / پردازش';
                    case 'consignments': return 'امانی (قرض بار)';
                    case 'estelam': return 'استعلام';
                    case 'backup': return 'پشتیبان‌گیری کلی';
                    case 'notes': return 'یادداشت‌ها';
                    case 'settings': return 'تنظیمات';
                    case 'docs': return 'مستندات برنامه';
                    case 'critical': return 'بارهای بحرانی';
                    case 'reminders': return 'سررسیدها و پیگیری مشتریان';
                    case 'check-rass': return 'راس‌گیری چک';
                    case 'inventory-master': return 'گزارش مرکزی موجودی';
                    case 'today-exits': return 'خروج امروز';
                    case 'partial-shipments': return 'بارهای نیمه‌رفته';
                    case 'item-flow': return 'کجا رفت؟ (گردش کالا)';
                    default: return 'داشبورد';
                }
            };

            const handleUpdateInvoiceDate = (invoiceId, oldDate, newDate) => {
                const now = faDate(new Date());
                setInvoices(prev => prev.map(inv => {
                    if (inv.id !== invoiceId) return inv;
                    const log = { from: oldDate, to: newDate, changedAt: now };
                    const logs = Array.isArray(inv.dateChangeLogs) ? [...inv.dateChangeLogs, log] : [log];
                    return { ...inv, date: newDate, dateChangeLogs: logs };
                }));
            };

            const handleSaveSettings = (s) => {
                const nextSettings = { ...loadSettings(), ...s, criticalMutes: s.criticalMutes || appSettings.criticalMutes || {} };
                setAppSettings(nextSettings);
                saveSettings(nextSettings);
                // فاکتورهای pending همچنان از نرخ جدید استفاده می‌کنند (بدون snapshot)
                // فاکتورهای completed که هنوز snapshot ندارند، نرخ فعلی را به عنوان نرخ تاریخی ثبت می‌کنیم
                setInvoices(prev => prev.map(inv => {
                    if (inv.status === 'completed' && inv.snapshotLoadingCostPerTon === undefined) {
                        // فاکتورهای قدیمی که snapshot نداشتند: از نرخ قبلی (قبل از تغییر) استفاده می‌کنیم
                        return { ...inv, snapshotLoadingCostPerTon: appSettings.loadingCostPerTon };
                    }
                    return inv;
                }));
            };

            return (
                <div className="app-shell flex flex-col h-screen font-[Vazirmatn]">
                    <TopNav view={view} setView={navigateTo} items={items} invoices={invoices} reservedCounts={reservedCounts} lowStockThreshold={appSettings.lowStockThreshold ?? 100} lastSaved={lastSaved} saveError={saveError} cloudAccount={cloudAccount} cloudSyncStatus={cloudSyncStatus} cloudSyncedAt={cloudSyncedAt} backupEvents={backupEvents} />
                    <main className="flex-1 min-h-0 overflow-y-auto px-4 md:px-8 pb-8">
                      <div className="max-w-[1400px] mx-auto">
                        {!getSecurityConfig() && !securityNudgeDismissed && (
                            <div className="no-print mt-4 flex flex-wrap items-center gap-3 bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 text-xs text-amber-800">
                                <ShieldCheck size={16} className="shrink-0"/>
                                <span className="flex-1 min-w-[200px] leading-6 font-bold">رمزنگاری غیرفعال است. برای حفاظت از اطلاعات روی این دستگاه، یک رمز عبور تعیین کنید.</span>
                                <button onClick={()=>window.dispatchEvent(new Event('anbaryar:open-security'))} className="h-9 px-4 rounded-full bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition cursor-pointer">فعال‌سازی رمز</button>
                                <button onClick={()=>setSecurityNudgeDismissed(true)} className="h-9 px-3 rounded-full border border-amber-300 text-amber-700 text-xs font-bold hover:bg-amber-100 transition cursor-pointer">بعداً</button>
                            </div>
                        )}
                        {/* عنوان صفحه: بزرگ و ساده مثل رابط مرجع؛ در داشبورد زیرعنوان و دکمه‌ی اصلی هم دارد */}
                        <div className="no-print flex items-end justify-between gap-4 pt-6 pb-6">
                            <div className="min-w-0">
                                <h1 className={`${view === 'dashboard' ? 'text-3xl md:text-4xl' : 'text-2xl md:text-3xl'} font-black text-indigo-900 tracking-tight truncate`}>{getTitle()}</h1>
                                {view === 'dashboard' && <p className="text-slate-500 mt-1.5">موجودی، رزروها و خریدهای در راه را یک‌جا ببینید و مدیریت کنید</p>}
                            </div>
                            {view === 'dashboard' && <button onClick={() => setShowAddForm(v => !v)} aria-expanded={showAddForm} className="shrink-0 h-11 px-6 rounded-full bg-indigo-600 text-white text-sm font-bold shadow-md shadow-indigo-900/20 hover:bg-indigo-700 transition cursor-pointer">{showAddForm ? '× بستن فرم' : '+ افزودن کالا'}</button>}
                        </div>
                        <GroupTabs view={view} setView={navigateTo} />
                        {view === 'dashboard' && (
                            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                                <div className="xl:col-span-8 flex flex-col gap-5 min-w-0">
                                    <InventoryStats items={items} invoices={invoices} processingOrders={processingOrders} purchases={purchases} />

                                    {/* جستجو + فیلتر انبار + نمای فهرست (چیپ‌های گرد مثل رابط مرجع) */}
                                    <div className="flex flex-col xl:flex-row xl:items-center gap-3">
                                        <div className="relative w-full xl:w-72 shrink-0">
                                            <Search className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500" size={18}/>
                                            <input aria-label="جستجو در کالاها" className="w-full bg-white rounded-full shadow-sm py-3 pr-11 pl-4 text-sm outline-none focus:ring-2 focus:ring-indigo-600/30 transition" placeholder="جستجو در کالاها..." value={searchTerm} onChange={e=>setSearchTerm(e.target.value)}/>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 xl:mr-auto">
                                            {(appSettings.warehouses || []).length > 0 && (
                                                <div className="flex items-center gap-2 flex-wrap" role="group" aria-label="فیلتر انبار">
                                                    <span className="text-[11px] text-slate-500 tracking-wide">انبار</span>
                                                    {[{ v: '', l: 'همه' }, { v: '__none__', l: 'بدون انبار' }, ...appSettings.warehouses.map(w => ({ v: w.id, l: w.name }))].map(o => (
                                                        <button key={o.v} onClick={() => setWarehouseFilter(o.v)} aria-pressed={warehouseFilter === o.v} className={`h-9 px-4 rounded-full text-xs font-bold transition cursor-pointer ${warehouseFilter === o.v ? 'bg-indigo-900 text-white' : 'bg-white text-slate-600 shadow-sm hover:bg-indigo-50'}`}>{o.l}</button>
                                                    ))}
                                                </div>
                                            )}
                                            <div className="flex items-center gap-2" role="group" aria-label="نمای فهرست">
                                                <span className="text-[11px] text-slate-500 tracking-wide">نمایش</span>
                                                <button onClick={() => setInventoryViewMode('table')} aria-pressed={inventoryViewMode === 'table'} className={`h-9 px-4 rounded-full text-xs font-bold transition cursor-pointer ${inventoryViewMode === 'table' ? 'bg-indigo-900 text-white' : 'bg-white text-slate-600 shadow-sm hover:bg-indigo-50'}`}>جدول</button>
                                                <button onClick={() => setInventoryViewMode('card')} aria-pressed={inventoryViewMode === 'card'} className={`h-9 px-4 rounded-full text-xs font-bold transition cursor-pointer ${inventoryViewMode === 'card' ? 'bg-indigo-900 text-white' : 'bg-white text-slate-600 shadow-sm hover:bg-indigo-50'}`}>کارت</button>
                                            </div>
                                        </div>
                                    </div>

                                    {showAddForm && (
                                        <AddItemForm onAdd={handleAdd} items={items} warehouses={appSettings.warehouses} />
                                    )}

                                    <div className="bg-white rounded-3xl shadow-sm overflow-hidden">
                                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 px-6 pt-5 pb-4">
                                            <div>
                                                <h2 className="text-lg font-black text-indigo-900">همه کالاها</h2>
                                                <p className="text-xs text-slate-500 mt-0.5">{filteredItems.length} کالا در {Object.keys(grouped).length} گروه</p>
                                            </div>
                                            <div className="flex gap-2 flex-wrap sm:justify-end">
                                                <button onClick={handleSystemBackup} className="flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"><Save size={15}/> بکاپ</button>
                                                <label className="flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"><Upload size={15}/> بازگردانی <input type="file" className="hidden" onChange={handleSystemRestore}/></label>
                                                <button onClick={()=>exportToExcel(items, appSettings.warehouses)} className="flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"><Download size={15}/> خروجی</button>
                                                <label className="flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"><FileSpreadsheet size={15}/> ورود اکسل <input type="file" className="hidden" onChange={handleFileUpload}/></label>
                                                <button onClick={()=>navigateTo('mahak-import')} className="flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition cursor-pointer"><FileSpreadsheet size={15}/> همگام‌سازی محک</button>
                                            </div>
                                        </div>
                                        <div>
                                        {filteredItems.length === 0 ? (
                                            <div className="px-6 py-14 text-center">
                                                <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4"><PackageOpen size={26}/></div>
                                                {items.length === 0 ? (
                                                    <div>
                                                        <div className="font-black text-slate-700 text-sm mb-1">هنوز کالایی در انبار ثبت نشده است</div>
                                                        <div className="text-xs text-slate-500 mb-5 leading-6">با «+ افزودن کالا» اولین کالا را اضافه کنید، یا موجودی را از «ورود اکسل» / «همگام‌سازی محک» یک‌جا وارد کنید.</div>
                                                        <button onClick={() => setShowAddForm(true)} className="h-11 px-6 rounded-full bg-indigo-600 text-white text-sm font-bold shadow-md hover:bg-indigo-700 transition cursor-pointer">+ افزودن اولین کالا</button>
                                                    </div>
                                                ) : (
                                                    <div>
                                                        <div className="font-black text-slate-700 text-sm mb-1">کالایی با این جستجو/فیلتر یافت نشد</div>
                                                        <div className="text-xs text-slate-500 mb-5">عبارت جستجو یا فیلتر انبار را تغییر دهید.</div>
                                                        <button onClick={() => { setSearchTerm(''); setWarehouseFilter(''); }} className="h-10 px-5 rounded-full border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer">پاک‌کردن جستجو و فیلتر</button>
                                                    </div>
                                                )}
                                            </div>
                                        ) : Object.keys(grouped).sort().map(name => (
                                            <InventoryGroup key={name} name={name} items={grouped[name]} reservedCounts={reservedCounts} onUpdateQuantity={handleUpdateQuantity} onDelete={handleDelete} onEdit={setEditingItem} onShowHistory={setHistoryItem} onMerge={setMergeItem} onCount={setCountingItem} viewMode={inventoryViewMode} lowStockThreshold={appSettings.lowStockThreshold ?? 100} warehouses={appSettings.warehouses} />
                                        ))}
                                    </div>
                                    </div>
                                </div>
                                <div className="xl:col-span-4 h-full">
                                    <PendingOrders invoices={invoices} onFinalizeShipment={handleFinalizeInvoiceWithShipments} onCancel={handleCancelPending} onEdit={(inv)=>{setEditingInvoice(inv); setView('pos');}} settings={appSettings} inventoryItems={items} purchases={purchases} processingOrders={processingOrders} consignments={consignments} onNavigate={navigateTo} onDeleteConsignment={handleDeleteConsignment} onManageConsignment={(c)=>{ setConsignFocus(c.party || ''); navigateTo('consignments'); }} />
                                </div>
                            </div>
                        )}
                        {view === 'mahak-import' && <AYErrorBoundary><MahakImportView items={items} settings={appSettings} onSaveSettings={handleSaveSettings} protectedItemIds={getActiveDocItemIds()} onApplySync={handleMahakApplySync} onBackup={handleSystemBackup} onClose={()=>navigateTo('dashboard')} /></AYErrorBoundary>}
                        {view === 'mother-bag-stock' && <AYErrorBoundary><MotherBagStockView settings={appSettings} onSaveSettings={handleSaveSettings} invoices={invoices} items={items} onEditInvoice={(inv)=>{setEditingInvoice(inv); setView('pos');}} /></AYErrorBoundary>}
                        {view === 'pos' && <AYErrorBoundary><POS key={editingInvoice ? editingInvoice.id : 'new'} items={items} invoices={invoices} processingOrders={processingOrders} purchases={purchases} initialData={editingInvoice} onFinalize={handleFinalize} settings={appSettings} onUpdateSettings={handleSaveSettings} onFinalizeShipment={handleFinalizeInvoiceWithShipments} /></AYErrorBoundary>}
                        {view === 'history' && <AYErrorBoundary><InvoiceHistory invoices={invoices} settings={appSettings} onEdit={(inv)=>{setEditingInvoice(inv); setView('pos');}} inventoryItems={items} onUpdateDate={handleUpdateInvoiceDate} purchases={purchases} processingOrders={processingOrders} /></AYErrorBoundary>}
                        {view === 'purchases' && <AYErrorBoundary><PurchaseView items={items} purchases={purchases} warehouses={appSettings.warehouses} onAdd={handleAddPurchase} onReceive={handleReceivePurchase} onCancel={handleCancelPurchase} onEdit={handleEditPurchase} onDelete={handleDeletePurchase} /></AYErrorBoundary>}
                        {view === 'processing' && <AYErrorBoundary><EmptyBagPanel orders={processingOrders} stock={appSettings.emptyBagStock} /></AYErrorBoundary>}
                        {view === 'processing' && <AYErrorBoundary><ProcessingView items={items} orders={processingOrders} onAdd={handleAddProcessing} onSend={handleSendProcessing} onCancel={handleCancelProcessing} onReturn={handleReturnProcessing} onEdit={handleEditProcessing} onDelete={handleDeleteProcessing} onMerge={handleMergeProcessing} /></AYErrorBoundary>}
                        {view === 'consignments' && <AYErrorBoundary><ConsignmentView items={items} consignments={consignments} onAdd={handleAddConsignment} onReturn={handleReturnConsignment} onEdit={handleEditConsignment} onDelete={handleDeleteConsignment} onMerge={handleMergeConsignments} focusParty={consignFocus} /></AYErrorBoundary>}
                        {view === 'estelam' && <AYErrorBoundary><EmbeddedToolView type="estelam" /></AYErrorBoundary>}
                        {view === 'backup' && (
                            <div className="max-w-4xl mx-auto">
                                <div className="mb-5"><BackupHealthCard cloudAccount={cloudAccount} cloudSyncedAt={cloudSyncedAt} cloudSyncStatus={cloudSyncStatus} backupEvents={backupEvents} cloudBackups={cloudBackups} backupLock={appSettings.backupLock} saveError={saveError}/></div>
                                <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6">
                                    <div className="flex items-center gap-3"><div className="bg-indigo-100 text-indigo-600 p-3 rounded-2xl"><Save size={22}/></div><div><h2 className="text-xl font-black text-slate-800">پشتیبان‌گیری کلی</h2><p className="text-xs text-slate-400 mt-1">تمام اطلاعات، تنظیمات و داده‌های ابزارهای داخلی در یک فایل ذخیره می‌شوند.</p></div></div>
                                    <div className="grid md:grid-cols-2 gap-3 mt-5"><div className="rounded-2xl bg-slate-50 border border-slate-100 p-4 text-xs text-slate-600 leading-6"><b>شامل:</b> کالاها، فاکتورها، خرید، بار در راه، امانی، پردازش، یادداشت‌ها، تنظیمات و داده‌های ابزارهای داخلی.</div><div className="rounded-2xl bg-emerald-50 border border-emerald-100 p-4 text-xs text-emerald-700 leading-6"><b>امنیت:</b> کلید ورود موقت ۳۰ دقیقه‌ای در Backup ذخیره نمی‌شود.</div></div>
                                    <div className="flex flex-wrap gap-3 mt-5"><button onClick={()=>handleCloudUpload(false)} disabled={cloudBusy} className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 py-3 rounded-full text-sm font-black transition"><Save size={18}/>{cloudBusy?'در حال انجام...':'ذخیره در فضای ابری'}</button><button onClick={refreshCloudBackups} disabled={cloudBusy} className="flex items-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-700 px-5 py-3 rounded-full text-sm font-black transition"><Upload size={18}/>دریافت فهرست ابری</button><button onClick={handleSystemBackup} className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-3 rounded-full text-sm font-black transition"><Save size={18}/> ساخت پشتیبان کامل</button><label className="flex items-center gap-2 bg-white border border-slate-200 text-slate-700 px-5 py-3 rounded-full text-sm font-black cursor-pointer hover:bg-slate-50 transition"><Upload size={18}/> بازیابی<input type="file" accept=".json,.aybackup,.gz" className="hidden" onChange={handleSystemRestore}/></label></div>
                                </div>

                                <BackupLockCard lock={appSettings.backupLock} onChange={handleBackupLockChange}/>

                                <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 mt-5">
                                    <h3 className="text-lg font-black text-slate-800">نسخه‌ی دوم در Cloudflare</h3>
                                    <p className="mt-2 text-xs text-slate-500 leading-6">هر شب ساعت ۲ بامداد (تهران) آخرین داده‌ی همگام‌شده کپی می‌شود: ۳۵ نسخه‌ی روزانه و حدود ۱۳ نسخه‌ی ماهانه. اگر رمز بکاپ فعال باشد قفل‌شده است. دانلود با «کلید دانلود» خودت انجام می‌شود و فایل با دکمه‌ی «بازیابی» برمی‌گردد. در همان صفحه می‌توانی Google Drive را وصل کنی تا هر نسخه در پوشه‌ی «AnbarYar Backups» درایو خودت هم ذخیره شود.</p>
                                    <a href="https://anbaryar-backup.ezaccess14ea188.workers.dev/" target="_blank" rel="noopener noreferrer" className="inline-block mt-3 rounded-full bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white">صفحه‌ی دانلود پشتیبان‌ها</a>
                                </div>

                                

                                <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 mt-5">
                                    <div className="flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="w-12 h-12 shrink-0 rounded-full bg-slate-100 overflow-hidden flex items-center justify-center">
                                                {(cloudAccount?.identities || []).some(identity => identity.provider === 'google') && (cloudAccount?.user?.user_metadata?.avatar_url || cloudAccount?.user?.user_metadata?.picture)
                                                    ? <img src={cloudAccount.user.user_metadata.avatar_url || cloudAccount.user.user_metadata.picture} alt="عکس پروفایل Google" referrerPolicy="no-referrer" className="w-full h-full object-cover"/>
                                                    : <Cloud size={21} className="text-slate-500"/>}
                                            </div>
                                            <div className="min-w-0">
                                                <h3 className="text-lg font-black text-slate-800">حساب ابری انباریار</h3>
                                                <p className="text-xs text-slate-400 mt-1 truncate">{cloudAccount?.user?.email || (cloudAccount?.user ? "ورود انجام شده" : "وارد نشده‌ای")}</p>
                                            </div>
                                        </div>
                                        <span className={`text-xs font-bold px-3 py-1.5 rounded-full ${cloudAccount?.user ? 'text-emerald-700 bg-emerald-50' : 'text-amber-700 bg-amber-50'}`}>
                                            {cloudAccount?.user ? 'وارد شده' : 'وارد نشده'}
                                        </span>
                                    </div>
                                    <p className="mt-3 text-xs text-slate-500">هر حساب Google که با آن وارد شوی، اطلاعات همان ایمیل در همه‌ی دستگاه‌ها می‌آید و آخرین ذخیره همیشه در فضای ابری می‌ماند. بدون ورود، برنامه فقط روی همین دستگاه کار می‌کند.</p>
                                    <div className="flex flex-wrap gap-2 mt-4"><button onClick={handleCloudGoogleLogin} disabled={cloudBusy} className="rounded-full bg-slate-900 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">ورود با Google</button>{cloudAccount?.user && <button onClick={handleCloudSignOut} disabled={cloudBusy} className="rounded-full border border-rose-200 bg-white px-4 py-2.5 text-xs font-bold text-rose-700 disabled:opacity-50">خروج از حساب</button>}</div>
                                    <div className="mt-5 border-t border-slate-100 pt-4">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div><p className="text-sm font-bold text-slate-800">همگام‌سازی خودکار اطلاعات</p><p className="mt-1 text-xs text-slate-500">{cloudSyncStatus==='synced'?'همه‌ی تغییرات با فضای ابری هماهنگ است.':cloudSyncStatus==='syncing'?'در حال همگام‌سازی اطلاعات...':cloudSyncStatus==='offline'?'آفلاین؛ تغییرات روی همین دستگاه می‌ماند و پس از اتصال ارسال می‌شود.':cloudSyncStatus==='conflict'?'تعارض بین نسخه‌ی محلی و ابری؛ تا انتخاب شما هیچ نسخه‌ای جایگزین نمی‌شود.':cloudSyncStatus==='error'?'ارتباط ابری برقرار نشد؛ داده‌های محلی محفوظ است.':'آماده‌سازی همگام‌سازی...'}</p></div>
                                            <button onClick={()=>handleCloudSync('manual')} disabled={cloudBusy || cloudSyncStatus==='syncing'} className="rounded-full border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 disabled:opacity-50">همگام‌سازی همین الان</button>
                                        </div>
                                        <p className="mt-2 text-[11px] text-slate-400">تغییرات هر دستگاه پس از ذخیره‌ی محلی خودکار ارسال می‌شوند و دستگاه‌های دیگر در نوبت بررسی بعدی (حداکثر حدود ۱۵ ثانیه) آن را دریافت می‌کنند. هنگام قطع اینترنت، کار ادامه دارد و پس از اتصال صف تغییرات ارسال می‌شود.</p>
                                        <p className="mt-2 text-[11px] text-slate-400">نسخه‌ی ابری رمز جداگانه ندارد و فقط با ورود همان ایمیل قابل دسترسی است. علاوه بر آخرین ذخیره، چند نسخه‌ی تاریخی خودکار هم نگه‌داری می‌شود (در بخش پشتیبان‌گیری قابل بازیابی است).</p>
                                        {cloudSyncConflict && <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                                            <p className="text-xs font-bold text-amber-900">دو نسخه‌ی متفاوت پیدا شد. برای جلوگیری از حذف ناخواسته‌ی اطلاعات، انتخاب کن کدام نسخه مبنا باشد.</p>
                                            <div className="mt-3 flex flex-wrap gap-2">
                                                {cloudSyncConflict.remote && <button onClick={handleResolveCloudUseRemote} disabled={cloudBusy} className="rounded-full bg-indigo-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">استفاده از نسخه‌ی ابری</button>}
                                                <button onClick={handleResolveCloudUseLocal} disabled={cloudBusy} className="rounded-full border border-amber-300 bg-white px-3 py-2 text-xs font-bold text-amber-900 disabled:opacity-50">ثبت نسخه‌ی همین دستگاه روی ابر</button>
                                            </div>
                                        </div>}
                                    </div>
                                    {cloudError && <p className="mt-3 text-xs text-rose-600">{cloudError}</p>}
                                </div>
                                <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 mt-5">
                                    <div className="flex items-center justify-between gap-3"><div><h3 className="text-lg font-black text-slate-800">پشتیبان‌های ابری Supabase</h3><p className="text-xs text-slate-400 mt-1">نسخه‌های دستی و تاریخی خودکار. بعد از هر ذخیره‌ی دستی، اگر از ۳۰ نسخه یا ۶۰۰ مگابایت بیشتر شود قدیمی‌ترین‌ها خودکار حذف می‌شوند.</p></div><span className="text-xs font-bold text-emerald-700">فضای خصوصی</span></div>
                                    {cloudError && <p className="mt-3 text-xs text-rose-600">{cloudError}</p>}
                                    <div className="mt-4 space-y-2">
                                        {cloudBackups.length===0 ? <p className="text-xs text-slate-400">برای مشاهده نسخه‌ها، «دریافت فهرست ابری» را بزنید.</p> : cloudBackups.map(b=><div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3"><div className="text-xs"><b>{faDateTime(new Date(b.created_at))}</b><div className="text-slate-400 mt-1">{(Number(b.size_bytes)/1024/1024).toFixed(2)} مگابایت · {b.app_build||'نسخه نامشخص'}</div></div><button onClick={()=>handleCloudRestore(b.id)} disabled={cloudBusy} className="rounded-full bg-indigo-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">بازیابی این نسخه</button></div>)}
                                    </div>
                                </div>

                                <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 mt-5">
                                    <div className="flex items-center gap-3"><div className="bg-teal-100 text-teal-600 p-3 rounded-2xl"><Wrench size={22}/></div><div><h2 className="text-xl font-black text-slate-800">تعمیر ارجاع‌های ادغام قدیمی</h2><p className="text-xs text-slate-400 mt-1">اگر قبل از این نسخه، بارهایی را ادغام کرده بودی که هنوز در امانی/خرید/پردازش گم می‌شدند، اینجا یک‌باره اصلاح می‌شود.</p></div></div>
                                    <button onClick={handleRepairMergedReferences} className="flex items-center gap-2 bg-teal-600 hover:bg-teal-700 text-white px-5 py-3 rounded-full text-sm font-black mt-4 transition"><Wrench size={18}/> بررسی و تعمیر ارجاع‌های قدیمی</button>
                                </div>
                                {duplicateItemGroups.length > 0 && (
                                    <div className="bg-white rounded-3xl border border-amber-200 shadow-sm p-6 mt-5">
                                        <div className="flex items-center gap-3"><div className="bg-amber-100 text-amber-600 p-3 rounded-2xl"><AlertTriangle size={22}/></div><div><h2 className="text-xl font-black text-slate-800">بارهای کاملاً تکراری ({duplicateItemGroups.length} گروه)</h2><p className="text-xs text-slate-400 mt-1">این بارها دقیقاً هم‌نام/هم‌برند/هم‌تگ هستند (مثلاً از ثبت دستی یا ورود اکسل تکراری) — پیشنهاد می‌شود با «ادغام کالا» یکی شوند تا در سرچ چند بار نمایش داده نشوند.</p></div></div>
                                        <div className="space-y-2 mt-4">
                                            {duplicateItemGroups.map((g) => (
                                                <div key={g[0].id} className="flex items-center justify-between gap-2 bg-amber-50 border border-amber-100 rounded-xl p-3 text-sm">
                                                    <div>
                                                        <span className="font-bold text-slate-700">{g[0].name}</span>
                                                        <ItemDistinguishBadges item={g[0]}/>
                                                        <span className="text-xs text-amber-700 mr-2 font-bold">{g.length} نسخهٔ تکراری</span>
                                                    </div>
                                                    <button onClick={() => setMergeItem(g[0])} className="text-xs bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg font-bold shrink-0">ادغام کن</button>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                        {view === 'notes' && <AYErrorBoundary><Notes notes={notes} onUpdateNotes={setNotes} /></AYErrorBoundary>}
                        {view === 'docs' && <AYErrorBoundary><AppDocsView /></AYErrorBoundary>}
                        {view === 'reminders' && <AYErrorBoundary><RemindersView invoices={invoices} onSettleInvoice={handleSettleInvoice} onEditInvoice={(inv)=>{setEditingInvoice(inv); setView('pos');}} inventoryItems={items} appSettings={appSettings} onSaveSettings={handleSaveSettings} /></AYErrorBoundary>}
                        {view === 'check-rass' && <AYErrorBoundary><CheckRassView invoices={invoices} appSettings={appSettings} onSaveSettings={handleSaveSettings} /></AYErrorBoundary>}
                        {view === 'inventory-master' && <AYErrorBoundary><InventoryMasterView items={items} reservedCounts={reservedCounts} purchases={purchases} warehouses={appSettings.warehouses} /></AYErrorBoundary>}
                        {view === 'today-exits' && <AYErrorBoundary><TodayExitsView invoices={invoices} /></AYErrorBoundary>}
                        {view === 'partial-shipments' && <AYErrorBoundary><PartialShipmentsView invoices={invoices} /></AYErrorBoundary>}
                        {view === 'item-flow' && <AYErrorBoundary><ItemFlowView items={items} transactions={transactions} onOpenHistory={setHistoryItem} /></AYErrorBoundary>}
                        {view === 'settings' && <AYErrorBoundary><SettingsView settings={appSettings} onSave={handleSaveSettings} /></AYErrorBoundary>}
                        {view === 'critical' && <AYErrorBoundary><CriticalItemsView items={items} reservedCounts={reservedCounts} lowStockThreshold={appSettings.lowStockThreshold ?? 100} criticalMutes={appSettings.criticalMutes || {}} criticalGroups={appSettings.criticalGroups || []} onSaveCriticalGroups={(groups)=>{ setAppSettings(prev=>{ const next={...prev, criticalGroups: groups}; saveSettings(next); return next; }); }} onToggleMute={(id,mode)=>{ setAppSettings(prev=>{ const m={...(prev.criticalMutes||{})}; if(mode==='unmute') delete m[id]; else if(mode==='snooze') m[id]=Date.now()+3600000; else m[id]=-1; const next={...prev,criticalMutes:m}; saveSettings(next); return next; }); }} onSelectItem={(item) => { setSearchTerm(`${item.name}${item.brand ? ' ' + item.brand : ''}`); navigateTo('dashboard'); }} /></AYErrorBoundary>}
                      </div>
                    </main>
                    {editingItem && <EditItemModal item={editingItem} invoices={invoices} processingOrders={processingOrders} purchases={purchases} warehouses={appSettings.warehouses} onClose={()=>setEditingItem(null)} onSave={handleSaveItem} />}
                    {historyItem && <HistoryModal item={historyItem} transactions={transactions} invoices={invoices} purchases={purchases} processingOrders={processingOrders} consignments={consignments} onViewDocument={(row)=>{ if(!row) return; if(row.kind==='invoice') setViewInvoice(row.data); else setViewDocument(row); }} onClose={()=>setHistoryItem(null)} />}
                    {mergeItem && <MergeInventoryModal baseItem={mergeItem} items={items} reservedCounts={reservedCounts} warehouses={appSettings.warehouses} onClose={()=>setMergeItem(null)} onConfirm={handleMergeInventory} />}
                    {lockedBackup && <BackupPasswordDialog title="این بکاپ رمز دارد" hint="رمزی را وارد کن که هنگام ساخت همین فایل فعال بود." fields={[{ key: 'password', label: 'رمز بکاپ' }]} submitLabel="بازکردن"
                        onSubmit={async v => closeLockedBackup(await openLockedBackup(lockedBackup.file, v.password || ''))} onClose={() => closeLockedBackup(null)}/>}
                    {excelPreview && <ExcelImportPreviewModal rows={excelPreview} onClose={()=>setExcelPreview(null)} onConfirm={handleConfirmExcelImport} />}
                    {countingItem && <InventoryCountModal item={countingItem} onClose={()=>setCountingItem(null)} onConfirm={handleAdjustInventory} />}
                    {viewDocument && <DocumentDetailsModal row={viewDocument} inventoryItems={items} onClose={()=>setViewDocument(null)} />}
                    {viewInvoice && <PrintInvoiceModal invoice={viewInvoice} settings={appSettings} onClose={()=>setViewInvoice(null)} inventoryItems={items} />}
                    {showSecurityCenter && <SecurityCenter appSettings={appSettings} setAppSettings={setAppSettings} onClose={()=>setShowSecurityCenter(false)} />}
                </div>
            );
        };
