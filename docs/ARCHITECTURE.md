# معماری «انبار یار»

برنامه یک فایل HTML واحد (`index.html`) است که بدون سرور کار می‌کند: React 18 + Tailwind (CDN) و SheetJS/Lucide/html2canvas.
داده‌ها فقط در مرورگر (localStorage + IndexedDB با قفل رمزنگاری‌شده). برای نگه‌داری، سورس به بخش‌های کوچک در `src/` شکسته شده
و `build.py` آن‌ها را به‌هم می‌چسباند و **JSX را با Babel در Node پیش‌کامپایل می‌کند** (`tools/compile-jsx.js`، خروجی `React.createElement`).
از build 10.8 دیگر Babel در مرورگر اجرا نمی‌شود. بارگذاری اول برای کتابخانه‌های CDN به اینترنت نیاز دارد؛ سازنده‌ی آفلاینِ داخل برنامه نسخه‌ی خودبسنده می‌سازد.

## جریان کار
```
npm install (یک‌بار)  →  ویرایش src/…  →  python3 build.py  →  index.html  →  git commit/push
```
`build.py` ابتدا بخش‌ها را می‌چسباند، سپس بلوک JSX را با `node tools/compile-jsx.js` کامپایل و جایگزین می‌کند.
CI (`.github/workflows/check.yml`) با setup-node + `npm ci` و سپس `python3 build.py --check` مطمئن می‌شود `index.html` با `src/` بایت‌به‌بایت هم‌خوان است.

## قاعده‌ی مهم scope
همه‌ی فایل‌های `src/app/*.jsx` به‌هم چسبانده و یک‌جا کامپایل می‌شوند و داخل **یک** تگ `<script>` معمولی در `index.html` می‌روند؛ scope مشترک دارند
(مثل یک فایل بزرگ). پس `import/export` نداریم و ترتیب در `MODULES` (در `build.py`) مهم است: هر `const` باید قبل از اولین اجرای استفاده‌اش تعریف شود
(برای کامپوننت‌ها معمولاً مشکلی نیست چون در زمان render صدا زده می‌شوند). فایل جدید = یک خط در `MODULES`.

## نقشه‌ی بخش‌ها
| فایل | حجم | محتوا |
|---|---|---|
| `src/00-html-head.html` | 4 KB | سربرگ HTML: CDNها (React، Tailwind، SheetJS، Lucide، html2canvas) و تنظیمات Tailwind (پالت رنگ ink-navy/brass). Babel حذف شده (پیش‌کامپایل در build). |
| `src/assets/vazirmatn-font.js` | 144 KB | فونت Vazirmatn (base64) — ویرایش نکن |
| `src/01-html-styles.html` | 10 KB | CSS سراسری، <body>، راه‌اندازی آیکن‌ها و نشانگر شروع بلوک JSX (که build آن را با کد کامپایل‌شده جایگزین می‌کند). |
| `src/app/01-core-utils.jsx` | 28 KB | ابزارهای پایه: ارقام فارسی، فرمت عدد، badge اقلام، چاپ در پنجره‌ی جدید، عدد به حروف، کمک‌های انبار/خرید در راه. |
| `src/app/02-toast-confirm.jsx` | 5 KB | سیستم Toast و مودال تأیید سفارشی (جایگزین window.confirm، با شمارش معکوس). |
| `src/app/03-print-modals.jsx` | 56 KB | چاپ/خروجی فاکتور (PrintInvoiceModal) و چاپ عمومی خرید/پردازش (PrintOrderModal). |
| `src/app/04-excel-services.jsx` | 11 KB | سرویس‌های اکسل: خروجی موجودی/فاکتورها و خواندن فایل اکسل. |
| `src/app/05-storage-security.jsx` | 16 KB | ذخیره‌سازی (localStorage + IndexedDB رمزنگاری‌شده)، قفل امنیتی، تنظیمات، loadData/saveData. |
| `src/app/06-calculations.jsx` | 12 KB | قوانین محاسبه: هزینه‌ی بارگیری، وزن مؤثر ردیف، کیسه‌ی مادر و قالب‌های توضیحات. |
| `src/app/07-header.jsx` | 5 KB | کامپوننت TopNav (نوار بالا: لوگو، ناوبری، اعلان‌ها، امنیت، وضعیت اتصال ابری و عکس پروفایل Google). |
| `src/app/08-mahak-import.jsx` | 83 KB | ورود/همگام‌سازی از محک: نرمال‌سازی نام، smartSearchMatch، MahakImportView، parseMahakExcelFile. |
| `src/app/09-mother-bag-row.jsx` | 17 KB | ردیف تنظیمات کیسه‌ی مادر (MotherBagRow). |
| `src/app/10-app-docs.jsx` | 29 KB | مستندات داخلی برنامه (APP_DOCS_MD) و AppDocsView. با هر تغییر، نسخه/تاریخ این مستندات را به‌روز کن. |
| `src/app/11-mother-bag-stock.jsx` | 10 KB | موجودی کیسه‌ی مادر/کیسه‌ی خالی (EmptyBagPanel، MotherBagStockView). |
| `src/app/12-navigation-critical-stats.jsx` | 24 KB | ناوبری (VIEW_GROUPS، GroupTabs)، اقلام بحرانی، آمار موجودی. |
| `src/app/13-pending-outputs.jsx` | 34 KB | خروجی‌های در انتظار: جزئیات سند، گزارش خروجی‌های در انتظار، PendingOrders. |
| `src/app/14-inventory.jsx` | 94 KB | موجودی کالا: کارت/گروه اقلام، ادغام، افزودن/ویرایش، تاریخچه، شمارش موجودی، پیش‌نمایش اکسل. |
| `src/app/15-invoice-modals.jsx` | 61 KB | مودال جزئیات فاکتور (InvoiceDetailsModal) و تأیید ارسال (ConfirmShipmentModal). |
| `src/app/16-pos.jsx` | 110 KB | صدور فاکتور فروش (POS): سبد، هشدار افت قیمت، هزینه‌ی بارگیری، سررسید، ثبت نهایی. |
| `src/app/17-invoice-history.jsx` | 42 KB | تاریخچه و گزارش فاکتورها (InvoiceHistory). |
| `src/app/18-notes-jalali.jsx` | 30 KB | ابزار تاریخ جلالی/سررسید (toJalaliInput، getDueUrgency …) و یادداشت‌ها (Notes). |
| `src/app/19-purchase-modals-check-rass.jsx` | 52 KB | مودال‌های خرید (NewPurchaseItemModal، EditPurchaseModal) و راس‌گیری چک (CheckRassView). |
| `src/app/20-reports.jsx` | 38 KB | گزارش‌ها: موجودی مادر، ارسال‌های جزئی، خروجی امروز، گردش کالا، سررسیدها و پیگیری (RemindersView). |
| `src/app/21-offline-build-settings.jsx` | 35 KB | ساخت نسخه‌ی آفلاین از داخل برنامه و صفحه‌ی تنظیمات (SettingsView). |
| `src/app/22-purchase-view.jsx` | 23 KB | خرید کالا و کالای در راه (PurchaseView). |
| `src/app/23-processing.jsx` | 50 KB | آنالیز/پردازش برون‌سپاری (آسیاب): مودال‌ها، گزارش کلی، ProcessingView. |
| `src/app/24-consignment.jsx` | 59 KB | امانی (قرض بار): ابزار طرف‌حساب، ادغام، گزارش کلی، ConsignmentView، بازگشت/ویرایش امانی. |
| `src/app/25-security-ui.jsx` | 12 KB | صفحه‌ی قفل، مرکز امنیت، SecurityGate و AYErrorBoundary. |
| `src/app/26-embedded-tools-head.jsx` | 0 KB | سرآیند افزونه‌های داخلی (استعلام و مدیریت خرید کاربران در iframe). |
| `src/assets/estelam-app.js` | 719 KB | برنامه‌ی «استعلام» (base64) — ویرایش نکن |
| `src/app/27-embedded-tools.jsx` | 2 KB | رمزگشایی و نمایش افزونه‌های داخلی (EmbeddedToolView). |
| `src/app/28-app-root.jsx` | 112 KB | کامپوننت ریشه‌ی App: state سراسری، handlerهای ثبت/ویرایش/حذف و مسیریابی بین view‌ها. |
| `src/app/30-cloud-backup.js` | 21 KB | اتصال اختیاری Supabase: ورود Google پنجره‌ای، انتقال امن نشست از popup/file://، حساب، پشتیبان و همگام‌سازی ابری. |
| `src/app/32-backup-lock.jsx` | 8 KB | رمز اختیاری فایل بکاپ: قفل/بازکردن، پنجره‌ی رمز و کارت تنظیم. |
| `src/app/29-boot.jsx` | 0 KB | راه‌اندازی: لاگ خطاها و render ریشه. |
| `src/99-html-tail.html` | 0 KB | بستن تگ‌های script/body/html. (خطوط 10684–10686 نسخه‌ی اولیه) |

## کجا دنبال چه چیزی بگردم؟
- باگ محاسبه‌ی هزینه‌ی بارگیری / وزن → `06-calculations.jsx`
- ذخیره/بازیابی/قفل داده → `05-storage-security.jsx`
- صدور فاکتور (سبد، افت قیمت، سررسید) → `16-pos.jsx`
- موجودی، ادغام، تاریخچه‌ی کالا → `14-inventory.jsx`
- ارسال/خروجی‌های در انتظار → `13-pending-outputs.jsx`، `15-invoice-modals.jsx`
- امانی / آنالیز-پردازش / خرید در راه → `24-`، `23-`، `22-`
- منطق ثبت/حذف/ویرایش سراسری (reconcile موجودی) → `28-app-root.jsx`
- جستجوی اقلام (نرمال‌سازی ی/ک و نیم‌فاصله) → `smartSearchMatch` در `08-mahak-import.jsx`
- مستندات کامل داخلیِ برنامه (قوانین مالی/انبار) → `10-app-docs.jsx` (متن `APP_DOCS_MD`)

- `cloudflare/anbaryar-backup/` و `supabase/functions/anbaryar-offsite-export/`: نسخه‌ی دوم شبانه در Cloudflare (جدا از index.html).
