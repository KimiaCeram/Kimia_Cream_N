# راه‌اندازی Appwrite — کیمیا سرام

این نسخه به Appwrite **TablesDB** متصل می‌شود (نه API قدیمی Collections/Documents).

## مشخصات پروژه متصل‌شده
- Endpoint: `https://fra.cloud.appwrite.io/v1`
- Project ID: `6b283ad1000dc0b1b1e2`
- Database ID: `6b283d7b00357f7f70d8` (Production TablesDB)
- Table `profiles`: `profiles`
- Table `cases`: `6b295a5a001cb806678b`
- Table `notices`: `6b295ae60020c4f95053`
- Table `app_settings`: `6b295b5700261339ba19`
- Storage Bucket: `case-files`

## متغیرهای GitHub Actions
در Settings → Secrets and variables → Actions → Variables این متغیرها را تعریف کنید. Workflow مقادیر پیش‌فرض همین پروژه را نیز دارد، بنابراین نبودن Variables مانع اتصال این پروژه نمی‌شود:
- `APPWRITE_ENDPOINT` = `https://fra.cloud.appwrite.io/v1`
- `APPWRITE_PROJECT_ID` = `6b283ad1000dc0b1b1e2`
- `APPWRITE_DATABASE_ID` = `6b283d7b00357f7f70d8`

## ساختار ستون‌های لازم
### profiles
`username` (String, required, unique index), `name` (Text/String, required), `role` (Text/String, required), `title` (Text/String, required), `unit` (Text/String, required), `personnel` (Text/String, required), `active` (Boolean, required), `created_at` (Text/String).

### cases
`data` (String, required; برنامه JSON.stringify می‌کند)، `updated_by` (String)، `updated_at` (String).

### notices
`data` (String, required; برنامه JSON.stringify می‌کند)، `updated_by` (String).

### app_settings
`data` (String, required; برنامه JSON.stringify می‌کند)، `updated_by` (String)، `updated_at` (String).

## Platform
در Appwrite → Settings → Platforms یک Web platform با hostname برابر `kimiaceram.github.io` اضافه کنید (فقط در صورتی که GitHub Pages با این مالکیت/آدرس واقعاً فعال باشد).

## هشدار امنیتی مهم
در اسکرین‌شات ارسالی، جدول `profiles` برای `All users` مجوز Create/Read/Update داشت و Row Security خاموش بود. این تنظیم به کاربران احراز هویت‌شده اجازه تغییر اطلاعات پروفایل را می‌دهد و برای محیط عملیاتی امن نیست. همچنین عملیات گردش‌کار فعلی در کد کلاینت اجرا می‌شود و به‌تنهایی مرز امنیتی قابل اتکا نیست. پیش از استفاده واقعی، منطق تغییر نقش/فعال‌سازی و تأیید حواله باید به Appwrite Functions با API Key سمت سرور منتقل و مجوزهای جدول‌ها محدود شود. API Key را هرگز در برنامه وب یا GitHub Variables عمومی قرار ندهید.

## نکته داده‌ها
فیلد `data` در سه جدول از نوع String است؛ برنامه داده‌های پرونده، اعلان و سیاست را با JSON.stringify ذخیره و هنگام خواندن JSON.parse می‌کند. برای فایل‌ها از Storage bucket با شناسه `case-files` استفاده می‌شود.
