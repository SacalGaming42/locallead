const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("setup", {
  options: () => ipcRenderer.invoke("setup:options"),
  save: (country, city) => ipcRenderer.invoke("setup:save", country, city),
});
