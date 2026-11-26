const { app, BrowserWindow, screen, ipcMain, shell } = require("electron");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const DEFAULT_OVERLAY_PORT = app.isPackaged ? 43219 : 43220;
const OVERLAY_PORT =
  Number(process.env.BREAK_OVERLAY_PORT) || DEFAULT_OVERLAY_PORT;
const OVERLAY_DURATION_MS = 11000;
const MAX_BODY_BYTES = 16 * 1024;
const DEV_URL = "http://localhost:3000";
const MAX_DEV_LOAD_RETRIES = 30;

const isLinux = process.platform === "linux";

// Packaged and development launches should be able to run side by side. Give
// development its own user-data path so Electron uses a separate
// single-instance lock (and keeps development data separate from user data).
if (!app.isPackaged) {
  app.setPath("userData", `${app.getPath("userData")}-development`);
}

// Wayland does not let normal clients position or pin their windows. The
// desktop break overlay depends on those features, so use XWayland on Linux
// for both packaged and development launches. Keep an explicit CLI choice
// (for example --ozone-platform=wayland) if the user supplied one.
if (isLinux && !app.commandLine.hasSwitch("ozone-platform")) {
  app.commandLine.appendSwitch("ozone-platform", "x11");
}

if (isLinux) {
  app.commandLine.appendSwitch("enable-transparent-visuals");
}

// Chromium's GPU process regularly fails to launch under Linux/XWayland on
// machines without a usable GPU (or with a strict driver/compositor setup).
// When that happens Chromium aborts the whole app with "GPU process isn't
// usable. Goodbye." before the window is even usable. The timer and the
// sprite-sheet overlay are light enough for software rendering, so use it by
// default on Linux. Set POMODORO_HARDWARE_ACCELERATION=1 to opt back in.
const SOFTWARE_RENDERING =
  process.env.POMODORO_SOFTWARE_RENDERING === "1" ||
  process.argv.includes("--software-rendering") ||
  (isLinux && process.env.POMODORO_HARDWARE_ACCELERATION !== "1");

if (SOFTWARE_RENDERING) {
  app.disableHardwareAcceleration();
}

// A slow compositor must never leave the app invisible. If the first paint
// takes too long, show the window with its solid background instead.
const MAIN_WINDOW_SHOW_FALLBACK_MS = 4000;

const DEFAULT_BREAK = {
  title: "Time for a break",
  message: "Look away from the screen, stretch, and sip some water.",
};

// One transparent overlay window per display, keyed by Electron display id.
const overlayWindows = new Map();
let mainWindow = null;
let mainWindowReady = false;
let pendingPayload = null;
let hideTimer = null;
let fadeTimer = null;
let isShowing = false;

// Store user data outside the installation directory so it remains writable
// and survives app updates/uninstalls. The Settings panel can open this folder.
const STORAGE_KEYS = new Set([
  "promodoro:settings",
  "promodoro:completed-sessions",
  "promodoro:focus-sessions",
  "promodoro:tasks",
  "promodoro:task-tags",
]);

function getDataDir() {
  return path.join(app.getPath("userData"), "data");
}

function ensureDataDir() {
  fs.mkdirSync(getDataDir(), { recursive: true });
}

function storageFilePath(key) {
  if (typeof key !== "string" || !STORAGE_KEYS.has(key)) {
    throw new Error("Invalid storage key");
  }
  const fileName = `${key.replace(/^promodoro:/, "").replace(/-/g, "_")}.json`;
  return path.join(getDataDir(), fileName);
}

ipcMain.handle("store:read", (_event, key) => {
  ensureDataDir();
  const filePath = storageFilePath(key);
  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    if (!raw || raw.trim() === "") return null;
    return JSON.parse(raw);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
});

ipcMain.handle("store:write", (_event, { key, value }) => {
  ensureDataDir();
  const filePath = storageFilePath(key);
  const temporaryPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  fs.writeFileSync(temporaryPath, JSON.stringify(value, null, 2));
  fs.renameSync(temporaryPath, filePath);
  return true;
});

ipcMain.handle("store:delete", (_event, key) => {
  ensureDataDir();
  const filePath = storageFilePath(key);
  try {
    fs.unlinkSync(filePath);
  } catch {
    // File may not exist; not an error.
  }
  return true;
});

ipcMain.handle("store:folder-path", () => getDataDir());
ipcMain.handle("store:open-folder", async () => {
  ensureDataDir();
  return shell.openPath(getDataDir());
});

// Packaged pages are loaded from file://, so use IPC for in-app requests
// instead of relying on a cross-origin request to the loopback HTTP server.
ipcMain.handle("overlay:available", () => mainWindowReady);
ipcMain.handle("overlay:show", (_event, payload) => {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return false;
  }

  showBreak(payload);
  return true;
});

function createMainWindow() {
  const window = new BrowserWindow({
    width: 1200,
    height: 840,
    minWidth: 880,
    minHeight: 600,
    show: false,
    backgroundColor: "#09090b",
    title: "Pomodoro",
    icon: path.join(__dirname, "assets", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // The main window is a normal, interactive window. Only the break overlay
  // is click-through, so make that explicit here.
  window.setIgnoreMouseEvents(false);

  let showFallback = setTimeout(() => {
    showFallback = null;
    if (!window.isDestroyed() && !window.isVisible()) window.show();
  }, MAIN_WINDOW_SHOW_FALLBACK_MS);

  window.once("ready-to-show", () => {
    if (showFallback) {
      clearTimeout(showFallback);
      showFallback = null;
    }
    if (!window.isDestroyed()) window.show();
  });

  window.once("closed", () => {
    if (showFallback) {
      clearTimeout(showFallback);
      showFallback = null;
    }
    if (mainWindow === window) mainWindow = null;
  });

  if (app.isPackaged) {
    window.loadFile(path.join(__dirname, "..", "out", "index.html"));
  } else {
    let retries = 0;
    window.webContents.on("did-fail-load", () => {
      // The dev server can still be starting when Electron launches.
      if (retries >= MAX_DEV_LOAD_RETRIES || window.isDestroyed()) return;
      retries += 1;
      setTimeout(() => {
        if (!window.isDestroyed()) window.loadURL(DEV_URL).catch(() => {});
      }, 1000);
    });
    window.loadURL(DEV_URL).catch(() => {});
  }

  return window;
}

function showMainWindow() {
  if (!mainWindowReady) {
    app.whenReady().then(showMainWindow);
    return;
  }
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createMainWindow();
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
}

function createOverlayWindow(display) {
  const window = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    closable: false,
    // A managed (focusable) window is required on Linux so the window manager
    // maps it, pins it above other windows, and places it on the display.
    // showInactive() still prevents it from stealing focus.
    focusable: true,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const entry = {
    window,
    displayId: display.id,
    loaded: false,
    placementTimer: null,
  };
  overlayWindows.set(display.id, entry);

  window.setMenuBarVisibility(false);
  // The break overlay has no interactive controls, so the whole window passes
  // clicks through to the app (or desktop) underneath. If controls are added
  // later, toggle this off while the pointer is over the control and back on
  // when it leaves.
  window.setIgnoreMouseEvents(true, { forward: true });
  window.setAlwaysOnTop(true, "screen-saver");
  window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  window.webContents.on("did-finish-load", () => {
    entry.loaded = true;
    window.setIgnoreMouseEvents(true, { forward: true });
    if (pendingPayload) {
      window.webContents.send("overlay:show", pendingPayload);
    }
  });

  window.loadFile(path.join(__dirname, "overlay.html"));

  window.on("closed", () => {
    if (entry.placementTimer) {
      clearTimeout(entry.placementTimer);
      entry.placementTimer = null;
    }
    if (overlayWindows.get(display.id) === entry) {
      overlayWindows.delete(display.id);
    }
  });

  return entry;
}

// Some Linux display setups report cloned/overlapping outputs as separate
// displays. Creating a full-screen overlay for both puts two reminders on top
// of each other. Keep one overlay for heavily overlapping display bounds, and
// prefer the primary display when selecting which one to keep.
function getDistinctDisplays() {
  const primaryId = screen.getPrimaryDisplay().id;
  const displays = screen
    .getAllDisplays()
    .sort((a, b) => Number(b.id === primaryId) - Number(a.id === primaryId));
  const distinct = [];

  for (const display of displays) {
    const bounds = display.bounds;
    const area = Math.max(0, bounds.width) * Math.max(0, bounds.height);
    const overlapsExisting = distinct.some((existing) => {
      const other = existing.bounds;
      const intersectionWidth = Math.max(
        0,
        Math.min(bounds.x + bounds.width, other.x + other.width) -
          Math.max(bounds.x, other.x),
      );
      const intersectionHeight = Math.max(
        0,
        Math.min(bounds.y + bounds.height, other.y + other.height) -
          Math.max(bounds.y, other.y),
      );
      const intersectionArea = intersectionWidth * intersectionHeight;
      const otherArea = Math.max(0, other.width) * Math.max(0, other.height);
      const smallerArea = Math.min(area, otherArea);

      return smallerArea > 0 && intersectionArea / smallerArea >= 0.75;
    });

    if (!overlapsExisting) distinct.push(display);
  }

  return distinct;
}

function syncDisplayWindows() {
  const displays = getDistinctDisplays();
  const activeIds = new Set(displays.map((display) => display.id));

  for (const [id, entry] of overlayWindows) {
    if (!activeIds.has(id)) {
      if (!entry.window.isDestroyed()) entry.window.destroy();
      overlayWindows.delete(id);
    }
  }

  for (const display of displays) {
    const entry = overlayWindows.get(display.id);
    if (!entry || entry.window.isDestroyed()) {
      createOverlayWindow(display);
    }
  }
}

function scheduleDisplayPlacement(entry) {
  if (entry.placementTimer) clearTimeout(entry.placementTimer);

  // X11 window managers can apply their initial placement asynchronously when
  // a window is mapped. Re-apply the latest display bounds after that initial
  // placement has settled, otherwise overlays for adjacent monitors can end
  // up stacked on the primary display.
  entry.placementTimer = setTimeout(() => {
    entry.placementTimer = null;
    if (entry.window.isDestroyed() || !entry.window.isVisible()) return;

    const display = getDistinctDisplays().find(
      (candidate) => candidate.id === entry.displayId,
    );
    if (!display) return;

    entry.window.setBounds(display.bounds, false);
    console.log(
      `[break-overlay] settled display ${display.id} -> bounds ${JSON.stringify(display.bounds)} window ${JSON.stringify(entry.window.getBounds())}`,
    );
  }, 120);
}

function presentOnDisplay(display, message) {
  const entry = overlayWindows.get(display.id);
  if (!entry || entry.window.isDestroyed()) return;

  entry.window.setSkipTaskbar(true);
  // Keep the overlay from swallowing clicks when it is shown again.
  entry.window.setIgnoreMouseEvents(true, { forward: true });
  // Apply the target geometry before mapping and again afterward. The second
  // immediate call handles window managers that adjust geometry during show;
  // the delayed call below handles managers that do so asynchronously.
  entry.window.setBounds(display.bounds, false);
  entry.window.showInactive();
  entry.window.setBounds(display.bounds, false);
  scheduleDisplayPlacement(entry);
  entry.window.flashFrame(false);
  console.log(
    `[break-overlay] display ${display.id} -> bounds ${JSON.stringify(display.bounds)} window ${JSON.stringify(entry.window.getBounds())}`,
  );

  if (entry.loaded) {
    entry.window.webContents.send("overlay:show", message);
  }
}

function showBreak(payload = {}) {
  syncDisplayWindows();

  if (fadeTimer) {
    clearTimeout(fadeTimer);
    fadeTimer = null;
  }

  const message = {
    title:
      typeof payload.title === "string" ? payload.title : DEFAULT_BREAK.title,
    message:
      typeof payload.message === "string"
        ? payload.message
        : DEFAULT_BREAK.message,
    bubble:
      typeof payload.bubble === "string" && payload.bubble.trim()
        ? payload.bubble.trim()
        : undefined,
    durationMs:
      Number.isFinite(payload.durationMs) && payload.durationMs > 0
        ? Math.min(payload.durationMs, 60_000)
        : OVERLAY_DURATION_MS,
  };

  isShowing = true;
  pendingPayload = message;

  for (const display of getDistinctDisplays()) {
    presentOnDisplay(display, message);
  }

  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = setTimeout(hideBreak, message.durationMs);
}

function hideBreak() {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }

  isShowing = false;
  pendingPayload = null;

  for (const entry of overlayWindows.values()) {
    if (!entry.window.isDestroyed()) {
      entry.window.webContents.send("overlay:hide");
    }
  }

  if (fadeTimer) clearTimeout(fadeTimer);
  fadeTimer = setTimeout(() => {
    fadeTimer = null;
    for (const entry of overlayWindows.values()) {
      if (!entry.window.isDestroyed()) entry.window.hide();
    }
  }, 340);
}

function readJsonBody(request, callback) {
  let body = "";
  let tooLarge = false;

  request.on("data", (chunk) => {
    if (tooLarge) return;
    body += chunk;
    if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
      tooLarge = true;
      body = "";
    }
  });

  request.on("end", () => {
    if (tooLarge) {
      callback(null);
      return;
    }

    if (!body) {
      callback({});
      return;
    }

    try {
      const parsed = JSON.parse(body);
      callback(parsed && typeof parsed === "object" ? parsed : {});
    } catch {
      callback(null);
    }
  });
}

function sendJson(response, status, data) {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(data));
}

const server = http.createServer((request, response) => {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");
  response.setHeader("Access-Control-Max-Age", "600");

  if (request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return;
  }

  const url = new URL(request.url ?? "/", `http://${request.headers.host}`);

  if (url.pathname === "/health") {
    sendJson(response, 200, { ok: true });
    return;
  }

  if (url.pathname === "/break" || url.pathname === "/preview") {
    if (request.method !== "POST" && request.method !== "GET") {
      sendJson(response, 405, { ok: false, error: "Method not allowed" });
      return;
    }

    readJsonBody(request, (payload) => {
      if (payload === null) {
        sendJson(response, 400, { ok: false, error: "Invalid JSON body" });
        return;
      }

      showBreak(payload);
      sendJson(response, 200, { ok: true });
    });
    return;
  }

  if (url.pathname === "/dismiss") {
    hideBreak();
    sendJson(response, 200, { ok: true });
    return;
  }

  sendJson(response, 404, { ok: false, error: "Not found" });
});

server.on("error", (error) => {
  console.error("[break-overlay] local server error:", error.message);
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Reopening the app should bring its main window forward, not unexpectedly
  // trigger a full-screen break overlay on every connected display.
  app.on("second-instance", showMainWindow);

  app.whenReady().then(() => {
    mainWindow = createMainWindow();
    mainWindowReady = true;
    // Break overlays are created on demand by showBreak(). Loading one
    // transparent window per display at boot delays the first paint for no
    // benefit when no break is showing.
    server.listen(OVERLAY_PORT, "127.0.0.1");

    screen.on("display-added", () => {
      if (!isShowing || !pendingPayload) return;
      syncDisplayWindows();
      for (const activeDisplay of getDistinctDisplays()) {
        presentOnDisplay(activeDisplay, pendingPayload);
      }
    });

    screen.on("display-removed", () => {
      if (isShowing || overlayWindows.size > 0) syncDisplayWindows();
    });

    screen.on("display-metrics-changed", () => {
      // Updating a display while an overlay is up must not destroy/recreate
      // its window: that can generate another metrics event on some Linux
      // compositors and create an unbounded present/recreate loop.
      if (!isShowing || !pendingPayload) return;

      syncDisplayWindows();
      const activeIds = new Set(getDistinctDisplays().map((item) => item.id));
      for (const [id, entry] of overlayWindows) {
        if (!activeIds.has(id) && !entry.window.isDestroyed()) {
          entry.window.hide();
        }
      }
      for (const activeDisplay of getDistinctDisplays()) {
        const entry = overlayWindows.get(activeDisplay.id);
        if (!entry || entry.window.isDestroyed()) continue;
        entry.window.setBounds(activeDisplay.bounds, false);
        scheduleDisplayPlacement(entry);
        if (!entry.window.isVisible()) {
          presentOnDisplay(activeDisplay, pendingPayload);
        }
      }
    });

    app.on("activate", () => {
      showMainWindow();
    });
  });

  app.on("window-all-closed", () => {
    // Keep running as a background break-reminder daemon.
  });

  app.on("before-quit", () => {
    if (hideTimer) clearTimeout(hideTimer);
    if (fadeTimer) clearTimeout(fadeTimer);
    server.close();
  });
}
