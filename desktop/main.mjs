import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, shell } from "electron";
import { appendFile, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleProviderRequest } from "./provider-bridge.mjs";

const APP_NAME = "StoryFlow Studio";
const AUTHOR = "Rifat.Echo";
const RENDERER_MODE = "desktop-spa-v5-themes-pan-zoom";
const dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(dirname, "..");
const recentEvents = [];

app.setName(APP_NAME);
app.setAppUserModelId("com.rifatecho.storyflowstudio");
app.setPath("userData", path.join(app.getPath("appData"), AUTHOR, APP_NAME));

let mainWindow = null;
let localServer = null;
let localOrigin = null;

function appPaths() {
  const runtimeRoot = app.isPackaged ? process.resourcesPath : projectRoot;
  return {
    web: app.isPackaged ? path.join(runtimeRoot, "desktop-web") : path.join(projectRoot, "dist-desktop"),
    preload: path.join(dirname, "preload.cjs"),
    icon: app.isPackaged ? path.join(process.resourcesPath, "build", "icon.ico") : path.join(projectRoot, "build", "icon.ico"),
  };
}

function logPath() {
  return path.join(app.getPath("userData"), "logs", "storyflow.log");
}

function safeDetail(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return String(text || "")
    .replace(/(authorization|api[_ -]?key|bearer)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]")
    .slice(0, 8000);
}

async function recordEvent(level, source, message, detail = "") {
  const entry = { at: new Date().toISOString(), level, source, message: safeDetail(message), detail: safeDetail(detail) };
  recentEvents.push(entry);
  if (recentEvents.length > 300) recentEvents.splice(0, recentEvents.length - 300);
  try {
    await mkdir(path.dirname(logPath()), { recursive: true });
    await appendFile(logPath(), `${JSON.stringify(entry)}\n`, "utf8");
  } catch {
    // Diagnostics must never prevent the application from running.
  }
}

function windowStatePath() {
  return path.join(app.getPath("userData"), "window-state.json");
}

function readWindowState() {
  try {
    const parsed = JSON.parse(readFileSync(windowStatePath(), "utf8"));
    if (Number.isFinite(parsed.width) && Number.isFinite(parsed.height)) return parsed;
  } catch {
    // First launch or an invalid state file uses the safe defaults below.
  }
  return { width: 1560, height: 960 };
}

function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    writeFileSync(windowStatePath(), JSON.stringify(mainWindow.getBounds()));
  } catch {
    // Window geometry is a convenience and must never block shutdown.
  }
}

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".map": "application/json; charset=utf-8",
};

function sendJson(response, status, value) {
  const body = JSON.stringify(value);
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(body), "Cache-Control": "no-store" });
  response.end(body);
}

async function readRequestJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 8 * 1024 * 1024) throw new Error("The provider request exceeds the 8 MB safety limit.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

async function serveStatic(request, response, webRoot) {
  const requestUrl = new URL(request.url || "/", "http://127.0.0.1");
  if (requestUrl.pathname === "/health") {
    sendJson(response, 200, { ok: true, rendererMode: RENDERER_MODE, version: app.getVersion() });
    return;
  }
  if (requestUrl.pathname === "/api/providers" && request.method === "POST") {
    try {
      const result = await handleProviderRequest(await readRequestJson(request));
      sendJson(response, result.ok ? 200 : 400, result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Provider request failed.";
      await recordEvent("error", "provider-bridge", message);
      sendJson(response, 400, { ok: false, error: message });
    }
    return;
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    sendJson(response, 405, { ok: false, error: "Method not allowed." });
    return;
  }

  let decoded = "/";
  try { decoded = decodeURIComponent(requestUrl.pathname); } catch { /* invalid URL falls back to the app shell */ }
  const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  let filePath = path.resolve(webRoot, relative);
  if (!filePath.startsWith(`${path.resolve(webRoot)}${path.sep}`)) {
    response.writeHead(403).end("Forbidden");
    return;
  }
  try {
    if (!(await stat(filePath)).isFile()) throw new Error("Not a file");
  } catch {
    filePath = path.join(webRoot, "index.html");
  }
  try {
    const body = await readFile(filePath);
    const extension = path.extname(filePath).toLowerCase();
    response.writeHead(200, {
      "Content-Type": CONTENT_TYPES[extension] || "application/octet-stream",
      "Content-Length": body.length,
      "Cache-Control": extension === ".html" ? "no-store" : "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    });
    if (request.method === "HEAD") response.end(); else response.end(body);
  } catch (error) {
    await recordEvent("error", "static-server", "Could not serve desktop asset", `${filePath}: ${error instanceof Error ? error.message : String(error)}`);
    response.writeHead(500).end("StoryFlow asset unavailable");
  }
}

async function startLocalServer() {
  if (!app.isPackaged && process.env.STORYFLOW_DEV_URL) {
    localOrigin = process.env.STORYFLOW_DEV_URL.replace(/\/$/, "");
    await recordEvent("info", "main", "Using development renderer", localOrigin);
    return;
  }
  const webRoot = appPaths().web;
  if (!existsSync(path.join(webRoot, "index.html"))) {
    throw new Error("The StoryFlow desktop interface is missing. Reinstall StoryFlow Studio.");
  }
  localServer = createServer((request, response) => {
    void serveStatic(request, response, webRoot).catch(async (error) => {
      await recordEvent("error", "static-server", "Unhandled local server error", error instanceof Error ? error.stack || error.message : String(error));
      if (!response.headersSent) response.writeHead(500);
      response.end("StoryFlow local service error");
    });
  });
  await new Promise((resolve, reject) => {
    localServer.once("error", reject);
    localServer.listen(0, "127.0.0.1", resolve);
  });
  const address = localServer.address();
  if (!address || typeof address === "string") throw new Error("StoryFlow could not allocate its private local port.");
  localOrigin = `http://127.0.0.1:${address.port}`;
  await recordEvent("info", "main", "Private desktop service started", `renderer=${RENDERER_MODE}`);
}

async function rendererSnapshot() {
  if (!mainWindow || mainWindow.isDestroyed()) return { available: false, reason: "window-unavailable" };
  try {
    return await mainWindow.webContents.executeJavaScript(`(() => {
      try {
        if (typeof window.__storyflowDiagnosticsSnapshot === "function") return window.__storyflowDiagnosticsSnapshot();
        const centre = document.elementFromPoint(Math.floor(innerWidth / 2), Math.floor(innerHeight / 2));
        return {
          available: true,
          hydrated: document.documentElement.dataset.storyflowHydrated === "true",
          bootstrap: document.documentElement.dataset.storyflowBootstrap || null,
          readyState: document.readyState,
          location: location.origin,
          buttons: document.querySelectorAll("button").length,
          inputs: document.querySelectorAll("input, textarea, select").length,
          scripts: [...document.scripts].map((script) => script.src || "inline").slice(0, 20),
          centreElement: centre ? centre.tagName + "." + centre.className : null,
          lastClick: document.documentElement.dataset.storyflowLastClick || null
        };
      } catch (error) {
        return { available: false, reason: String(error) };
      }
    })()`, true);
  } catch (error) {
    return { available: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

async function collectDiagnostics(renderer = null) {
  let logTail = [];
  try {
    logTail = (await readFile(logPath(), "utf8")).trim().split(/\r?\n/).slice(-300);
  } catch {
    // A new installation may not have a log file yet.
  }
  let assets = [];
  try { assets = (await readdir(path.join(appPaths().web, "assets"))).slice(0, 100); } catch { /* captured in checks below */ }
  return {
    reportFormat: "storyflow-diagnostic-v1",
    createdAt: new Date().toISOString(),
    application: {
      name: APP_NAME,
      version: app.getVersion(),
      author: AUTHOR,
      packaged: app.isPackaged,
      rendererMode: RENDERER_MODE,
      executable: app.getPath("exe"),
      dataFolder: app.getPath("userData"),
    },
    system: {
      platform: process.platform,
      architecture: process.arch,
      osRelease: os.release(),
      osVersion: os.version(),
      memoryMb: Math.round(os.totalmem() / 1024 / 1024),
      runtimeVersions: process.versions,
    },
    checks: {
      desktopIndexPresent: existsSync(path.join(appPaths().web, "index.html")),
      preloadPresent: existsSync(appPaths().preload),
      assetCount: assets.length,
      assetNames: assets,
      localServiceRunning: Boolean(localServer?.listening || process.env.STORYFLOW_DEV_URL),
      windowResponsive: Boolean(mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isCrashed()),
    },
    renderer: renderer || await rendererSnapshot(),
    recentEvents: recentEvents.slice(-150),
    logTail,
  };
}

function diagnosticFilename() {
  return `StoryFlow-Diagnostic-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
}

async function saveDiagnosticReport(snapshot = null) {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: "Save StoryFlow diagnostic report",
    defaultPath: path.join(app.getPath("documents"), diagnosticFilename()),
    filters: [{ name: "StoryFlow diagnostic report", extensions: ["json"] }],
  });
  if (result.canceled || !result.filePath) return null;
  const report = await collectDiagnostics(snapshot);
  await writeFile(result.filePath, JSON.stringify(report, null, 2), "utf8");
  await recordEvent("info", "diagnostics", "Diagnostic report saved", path.basename(result.filePath));
  return { filePath: result.filePath };
}

async function runNativeInteractionCheck() {
  const snapshot = await rendererSnapshot();
  await recordEvent("info", "diagnostics", "Native interaction self-test", snapshot);
  const healthy = snapshot?.hydrated === true && Number(snapshot?.buttons || 0) > 0;
  const result = await dialog.showMessageBox(mainWindow, {
    type: healthy ? "info" : "warning",
    buttons: ["Close", "Save report"],
    defaultId: 0,
    cancelId: 0,
    title: "StoryFlow interaction self-test",
    message: healthy ? "The interactive renderer is attached." : "The interactive renderer is not attached correctly.",
    detail: `Version: ${app.getVersion()}\nRenderer: ${RENDERER_MODE}\nHydrated: ${snapshot?.hydrated ? "yes" : "no"}\nButtons detected: ${snapshot?.buttons ?? "unknown"}\nLast recorded click: ${snapshot?.lastClick || "none"}`,
  });
  if (result.response === 1) await saveDiagnosticReport(snapshot);
}

function createApplicationMenu() {
  const template = [
    {
      label: "File",
      submenu: [
        { label: "New story", accelerator: "CmdOrCtrl+N", click: () => mainWindow?.webContents.send("storyflow:menu", "new") },
        { label: "Open project…", accelerator: "CmdOrCtrl+O", click: () => mainWindow?.webContents.send("storyflow:menu", "open") },
        { label: "Save project as…", accelerator: "CmdOrCtrl+Shift+S", click: () => mainWindow?.webContents.send("storyflow:menu", "save") },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    { label: "Edit", submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] },
    { label: "View", submenu: [
      { label: "Standard theme", click: () => mainWindow?.webContents.send("storyflow:menu", "theme-standard") },
      { label: "Dark theme", click: () => mainWindow?.webContents.send("storyflow:menu", "theme-dark") },
      { type: "separator" },
      { role: "reload" }, { role: "forceReload" }, { role: "togglefullscreen" },
    ] },
    {
      label: "Help",
      submenu: [
        { label: "Diagnostics centre", accelerator: "F12", click: () => mainWindow?.webContents.send("storyflow:menu", "diagnostics") },
        { label: "Run interaction self-test", click: () => { void runNativeInteractionCheck(); } },
        { label: "Save diagnostic report…", click: () => { void saveDiagnosticReport(); } },
        { type: "separator" },
        { label: "Open installation folder", click: () => shell.openPath(path.dirname(app.getPath("exe"))) },
        { label: "Open project data folder", click: () => shell.openPath(app.getPath("userData")) },
        { label: "About StoryFlow Studio", click: () => dialog.showMessageBox(mainWindow, { type: "info", title: APP_NAME, message: `${APP_NAME} ${app.getVersion()}`, detail: `Local-first story, image and video studio.\nRenderer: ${RENDERER_MODE}\n\nAuthor: ${AUTHOR}` }) },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function verifyRendererStartup() {
  await new Promise((resolve) => setTimeout(resolve, 1800));
  const snapshot = await rendererSnapshot();
  const healthy = snapshot?.hydrated === true && Number(snapshot?.buttons || 0) > 0;
  await recordEvent(healthy ? "info" : "error", "startup-check", healthy ? "Renderer interaction layer verified" : "Renderer interaction layer missing", snapshot);
  if (!healthy && mainWindow && !mainWindow.isDestroyed()) {
    const result = await dialog.showMessageBox(mainWindow, {
      type: "warning",
      buttons: ["Reload interface", "Save diagnostic report", "Close"],
      defaultId: 0,
      cancelId: 2,
      title: "StoryFlow interface needs recovery",
      message: "The visual interface loaded, but its interaction layer did not attach.",
      detail: "Reload the interface first. If the problem returns, save a diagnostic report and send it with your bug report.",
    });
    if (result.response === 0) mainWindow.webContents.reloadIgnoringCache();
    if (result.response === 1) await saveDiagnosticReport(snapshot);
  }
}

async function createWindow() {
  const state = readWindowState();
  mainWindow = new BrowserWindow({
    ...state,
    minWidth: 1100,
    minHeight: 720,
    show: false,
    autoHideMenuBar: false,
    backgroundColor: "#f8f8f5",
    icon: appPaths().icon,
    title: `${APP_NAME} · ${AUTHOR}`,
    webPreferences: {
      preload: appPaths().preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.on("close", saveWindowState);
  mainWindow.on("unresponsive", () => { void recordEvent("error", "window", "Window became unresponsive"); });
  mainWindow.on("responsive", () => { void recordEvent("info", "window", "Window became responsive"); });
  mainWindow.webContents.on("did-fail-load", (_event, code, description, url) => { void recordEvent("error", "webcontents", `Load failed (${code})`, `${description} ${url}`); });
  mainWindow.webContents.on("render-process-gone", (_event, details) => { void recordEvent("error", "webcontents", "Renderer process ended", details); });
  mainWindow.webContents.on("console-message", (...args) => {
    const details = typeof args[1] === "object" ? args[1] : { level: args[1], message: args[2], lineNumber: args[3], sourceId: args[4] };
    if (["error", "warning", 2, 3].includes(details.level)) void recordEvent("error", "renderer-console", details.message || "Console message", `${details.sourceId || ""}:${details.lineNumber || 0}`);
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) && !url.startsWith(localOrigin)) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(localOrigin)) event.preventDefault();
  });
  await mainWindow.loadURL(localOrigin);
  void verifyRendererStartup();
}

ipcMain.handle("storyflow:app-info", () => ({
  name: APP_NAME,
  version: app.getVersion(),
  author: AUTHOR,
  dataFolder: app.getPath("userData"),
  installFolder: path.dirname(app.getPath("exe")),
  executable: app.getPath("exe"),
  isPackaged: app.isPackaged,
  rendererMode: RENDERER_MODE,
}));

ipcMain.handle("storyflow:log-event", async (_event, entry = {}) => {
  await recordEvent(entry.level || "info", entry.source || "renderer", entry.message || "Renderer event", entry.detail || "");
  return true;
});

ipcMain.handle("storyflow:get-diagnostics", async (_event, snapshot) => collectDiagnostics(snapshot));
ipcMain.handle("storyflow:save-diagnostics", async (_event, snapshot) => saveDiagnosticReport(snapshot));
ipcMain.handle("storyflow:copy-text", (_event, value) => { clipboard.writeText(String(value || "")); return true; });

ipcMain.handle("storyflow:open-project", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Open StoryFlow project",
    properties: ["openFile"],
    filters: [{ name: "StoryFlow project", extensions: ["storyflow", "json"] }],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const filePath = result.filePaths[0];
  const content = await readFile(filePath, "utf8");
  if (Buffer.byteLength(content, "utf8") > 50 * 1024 * 1024) throw new Error("This project is larger than the 50 MB safety limit.");
  await recordEvent("info", "project", "Project opened", path.basename(filePath));
  return { filePath, content };
});

ipcMain.handle("storyflow:save-project", async (_event, { content, suggestedName }) => {
  const safeName = String(suggestedName || "storyflow-project").replace(/[^a-z0-9 _.-]/gi, "-").slice(0, 80);
  const result = await dialog.showSaveDialog(mainWindow, {
    title: "Save StoryFlow project",
    defaultPath: `${safeName}.storyflow`,
    filters: [{ name: "StoryFlow project", extensions: ["storyflow"] }, { name: "JSON", extensions: ["json"] }],
  });
  if (result.canceled || !result.filePath) return null;
  await writeFile(result.filePath, String(content), "utf8");
  await recordEvent("info", "project", "Project saved", path.basename(result.filePath));
  return { filePath: result.filePath };
});

ipcMain.handle("storyflow:show-data-folder", async () => {
  await mkdir(app.getPath("userData"), { recursive: true });
  const error = await shell.openPath(app.getPath("userData"));
  if (error) throw new Error(error);
  return true;
});

ipcMain.handle("storyflow:show-install-folder", async () => {
  const error = await shell.openPath(path.dirname(app.getPath("exe")));
  if (error) throw new Error(error);
  return true;
});

ipcMain.handle("storyflow:clear-local-draft", async () => {
  const result = await dialog.showMessageBox(mainWindow, {
    type: "warning",
    buttons: ["Cancel", "Clear local draft"],
    defaultId: 0,
    cancelId: 0,
    title: "Clear StoryFlow local draft?",
    message: "Export the project first if you want to keep it.",
    detail: "This removes the autosaved graph, provider settings and job history from this Windows account. It does not remove ComfyUI, Stable Diffusion, WanGP or generated files.",
  });
  if (result.response !== 1) return false;
  mainWindow?.webContents.send("storyflow:clear-local-draft-confirmed");
  await recordEvent("warning", "project", "Local draft cleared by user");
  return true;
});

process.on("uncaughtException", (error) => { void recordEvent("error", "main-process", "Uncaught exception", error.stack || error.message); });
process.on("unhandledRejection", (reason) => { void recordEvent("error", "main-process", "Unhandled rejection", reason instanceof Error ? reason.stack || reason.message : String(reason)); });

const hasLock = app.requestSingleInstanceLock();
if (!hasLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    try {
      await mkdir(app.getPath("userData"), { recursive: true });
      await recordEvent("info", "main", "Application starting", `version=${app.getVersion()} packaged=${app.isPackaged}`);
      await startLocalServer();
      createApplicationMenu();
      await createWindow();
    } catch (error) {
      await recordEvent("error", "main", "Application could not start", error instanceof Error ? error.stack || error.message : String(error));
      dialog.showErrorBox("StoryFlow Studio could not start", error instanceof Error ? error.message : String(error));
      app.quit();
    }
  });
}

app.on("before-quit", saveWindowState);
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => {
  try { localServer?.close(); } catch { /* already closed */ }
});
