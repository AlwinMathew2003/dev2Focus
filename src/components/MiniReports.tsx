"use client";

import { useEffect, useState } from "react";
import { usePersistentState } from "@/hooks/usePersistentState";
import { useTaskTags } from "@/hooks/useTaskTags";
import { STORAGE_KEYS } from "@/lib/constants";
import {
  formatDuration,
  sessionsBetween,
  startOfDay,
  startOfMonth,
  startOfWeek,
  summarizeSessions,
  type FocusSession,
  type FocusSummary,
} from "@/lib/sessions";

const EMPTY_SESSIONS: FocusSession[] = [];

interface MiniReportsProps {
  onOpenReports: () => void;
}

interface Metric {
  label: string;
  summary: FocusSummary;
}

export function MiniReports({ onOpenReports }: MiniReportsProps) {
  const { getMeta } = useTaskTags();
  const [sessions] = usePersistentState<FocusSession[]>(
    STORAGE_KEYS.sessions,
    EMPTY_SESSIONS,
  );
  const [metrics, setMetrics] = useState<Metric[]>([]);

  useEffect(() => {
    function refresh() {
      const now = new Date();
      setMetrics([
        {
          label: "Today",
          summary: summarizeSessions(
            sessionsBetween(sessions, startOfDay(now), now),
          ),
        },
        {
          label: "This week",
          summary: summarizeSessions(
            sessionsBetween(sessions, startOfWeek(now), now),
          ),
        },
        {
          label: "This month",
          summary: summarizeSessions(
            sessionsBetween(sessions, startOfMonth(now), now),
          ),
        },
      ]);
    }

    refresh();
    const handle = setInterval(refresh, 60_000);
    return () => clearInterval(handle);
  }, [sessions]);

  return (
    <section className="mt-4 overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03] shadow-xl backdrop-blur sm:mt-5">
      <div className="flex items-center justify-between gap-3 border-b border-white/5 px-4 py-2.5 sm:px-5 sm:py-3">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h2 className="text-sm font-semibold text-white">Focus summary</h2>
          <span className="hidden truncate text-[11px] text-zinc-500 sm:inline">
            Completed sessions only
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenReports}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 px-3 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:border-white/20 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          Full reports
          <ArrowIcon />
        </button>
      </div>

      <div className="grid grid-cols-3 divide-x divide-white/5">
        {metrics.map((metric) => (
          <MetricCell
            key={metric.label}
            label={metric.label}
            summary={metric.summary}
            getMeta={getMeta}
          />
        ))}
      </div>
    </section>
  );
}

function MetricCell({
  label,
  summary,
  getMeta,
}: {
  label: string;
  summary: FocusSummary;
  getMeta: (id: string) => { label: string; dot: string };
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
    <div className="flex flex-col gap-1 px-4 py-2.5 sm:px-5 sm:py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500">
          {label}
        </span>
        <span className="flex items-center gap-1.5 truncate text-[11px] text-zinc-500">
          {summary.topTag ? (
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                getMeta(summary.topTag).dot
              }`}
            />
          ) : null}
          {detail}
        </span>
      </div>
      <p className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
        {formatDuration(summary.totalMs)}
      </p>
    </div>
  );
}

function ArrowIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-3.5 w-3.5 fill-none stroke-current stroke-2"
    >
      <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
