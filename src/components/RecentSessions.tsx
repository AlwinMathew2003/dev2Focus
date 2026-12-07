"use client";

import { useState } from "react";
import { useTaskTags } from "@/hooks/useTaskTags";
import {
  formatDuration,
  sessionTitle,
  type FocusSession,
  type TaskTag,
} from "@/lib/sessions";

interface RecentSessionsProps {
  sessions: FocusSession[];
  onUpdate: (id: string, patch: Partial<Pick<FocusSession, "task" | "tag">>) => void;
  onDelete: (id: string) => void;
}

const RECENT_LIMIT = 8;

export function RecentSessions({ sessions, onUpdate, onDelete }: RecentSessionsProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTask, setEditTask] = useState("");
  const [editTag, setEditTag] = useState<TaskTag>("general");
  const { tags: taskTags, getMeta } = useTaskTags();
  const recent = [...sessions]
    .sort((a, b) => b.endedAt - a.endedAt)
    .slice(0, RECENT_LIMIT);

  return (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03] shadow-2xl backdrop-blur">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/5 px-4 py-3 short:py-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-white">Recent sessions</h2>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            Completed focus blocks
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-white/10 px-2.5 py-0.5 text-[10px] text-zinc-400">
          {sessions.length} total
        </span>
      </div>

      <div className="scroll-slim min-h-0 max-h-64 overflow-y-auto p-2 short:max-h-36">
        {recent.length === 0 ? (
          <p className="m-1 rounded-2xl border border-dashed border-white/10 px-4 py-8 text-center text-xs text-zinc-500">
            Finish a focus session and it will show up here.
          </p>
        ) : (
          <ul className="space-y-1">
            {recent.map((session) => {
              const meta = getMeta(session.tag);
              const endedAt = new Date(session.endedAt);

              return (
                <li
                  key={session.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-transparent px-3 py-2 transition hover:border-white/10 hover:bg-white/[0.03]"
                >
                  {editingId === session.id ? (
                    <form
                      className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        onUpdate(session.id, { task: editTask.trim(), tag: editTag });
                        setEditingId(null);
                      }}
                    >
                      <input
                        autoFocus
                        aria-label="Session task"
                        maxLength={120}
                        value={editTask}
                        onChange={(event) => setEditTask(event.target.value)}
                        className="h-8 min-w-20 flex-1 rounded-lg border border-white/10 bg-black/40 px-2 text-xs text-white outline-none focus:border-white/30"
                      />
                      <select
                        aria-label="Session tag"
                        value={editTag}
                        onChange={(event) => setEditTag(event.target.value as TaskTag)}
                        className="h-8 max-w-24 rounded-lg border border-white/10 bg-zinc-900 px-1 text-[10px] text-zinc-200 outline-none focus:border-white/30"
                      >
                        {taskTags.map((taskTag) => (
                          <option key={taskTag.id} value={taskTag.id}>
                            {taskTag.label || taskTag.id}
                          </option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        className="rounded-md px-1.5 text-[10px] text-emerald-300 hover:bg-white/5"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-md px-1.5 text-[10px] text-zinc-400 hover:bg-white/5"
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${meta.dot}`} />
                        <div className="min-w-0">
                          <p className="truncate text-sm text-zinc-200">
                            {sessionTitle(session)}
                          </p>
                          <p className="mt-0.5 truncate text-[10px] text-zinc-500">
                            {endedAt.toLocaleDateString(undefined, {
                              month: "short",
                              day: "numeric",
                            })}{" "}
                            ·{" "}
                            {endedAt.toLocaleTimeString(undefined, {
                              hour: "numeric",
                              minute: "2-digit",
                            })}{" "}
                            · {meta.label}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-xs font-medium text-zinc-400">
                          {formatDuration(session.durationMs)}
                        </span>
                        <button
                          type="button"
                          aria-label={`Edit ${sessionTitle(session)}`}
                          onClick={() => {
                            setEditingId(session.id);
                            setEditTask(session.task);
                            setEditTag(session.tag);
                          }}
                          className="px-1 text-zinc-600 transition hover:text-sky-300"
                        >
                          ✎
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${sessionTitle(session)}`}
                          onClick={() => onDelete(session.id)}
                          className="px-1 text-zinc-600 transition hover:text-rose-300"
                        >
                          ×
                        </button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
