// The page's link to the Windows app: the same bridge the Fire Stick app gives (KaraTVNative).
"use strict";
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("KaraTVNative", {
  isApp: () => true,
  /** Windows app (a PC: the page keeps its own volume and full-screen buttons) */
  desktop: () => true,
  version: () => ipcRenderer.sendSync("karatv:version"),
  play: (json) => ipcRenderer.send("karatv:play", String(json)),
  request: (id, json) => ipcRenderer.send("karatv:request", String(id), String(json)),
  guide: (id, url) => ipcRenderer.send("karatv:guide", String(id), String(url)),
  update: () => ipcRenderer.send("karatv:update"),
  exit: () => ipcRenderer.send("karatv:exit"),
});
