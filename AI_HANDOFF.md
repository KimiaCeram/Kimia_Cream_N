# ادامه کار

سامانه گردش دیجیتال حواله کیمیا سرام.

فایل‌های اصلی: `src/lib/app/model.ts`، `src/components/kimia-app.tsx`، `src/lib/cloud/*`، `src/lib/weighbridge/*`، `src/lib/export-xlsx.ts`، `APPWRITE_SETUP.md و src/lib/cloud/*`.

**امنیت:** RPCهای case_* + trigger قفل گردش کار + insert_notice

**باسکول:** `src/lib/weighbridge/use-weighbridge.ts` — Web Serial و شبیه‌ساز. پارسر در `parser.ts`.

طبق APPWRITE_SETUP.md پروژه Appwrite را راه‌اندازی کنید. `npm install` برای پکیج xlsx.

`src/routes/__root.tsx` و `startup.sh` را بی‌دلیل عوض نکن.
