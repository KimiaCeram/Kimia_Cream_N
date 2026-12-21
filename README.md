# سامانه هوشمند مدیریت کیمیا سرام

گردش دیجیتال حواله.

حواله در نرم‌افزار فروش کارخانه صادر می‌شود. اینجا تصویر یا PDF همان حواله بارگذاری می‌شود، مسئولان تأیید می‌کنند و پس از تأیید مدیرعامل همان پرونده به باسکول و بایگانی فروش می‌رود.

ورود با نام کاربری و رمز شخصی است. اولین کاربر ثبت‌نام‌شده مدیر سیستم می‌شود و بقیه را از صفحه «کارکنان» فعال می‌کند. چاپ اجباری نیست.

## انتشار خودکار (وب، اندروید، ویندوز، مک، لینوکس)

با هر push روی شاخه `main`، GitHub Actions خودکار یک نسخه جدید می‌سازد (`.github/workflows/release.yml`):

| پلتفرم | خروجی | به‌روزرسانی |
|---|---|---|
| وب / آیفون / آیپد / هر مرورگر | GitHub Pages (قابل نصب به‌صورت PWA) | اعلان «نسخه جدید» داخل برنامه، با یک کلیک جایگزین می‌شود |
| اندروید | `KimiaCeram-x.y.z.apk` | اعلان نسخه جدید → دانلود APK → نصب روی نسخه قبلی (جایگزین می‌شود) |
| ویندوز | `KimiaCeram-Setup-x.y.z.exe` | دانلود و نصب خودکار + دکمه «نصب و راه‌اندازی مجدد» |
| لینوکس | `KimiaCeram-x.y.z.AppImage` | مثل ویندوز |
| مک | `.dmg` (Intel و Apple Silicon) | اعلان + لینک دانلود (نصب خودکار نیاز به حساب Apple Developer دارد) |

صفحه دانلود: `https://<USER>.github.io/<REPO>/download.html`

### راه‌اندازی (یک‌بار)
1. ریپو را **Public** بسازید و همه فایل‌ها را آپلود کنید (شاخه `main`).
2. `Settings → Pages → Build and deployment → Source: GitHub Actions`
3. `Settings → Actions → General → Workflow permissions → Read and write permissions`
4. بعد از push، تب **Actions** را ببینید؛ حدود ۱۵ تا ۲۰ دقیقه بعد نسخه در **Releases** ظاهر می‌شود.

### نسخه‌دهی
شماره نسخه = `MAJOR.MINOR` از `package.json` + شماره اجرای workflow (مثلاً `1.0.7`). هر push یک نسخه جدید است. برای نسخه بزرگ‌تر فقط `version` در `package.json` را به `1.1.0` یا `2.0.0` تغییر دهید.

### امضای اندروید
برای اینکه APK جدید روی قدیمی نصب شود، کلید امضا باید همیشه یکی باشد. کلید داخل ریپو نیست؛ پیش از اولین انتشار در `Settings → Secrets and variables → Actions` این سه Secret را بسازید: `ANDROID_KEYSTORE_BASE64`، `ANDROID_KEYSTORE_PASSWORD`، `ANDROID_KEY_ALIAS`. بدون آن‌ها ساخت اندروید و Release ناموفق می‌شود. بعد از انتخاب کلید، دیگر آن را عوض نکنید.

### اجرای محلی
- ابتدا `npm install` (به Node.js 22 نیاز دارد)
- `npm run dev` — اجرای نسخه مستقل
- `npm run build:web` / `build:desktop` / `build:android`

> فایل‌های اصلی پروژه (TanStack Start و `src/routes`) دست‌نخورده‌اند؛ لایه انتشار فقط فایل اضافه کرده است (`index.html`، `src/main.tsx`، `src/web/`، `vite.config.web.ts`، `desktop/`، `.github/`).

---

## اتصال به Appwrite (حساب و پرونده مشترک بین همه دستگاه‌ها)

برنامه برای کار کردن به این اتصال نیاز دارد. با تنظیم آن، ثبت‌نام/ورود واقعی، پرونده‌های مشترک، اعلان لحظه‌ای و ذخیره فایل حواله در سرور فعال می‌شود.

راهنمای کامل و دقیق در فایل **`APPWRITE_SETUP.md`** آمده است. خلاصه:

1. در [cloud.appwrite.io](https://cloud.appwrite.io) یک پروژه بسازید.
2. Auth → Email/Password را روشن و Email verification را خاموش کنید.
3. Database با ID `kimia_main` و چهار Collection (`profiles`, `cases`, `notices`, `app_settings`) بسازید.
4. Storage → Bucket با ID `case-files` بسازید.
5. متغیرهای محیطی (یا GitHub Actions Variables):
   - `VITE_APPWRITE_ENDPOINT` = مثلاً `https://cloud.appwrite.io/v1`
   - `VITE_APPWRITE_PROJECT_ID` = Project ID
   - `VITE_APPWRITE_DATABASE_ID` = `kimia_main` (اختیاری)
6. یک build/push جدید بزنید.

**اولین کسی که ثبت‌نام کند مدیر سیستم می‌شود.** بقیه پس از ثبت‌نام «در انتظار تأیید» هستند و مدیر سیستم از صفحه «کارکنان» آن‌ها را فعال می‌کند.

کنترل نقش‌ها و گردش‌کار تأیید در لایه امن برنامه (`src/lib/cloud/sync.ts`) اعمال می‌شود.
