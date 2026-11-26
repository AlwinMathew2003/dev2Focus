export const MODES = ["focus", "shortBreak", "longBreak"] as const;

export type Mode = (typeof MODES)[number];

export type TimerStatus = "idle" | "running" | "paused";

export interface Settings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  sessionsBeforeLongBreak: number;
  autoStartBreaks: boolean;
  autoStartFocus: boolean;
  soundEnabled: boolean;
  customTuneDataUrl: string;
  customTuneName: string;
  desktopReminders: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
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

export const STORAGE_KEYS = {
  settings: "promodoro:settings",
  completedSessions: "promodoro:completed-sessions",
  sessions: "promodoro:focus-sessions",
  tasks: "promodoro:tasks",
  taskTags: "promodoro:task-tags",
} as const;

const minutesKey: Record<
  Mode,
  "focusMinutes" | "shortBreakMinutes" | "longBreakMinutes"
> = {
  focus: "focusMinutes",
  shortBreak: "shortBreakMinutes",
  longBreak: "longBreakMinutes",
};

export function durationMs(settings: Settings, mode: Mode): number {
  const minutes = Math.max(1, Math.round(settings[minutesKey[mode]]));
  return minutes * 60 * 1000;
}

interface ModeMeta {
  label: string;
  tagline: string;
  text: string;
  ring: string;
  button: string;
  dot: string;
  halo: string;
  bar: string;
}

export const MODE_META: Record<Mode, ModeMeta> = {
  focus: {
    label: "Focus",
    tagline: "Time to concentrate",
    text: "text-rose-300",
    ring: "stroke-rose-500",
    button: "bg-rose-500 hover:bg-rose-400",
    dot: "bg-rose-400",
    halo: "bg-rose-500/20",
    bar: "bg-rose-500",
  },
  shortBreak: {
    label: "Short break",
    tagline: "Stretch and breathe",
    text: "text-emerald-300",
    ring: "stroke-emerald-500",
    button: "bg-emerald-500 hover:bg-emerald-400",
    dot: "bg-emerald-400",
    halo: "bg-emerald-500/20",
    bar: "bg-emerald-500",
  },
  longBreak: {
    label: "Long break",
    tagline: "Step away for a while",
    text: "text-sky-300",
    ring: "stroke-sky-500",
    button: "bg-sky-500 hover:bg-sky-400",
    dot: "bg-sky-400",
    halo: "bg-sky-500/20",
    bar: "bg-sky-500",
  },
};
