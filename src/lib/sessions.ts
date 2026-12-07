export const DEFAULT_TASK_TAGS = [
  "general",
  "study",
  "work",
  "personal",
  "health",
  "creative",
] as const;

export const TASK_TAGS = [...DEFAULT_TASK_TAGS];

export type TaskTag = string;

export interface TaskTagMeta {
  id: string;
  label: string;
  dot: string;
  badge: string;
  bar: string;
}

export const TASK_TAG_META: Record<string, Omit<TaskTagMeta, "id">> = {
  general: {
    label: "General",
    dot: "bg-zinc-400",
    badge: "border-zinc-400/25 bg-zinc-400/10 text-zinc-300",
    bar: "bg-zinc-400",
  },
  study: {
    label: "Study",
    dot: "bg-sky-400",
    badge: "border-sky-400/25 bg-sky-400/10 text-sky-300",
    bar: "bg-sky-400",
  },
  work: {
    label: "Work",
    dot: "bg-amber-400",
    badge: "border-amber-400/25 bg-amber-400/10 text-amber-300",
    bar: "bg-amber-400",
  },
  personal: {
    label: "Personal",
    dot: "bg-emerald-400",
    badge: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
    bar: "bg-emerald-400",
  },
  health: {
    label: "Health",
    dot: "bg-rose-400",
    badge: "border-rose-400/25 bg-rose-400/10 text-rose-300",
    bar: "bg-rose-400",
  },
  creative: {
    label: "Creative",
    dot: "bg-violet-400",
    badge: "border-violet-400/25 bg-violet-400/10 text-violet-300",
    bar: "bg-violet-400",
  },
};

export const DEFAULT_TASK_TAG_META_WITH_IDS: TaskTagMeta[] = Object.entries(
  TASK_TAG_META,
).map(([id, meta]) => ({ id, ...meta }));

export function builtInTaskTagMeta(
  id: string,
): Omit<TaskTagMeta, "id"> | undefined {
  return Object.prototype.hasOwnProperty.call(TASK_TAG_META, id)
    ? TASK_TAG_META[id]
    : undefined;
}

export function taskTagMeta(id: string, tags: readonly TaskTagMeta[]): TaskTagMeta {
  const normalizedId =
    typeof id === "string" && id.trim() ? id.trim() : "general";
  const list = Array.isArray(tags) ? tags : [];
  const found = list.find(
    (tag) => tag && typeof tag.id === "string" && tag.id === normalizedId,
  );
  const base = builtInTaskTagMeta(normalizedId) ?? TASK_TAG_META.general;

  if (found) {
    return {
      id: normalizedId,
      label:
        typeof found.label === "string" && found.label.trim()
          ? found.label
          : normalizedId,
      dot: typeof found.dot === "string" && found.dot ? found.dot : base.dot,
      badge:
        typeof found.badge === "string" && found.badge
          ? found.badge
          : base.badge,
      bar: typeof found.bar === "string" && found.bar ? found.bar : base.bar,
    };
  }

  // Unknown or deleted tag ids still render as a valid "General" tag instead
  // of leaving `.label` on undefined and crashing the React tree.
  return { id: normalizedId, ...base };
}

export interface FocusSession {
  id: string;
  startedAt: number;
  endedAt: number;
  durationMs: number;
  task: string;
  tag: TaskTag;
}

export interface TaskItem {
  id: string;
  title: string;
  tag: TaskTag;
  completed: boolean;
  createdAt: number;
  updatedAt: number;
}

export function isTaskTag(value: unknown): value is TaskTag {
  return (
    typeof value === "string" &&
    (TASK_TAGS as readonly string[]).includes(value)
  );
}

export function sessionTitle(session: FocusSession): string {
  const task = typeof session?.task === "string" ? session.task.trim() : "";
  if (task) return task;

  const tagId =
    typeof session?.tag === "string" && session.tag.trim()
      ? session.tag
      : "general";
  const label = builtInTaskTagMeta(tagId)?.label ?? "General";
  return `${label} session`;
}

export function startOfDay(input: Date | number): Date {
  const date = new Date(input);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(input: Date, amount: number): Date {
  const date = new Date(input);
  date.setDate(date.getDate() + amount);
  return date;
}

export function startOfWeek(input: Date): Date {
  const date = startOfDay(input);
  return addDays(date, -date.getDay());
}

export function startOfMonth(input: Date): Date {
  const date = new Date(input);
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function addMonths(input: Date, amount: number): Date {
  return new Date(input.getFullYear(), input.getMonth() + amount, 1);
}

export function dayKey(input: Date | number): string {
  const date = new Date(input);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

export function sessionsBetween(
  sessions: FocusSession[],
  start: Date,
  end: Date,
): FocusSession[] {
  const from = start.getTime();
  const to = end.getTime();
  return sessions.filter(
    (session) => session.endedAt >= from && session.endedAt < to,
  );
}

export function totalFocusMs(sessions: FocusSession[]): number {
  return sessions.reduce((total, session) => total + session.durationMs, 0);
}

export interface FocusSummary {
  totalMs: number;
  sessionCount: number;
  byTag: Record<TaskTag, number>;
  topTag: TaskTag | null;
}

export function summarizeSessions(sessions: FocusSession[]): FocusSummary {
  const byTag = Object.create(null) as Record<TaskTag, number>;
  for (const tag of TASK_TAGS) byTag[tag] = 0;

  let totalMs = 0;
  for (const session of sessions) {
    const durationMs =
      typeof session?.durationMs === "number" &&
      Number.isFinite(session.durationMs) &&
      session.durationMs > 0
        ? session.durationMs
        : 0;
    const tag =
      typeof session?.tag === "string" && session.tag.trim()
        ? session.tag
        : "general";

    totalMs += durationMs;
    byTag[tag] = (byTag[tag] ?? 0) + durationMs;
  }

  let topTag: TaskTag | null = null;
  for (const tag of Object.keys(byTag)) {
    if (byTag[tag] > 0 && (topTag === null || byTag[tag] > byTag[topTag])) {
      topTag = tag;
    }
  }

  return {
    totalMs,
    sessionCount: Array.isArray(sessions) ? sessions.length : 0,
    byTag,
    topTag,
  };
}

export function formatDuration(milliseconds: number): string {
  const totalMinutes = Math.round(milliseconds / 60_000);
  if (totalMinutes < 1) return "0m";
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

export interface HeatmapDay {
  date: Date;
  key: string;
  minutes: number;
  level: HeatLevel;
}

export function heatLevel(minutes: number): HeatLevel {
  if (minutes <= 0) return 0;
  if (minutes < 25) return 1;
  if (minutes < 50) return 2;
  if (minutes < 90) return 3;
  return 4;
}

export function buildHeatmapWeeks(
  sessions: FocusSession[],
  endDate: Date = new Date(),
): HeatmapDay[][] {
  const currentWeekStart = startOfWeek(endDate);
  const firstWeekStart = addDays(currentWeekStart, -52 * 7);
  const rangeEnd = addDays(currentWeekStart, 7);
  const from = firstWeekStart.getTime();
  const to = rangeEnd.getTime();

  const totals = new Map<string, number>();
  for (const session of sessions) {
    if (session.endedAt < from || session.endedAt >= to) continue;
    const key = dayKey(session.endedAt);
    totals.set(key, (totals.get(key) ?? 0) + session.durationMs);
  }

  const weeks: HeatmapDay[][] = [];
  for (let week = 0; week < 53; week += 1) {
    const days: HeatmapDay[] = [];
    for (let day = 0; day < 7; day += 1) {
      const date = addDays(firstWeekStart, week * 7 + day);
      const minutes = Math.round((totals.get(dayKey(date)) ?? 0) / 60_000);
      days.push({
        date,
        key: dayKey(date),
        minutes,
        level: heatLevel(minutes),
      });
    }
    weeks.push(days);
  }

  return weeks;
}

export interface FocusPoint {
  label: string;
  title: string;
  minutes: number;
}

export function buildDailySeries(
  sessions: FocusSession[],
  days = 14,
  endDate: Date = new Date(),
): FocusPoint[] {
  const lastDay = startOfDay(endDate);
  const points: FocusPoint[] = [];

  for (let index = days - 1; index >= 0; index -= 1) {
    const day = addDays(lastDay, -index);
    const next = addDays(day, 1);
    const total = totalFocusMs(sessionsBetween(sessions, day, next));

    points.push({
      label: day.toLocaleDateString(undefined, { day: "numeric" }),
      title: day.toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
      }),
      minutes: Math.round(total / 60_000),
    });
  }

  return points;
}

export function buildWeeklySeries(
  sessions: FocusSession[],
  weeks = 8,
  endDate: Date = new Date(),
): FocusPoint[] {
  const currentWeek = startOfWeek(endDate);
  const points: FocusPoint[] = [];

  for (let index = weeks - 1; index >= 0; index -= 1) {
    const weekStart = addDays(currentWeek, -index * 7);
    const weekEnd = addDays(weekStart, 7);
    const total = totalFocusMs(sessionsBetween(sessions, weekStart, weekEnd));

    points.push({
      label: weekStart.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      }),
      title: `Week of ${weekStart.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })}`,
      minutes: Math.round(total / 60_000),
    });
  }

  return points;
}

export function buildMonthlySeries(
  sessions: FocusSession[],
  months = 6,
  endDate: Date = new Date(),
): FocusPoint[] {
  const currentMonth = startOfMonth(endDate);
  const points: FocusPoint[] = [];

  for (let index = months - 1; index >= 0; index -= 1) {
    const monthStart = addMonths(currentMonth, -index);
    const monthEnd = addMonths(monthStart, 1);
    const total = totalFocusMs(sessionsBetween(sessions, monthStart, monthEnd));

    points.push({
      label: monthStart.toLocaleDateString(undefined, { month: "short" }),
      title: monthStart.toLocaleDateString(undefined, {
        month: "long",
        year: "numeric",
      }),
      minutes: Math.round(total / 60_000),
    });
  }

  return points;
}
