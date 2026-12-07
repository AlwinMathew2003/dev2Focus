"use client";

import { useState } from "react";
import { usePersistentState } from "@/hooks/usePersistentState";
import { STORAGE_KEYS } from "@/lib/constants";
import { useTaskTags } from "@/hooks/useTaskTags";
import type { TaskTag, TaskItem } from "@/lib/sessions";

interface TaskInputProps {
  task: string;
  tag: TaskTag;
  onTaskChange: (value: string) => void;
  onTagChange: (value: TaskTag) => void;
}

const EMPTY_TASKS: TaskItem[] = [];

export function TaskInput({
  task,
  tag,
  onTaskChange,
  onTagChange,
}: TaskInputProps) {
  const [tasks, setTasks] = usePersistentState<TaskItem[]>(
    STORAGE_KEYS.tasks,
    EMPTY_TASKS,
  );
  const { tags: taskTags, getMeta } = useTaskTags();
  const [draft, setDraft] = useState("");
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [editTag, setEditTag] = useState<TaskTag>(tag);
  const activeMeta = getMeta(tag);

  const addTask = () => {
    const title = draft.trim();
    if (!title) return;
    onTaskChange(title);
    const now = Date.now();
    setTasks((current) => [
      ...current,
      {
        id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
        title,
        tag,
        completed: false,
        createdAt: now,
        updatedAt: now,
      },
    ]);
    setDraft("");
  };

  const toggleTask = (id: string) => {
    setTasks((current) =>
      current.map((item) =>
        item.id === id
          ? { ...item, completed: !item.completed, updatedAt: Date.now() }
          : item,
      ),
    );
  };

  const removeTask = (id: string) => {
    setTasks((current) => current.filter((item) => item.id !== id));
    if (editingTaskId === id) setEditingTaskId(null);
  };

  const saveTaskEdit = (item: TaskItem) => {
    const title = editDraft.trim();
    if (!title) return;
    setTasks((current) =>
      current.map((taskItem) =>
        taskItem.id === item.id
          ? { ...taskItem, title, tag: editTag, updatedAt: Date.now() }
          : taskItem,
      ),
    );
    if (task === item.title) {
      onTaskChange(title);
      onTagChange(editTag);
    }
    setEditingTaskId(null);
  };

  const selectTask = (item: TaskItem) => {
    onTaskChange(item.title);
    onTagChange(item.tag);
  };

  return (
    <section className="shrink-0 rounded-3xl border border-white/10 bg-white/[0.03] p-4 shadow-2xl backdrop-blur sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-white">Tasks</h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            Save tasks and attach a tag to each focus block.
          </p>
        </div>
      </div>

      <div className="mt-4 flex gap-2">
        <input
          id="session-task"
          type="text"
          value={draft || task}
          maxLength={120}
          placeholder="What are you working on?"
          onChange={(event) => {
            setDraft(event.target.value);
            onTaskChange(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") addTask();
          }}
          className="h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white outline-none transition placeholder:text-zinc-600 focus:border-white/30 focus:ring-2 focus:ring-white/10"
        />
        <button
          type="button"
          onClick={addTask}
          disabled={!draft.trim()}
          className="h-11 shrink-0 rounded-xl bg-white px-3 text-xs font-semibold text-zinc-900 transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Add
        </button>
      </div>

      <div className="mt-4 flex items-baseline justify-between gap-3">
        <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500">Tag</span>
        <span className="flex items-center gap-1.5 text-[11px] text-zinc-400">
          <span className={`h-1.5 w-1.5 rounded-full ${activeMeta.dot}`} />
          {activeMeta.label || activeMeta.id}
        </span>
      </div>
      <div role="group" aria-label="Task tag" className="mt-2 flex flex-wrap gap-1.5">
        {taskTags.map((item) => {
          const meta = item;
          const active = item.id === tag;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => onTagChange(item.id)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition ${active ? "border-white/25 bg-white/10 text-white" : "border-white/10 text-zinc-400 hover:border-white/20 hover:bg-white/5 hover:text-zinc-200"}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
              {meta.label || meta.id}
            </button>
          );
        })}
      </div>

      {tasks.length > 0 && (
        <ul className="scroll-slim mt-4 max-h-40 space-y-1 overflow-y-auto">
          {tasks.map((item) => {
            const meta = getMeta(item.tag);
            return (
              <li
                key={item.id}
                className="flex items-center gap-2 rounded-xl border border-white/5 bg-black/20 px-2 py-2"
              >
                <button
                  type="button"
                  aria-label={item.completed ? "Mark task active" : "Mark task complete"}
                  onClick={() => toggleTask(item.id)}
                  className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border ${item.completed ? "border-emerald-400/40 bg-emerald-400/20 text-emerald-300" : "border-white/15 text-transparent"}`}
                >
                  ✓
                </button>
                {editingTaskId === item.id ? (
                  <form
                    className="flex min-w-0 flex-1 items-center gap-1"
                    onSubmit={(event) => {
                      event.preventDefault();
                      saveTaskEdit(item);
                    }}
                  >
                    <input
                      autoFocus
                      aria-label={`Edit ${item.title}`}
                      maxLength={120}
                      value={editDraft}
                      onChange={(event) => setEditDraft(event.target.value)}
                      className="h-8 min-w-0 flex-1 rounded-lg border border-white/10 bg-black/40 px-2 text-xs text-white outline-none focus:border-white/30"
                    />
                    <select
                      aria-label={`Edit ${item.title} tag`}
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
                      disabled={!editDraft.trim()}
                      className="rounded-md px-1.5 text-[10px] text-emerald-300 hover:bg-white/5 disabled:opacity-40"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTaskId(null)}
                      className="rounded-md px-1.5 text-[10px] text-zinc-400 hover:bg-white/5"
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => selectTask(item)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className={`block truncate text-xs ${item.completed ? "text-zinc-600 line-through" : "text-zinc-200"}`}>
                      {item.title}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1 text-[9px] text-zinc-500">
                      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                      {meta.label || meta.id}
                    </span>
                  </button>
                )}
                {editingTaskId !== item.id && (
                  <button
                    type="button"
                    aria-label={`Edit ${item.title}`}
                    onClick={() => {
                      setEditingTaskId(item.id);
                      setEditDraft(item.title);
                      setEditTag(item.tag);
                    }}
                    className="px-1 text-zinc-600 transition hover:text-sky-300"
                  >
                    ✎
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Delete ${item.title}`}
                  onClick={() => removeTask(item.id)}
                  className="px-1 text-zinc-600 transition hover:text-rose-300"
                >
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
