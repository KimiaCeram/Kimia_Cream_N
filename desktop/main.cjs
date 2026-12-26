const { app, BrowserWindow, ipcMain, shell, Menu } = require("electron");
const path = require("node:path");
const { autoUpdater } = require("electron-updater");
const pkg = require("./package.json");

let win;
const repoUrl = (pkg.repository && (pkg.repository.url || pkg.repository)) || "";
const releasesUrl = repoUrl ? repoUrl.replace(/\.git$/, "") + "/releases/latest" : "";
const send = (s) => win && !win.isDestroyed() && win.webContents.send("update:status", s);

// ویندوز برای نمایش اعلان سیستمی به شناسه‌ی برنامه نیاز دارد
app.setAppUserModelId("ir.kimiaceram.app");
if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 900, minHeight: 600,
    title: "سامانه هوشمند مدیریت کیمیا سرام",
    icon: path.join(__dirname, "icon.png"),
    autoHideMenuBar: true,
    backgroundColor: "#f6f3ee",
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, "web", "index.html"));
  // لینک‌های بیرونی در مرورگر سیستم باز شوند
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("file:")) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
}

ipcMain.on("app:version", (e) => { e.returnValue = app.getVersion(); });
ipcMain.on("update:install", () => autoUpdater.quitAndInstall());
ipcMain.on("open:external", (_e, url) => { if (/^https?:/.test(url)) shell.openExternal(url); });

function setupUpdater() {
  if (!app.isPackaged) return;
  // مک بدون امضای Apple نمی‌تواند خودکار نصب کند → فقط خبر می‌دهیم و لینک دانلود می‌دهیم
  const canAutoInstall = process.platform !== "darwin";
  autoUpdater.autoDownload = canAutoInstall;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("update-available", (i) =>
    send(canAutoInstall ? { state: "downloading", version: i.version, percent: 0 } : { state: "manual", version: i.version, url: releasesUrl }));
  autoUpdater.on("download-progress", (p) => send({ state: "downloading", version: autoUpdater.updateInfo?.version || "", percent: p.percent }));
  autoUpdater.on("update-downloaded", (i) => send({ state: "ready", version: i.version }));
  autoUpdater.on("error", (err) => console.error("updater:", err && err.message));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  win.webContents.once("did-finish-load", () => setTimeout(check, 3000));
  setInterval(check, 4 * 3600 * 1000);
}

app.whenReady().then(() => { createWindow(); setupUpdater(); });
app.on("window-all-closed", () => app.quit());
