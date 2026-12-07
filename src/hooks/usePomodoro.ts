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
  cancelTimerCompletion,
  onPowerResume,
  onPowerSuspend,
  onTimerComplete,
  scheduleTimerCompletion,
  setTimerPowerActive,
} from "@/lib/systemTimer";
import {
  type FocusSession,
  type TaskTag,
} from "@/lib/sessions";
import { usePersistentState } from "./usePersistentState";

const EMPTY_SESSIONS: FocusSession[] = [];
const MAX_STORED_SESSIONS = 5000;

function createTimerToken(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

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
  const timerTokenRef = useRef<string | null>(null);
  const finishingRef = useRef(false);
  const suspendAtRef = useRef<number | null>(null);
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
        timerTokenRef.current = createTimerToken();
        deadlineRef.current = Date.now() + nextDuration;
        statusRef.current = "running";
        setStatus("running");
      } else {
        timerTokenRef.current = null;
        deadlineRef.current = null;
        statusRef.current = "idle";
        setStatus("idle");
      }
    },
    [beginFocusSession],
  );

  const finishSession = useCallback((completedAt?: number) => {
    if (finishingRef.current || statusRef.current !== "running") return;

    finishingRef.current = true;
    try {
      const currentMode = modeRef.current;
      const currentSettings = settingsRef.current;
      const scheduledEnd = deadlineRef.current;
      const endedAt =
        typeof completedAt === "number" && Number.isFinite(completedAt)
          ? Math.min(completedAt, Date.now())
          : scheduledEnd !== null
            ? Math.min(Date.now(), scheduledEnd)
            : Date.now();

      const finishedToken = timerTokenRef.current;
      timerTokenRef.current = null;
      deadlineRef.current = null;
      void cancelTimerCompletion(finishedToken ?? undefined);
      void setTimerPowerActive(false);

      if (currentSettings.soundEnabled) {
        playChime(currentSettings.customTuneDataUrl);
      }

      if (currentMode === "focus") {
        const active = activeSessionRef.current;
        const plannedMs = active?.plannedMs ?? durationMs(currentSettings, "focus");
        const elapsedMs = active
          ? active.elapsedMs +
            (active.runStartedAt ? endedAt - active.runStartedAt : 0)
          : plannedMs;
        // Never let a sleep gap inflate a completed pomodoro beyond its plan.
        const duration = Math.max(
          1,
          Math.min(elapsedMs > 0 ? elapsedMs : plannedMs, plannedMs),
        );
        const session: FocusSession = {
          id: `${endedAt}-${Math.random().toString(36).slice(2, 10)}`,
          startedAt: active?.startedAt ?? endedAt - duration,
          endedAt,
          durationMs: duration,
          task:
            active?.task ??
            (typeof taskRef.current === "string"
              ? taskRef.current.trim()
              : ""),
          tag: active?.tag ?? tagRef.current,
        };

        activeSessionRef.current = null;
        setSessions((current) =>
          [...(Array.isArray(current) ? current : []), session].slice(
            -MAX_STORED_SESSIONS,
          ),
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
    } finally {
      finishingRef.current = false;
    }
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

  // Keep the OS awake for as long as a session is running, and mirror the
  // deadline in the main process so IPC can wake the renderer even when the
  // display is off or the page is backgrounded.
  useEffect(() => {
    if (status !== "running") {
      void setTimerPowerActive(false);
      void cancelTimerCompletion(timerTokenRef.current ?? undefined);
      return;
    }

    void setTimerPowerActive(true);
    const token = timerTokenRef.current;
    const deadline = deadlineRef.current;
    if (token && deadline !== null) {
      void scheduleTimerCompletion({ token, deadline });
    }
  }, [status, mode]);

  useEffect(() => {
    return () => {
      void setTimerPowerActive(false);
      void cancelTimerCompletion(timerTokenRef.current ?? undefined);
    };
  }, []);

  useEffect(() => {
    const unsubscribeComplete = onTimerComplete((payload) => {
      const token =
        payload && typeof payload.token === "string" ? payload.token : null;
      if (!token || token !== timerTokenRef.current) return;
      if (statusRef.current !== "running") return;

      const deadline = deadlineRef.current;
      const now = Date.now();
      if (deadline !== null && now < deadline - 100) {
        // A clipped main-process timeout fired early; re-arm for the rest.
        void scheduleTimerCompletion({ token, deadline });
        return;
      }

      setRemainingMs(0);
      finishSession(
        typeof payload?.deadline === "number" ? payload.deadline : undefined,
      );
    });

    const unsubscribeResume = onPowerResume(() => {
      const deadline = deadlineRef.current;
      if (statusRef.current !== "running" || deadline === null) return;

      suspendAtRef.current = null;
      const now = Date.now();

      if (now >= deadline) {
        setRemainingMs(0);
        finishSession(deadline);
        return;
      }

      const left = deadline - now;
      remainingRef.current = left;
      setRemainingMs(left);

      const token = timerTokenRef.current;
      if (token) void scheduleTimerCompletion({ token, deadline });
    });

    const unsubscribeSuspend = onPowerSuspend(() => {
      suspendAtRef.current = Date.now();
    });

    return () => {
      unsubscribeComplete();
      unsubscribeResume();
      unsubscribeSuspend();
    };
  }, [finishSession]);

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
    timerTokenRef.current = createTimerToken();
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

    const token = timerTokenRef.current;
    timerTokenRef.current = null;
    deadlineRef.current = null;
    void cancelTimerCompletion(token ?? undefined);
    void setTimerPowerActive(false);
    statusRef.current = "paused";
    setStatus("paused");
  }, []);

  const reset = useCallback(() => {
    activeSessionRef.current = null;
    const full = durationMs(settingsRef.current, modeRef.current);
    const token = timerTokenRef.current;
    timerTokenRef.current = null;
    deadlineRef.current = null;
    void cancelTimerCompletion(token ?? undefined);
    void setTimerPowerActive(false);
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
