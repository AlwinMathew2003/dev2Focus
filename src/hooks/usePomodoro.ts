"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_SETTINGS,
  STORAGE_KEYS,
  durationMs,
  type Mode,
  type Settings,
  type TimerStatus,
} from "@/lib/constants";
import { playChime } from "@/lib/sound";
import {
  breakOverlayPayload,
  showBreakOverlay,
} from "@/lib/breakOverlay";
import {
  type FocusSession,
  type TaskTag,
} from "@/lib/sessions";
import { usePersistentState } from "./usePersistentState";

const EMPTY_SESSIONS: FocusSession[] = [];
const MAX_STORED_SESSIONS = 5000;

interface ActiveFocusSession {
  startedAt: number;
  plannedMs: number;
  elapsedMs: number;
  runStartedAt: number | null;
  task: string;
  tag: TaskTag;
}

export function usePomodoro() {
  const [storedSettings, setSettings] = usePersistentState<Settings>(
    STORAGE_KEYS.settings,
    DEFAULT_SETTINGS,
  );
  const settings: Settings = useMemo(
    () => ({ ...DEFAULT_SETTINGS, ...storedSettings }),
    [storedSettings],
  );
  const [completedSessions, setCompletedSessions] = usePersistentState<number>(
    STORAGE_KEYS.completedSessions,
    0,
  );
  const [sessions, setSessions] = usePersistentState<FocusSession[]>(
    STORAGE_KEYS.sessions,
    EMPTY_SESSIONS,
  );

  const [mode, setMode] = useState<Mode>("focus");
  const [status, setStatus] = useState<TimerStatus>("idle");
  const [remainingMs, setRemainingMs] = useState(() =>
    durationMs(DEFAULT_SETTINGS, "focus"),
  );
  const [cycleCount, setCycleCount] = useState(0);
  const [task, setTaskState] = useState("");
  const [tag, setTagState] = useState<TaskTag>("general");

  const deadlineRef = useRef<number | null>(null);
  const tickerRef = useRef<number | null>(null);
  const remainingRef = useRef(remainingMs);
  const settingsRef = useRef(settings);
  const modeRef = useRef(mode);
  const cycleRef = useRef(cycleCount);
  const statusRef = useRef(status);
  const taskRef = useRef(task);
  const tagRef = useRef<TaskTag>(tag);
  const activeSessionRef = useRef<ActiveFocusSession | null>(null);

  useEffect(() => {
    remainingRef.current = remainingMs;
  }, [remainingMs]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    cycleRef.current = cycleCount;
  }, [cycleCount]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const clearTicker = useCallback(() => {
    if (tickerRef.current !== null) {
      window.clearInterval(tickerRef.current);
      tickerRef.current = null;
    }
  }, []);

  const beginFocusSession = useCallback(() => {
    if (modeRef.current !== "focus") return;
    const now = Date.now();
    activeSessionRef.current = {
      startedAt: now,
      plannedMs: durationMs(settingsRef.current, "focus"),
      elapsedMs: 0,
      runStartedAt: now,
      task: taskRef.current.trim(),
      tag: tagRef.current,
    };
  }, []);

  const setTask = useCallback((value: string) => {
    taskRef.current = value;
    setTaskState(value);
    if (activeSessionRef.current) {
      activeSessionRef.current.task = value.trim();
    }
  }, []);

  const setTag = useCallback((value: TaskTag) => {
    tagRef.current = value;
    setTagState(value);
    if (activeSessionRef.current) {
      activeSessionRef.current.tag = value;
    }
  }, []);

  const switchMode = useCallback(
    (nextMode: Mode, autoStart: boolean) => {
      activeSessionRef.current = null;
      const nextDuration = durationMs(settingsRef.current, nextMode);
      modeRef.current = nextMode;
      remainingRef.current = nextDuration;
      setMode(nextMode);
      setRemainingMs(nextDuration);

      if (autoStart) {
        if (nextMode === "focus") beginFocusSession();
        deadlineRef.current = Date.now() + nextDuration;
        statusRef.current = "running";
        setStatus("running");
      } else {
        deadlineRef.current = null;
        statusRef.current = "idle";
        setStatus("idle");
      }
    },
    [beginFocusSession],
  );

  const finishSession = useCallback(() => {
    const currentMode = modeRef.current;
    const currentSettings = settingsRef.current;

    deadlineRef.current = null;

    if (currentSettings.soundEnabled) {
      playChime(currentSettings.customTuneDataUrl);
    }

    if (currentMode === "focus") {
      const endedAt = Date.now();
      const active = activeSessionRef.current;
      const elapsedMs = active
        ? active.elapsedMs + (active.runStartedAt ? endedAt - active.runStartedAt : 0)
        : durationMs(currentSettings, "focus");
      const duration = elapsedMs > 0
        ? elapsedMs
        : active?.plannedMs ?? durationMs(currentSettings, "focus");
      const session: FocusSession = {
        id: `${endedAt}-${Math.random().toString(36).slice(2, 10)}`,
        startedAt: active?.startedAt ?? endedAt - duration,
        endedAt,
        durationMs: duration,
        task: active?.task ?? taskRef.current.trim(),
        tag: active?.tag ?? tagRef.current,
      };

      activeSessionRef.current = null;
      setSessions((current) =>
        [...current, session].slice(-MAX_STORED_SESSIONS),
      );
      setCompletedSessions((count) => count + 1);

      const nextCycle = cycleRef.current + 1;
      const longBreakDue =
        nextCycle >= Math.max(1, currentSettings.sessionsBeforeLongBreak);

      if (longBreakDue) {
        cycleRef.current = 0;
        setCycleCount(0);
      } else {
        cycleRef.current = nextCycle;
        setCycleCount(nextCycle);
      }

      const breakMode: Mode = longBreakDue ? "longBreak" : "shortBreak";

      if (currentSettings.desktopReminders) {
        void showBreakOverlay(breakOverlayPayload(breakMode));
      }

      switchMode(breakMode, currentSettings.autoStartBreaks);
      return;
    }

    switchMode("focus", currentSettings.autoStartFocus);
  }, [setCompletedSessions, setSessions, switchMode]);

  useEffect(() => {
    if (status !== "running") {
      clearTicker();
      return;
    }

    tickerRef.current = window.setInterval(() => {
      const deadline = deadlineRef.current;
      if (deadline === null) return;

      const left = deadline - Date.now();
      if (left <= 0) {
        setRemainingMs(0);
        finishSession();
        return;
      }

      setRemainingMs(left);
    }, 200);

    return clearTicker;
  }, [status, clearTicker, finishSession]);

  const start = useCallback(() => {
    if (statusRef.current === "running") return;
    if (modeRef.current === "focus") {
      if (!activeSessionRef.current) {
        beginFocusSession();
      } else {
        activeSessionRef.current.runStartedAt = Date.now();
      }
    }
    const nextRemaining =
      statusRef.current === "idle" || remainingRef.current <= 0
        ? durationMs(settingsRef.current, modeRef.current)
        : remainingRef.current;

    remainingRef.current = nextRemaining;
    deadlineRef.current = Date.now() + nextRemaining;
    setRemainingMs(nextRemaining);
    statusRef.current = "running";
    setStatus("running");
  }, [beginFocusSession]);

  const pause = useCallback(() => {
    if (statusRef.current !== "running") return;
    const deadline = deadlineRef.current;

    if (modeRef.current === "focus" && activeSessionRef.current?.runStartedAt) {
      const now = Date.now();
      activeSessionRef.current.elapsedMs += now - activeSessionRef.current.runStartedAt;
      activeSessionRef.current.runStartedAt = null;
    }

    if (deadline !== null) {
      const left = Math.max(0, deadline - Date.now());
      remainingRef.current = left;
      setRemainingMs(left);
    }

    deadlineRef.current = null;
    statusRef.current = "paused";
    setStatus("paused");
  }, []);

  const reset = useCallback(() => {
    activeSessionRef.current = null;
    const full = durationMs(settingsRef.current, modeRef.current);
    deadlineRef.current = null;
    remainingRef.current = full;
    setRemainingMs(full);
    statusRef.current = "idle";
    setStatus("idle");
  }, []);

  const skip = useCallback(() => {
    activeSessionRef.current = null;
    if (modeRef.current === "focus") {
      switchMode("shortBreak", false);
    } else {
      switchMode("focus", false);
    }
  }, [switchMode]);

  const selectMode = useCallback((nextMode: Mode) => {
    activeSessionRef.current = null;
    const full = durationMs(settingsRef.current, nextMode);
    deadlineRef.current = null;
    modeRef.current = nextMode;
    remainingRef.current = full;
    setMode(nextMode);
    setRemainingMs(full);
    statusRef.current = "idle";
    setStatus("idle");
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      setSettings((current) => ({
        ...DEFAULT_SETTINGS,
        ...current,
        ...patch,
      }));
    },
    [setSettings],
  );

  const restoreDefaults = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
  }, [setSettings]);

  const updateSession = useCallback(
    (id: string, patch: Partial<Pick<FocusSession, "task" | "tag">>) => {
      setSessions((current) =>
        current.map((session) =>
          session.id === id ? { ...session, ...patch } : session,
        ),
      );
    },
    [setSessions],
  );

  const deleteSession = useCallback(
    (id: string) => {
      setSessions((current) => current.filter((session) => session.id !== id));
    },
    [setSessions],
  );

  const totalMs = durationMs(settings, mode);
  const displayRemainingMs = status === "idle" ? totalMs : remainingMs;
  const progress = totalMs > 0 ? displayRemainingMs / totalMs : 0;

  return {
    mode,
    status,
    remainingMs: displayRemainingMs,
    totalMs,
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
  };
}
