import { useEffect, useState } from "react";

/**
 * اعلان «نسخه جدید» برای هر سه محیط:
 *  - web / PWA (اندروید، iOS، دسکتاپ): service worker نسخه جدید را می‌گیرد و با یک کلیک جایگزین می‌شود
 *  - electron (ویندوز/لینوکس/مک): electron-updater از GitHub Releases
 *  - android (APK): مقایسه با آخرین Release در GitHub و لینک دانلود APK
 */
type Notice =
  | { kind: "web"; apply: () => void }
  | { kind: "desktop"; version: string; percent?: number; ready: boolean; manualUrl?: string }
  | { kind: "apk"; version: string; url: string };

const norm = (v: string) => v.replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
function isNewer(a: string, b: string) {
  const x = norm(a), y = norm(b);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

export function UpdateNotifier() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    // ---- Desktop (Electron) ----
    if (__APP_TARGET__ === "electron" && window.kimiaDesktop) {
      window.kimiaDesktop.onUpdate((s) =>
        setNotice({ kind: "desktop", version: s.version, percent: s.percent, ready: s.state === "ready", manualUrl: s.state === "manual" ? s.url : undefined }),
      );
      return;
    }

    // ---- Android APK ----
    if (__APP_TARGET__ === "android") {
      let stop = false;
      const check = async () => {
        try {
          const r = await fetch(`https://api.github.com/repos/${__GITHUB_REPO__}/releases/latest`);
          if (!r.ok) return;
          const rel = await r.json();
          const apk = (rel.assets as { name: string; browser_download_url: string }[]).find((a) => a.name.endsWith(".apk"));
          if (!stop && apk && isNewer(rel.tag_name, __APP_VERSION__)) setNotice({ kind: "apk", version: rel.tag_name.replace(/^v/, ""), url: apk.browser_download_url });
        } catch { /* آفلاین */ }
      };
      check();
      const t = setInterval(check, 6 * 3600 * 1000);
      const onVis = () => document.visibilityState === "visible" && check();
      document.addEventListener("visibilitychange", onVis);
      return () => { stop = true; clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
    }

    // ---- Web / PWA (service worker) ----
    if (__APP_TARGET__ === "web" && import.meta.env.PROD && "serviceWorker" in navigator) {
      let reloading = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => { if (!reloading) { reloading = true; location.reload(); } });
      const offer = (w: ServiceWorker) => setNotice({ kind: "web", apply: () => w.postMessage("SKIP_WAITING") });
      navigator.serviceWorker.register("./sw.js").then((reg) => {
        if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const w = reg.installing;
          w?.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) offer(w); });
        });
        setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
        document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && reg.update().catch(() => {}));
      }).catch(() => {});
    }
  }, []);

  if (!notice || dismissed) return null;

  const open = (url: string) => {
    if (window.kimiaDesktop) return window.kimiaDesktop.openExternal(url);
    import("@capacitor/browser").then((m) => m.Browser.open({ url })).catch(() => window.open(url, "_blank"));
  };

  let text = "", action: { label: string; run: () => void } | null = null;
  if (notice.kind === "web") { text = "نسخه جدید سامانه آماده است."; action = { label: "به‌روزرسانی", run: notice.apply }; }
  else if (notice.kind === "apk") { text = `نسخه ${notice.version} منتشر شد. پس از دانلود، نصب کنید؛ نسخه قبلی جایگزین می‌شود.`; action = { label: "دانلود نسخه جدید", run: () => open(notice.url) }; }
  else if (notice.manualUrl) { const u = notice.manualUrl; text = `نسخه ${notice.version} منتشر شد.`; action = { label: "دانلود نسخه جدید", run: () => open(u) }; }
  else if (notice.ready) { text = `نسخه ${notice.version} دانلود شد.`; action = { label: "نصب و راه‌اندازی مجدد", run: () => window.kimiaDesktop?.installUpdate() }; }
  else { text = `در حال دانلود نسخه ${notice.version}${notice.percent ? ` (${Math.round(notice.percent)}٪)` : "…"}`; }

  return (
    <div role="status" dir="rtl" className="no-print fixed inset-x-3 bottom-3 z-[9999] mx-auto flex max-w-xl items-center gap-3 rounded-xl border border-line bg-night px-4 py-3 text-sm text-white shadow-2xl" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
      <span className="flex-1">{text}</span>
      {action && <button onClick={action.run} className="rounded-lg bg-clay px-3 py-1.5 font-semibold text-white">{action.label}</button>}
      <button aria-label="بستن" onClick={() => setDismissed(true)} className="px-1 text-white/70">✕</button>
    </div>
  );
}
