import type { AppState } from "./model";

type Notice = AppState["notices"][number];
export type AlertPrefs = { popup: boolean; system: boolean };

const KEY = "kimia-alert-prefs";

/** اعلان‌هایی که از کار خود کاربر ساخته شده‌اند؛ برای خودش پاپ‌آپ نمی‌شوند. */
export const ownNotices = new Set<string>();

export function loadPrefs(): AlertPrefs {
  try {
    return { popup: true, system: false, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return { popup: true, system: false };
  }
}

export function savePrefs(p: AlertPrefs) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* حافظه در دسترس نیست */ }
}

export function badgeText(count: number) {
  return count > 99 ? "۹۹+" : count.toLocaleString("fa-IR");
}

/** اعلان‌های خوانده‌نشده‌ای که تازه رسیده‌اند. شناسه‌ها در seen ثبت می‌شوند. */
export function takeFresh(notices: Notice[], seen: Set<string>, own: Set<string> = ownNotices) {
  const fresh = notices.filter((n) => !n.read && !seen.has(n.id) && !own.has(n.id));
  notices.forEach((n) => seen.add(n.id));
  return fresh;
}

export const systemSupported = () => typeof window !== "undefined" && "Notification" in window;

/** اعلان سیستم‌عامل، وقتی پنجره‌ی برنامه جلوی چشم کاربر نیست. */
export async function showSystem(n: Notice) {
  if (!systemSupported() || Notification.permission !== "granted") return;
  if (!document.hidden && document.hasFocus()) return;
  const title = "کیمیا سرام";
  const options: NotificationOptions = { body: n.text, tag: n.id, dir: "rtl", lang: "fa", icon: "./icons/icon-192.png" };
  try {
    // کروم اندروید فقط از طریق service worker اجازه‌ی نمایش می‌دهد
    const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
    if (reg) return await reg.showNotification(title, options);
    new Notification(title, options).onclick = () => window.focus();
  } catch { /* این دستگاه پشتیبانی نمی‌کند */ }
}
