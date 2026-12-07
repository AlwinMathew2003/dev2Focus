"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
}

/**
 * Last-resort guard for malformed local data or unexpected renderer errors.
 * Without this, a single bad lookup unmounts the whole React tree and Electron
 * is left showing Chromium's "This page couldn't load" screen.
 */
export class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Pomodoro UI recovered from an unexpected error.", error, info);
  }

  private reload = () => {
    if (typeof window !== "undefined") window.location.reload();
  };

  private resetAndReload = () => {
    if (typeof window === "undefined") return;

    try {
      window.localStorage.clear();
    } catch {
      // Storage can be unavailable in restricted contexts.
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center py-16 text-center">
        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 shadow-2xl backdrop-blur sm:p-8">
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-rose-300">
            Pomodoro
          </p>
          <h1 className="mt-2 text-xl font-semibold tracking-tight text-white">
            The timer hit an unexpected problem
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-zinc-400">
            Your saved sessions are still on disk. Reload the app to recover, or
            reset the local cache if the problem keeps happening.
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={this.reload}
              className="inline-flex h-10 items-center justify-center rounded-full bg-white px-5 text-sm font-semibold text-zinc-900 transition hover:bg-zinc-200"
            >
              Reload app
            </button>
            <button
              type="button"
              onClick={this.resetAndReload}
              className="inline-flex h-10 items-center justify-center rounded-full border border-white/10 px-5 text-sm font-medium text-zinc-300 transition hover:border-white/20 hover:bg-white/5 hover:text-white"
            >
              Reset local cache
            </button>
          </div>
        </div>
      </div>
    );
  }
}
