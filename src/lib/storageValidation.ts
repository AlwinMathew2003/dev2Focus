import { DEFAULT_SETTINGS, STORAGE_KEYS, type Settings } from "./constants";
import {
  builtInTaskTagMeta,
  DEFAULT_TASK_TAG_META_WITH_IDS,
  type FocusSession,
  type TaskItem,
  type TaskTagMeta,
} from "./sessions";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asText(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function clampNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  const number = asFiniteNumber(value, fallback);
  return Math.min(max, Math.max(min, Math.round(number)));
}

function cloneFallback<T>(fallback: T): T {
  if (Array.isArray(fallback)) {
    return fallback.map((item) =>
      isRecord(item) ? { ...item } : item,
    ) as T;
  }
  return (isRecord(fallback) ? { ...fallback } : fallback) as T;
}

function sanitizeSettings(value: unknown): Settings {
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

function sanitizeTaskTags(
  value: unknown,
  fallback: TaskTagMeta[] | undefined,
): TaskTagMeta[] {
  const safeFallback = Array.isArray(fallback)
    ? fallback
    : DEFAULT_TASK_TAG_META_WITH_IDS;

  if (!Array.isArray(value)) {
    return cloneFallback(safeFallback);
  }

  const seen = new Set<string>();
  const tags: TaskTagMeta[] = [];

  for (const item of value) {
    if (!isRecord(item)) continue;

    const id = asText(item.id).trim();
    if (!id || seen.has(id)) continue;

    const base =
      builtInTaskTagMeta(id) ?? builtInTaskTagMeta("general")!;
    seen.add(id);
    tags.push({
      id,
      label: asText(item.label).trim() || id,
      dot: asText(item.dot) || base.dot,
      badge: asText(item.badge) || base.badge,
      bar: asText(item.bar) || base.bar,
    });
  }

  if (value.length > 0 && tags.length === 0) {
    return cloneFallback(safeFallback);
  }

  return tags;
}

function sanitizeSessions(value: unknown): FocusSession[] {
  if (!Array.isArray(value)) return [];

  const sessions: FocusSession[] = [];

  for (const item of value) {
    if (!isRecord(item)) continue;

    const endedAt = asFiniteNumber(item.endedAt, NaN);
    const durationMs = asFiniteNumber(item.durationMs, NaN);
    if (!Number.isFinite(endedAt) || !Number.isFinite(durationMs)) continue;
    if (durationMs <= 0) continue;

    sessions.push({
      id: asText(item.id).trim() || `${endedAt}-${sessions.length}`,
      startedAt: asFiniteNumber(item.startedAt, endedAt - durationMs),
      endedAt,
      durationMs,
      task: asText(item.task),
      tag: asText(item.tag).trim() || "general",
    });
  }

  return sessions;
}

function sanitizeTasks(value: unknown): TaskItem[] {
  if (!Array.isArray(value)) return [];

  const tasks: TaskItem[] = [];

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

function sanitizeCompletedSessions(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.floor(value);
}

/**
 * Normalize every persisted value before it reaches React. Corrupted local
 * files therefore render as defaults instead of throwing inside the tree.
 */
export function sanitizeStoredValue<T>(
  key: string,
  value: unknown,
  fallback: T,
): T {
  switch (key) {
    case STORAGE_KEYS.settings:
      return sanitizeSettings(value) as T;
    case STORAGE_KEYS.completedSessions:
      return sanitizeCompletedSessions(value) as T;
    case STORAGE_KEYS.sessions:
      return sanitizeSessions(value) as T;
    case STORAGE_KEYS.tasks:
      return sanitizeTasks(value) as T;
    case STORAGE_KEYS.taskTags:
      return sanitizeTaskTags(
        value,
        Array.isArray(fallback)
          ? (fallback as TaskTagMeta[])
          : DEFAULT_TASK_TAG_META_WITH_IDS,
      ) as T;
    default:
      return cloneFallback(fallback);
  }
}
