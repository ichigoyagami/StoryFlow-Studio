const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("storyflowDesktop", Object.freeze({
  isDesktop: true,
  getAppInfo: () => ipcRenderer.invoke("storyflow:app-info"),
  logEvent: (entry) => ipcRenderer.invoke("storyflow:log-event", entry),
  getDiagnostics: (snapshot) => ipcRenderer.invoke("storyflow:get-diagnostics", snapshot),
  saveDiagnostics: (snapshot) => ipcRenderer.invoke("storyflow:save-diagnostics", snapshot),
  copyText: (value) => ipcRenderer.invoke("storyflow:copy-text", value),
  openProject: () => ipcRenderer.invoke("storyflow:open-project"),
  saveProject: (content, suggestedName) => ipcRenderer.invoke("storyflow:save-project", { content, suggestedName }),
  showDataFolder: () => ipcRenderer.invoke("storyflow:show-data-folder"),
  showInstallFolder: () => ipcRenderer.invoke("storyflow:show-install-folder"),
  clearLocalDraft: () => ipcRenderer.invoke("storyflow:clear-local-draft"),
  onMenuAction: (callback) => {
    const listener = (_event, action) => callback(action);
    ipcRenderer.on("storyflow:menu", listener);
    return () => ipcRenderer.removeListener("storyflow:menu", listener);
  },
  onClearConfirmed: (callback) => {
    const listener = () => callback();
    ipcRenderer.on("storyflow:clear-local-draft-confirmed", listener);
    return () => ipcRenderer.removeListener("storyflow:clear-local-draft-confirmed", listener);
  },
}));

// This listener is independent of React. It proves whether pointer input is
// reaching the renderer even when the application interaction layer fails.
window.addEventListener("DOMContentLoaded", () => {
  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target.closest("button, input, textarea, select, article, [role='button']") : null;
    const label = target?.getAttribute("aria-label") || target?.textContent?.trim().replace(/\s+/g, " ").slice(0, 100) || target?.tagName || "page";
    document.documentElement.dataset.storyflowLastClick = `${new Date().toISOString()} · ${label}`;
  }, true);
});
