import type { AppState } from "@/lib/app/model";

type Notice = AppState["notices"][number];

/**
 * اعلان‌های تغییرکرده‌ای که باید به سرور بروند. سرور فقط «خوانده‌شدن» اعلانِ موجود را می‌پذیرد؛
 * اعلان ساخته‌شده در خود برنامه اگر ارسال شود خطا می‌دهد و کل همگام‌سازی را متوقف می‌کند.
 */
export function noticesToPush(notices: Notice[], known: Map<string, string>) {
  return notices.map((n) => [n, JSON.stringify(n)] as const).filter(([n, j]) => known.has(n.id) && known.get(n.id) !== j);
}
