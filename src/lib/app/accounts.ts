import type { Role } from "./model";

/** نقش‌هایی که کاربر هنگام ثبت‌نام درخواست می‌کند (مدیر سیستم فقط اولین کاربر است). فعال‌سازی با مدیر سیستم. */
export const SIGNUP_ROLES: { role: Role; title: string }[] = [
  { role: "sales", title: "کارشناس فروش" },
  { role: "salesManager", title: "مدیر فروش" },
  { role: "accountant", title: "حسابدار" },
  { role: "finance", title: "مدیر مالی" },
  { role: "ceo", title: "مدیرعامل" },
  { role: "weighbridge", title: "مسئول باسکول و خروج" },
  { role: "archive", title: "مسئول بایگانی فروش" },
];

export type SignupInput = { name: string; username: string; password: string; role: Role };

export function validateSignup(i: SignupInput & { confirm: string }): string | null {
  if (i.name.trim().length < 3) return "نام و نام خانوادگی را کامل وارد کنید.";
  if (!/^[a-zA-Z0-9_.]{3,20}$/.test(i.username.trim())) return "نام کاربری باید ۳ تا ۲۰ حرف انگلیسی، عدد، نقطه یا _ باشد.";
  if (i.password.length < 8) return "رمز عبور باید حداقل ۸ کاراکتر باشد.";
  if (i.password !== i.confirm) return "تکرار رمز با رمز یکی نیست.";
  return null;
}
