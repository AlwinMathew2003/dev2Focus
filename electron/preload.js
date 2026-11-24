const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("breakOverlay", {
  onShow(callback) {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("overlay:show", listener);
    return () => ipcRenderer.removeListener("overlay:show", listener);
  },
  onHide(callback) {
    const listener = () => callback();
    ipcRenderer.on("overlay:hide", listener);
    return () => ipcRenderer.removeListener("overlay:hide", listener);
  },
});
