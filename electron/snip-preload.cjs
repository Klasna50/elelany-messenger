const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("snipAPI", {
  getImage: () => ipcRenderer.invoke("snip:get-image"),
  getWords: () => ipcRenderer.invoke("snip:get-words"),
  done: (rect) => ipcRenderer.send("snip:done", rect),
  cancel: () => ipcRenderer.send("snip:cancel"),
});
