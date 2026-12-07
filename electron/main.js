const {
  app,
  BrowserWindow,
  screen,
  ipcMain,
  shell,
  powerMonitor,
  powerSaveBlocker,
} = require("electron");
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
const MAX_TIMEOUT_MS = 2_147_000_000;

const DEFAULT_SETTINGS = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  sessionsBeforeLongBreak: 4,
  autoStartBreaks: true,
  autoStartFocus: false,
  soundEnabled: true,
  customTuneDataUrl: "",
  customTuneName: "",
  desktopReminders: true,
};

const DEFAULT_TASK_TAGS = [
  {
    id: "general",
    label: "General",
    dot: "bg-zinc-400",
    badge: "border-zinc-400/25 bg-zinc-400/10 text-zinc-300",
    bar: "bg-zinc-400",
  },
  {
    id: "study",
    label: "Study",
    dot: "bg-sky-400",
    badge: "border-sky-400/25 bg-sky-400/10 text-sky-300",
    bar: "bg-sky-400",
  },
  {
    id: "work",
    label: "Work",
    dot: "bg-amber-400",
    badge: "border-amber-400/25 bg-amber-400/10 text-amber-300",
    bar: "bg-amber-400",
  },
  {
    id: "personal",
    label: "Personal",
    dot: "bg-emerald-400",
    badge: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
    bar: "bg-emerald-400",
  },
  {
    id: "health",
    label: "Health",
    dot: "bg-rose-400",
    badge: "border-rose-400/25 bg-rose-400/10 text-rose-300",
    bar: "bg-rose-400",
  },
  {
    id: "creative",
    label: "Creative",
    dot: "bg-violet-400",
    badge: "border-violet-400/25 bg-violet-400/10 text-violet-300",
    bar: "bg-violet-400",
  },
];

// Defaults are also used to repair truncated or schema-invalid data files, so
// a single bad write can never put the renderer into a permanent crash loop.
const STORAGE_DEFAULTS = {
  "promodoro:settings": DEFAULT_SETTINGS,
  "promodoro:completed-sessions": 0,
  "promodoro:focus-sessions": [],
  "promodoro:tasks": [],
  "promodoro:task-tags": DEFAULT_TASK_TAGS,
};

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
let powerSaveBlockerId = null;
let mainTimerTimeout = null;
let activeTimerToken = null;
let activeTimerDeadline = null;
let rendererCrashRecoveries = 0;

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

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asText(value, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function asFiniteNumber(value, fallback) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asBoolean(value, fallback) {
  return typeof value === "boolean" ? value : fallback;
}

function clampNumber(value, fallback, min, max) {
  const number = asFiniteNumber(value, fallback);
  return Math.min(max, Math.max(min, Math.round(number)));
}

function cloneRecord(value) {
  if (Array.isArray(value)) {
    return value.map((item) => (isRecord(item) ? { ...item } : item));
  }
  return isRecord(value) ? { ...value } : value;
}

function sanitizeSettings(value) {
  const source = isRecord(value) ? value : {};
  return {
    focusMinutes: clampNumber(
      source.focusMinutes,
      DEFAULT_SETTINGS.focusMinutes,
      1,
      120,
    ),
    shortBreakMinutes: clampNumber(
      source.shortBreakMinutes,
      DEFAULT_SETTINGS.shortBreakMinutes,
      1,
      60,
    ),
    longBreakMinutes: clampNumber(
      source.longBreakMinutes,
      DEFAULT_SETTINGS.longBreakMinutes,
      1,
      90,
    ),
    sessionsBeforeLongBreak: clampNumber(
      source.sessionsBeforeLongBreak,
      DEFAULT_SETTINGS.sessionsBeforeLongBreak,
      2,
      12,
    ),
    autoStartBreaks: asBoolean(
      source.autoStartBreaks,
      DEFAULT_SETTINGS.autoStartBreaks,
    ),
    autoStartFocus: asBoolean(
      source.autoStartFocus,
      DEFAULT_SETTINGS.autoStartFocus,
    ),
    soundEnabled: asBoolean(
      source.soundEnabled,
      DEFAULT_SETTINGS.soundEnabled,
    ),
    customTuneDataUrl: asText(source.customTuneDataUrl),
    customTuneName: asText(source.customTuneName),
    desktopReminders: asBoolean(
      source.desktopReminders,
      DEFAULT_SETTINGS.desktopReminders,
    ),
  };
}

function sanitizeTaskTags(value) {
  if (!Array.isArray(value)) {
    return DEFAULT_TASK_TAGS.map((tag) => ({ ...tag }));
  }

  const seen = new Set();
  const tags = [];

  for (const item of value) {
    if (!isRecord(item)) continue;
    const id = asText(item.id).trim();
    if (!id || seen.has(id)) continue;

    seen.add(id);
    tags.push({
      id,
      label: asText(item.label).trim() || id,
      dot: asText(item.dot) || "bg-zinc-400",
      badge:
        asText(item.badge) ||
        "border-zinc-400/25 bg-zinc-400/10 text-zinc-300",
      bar: asText(item.bar) || "bg-zinc-400",
    });
  }

  // An array with entries but no usable entries is corrupted data, not a
  // deliberately empty tag list.
  if (value.length > 0 && tags.length === 0) {
    return DEFAULT_TASK_TAGS.map((tag) => ({ ...tag }));
  }

  return tags;
}

function sanitizeFocusSessions(value) {
  if (!Array.isArray(value)) return [];

  const sessions = [];

  for (const item of value) {
    if (!isRecord(item)) continue;

    const endedAt = asFiniteNumber(item.endedAt, NaN);
    const durationMs = asFiniteNumber(item.durationMs, NaN);
    if (!Number.isFinite(endedAt) || !Number.isFinite(durationMs)) continue;
    if (durationMs <= 0) continue;

    const startedAt = asFiniteNumber(item.startedAt, endedAt - durationMs);
    sessions.push({
      id: asText(item.id).trim() || `${endedAt}-${sessions.length}`,
      startedAt,
      endedAt,
      durationMs,
      task: asText(item.task),
      tag: asText(item.tag).trim() || "general",
    });
  }

  return sessions;
}

function sanitizeTasks(value) {
  if (!Array.isArray(value)) return [];

  const tasks = [];

  for (const item of value) {
    if (!isRecord(item)) continue;

    const id = asText(item.id).trim();
    const title = asText(item.title).trim();
    if (!id || !title) continue;

    const createdAt = asFiniteNumber(item.createdAt, Date.now());
    tasks.push({
      id,
      title,
      tag: asText(item.tag).trim() || "general",
      completed: asBoolean(item.completed, false),
      createdAt,
      updatedAt: asFiniteNumber(item.updatedAt, createdAt),
    });
  }

  return tasks;
}

function sanitizeCompletedSessions(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.floor(value);
}

function sanitizeStoredValue(key, value) {
  switch (key) {
    case "promodoro:settings":
      return sanitizeSettings(value);
    case "promodoro:completed-sessions":
      return sanitizeCompletedSessions(value);
    case "promodoro:focus-sessions":
      return sanitizeFocusSessions(value);
    case "promodoro:tasks":
      return sanitizeTasks(value);
    case "promodoro:task-tags":
      return sanitizeTaskTags(value);
    default:
      return cloneRecord(STORAGE_DEFAULTS[key] ?? null);
  }
}

function writeJsonFileAtomic(filePath, value) {
  const temporaryPath = `${filePath}.tmp`;
  const serialized = JSON.stringify(value, null, 2);
  let descriptor = null;

  try {
    descriptor = fs.openSync(temporaryPath, "w");
    fs.writeFileSync(descriptor, serialized, "utf8");
    // Make sure the bytes are on disk before replacing the previous file.
    fs.fsyncSync(descriptor);
    fs.closeSync(descriptor);
    descriptor = null;
    fs.renameSync(temporaryPath, filePath);
  } catch (error) {
    if (descriptor !== null) {
      try {
        fs.closeSync(descriptor);
      } catch {
        // Ignore close errors while cleaning up a failed write.
      }
    }
    try {
      fs.unlinkSync(temporaryPath);
    } catch {
      // The temporary file may not exist if opening it failed.
    }
    throw error;
  }
}

ipcMain.handle("store:read", (_event, key) => {
  ensureDataDir();
  const filePath = storageFilePath(key);

  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    if (!raw || raw.trim() === "") {
      const fallback = sanitizeStoredValue(key, undefined);
      try {
        writeJsonFileAtomic(filePath, fallback);
      } catch {
        // A read-only data folder should still allow the app to start.
      }
      return fallback;
    }

    try {
      return sanitizeStoredValue(key, JSON.parse(raw));
    } catch (error) {
      console.error(
        `[storage] Could not parse ${path.basename(filePath)}. Repairing with defaults.`,
        error.message,
      );
      const fallback = sanitizeStoredValue(key, undefined);
      try {
        writeJsonFileAtomic(filePath, fallback);
      } catch {
        // Keep returning usable defaults even if the repair write fails.
      }
      return fallback;
    }
  } catch (error) {
    if (error.code === "ENOENT") return null;
    console.error(
      `[storage] Could not read ${path.basename(filePath)}:`,
      error.message,
    );
    return sanitizeStoredValue(key, undefined);
  }
});

ipcMain.handle("store:write", (_event, { key, value }) => {
  ensureDataDir();
  const filePath = storageFilePath(key);
  writeJsonFileAtomic(filePath, sanitizeStoredValue(key, value));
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

function stopPowerSaveBlocker() {
  if (powerSaveBlockerId === null) return;

  try {
    if (powerSaveBlocker.isStarted(powerSaveBlockerId)) {
      powerSaveBlocker.stop(powerSaveBlockerId);
    }
  } catch (error) {
    console.error("[power] Could not stop power-save blocker:", error.message);
  } finally {
    powerSaveBlockerId = null;
  }
}

function startPowerSaveBlocker() {
  if (powerSaveBlockerId !== null) {
    try {
      if (powerSaveBlocker.isStarted(powerSaveBlockerId)) return;
    } catch {
      // Treat an unreadable id as stale and create a fresh blocker.
    }
    powerSaveBlockerId = null;
  }

  try {
    // Keep the CPU, timers, and audio alive while the screen is allowed to turn
    // off. Full system suspend only happens when this blocker is not held.
    powerSaveBlockerId = powerSaveBlocker.start("prevent-app-suspension");
    console.log("[power] timer active — system suspension blocked");
  } catch (error) {
    powerSaveBlockerId = null;
    console.error("[power] Could not start power-save blocker:", error.message);
  }
}

function setPowerSaveBlockerActive(active) {
  if (active) {
    startPowerSaveBlocker();
    return;
  }

  if (powerSaveBlockerId !== null) {
    console.log("[power] timer inactive — system suspension allowed");
  }
  stopPowerSaveBlocker();
}

function clearMainTimer() {
  if (mainTimerTimeout !== null) {
    clearTimeout(mainTimerTimeout);
    mainTimerTimeout = null;
  }
  activeTimerToken = null;
  activeTimerDeadline = null;
}

function notifyRenderer(channel, payload) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.webContents.isDestroyed()) return;
  mainWindow.webContents.send(channel, payload);
}

function scheduleMainTimer(payload) {
  if (!isRecord(payload)) return false;

  const token = asText(payload.token);
  const deadline = asFiniteNumber(payload.deadline, NaN);
  if (!token || !Number.isFinite(deadline)) return false;

  clearMainTimer();
  activeTimerToken = token;
  activeTimerDeadline = deadline;
  startPowerSaveBlocker();

  const delay = Math.max(
    0,
    Math.min(deadline - Date.now(), MAX_TIMEOUT_MS),
  );

  mainTimerTimeout = setTimeout(() => {
    mainTimerTimeout = null;

    const finishedToken = activeTimerToken;
    const finishedDeadline = activeTimerDeadline;
    activeTimerToken = null;
    activeTimerDeadline = null;

    // Stop here so an auto-started next session can re-arm the blocker through
    // the renderer. This also guarantees the blocker does not outlive a timer
    // when auto-start is disabled.
    stopPowerSaveBlocker();

    notifyRenderer("timer:complete", {
      token: finishedToken,
      deadline: finishedDeadline,
      completedAt: Date.now(),
    });
  }, delay);

  return true;
}

ipcMain.handle("timer:set-active", (_event, active) => {
  setPowerSaveBlockerActive(active === true);
  return true;
});

ipcMain.handle("timer:schedule", (_event, payload) => {
  return scheduleMainTimer(payload);
});

ipcMain.handle("timer:cancel", (_event, token) => {
  if (typeof token !== "string" || token === activeTimerToken) {
    clearMainTimer();
    stopPowerSaveBlocker();
  }
  return true;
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
  rendererCrashRecoveries = 0;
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
      // Completion audio must be allowed to start from the timer/main-process
      // event rather than only directly inside a click handler.
      autoplayPolicy: "no-user-gesture-required",
      // Keep the renderer's interval, IPC handling, and Web Audio playback
      // running at full speed even when the window is hidden or the display is
      // off. The main process also tracks the deadline as a second safety net.
      backgroundThrottling: false,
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
    if (mainWindow === window) {
      mainWindow = null;
      // No renderer can honour a timer once its window is gone.
      clearMainTimer();
      stopPowerSaveBlocker();
    }
  });

  window.webContents.on("render-process-gone", (_event, details) => {
    if (details.reason === "clean-exit") return;

    console.error(
      `[renderer] process gone (${details.reason}); attempting recovery`,
    );
    clearMainTimer();
    stopPowerSaveBlocker();

    if (rendererCrashRecoveries >= 3 || window.isDestroyed()) return;
    rendererCrashRecoveries += 1;
    setTimeout(() => {
      if (window.isDestroyed()) return;
      if (app.isPackaged) {
        window.reload();
      } else {
        window.loadURL(DEV_URL).catch(() => {});
      }
    }, 1000);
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

    // If the OS still enters sleep (for example the user closes the lid), tell
    // the renderer to reconcile the wall clock as soon as it wakes up.
    powerMonitor.on("suspend", () => {
      notifyRenderer("power:suspend", { at: Date.now() });
    });

    powerMonitor.on("resume", () => {
      notifyRenderer("power:resume", { at: Date.now() });
    });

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
    clearMainTimer();
    stopPowerSaveBlocker();
    server.close();
  });
}
