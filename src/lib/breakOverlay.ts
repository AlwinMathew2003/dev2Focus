import type { Mode } from "./constants";

const OVERLAY_ORIGIN = "http://127.0.0.1:43219";
const REQUEST_TIMEOUT_MS = 800;

interface BreakOverlayBridge {
  isAvailable?: () => Promise<boolean>;
  show?: (payload: BreakOverlayPayload) => Promise<boolean>;
}

type OverlayWindow = Window & { breakOverlay?: BreakOverlayBridge };

export interface BreakOverlayPayload {
  title?: string;
  message?: string;
  bubble?: string;
  durationMs?: number;
}

export function breakOverlayPayload(mode: Mode): BreakOverlayPayload {
  if (mode === "longBreak") {
    return {
      title: "Long break — step away",
      message:
        "You have earned a real pause. Move around and let your eyes rest.",
      bubble: "Phew! Long break time.",
    };
  }

  if (mode === "shortBreak") {
    return {
      title: "Time for a short break",
      message: "Stand up, look far away, and sip some water.",
      bubble: "Break time! Stretch a little.",
    };
  }

  return {
    title: "Back to focus",
    message: "Settle in and pick up where you left off.",
    bubble: "Back to it — you've got this.",
  };
}

export async function isBreakOverlayAvailable(): Promise<boolean> {
  if (typeof window === "undefined") return false;

  const bridge = (window as OverlayWindow).breakOverlay;
  if (bridge?.isAvailable) {
    try {
      return await bridge.isAvailable();
    } catch {
      return false;
    }
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(
    () => controller.abort(),
    REQUEST_TIMEOUT_MS,
  );

  try {
    const response = await fetch(`${OVERLAY_ORIGIN}/health`, {
      signal: controller.signal,
      cache: "no-store",
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function showBreakOverlay(
  payload: BreakOverlayPayload = {},
): Promise<boolean> {
  if (typeof window === "undefined") return false;

  const bridge = (window as OverlayWindow).breakOverlay;
  if (bridge?.show) {
    try {
      return await bridge.show(payload);
    } catch {
      return false;
    }
  }

  try {
    const response = await fetch(`${OVERLAY_ORIGIN}/break`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    });
    return response.ok;
  } catch {
    return false;
  }
}
