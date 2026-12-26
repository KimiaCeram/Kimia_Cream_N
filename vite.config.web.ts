import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/**
 * بیلد مستقل (SPA) از همان کامپوننت KimiaApp.
 *   vite build -c vite.config.web.ts                  → وب / PWA (GitHub Pages)
 *   vite build -c vite.config.web.ts --mode electron  → دسکتاپ
 *   vite build -c vite.config.web.ts --mode android   → APK (Capacitor)
 */
const pkg = JSON.parse(readFileSync("./package.json", "utf8"));
const VERSION = process.env.APP_VERSION || pkg.version;

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? listFiles(p) : [p];
  });
}

/** service worker: همه فایل‌ها را کش می‌کند؛ با هر نسخه، sw.js تغییر می‌کند و مرورگر نسخه جدید را تشخیص می‌دهد. */
function pwaPlugin(): Plugin {
  let outDir = "dist-web";
  return {
    name: "kimia-pwa",
    apply: "build",
    configResolved(c) { outDir = c.build.outDir; },
    closeBundle() {
      const files = listFiles(outDir)
        .map((p) => relative(outDir, p).replace(/\\/g, "/"))
        .filter((f) => f !== "sw.js" && f !== "download.html" && !f.startsWith("__grok/"));
      const sw = `const CACHE = "kimia-${VERSION}";
const FILES = ${JSON.stringify(["./", ...files])};
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))));
self.addEventListener("message", (e) => { if (e.data === "SKIP_WAITING") self.skipWaiting(); });
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("kimia-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((cs) => cs[0] && cs[0].focus()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.endsWith("/download.html")) return;
  if (req.mode === "navigate") { e.respondWith(caches.match("index.html").then((r) => r || fetch(req))); return; }
  e.respondWith(caches.match(req).then((r) => r || fetch(req)));
});
`;
      writeFileSync(join(outDir, "sw.js"), sw);
    },
  };
}

export default defineConfig(({ mode }) => {
  const target = mode === "electron" || mode === "android" ? mode : "web";
  return {
    base: "./",
    build: { outDir: "dist-web", emptyOutDir: true, target: "es2022" },
    resolve: { alias: { "@": resolve(import.meta.dirname, "src") } },
    define: {
      __APP_VERSION__: JSON.stringify(VERSION),
      __APP_TARGET__: JSON.stringify(target),
      __GITHUB_REPO__: JSON.stringify(process.env.GITHUB_REPOSITORY || ""),
    },
    plugins: [react(), tailwindcss(), ...(target === "web" ? [pwaPlugin()] : [])],
  };
});
