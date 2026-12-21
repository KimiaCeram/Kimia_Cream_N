# راهنمای راه‌اندازی Appwrite برای سامانه کیمیا سرام

این سند تمام مراحل لازم برای اتصال پروژه به Appwrite را توضیح می‌دهد.

## ۱. ایجاد پروژه Appwrite

1. به [cloud.appwrite.io](https://cloud.appwrite.io) بروید و ثبت‌نام/ورود کنید.
2. **Create project** → نام: `Kimia Ceram` (یا دلخواه).
3. در **Settings → General** مقدار **Project ID** را کپی کنید.
4. Endpoint معمولاً به شکل زیر است (منطقه را از Console ببینید):
   - `https://cloud.appwrite.io/v1`  
   - یا `https://<REGION>.cloud.appwrite.io/v1`

## ۲. فعال‌سازی Authentication

1. **Auth → Settings**
2. **Email/Password** را روشن کنید.
3. گزینه **Email verification** را **خاموش** کنید (مثل Confirm email در Supabase).
4. در صورت تمایل، محدودیت‌های رمز عبور را مطابق نیاز تنظیم کنید.

## ۳. ایجاد Database و Collections

### Database
- **Databases → Create database**
- Database ID: `kimia_main` (یا مقدار دلخواه؛ در این صورت `VITE_APPWRITE_DATABASE_ID` را تنظیم کنید)
- نام: Kimia Main

### Collection: `profiles`
| Attribute     | Type    | Size | Required | Default | Array |
|---------------|---------|------|----------|---------|-------|
| username      | String  | 64   | Yes      |         | No    |
| name          | String  | 128  | Yes      |         | No    |
| role          | String  | 32   | Yes      | sales   | No    |
| title         | String  | 64   | Yes      |         | No    |
| unit          | String  | 64   | Yes      |         | No    |
| personnel     | String  | 32   | Yes      |         | No    |
| active        | Boolean | -    | Yes      | false   | No    |
| created_at    | String  | 40   | No       |         | No    |

**Indexes پیشنهادی:**
- `username` → unique, key: username

**Permissions (Collection level):**
- Read: `Users` (any authenticated user)
- Create: `Users`
- Update: `Users`
- Delete: (خالی یا فقط Admin در صورت نیاز)

> نکته: کنترل دقیق‌تر `active` و نقش‌ها در لایه اپلیکیشن و توابع امن انجام می‌شود.

### Collection: `cases`
| Attribute   | Type | Required | Default |
|-------------|------|----------|---------|
| data        | String (size 1000000 یا حداکثر) یا JSON اگر پشتیبانی شود | Yes | |
| updated_by  | String 36 | No | |
| updated_at  | String 40 | No | |

اگر نوع JSON در Console موجود است از آن استفاده کنید؛ در غیر این صورت String با اندازه بزرگ و مقدار JSON.stringify شده.

**Permissions:** Read / Create / Update برای `Users`

### Collection: `notices`
همان ساختار `cases` (فیلد `data` + `updated_by`).

### Collection: `app_settings`
| Attribute   | Type | Required |
|-------------|------|----------|
| data        | String/JSON | Yes |
| updated_by  | String 36 | No |
| updated_at  | String 40 | No |

Document ID ثابت برای سیاست: `policy`

**Permissions:** Read / Create / Update برای `Users`

## ۴. Storage

1. **Storage → Create bucket**
2. Bucket ID: `case-files`
3. نام: Case Files
4. **File Security** را روشن کنید (Permission در سطح فایل).
5. Permissions:
   - Create: `Users`
   - Read: `Users`
   - Update / Delete: `Users` (یا محدودتر)

## ۵. متغیرهای محیطی

در ریشه پروژه یا در GitHub Actions Variables / فایل `.env`:

```env
VITE_APPWRITE_ENDPOINT=https://cloud.appwrite.io/v1
VITE_APPWRITE_PROJECT_ID=your_project_id_here
VITE_APPWRITE_DATABASE_ID=kimia_main
```

برای انتشار خودکار (GitHub Actions)، همین متغیرها را به عنوان **Repository variables** تعریف کنید.

## ۶. پلتفرم‌ها (Platforms)

در **Settings → Platforms**:
- Web: دامنه GitHub Pages یا دامنه خودتان (`*` برای توسعه مجاز است)
- در صورت نیاز Android / iOS package name

## ۷. اولین کاربر

پس از استقرار و تنظیم متغیرها:
1. اولین کسی که ثبت‌نام کند **به‌صورت خودکار مدیر سیستم** می‌شود و `active = true` می‌گیرد.
2. بقیه کاربران پس از ثبت‌نام در وضعیت «در انتظار تأیید» هستند و مدیر از صفحه «کارکنان» آن‌ها را فعال می‌کند.

## ۸. امنیت و نکات

- کلید API سرور (API Key با دسترسی کامل) را **هرگز** در کلاینت قرار ندهید.
- منطق تأیید/رد/برگشت/توقف در لایه `sync.ts` با بررسی نقش و وضعیت پرونده انجام می‌شود.
- برای سخت‌گیری بیشتر در آینده می‌توانید همین منطق را به **Appwrite Functions** منتقل کنید (کد آماده در پوشه `appwrite/functions` قابل افزودن است).
- فایل‌های حواله در باکت خصوصی ذخیره می‌شوند و فقط کاربران احراز هویت‌شده به آن‌ها دسترسی دارند.

## ۹. تست سریع

```bash
npm install
# تنظیم .env
npm run dev:web
```

- ثبت‌نام اولین کاربر → باید مدیر شود
- ثبت‌نام کاربر دوم → باید پیام «در انتظار تأیید» ببینید
- ورود مدیر → فعال‌سازی کاربر دوم از صفحه کارکنان
- ایجاد حواله، بارگذاری فایل، تأیید چندمرحله‌ای

## ۱۰. مهاجرت از Supabase

چون در این نسخه داده واقعی منتقل نشده، نیازی به اسکریپت انتقال نیست.  
اگر بعداً داده دارید، از Export JSON جداول Supabase و Import به Documents Appwrite استفاده کنید (شناسه‌ها را حفظ کنید).
