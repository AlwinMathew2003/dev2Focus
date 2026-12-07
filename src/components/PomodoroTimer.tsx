"use client";

import { useEffect, useState } from "react";
import { usePomodoro } from "@/hooks/usePomodoro";
import { MODES, MODE_META } from "@/lib/constants";
import { formatTime } from "@/lib/format";
import { Controls } from "./Controls";
import { MiniReports } from "./MiniReports";
import { RecentSessions } from "./RecentSessions";
import { ReportsPanel } from "./ReportsPanel";
import { SettingsPanel } from "./SettingsPanel";
import { TaskInput } from "./TaskInput";
import { TimerDisplay } from "./TimerDisplay";

export function PomodoroTimer() {
  const {
    mode,
    status,
    remainingMs,
    progress,
    cycleCount,
    completedSessions,
    sessions,
    task,
    tag,
    setTask,
    setTag,
    settings,
    start,
    pause,
    reset,
    skip,
    selectMode,
    updateSettings,
    restoreDefaults,
    updateSession,
    deleteSession,
  } = usePomodoro();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reportsOpen, setReportsOpen] = useState(false);
  const meta = MODE_META[mode] ?? MODE_META.focus;

  useEffect(() => {
    document.title = `${formatTime(remainingMs)} · ${meta.label} — Pomodoro`;
  }, [remainingMs, meta.label]);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.code !== "Space") return;

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "BUTTON" ||
          target.isContentEditable)
      ) {
        return;
      }

      event.preventDefault();
      if (status === "running") {
        pause();
      } else {
        start();
      }
    }

    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [status, start, pause]);

  const sessionTarget = Math.max(1, settings.sessionsBeforeLongBreak);

  return (
    <div className="relative isolate flex w-full flex-1 flex-col">
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute left-1/3 top-28 -z-10 h-64 w-64 -translate-x-1/2 rounded-full blur-[100px] transition-colors duration-500 ${meta.halo}`}
      />

      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className={`flex h-9 w-9 items-center justify-center rounded-2xl border border-white/10 bg-white/5 ${meta.text}`}
          >
            <ClockIcon />
          </span>
          <div>
            <p className="text-[10px] font-medium uppercase tracking-[0.3em] text-zinc-500">
              Pomodoro
            </p>
            <h1 className="text-lg font-semibold tracking-tight text-white sm:text-xl">
              Focus timer
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="inline-flex h-9 items-center justify-center gap-2 rounded-full border border-white/10 px-4 text-xs font-medium text-zinc-300 transition hover:border-white/20 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 sm:text-sm"
        >
          <GearIcon />
          Settings
        </button>
      </header>

      <MiniReports onOpenReports={() => setReportsOpen(true)} />

      <div className="mt-4 grid flex-1 gap-3 short:mt-3 sm:gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-stretch lg:gap-5">
        <section className="relative flex flex-col justify-between overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03] p-4 shadow-2xl backdrop-blur short:p-3 sm:p-6">
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute left-1/2 top-1/2 h-48 w-48 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-60 blur-[80px] ${meta.halo}`}
          />

          <div
            role="tablist"
            aria-label="Timer mode"
            className="relative grid grid-cols-3 gap-1 rounded-full bg-black/30 p-1"
          >
            {MODES.map((item) => {
              const active = item === mode;
              return (
                <button
                  key={item}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectMode(item)}
                  className={`truncate rounded-full px-2 py-1.5 text-xs font-medium transition sm:py-2 sm:text-sm ${
                    active
                      ? "bg-white/10 text-white shadow-sm"
                      : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                  }`}
                >
                  {MODE_META[item]?.label ?? item}
                </button>
              );
            })}
          </div>

          <div className="relative flex flex-1 flex-col justify-center py-7 short:py-5 sm:py-8">
            <TimerDisplay
              mode={mode}
              status={status}
              remainingMs={remainingMs}
              progress={progress}
            />

            <div className="mt-7 short:mt-5 sm:mt-9">
              <Controls
                mode={mode}
                status={status}
                onStart={start}
                onPause={pause}
                onReset={reset}
                onSkip={skip}
              />
            </div>
          </div>

          <div className="relative mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-white/5 pt-4 short:mt-3 short:pt-3">
            <div className="flex items-center gap-3">
              <span className="text-[11px] text-zinc-500">
                Round {Math.min(cycleCount + 1, sessionTarget)} of{" "}
                {sessionTarget}
              </span>
              <div className="flex items-center gap-1.5">
                {Array.from({ length: sessionTarget }).map((_, index) => (
                  <span
                    key={index}
                    className={`h-2 w-2 rounded-full transition-colors ${
                      index < cycleCount ? meta.dot : "bg-white/10"
                    }`}
                  />
                ))}
              </div>
            </div>
            <span className="text-[11px] text-zinc-500">
              {completedSessions}{" "}
              {completedSessions === 1 ? "session" : "sessions"} completed
            </span>
          </div>
        </section>

        <aside className="grid min-h-0 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-1">
          <TaskInput
            task={task}
            tag={tag}
            onTaskChange={setTask}
            onTagChange={setTag}
          />
          <RecentSessions
            sessions={sessions}
            onUpdate={updateSession}
            onDelete={deleteSession}
          />
        </aside>
      </div>

      <SettingsPanel
        open={settingsOpen}
        settings={settings}
        onChange={updateSettings}
        onRestoreDefaults={restoreDefaults}
        onClose={() => setSettingsOpen(false)}
      />

      <ReportsPanel open={reportsOpen} onClose={() => setReportsOpen(false)} />
    </div>
  );
}

function ClockIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-4 w-4 fill-none stroke-current stroke-[1.8]"
    >
      <circle cx="12" cy="12" r="8.25" />
      <path d="M12 7.5V12l3 1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-4 w-4 fill-none stroke-current stroke-[1.8]"
    >
      <path
        d="M12 15.25a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5Z"
        strokeLinecap="round"
      />
      <path
        d="M19.4 13.5a7.7 7.7 0 0 0 0-3l1.6-1.2-1.8-3.1-1.9.8a7.6 7.6 0 0 0-2.6-1.5L14.4 3h-4.8l-.3 2.5a7.6 7.6 0 0 0-2.6 1.5l-1.9-.8L3 9.3l1.6 1.2a7.7 7.7 0 0 0 0 3L3 14.7l1.8 3.1 1.9-.8a7.6 7.6 0 0 0 2.6 1.5l.3 2.5h4.8l.3-2.5a7.6 7.6 0 0 0 2.6-1.5l1.9.8 1.8-3.1-1.6-1.2Z"
        strokeLinejoin="round"
      />
    </svg>
  );
}
