const { contextBridge, ipcRenderer } = require("electron");

// Lets the web app hide browser-only messaging when it runs inside Electron.
contextBridge.exposeInMainWorld("desktopApp", { isElectron: true });

// Exposes a file-based storage API backed by the main process.
// Data is stored as JSON files in a dedicated folder on disk so the user can
// inspect timer settings, tasks, sessions, and timing chart details directly.
contextBridge.exposeInMainWorld("desktopStorage", {
  get(key) {
    return ipcRenderer.invoke("store:read", key);
  },
  set(key, value) {
    return ipcRenderer.invoke("store:write", { key, value });
  },
  delete(key) {
    return ipcRenderer.invoke("store:delete", key);
  },
  folderPath() {
    return ipcRenderer.invoke("store:folder-path");
  },
  openFolder() {
    return ipcRenderer.invoke("store:open-folder");
  },
});

contextBridge.exposeInMainWorld("breakOverlay", {
  isAvailable() {
    return ipcRenderer.invoke("overlay:available");
  },
  show(payload) {
    return ipcRenderer.invoke("overlay:show", payload);
  },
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
