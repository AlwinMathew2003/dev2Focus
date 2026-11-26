"use client";

import { useState, useSyncExternalStore } from "react";

const DISMISS_KEY = "pomodoro:desktop-banner-dismissed";

type DesktopWindow = Window & {
  desktopApp?: { isElectron?: boolean };
};

function isElectron() {
  if (typeof window === "undefined") return false;

  const marker = (window as DesktopWindow).desktopApp;
  return marker?.isElectron === true || navigator.userAgent.includes("Electron");
}

function wasDismissed() {
  if (typeof window === "undefined") return false;

  try {
    return window.localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

const subscribe = () => () => {};

export function WebBanner() {
  // False during SSR and the hydration render, true once mounted in a browser.
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const [dismissed, setDismissed] = useState(wasDismissed);

  if (!mounted || dismissed || isElectron()) return null;

  function dismiss() {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Ignore storage failures; the banner stays dismissed for this page view.
    }
  }

  return (
    <section className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-xs text-zinc-400 sm:text-sm">
      <span aria-hidden="true" className="text-rose-300">
        <DesktopIcon />
      </span>
      <p className="flex-1">
        You&apos;re using the web version. Keep using it here, or install the
        desktop app for always-on-top break reminders on every screen.
      </p>
      <div className="flex items-center gap-2">
        <a
          href="#desktop-downloads"
          className="inline-flex h-8 items-center rounded-full border border-white/10 px-3 text-xs font-medium text-zinc-200 transition hover:border-white/20 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          Download desktop app
        </a>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss desktop app banner"
          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-zinc-500 transition hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <CloseIcon />
        </button>
      </div>
    </section>
  );
}

function DesktopIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-4 w-4 fill-none stroke-current stroke-[1.8]"
    >
      <rect x="3" y="4.5" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16.5V20" strokeLinecap="round" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-4 w-4 fill-none stroke-current stroke-[1.8]"
    >
      <path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" />
    </svg>
  );
}
