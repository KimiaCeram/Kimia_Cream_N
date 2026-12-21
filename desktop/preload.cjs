const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("kimiaDesktop", {
  version: ipcRenderer.sendSync("app:version"),
  onUpdate: (cb) => ipcRenderer.on("update:status", (_e, s) => cb(s)),
  installUpdate: () => ipcRenderer.send("update:install"),
  openExternal: (url) => ipcRenderer.send("open:external", url),
});
