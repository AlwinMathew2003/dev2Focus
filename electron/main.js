const { app, BrowserWindow, screen } = require("electron");
const http = require("node:http");
const path = require("node:path");

const OVERLAY_PORT = Number(process.env.BREAK_OVERLAY_PORT) || 43219;
const OVERLAY_DURATION_MS = 11000;
const MAX_BODY_BYTES = 16 * 1024;

// The overlay is always launched through electron/launch.js, which selects
// XWayland on Linux. That is required for positioning the window on the active
// monitor and keeping it above normal windows under Wayland.
if (process.platform === "linux") {
  app.disableHardwareAcceleration();
}

const DEFAULT_BREAK = {
  title: "Time for a break",
  message: "Look away from the screen, stretch, and sip some water.",
};

// One transparent overlay window per display, keyed by Electron display id.
const overlayWindows = new Map();
let pendingPayload = null;
let hideTimer = null;
let fadeTimer = null;
let isShowing = false;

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

  const entry = { window, displayId: display.id, loaded: false };
  overlayWindows.set(display.id, entry);

  window.setMenuBarVisibility(false);
  window.setIgnoreMouseEvents(true, { forward: true });
  window.setAlwaysOnTop(true, "screen-saver");
  window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  window.webContents.on("did-finish-load", () => {
    entry.loaded = true;
    if (pendingPayload) {
      window.webContents.send("overlay:show", pendingPayload);
    }
  });

  window.loadFile(path.join(__dirname, "overlay.html"));

  window.on("closed", () => {
    if (overlayWindows.get(display.id) === entry) {
      overlayWindows.delete(display.id);
    }
  });

  return entry;
}

function syncDisplayWindows() {
  const displays = screen.getAllDisplays();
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

function recreateDisplayWindow(display) {
  const entry = overlayWindows.get(display.id);
  if (entry) {
    if (!entry.window.isDestroyed()) entry.window.destroy();
    overlayWindows.delete(display.id);
  }

  createOverlayWindow(display);
}

function presentOnDisplay(display, message) {
  const entry = overlayWindows.get(display.id);
  if (!entry || entry.window.isDestroyed()) return;

  entry.window.setSkipTaskbar(true);
  entry.window.showInactive();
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

  for (const display of screen.getAllDisplays()) {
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
  app.on("second-instance", () => {
    showBreak(DEFAULT_BREAK);
  });

  app.whenReady().then(() => {
    syncDisplayWindows();
    server.listen(OVERLAY_PORT, "127.0.0.1");

    screen.on("display-added", (_event, display) => {
      syncDisplayWindows();
      if (isShowing && pendingPayload) {
        presentOnDisplay(display, pendingPayload);
      }
    });

    screen.on("display-removed", () => {
      syncDisplayWindows();
    });

    screen.on("display-metrics-changed", (_event, display) => {
      recreateDisplayWindow(display);
      if (isShowing && pendingPayload) {
        presentOnDisplay(display, pendingPayload);
      }
    });

    app.on("activate", () => {
      syncDisplayWindows();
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
