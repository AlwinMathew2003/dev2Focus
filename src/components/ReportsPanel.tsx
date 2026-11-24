"use client";

import { useEffect, useMemo, useState } from "react";
import { usePersistentState } from "@/hooks/usePersistentState";
import { useTaskTags } from "@/hooks/useTaskTags";
import { STORAGE_KEYS } from "@/lib/constants";
import {
  buildDailySeries,
  buildHeatmapWeeks,
  buildMonthlySeries,
  buildWeeklySeries,
  formatDuration,
  sessionTitle,
  sessionsBetween,
  startOfDay,
  startOfMonth,
  startOfWeek,
  summarizeSessions,
  type FocusPoint,
  type FocusSession,
  type FocusSummary,
} from "@/lib/sessions";

const EMPTY_SESSIONS: FocusSession[] = [];

const HEATMAP_CLASSES = [
  "bg-white/[0.06]",
  "bg-rose-900/70",
  "bg-rose-700/80",
  "bg-rose-500/90",
  "bg-rose-300",
] as const;

const DAY_LABELS = ["", "Mon", "", "Wed", "", "Fri", ""];

type Trend = "daily" | "weekly" | "monthly";

const TREND_OPTIONS: { id: Trend; label: string }[] = [
  { id: "daily", label: "Daily" },
  { id: "weekly", label: "Weekly" },
  { id: "monthly", label: "Monthly" },
];

interface ReportsPanelProps {
  open: boolean;
  onClose: () => void;
}

export function ReportsPanel({ open, onClose }: ReportsPanelProps) {
  const [sessions] = usePersistentState<FocusSession[]>(
    STORAGE_KEYS.sessions,
    EMPTY_SESSIONS,
  );
  const [trend, setTrend] = useState<Trend>("daily");
  const { tags: taskTags, getMeta } = useTaskTags();

  useEffect(() => {
    if (!open) return;

    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  const report = useMemo(() => {
    if (!open) return null;

    const now = new Date();
    const todayStart = startOfDay(now);
    const weekStart = startOfWeek(now);
    const monthStart = startOfMonth(now);

    const todaySessions = sessionsBetween(sessions, todayStart, now);
    const weekSessions = sessionsBetween(sessions, weekStart, now);
    const monthSessions = sessionsBetween(sessions, monthStart, now);

    const todaySummary = summarizeSessions(todaySessions);
    const weekSummary = summarizeSessions(weekSessions);
    const monthSummary = summarizeSessions(monthSessions);

    const periodSessions =
      trend === "daily"
        ? todaySessions
        : trend === "weekly"
          ? weekSessions
          : monthSessions;
    const periodSummary = summarizeSessions(periodSessions);
    const periodLabel =
      trend === "daily"
        ? "Today"
        : trend === "weekly"
          ? "This week"
          : "This month";

    const series =
      trend === "daily"
        ? buildDailySeries(sessions, 14, now)
        : trend === "weekly"
          ? buildWeeklySeries(sessions, 8, now)
          : buildMonthlySeries(sessions, 6, now);

    const heatmapWeeks = buildHeatmapWeeks(sessions, now);
    const heatmapDays = heatmapWeeks.flat();
    const heatmapTotalMs = heatmapDays.reduce(
      (total, day) => total + day.minutes * 60_000,
      0,
    );
    const heatmapStart = heatmapDays[0].date.getTime();
    const heatmapSessionCount = sessions.filter(
      (session) => session.endedAt >= heatmapStart,
    ).length;

    const monthLabels: { index: number; label: string }[] = [];
    heatmapWeeks.forEach((week, index) => {
      const firstOfMonth = week.find((day) => day.date.getDate() === 1);
      if (firstOfMonth) {
        monthLabels.push({
          index,
          label: firstOfMonth.date.toLocaleDateString(undefined, {
            month: "short",
          }),
        });
      }
    });
    if (monthLabels.length === 0 || monthLabels[0].index > 2) {
      monthLabels.unshift({
        index: 0,
        label: heatmapWeeks[0][0].date.toLocaleDateString(undefined, {
          month: "short",
        }),
      });
    }
    const monthLabelByIndex = new Map(
      monthLabels.map((entry) => [entry.index, entry.label]),
    );

    const tagRows = taskTags.map((tag) => ({
      tag: tag.id,
      ms: periodSummary.byTag[tag.id] ?? 0,
    }))
      .filter((row) => row.ms > 0)
      .sort((a, b) => b.ms - a.ms);
    const maxTagMs = tagRows[0]?.ms ?? 1;

    const recentSessions = [...sessions]
      .sort((a, b) => b.endedAt - a.endedAt)
      .slice(0, 8);

    return {
      todaySummary,
      weekSummary,
      monthSummary,
      periodSummary,
      periodLabel,
      series,
      heatmapWeeks,
      heatmapTotalMs,
      heatmapSessionCount,
      monthLabelByIndex,
      tagRows,
      maxTagMs,
      recentSessions,
      totalSessionCount: sessions.length,
    };
  }, [open, sessions, trend, taskTags]);

  if (!open || !report) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 backdrop-blur-sm sm:items-center sm:p-4"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reports-title"
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-white/10 bg-zinc-900/95 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-4 sm:gap-4 sm:px-6 sm:py-5">
          <div className="min-w-0">
            <h2
              id="reports-title"
              className="text-lg font-semibold text-white"
            >
              Focus reports
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400 sm:text-sm">
              Daily, weekly, and monthly focus time. Only completed pomodoros
              are recorded.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reports"
            className="shrink-0 rounded-full border border-white/10 p-2 text-zinc-400 transition hover:border-white/20 hover:text-white"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <SummaryCard label="Today" summary={report.todaySummary} getMeta={getMeta} />
            <SummaryCard label="This week" summary={report.weekSummary} getMeta={getMeta} />
            <SummaryCard label="This month" summary={report.monthSummary} getMeta={getMeta} />
          </div>

          <section className="mt-4 rounded-2xl border border-white/10 bg-white/[0.02] p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Focus activity
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Last 12 months · {formatDuration(report.heatmapTotalMs)} across{" "}
                  {report.heatmapSessionCount}{" "}
                  {report.heatmapSessionCount === 1 ? "session" : "sessions"}
                </p>
              </div>
              <div className="flex items-center gap-1.5 text-[10px] text-zinc-500">
                <span>Less</span>
                {HEATMAP_CLASSES.map((className) => (
                  <span
                    key={className}
                    className={`h-[10px] w-[10px] rounded-[2px] ${className}`}
                  />
                ))}
                <span>More</span>
              </div>
            </div>

            <div className="mt-4 flex gap-2">
              <div className="flex shrink-0 flex-col gap-[2px] pt-[14px] text-[9px] leading-[10px] text-zinc-500">
                {DAY_LABELS.map((label, index) => (
                  <span key={index} className="h-[10px]">
                    {label}
                  </span>
                ))}
              </div>
              <div className="min-w-0 flex-1 overflow-x-auto pb-1">
                <div className="inline-flex gap-[2px]">
                  {report.heatmapWeeks.map((week, weekIndex) => {
                    const monthLabel =
                      report.monthLabelByIndex.get(weekIndex);

                    return (
                      <div
                        key={week[0].key}
                        className="flex flex-col gap-[2px]"
                      >
                        <div className="relative h-3 w-[10px]">
                          {monthLabel ? (
                            <span className="absolute left-0 top-0 whitespace-nowrap text-[9px] leading-[10px] text-zinc-500">
                              {monthLabel}
                            </span>
                          ) : null}
                        </div>
                        {week.map((day) => (
                          <div
                            key={day.key}
                            title={
                              day.minutes > 0
                                ? `${day.date.toLocaleDateString(undefined, {
                                    weekday: "short",
                                    month: "short",
                                    day: "numeric",
                                    year: "numeric",
                                  })}: ${formatDuration(day.minutes * 60_000)} focused`
                                : `${day.date.toLocaleDateString(undefined, {
                                    weekday: "short",
                                    month: "short",
                                    day: "numeric",
                                    year: "numeric",
                                  })}: no focus`
                            }
                            aria-label={
                              day.minutes > 0
                                ? `${day.minutes} focus minutes on ${day.key}`
                                : `No focus on ${day.key}`
                            }
                            className={`h-[10px] w-[10px] rounded-[2px] transition hover:ring-1 hover:ring-white/40 ${HEATMAP_CLASSES[day.level]}`}
                          />
                        ))}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          <section className="mt-4 rounded-2xl border border-white/10 bg-white/[0.02] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Focus trend
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500">
                  {report.periodLabel}:{" "}
                  {formatDuration(report.periodSummary.totalMs)}
                </p>
              </div>
              <div className="flex gap-1 rounded-full border border-white/10 bg-black/30 p-1">
                {TREND_OPTIONS.map((option) => {
                  const active = option.id === trend;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setTrend(option.id)}
                      className={`rounded-full px-3 py-1.5 text-[11px] font-medium transition ${
                        active
                          ? "bg-white/10 text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <TrendChart points={report.series} />
          </section>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Time by tag
                  </h3>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    {report.periodLabel}
                  </p>
                </div>
                <span className="text-xs font-semibold text-zinc-300">
                  {formatDuration(report.periodSummary.totalMs)}
                </span>
              </div>

              {report.tagRows.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-xs text-zinc-500">
                  No focus time in this period yet.
                </p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {report.tagRows.map((row) => {
                    const meta = getMeta(row.tag);
                    return (
                      <li key={row.tag}>
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="flex items-center gap-2 text-zinc-300">
                            <span
                              className={`h-2 w-2 rounded-full ${meta.dot}`}
                            />
                            {meta.label}
                          </span>
                          <span className="text-zinc-400">
                            {formatDuration(row.ms)}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/5">
                          <div
                            className={`h-full rounded-full ${meta.bar}`}
                            style={{
                              width: `${Math.max(
                                4,
                                (row.ms / report.maxTagMs) * 100,
                              )}%`,
                            }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-white">
                  Recent sessions
                </h3>
                <span className="text-xs text-zinc-500">
                  {report.totalSessionCount} total
                </span>
              </div>

              {report.recentSessions.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-xs text-zinc-500">
                  Finish a focus session and it will show up here.
                </p>
              ) : (
                <ul className="mt-4 space-y-2">
                  {report.recentSessions.map((session) => {
                    const meta = getMeta(session.tag);
                    return (
                      <li
                        key={session.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-black/20 px-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm text-zinc-200">
                            {sessionTitle(session)}
                          </p>
                          <p className="mt-0.5 text-[11px] text-zinc-500">
                            {new Date(session.endedAt).toLocaleDateString(
                              undefined,
                              { month: "short", day: "numeric" },
                            )}{" "}
                            ·{" "}
                            {new Date(session.endedAt).toLocaleTimeString(
                              undefined,
                              { hour: "numeric", minute: "2-digit" },
                            )}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            className={`hidden rounded-full border px-2 py-0.5 text-[10px] sm:inline ${meta.badge}`}
                          >
                            {meta.label}
                          </span>
                          <span className="text-xs font-semibold text-zinc-300">
                            {formatDuration(session.durationMs)}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  summary,
  getMeta,
}: {
  label: string;
  summary: FocusSummary;
  getMeta: (id: string) => { label: string };
}) {
  const detail =
    summary.sessionCount === 0
      ? "No focus yet"
      : `${summary.sessionCount} ${
          summary.sessionCount === 1 ? "session" : "sessions"
        }${
          summary.topTag
            ? ` · ${getMeta(summary.topTag).label}`
            : ""
        }`;

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
        {label}
      </p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-white">
        {formatDuration(summary.totalMs)}
      </p>
      <p className="mt-1 text-xs text-zinc-500">{detail}</p>
    </div>
  );
}

function TrendChart({ points }: { points: FocusPoint[] }) {
  const max = Math.max(1, ...points.map((point) => point.minutes));

  return (
    <div className="mt-4 flex h-32 items-end gap-1 sm:mt-5 sm:h-40 sm:gap-1.5">
      {points.map((point) => {
        const height =
          point.minutes > 0 ? Math.max(6, (point.minutes / max) * 100) : 2;

        return (
          <div
            key={`${point.title}-${point.label}`}
            className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
          >
            <div className="flex w-full flex-1 items-end">
              <div
                title={`${point.title}: ${formatDuration(
                  point.minutes * 60_000,
                )}`}
                style={{ height: `${height}%` }}
                className={`w-full rounded-t-[4px] transition ${
                  point.minutes > 0
                    ? "bg-gradient-to-t from-rose-700 via-rose-500 to-rose-300"
                    : "bg-white/5"
                }`}
              />
            </div>
            <span className="w-full truncate text-center text-[9px] text-zinc-500">
              {point.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function CloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-4 w-4 fill-none stroke-current stroke-2"
    >
      <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
    </svg>
  );
}
