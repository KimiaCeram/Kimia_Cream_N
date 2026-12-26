import { randomInt } from "node:crypto";

/** برچسب کاربر (فقط سرور می‌تواند آن را عوض کند): باید رمز موقت را تغییر دهد. */
export const MUST_CHANGE = "mustchange";

// بدون نویسه‌های شبیه به هم (0/O و 1/l/I) تا پشت تلفن درست خوانده شود
const CHARS = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const tempPassword = () => Array.from({ length: 12 }, () => CHARS[randomInt(CHARS.length)]).join("");
