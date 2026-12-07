"use client";

import { useEffect, useState } from "react";
import type { Settings } from "@/lib/constants";
import { usePersistentState } from "@/hooks/usePersistentState";
import { STORAGE_KEYS } from "@/lib/constants";
import {
  DEFAULT_TASK_TAG_META_WITH_IDS,
  type TaskTagMeta,
} from "@/lib/sessions";
import {
  breakOverlayPayload,
  isBreakOverlayAvailable,
  showBreakOverlay,
} from "@/lib/breakOverlay";
import {
  getDesktopDataFolderPath,
  isDesktopStorageAvailable,
  openDesktopDataFolder,
} from "@/lib/desktop-storage";
import { playChime } from "@/lib/sound";

const MAX_CUSTOM_TUNE_BYTES = 5 * 1024 * 1024;

interface SettingsPanelProps {
  open: boolean;
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onRestoreDefaults: () => void;
  onClose: () => void;
}

export function SettingsPanel({
  open,
  settings,
  onChange,
  onRestoreDefaults,
  onClose,
}: SettingsPanelProps) {
  const [overlayAvailable, setOverlayAvailable] = useState<boolean | null>(
    null,
  );
  const [taskTags, setTaskTags] = usePersistentState<TaskTagMeta[]>(
    STORAGE_KEYS.taskTags,
    DEFAULT_TASK_TAG_META_WITH_IDS,
  );
  const [tagDraft, setTagDraft] = useState("");
  const [editingTagId, setEditingTagId] = useState<string | null>(null);
  const [editTagLabel, setEditTagLabel] = useState("");
  const [dataFolderPath, setDataFolderPath] = useState("");
  const [dataFolderError, setDataFolderError] = useState("");
  const [customTuneError, setCustomTuneError] = useState("");

  useEffect(() => {
    if (!open) return;

    let active = true;
    void isBreakOverlayAvailable().then((available) => {
      if (active) setOverlayAvailable(available);
    });

    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !isDesktopStorageAvailable()) return;

    let active = true;
    void getDesktopDataFolderPath().then((folderPath) => {
      if (active && folderPath) setDataFolderPath(folderPath);
    }).catch(() => undefined);

    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 backdrop-blur-sm sm:items-center sm:p-4"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onClick={(event) => event.stopPropagation()}
        className="scroll-none max-h-[92dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-3xl border border-white/10 bg-zinc-900/95 p-5 shadow-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="settings-title" className="text-lg font-semibold text-white">
              Settings
            </h2>
            <p className="mt-1 text-sm text-zinc-400">
              Tune the rhythm to match the way you work.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="shrink-0 rounded-full border border-white/10 p-2 text-zinc-400 transition hover:border-white/20 hover:text-white"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="mt-6 space-y-4">
          <DurationField
            id="focus-minutes"
            label="Focus"
            value={settings.focusMinutes}
            min={1}
            max={120}
            onChange={(value) => onChange({ focusMinutes: value })}
          />
          <DurationField
            id="short-break-minutes"
            label="Short break"
            value={settings.shortBreakMinutes}
            min={1}
            max={60}
            onChange={(value) => onChange({ shortBreakMinutes: value })}
          />
          <DurationField
            id="long-break-minutes"
            label="Long break"
            value={settings.longBreakMinutes}
            min={1}
            max={90}
            onChange={(value) => onChange({ longBreakMinutes: value })}
          />
          <DurationField
            id="sessions-before-long-break"
            label="Sessions before long break"
            value={settings.sessionsBeforeLongBreak}
            min={2}
            max={12}
            onChange={(value) => onChange({ sessionsBeforeLongBreak: value })}
          />
        </div>

        <div className="mt-6 space-y-3 border-t border-white/10 pt-5">
          <div>
            <h3 className="text-sm font-semibold text-white">Task tags</h3>
            <p className="mt-1 text-xs text-zinc-500">
              Add, rename, or remove tags used by tasks and reports.
            </p>
          </div>

          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const label = tagDraft.trim();
              if (!label) return;
              const slug = label
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-|-$/g, "") || "tag";
              const id = `${slug}-${Date.now().toString(36)}`;
              setTaskTags((current) => [
                ...current,
                {
                  id,
                  label,
                  dot: "bg-cyan-400",
                  badge: "border-cyan-400/25 bg-cyan-400/10 text-cyan-300",
                  bar: "bg-cyan-400",
                },
              ]);
              setTagDraft("");
            }}
          >
            <input
              value={tagDraft}
              onChange={(event) => setTagDraft(event.target.value)}
              maxLength={32}
              aria-label="New task tag"
              placeholder="New tag name"
              className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-white/30"
            />
            <button
              type="submit"
              disabled={!tagDraft.trim()}
              className="h-10 rounded-xl bg-white px-4 text-xs font-semibold text-zinc-900 disabled:opacity-40"
            >
              Add
            </button>
          </form>

          <ul className="max-h-44 space-y-1 overflow-y-auto">
            {taskTags.map((tag) => (
              <li
                key={tag.id}
                className="flex items-center gap-2 rounded-xl border border-white/5 bg-black/20 px-2 py-1.5"
              >
                {editingTagId === tag.id ? (
                  <>
                    <input
                      autoFocus
                      value={editTagLabel}
                      onChange={(event) => setEditTagLabel(event.target.value)}
                      maxLength={32}
                      aria-label={`Rename ${tag.label || tag.id}`}
                      className="h-8 min-w-0 flex-1 rounded-lg border border-white/10 bg-black/40 px-2 text-xs text-white outline-none"
                    />
                    <button
                      type="button"
                      disabled={!editTagLabel.trim()}
                      onClick={() => {
                        setTaskTags((current) =>
                          current.map((item) =>
                            item.id === tag.id
                              ? { ...item, label: editTagLabel.trim() }
                              : item,
                          ),
                        );
                        setEditingTagId(null);
                      }}
                      className="text-[11px] font-medium text-emerald-300"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTagId(null)}
                      className="text-[11px] text-zinc-400"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <span className={`h-2 w-2 rounded-full ${tag.dot}`} />
                    <span className="min-w-0 flex-1 truncate text-sm text-zinc-200">
                      {tag.label || tag.id}
                    </span>
                    <button
                      type="button"
                      aria-label={`Edit ${tag.label || tag.id}`}
                      onClick={() => {
                        setEditingTagId(tag.id);
                        setEditTagLabel(tag.label || tag.id);
                      }}
                      className="px-1 text-zinc-500 hover:text-sky-300"
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${tag.label || tag.id}`}
                      onClick={() => {
                        if (!window.confirm(`Delete the ${tag.label || tag.id} tag?`)) return;
                        setTaskTags((current) =>
                          current.filter((item) => item.id !== tag.id),
                        );
                        if (editingTagId === tag.id) setEditingTagId(null);
                      }}
                      className="px-1 text-zinc-500 hover:text-rose-300"
                    >
                      ×
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>

        {isDesktopStorageAvailable() ? (
          <div className="mt-6 space-y-3 border-t border-white/10 pt-5">
            <div>
              <h3 className="text-sm font-semibold text-white">Local data folder</h3>
              <p className="mt-1 text-xs text-zinc-500">
                Your settings, tasks, tags, and focus-session chart data are saved as JSON files here.
              </p>
              {dataFolderPath ? (
                <p className="mt-2 break-all rounded-lg bg-black/30 px-2.5 py-2 font-mono text-[10px] text-zinc-400">
                  {dataFolderPath}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => {
                setDataFolderError("");
                void openDesktopDataFolder().catch(() => {
                  setDataFolderError("Could not open the data folder.");
                });
              }}
              className="inline-flex h-9 items-center justify-center rounded-full border border-white/10 px-4 text-xs font-semibold text-zinc-200 transition hover:border-white/20 hover:bg-white/5"
            >
              Open data folder
            </button>
            {dataFolderError ? (
              <p role="alert" className="text-xs text-rose-300">
                {dataFolderError}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="mt-6 space-y-4 border-t border-white/10 pt-5">
          <ToggleField
            id="auto-start-breaks"
            label="Auto-start breaks"
            description="Begin a break as soon as focus ends."
            checked={settings.autoStartBreaks}
            onChange={(checked) => onChange({ autoStartBreaks: checked })}
          />
          <ToggleField
            id="auto-start-focus"
            label="Auto-start focus"
            description="Begin the next focus session after a break."
            checked={settings.autoStartFocus}
            onChange={(checked) => onChange({ autoStartFocus: checked })}
          />
          <ToggleField
            id="sound-enabled"
            label="Completion chime"
            description="Play a short tone when a session ends."
            checked={settings.soundEnabled}
            onChange={(checked) => onChange({ soundEnabled: checked })}
          />
          <div className="space-y-2 rounded-2xl border border-white/5 bg-black/20 p-3">
            <div>
              <label
                htmlFor="custom-completion-tune"
                className="text-sm text-zinc-200"
              >
                Ringing sound
              </label>
              <p className="mt-0.5 text-xs text-zinc-500">
                Choose the sound that plays when a session ends. Audio files up to 5 MB.
              </p>
            </div>
            <input
              id="custom-completion-tune"
              type="file"
              accept="audio/*"
              aria-describedby="custom-tune-help"
              onChange={(event) => {
                const input = event.currentTarget;
                const file = input.files?.[0];
                input.value = "";
                if (!file) return;

                if (file.type && !file.type.startsWith("audio/")) {
                  setCustomTuneError("Choose an audio file.");
                  return;
                }
                if (file.size > MAX_CUSTOM_TUNE_BYTES) {
                  setCustomTuneError("Audio files must be 5 MB or smaller.");
                  return;
                }

                const reader = new FileReader();
                reader.onload = () => {
                  if (typeof reader.result !== "string") {
                    setCustomTuneError("Could not read that audio file.");
                    return;
                  }
                  onChange({
                    customTuneDataUrl: reader.result,
                    customTuneName: file.name,
                  });
                  setCustomTuneError("");
                };
                reader.onerror = () => {
                  setCustomTuneError("Could not read that audio file.");
                };
                reader.readAsDataURL(file);
              }}
              className="block w-full text-xs text-zinc-400 file:mr-3 file:rounded-full file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-zinc-200"
            />
            <p id="custom-tune-help" className="truncate text-xs text-zinc-500">
              {settings.customTuneName || "No custom tune selected"}
            </p>
            {customTuneError ? (
              <p role="alert" className="text-xs text-rose-300">
                {customTuneError}
              </p>
            ) : null}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!settings.customTuneDataUrl}
                onClick={() => playChime(settings.customTuneDataUrl)}
                className="inline-flex h-8 items-center justify-center rounded-full border border-white/10 px-3 text-xs font-semibold text-zinc-200 transition hover:border-white/20 hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Preview tune
              </button>
              {settings.customTuneDataUrl ? (
                <button
                  type="button"
                  onClick={() => {
                    onChange({ customTuneDataUrl: "", customTuneName: "" });
                    setCustomTuneError("");
                  }}
                  className="inline-flex h-8 items-center justify-center rounded-full px-3 text-xs text-zinc-400 transition hover:text-white"
                >
                  Remove
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="mt-6 space-y-4 border-t border-white/10 pt-5">
          <ToggleField
            id="desktop-reminders"
            label="Desktop break dog"
            description="Sit a small dog on every screen when focus ends. It tells you to take a break, then runs away."
            checked={settings.desktopReminders}
            onChange={(checked) => onChange({ desktopReminders: checked })}
          />
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 text-xs text-zinc-500">
              {overlayAvailable === false ? (
                <>
                  Start the overlay with{" "}
                  <code className="rounded bg-white/5 px-1.5 py-0.5 text-[11px] text-zinc-300">
                    npm run desktop
                  </code>
                  .
                </>
              ) : (
                "Preview the dog on every connected screen."
              )}
            </p>
            <button
              type="button"
              onClick={() =>
                void showBreakOverlay({
                  ...breakOverlayPayload("shortBreak"),
                  title: "Break reminder preview",
                  message:
                    "This is how the dog will remind you when focus ends.",
                  durationMs: 11000,
                })
              }
              disabled={overlayAvailable === false}
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-full border border-white/10 px-4 text-xs font-semibold text-zinc-200 transition hover:border-white/20 hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Preview dog
            </button>
          </div>
        </div>

        <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={onRestoreDefaults}
            className="py-1 text-sm font-medium text-zinc-400 transition hover:text-white sm:py-0"
          >
            Restore defaults
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 w-full items-center justify-center rounded-full bg-white px-6 text-sm font-semibold text-zinc-900 transition hover:bg-zinc-200 sm:w-auto"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

interface DurationFieldProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}

function DurationField({
  id,
  label,
  value,
  min,
  max,
  onChange,
}: DurationFieldProps) {
  return (
    <label htmlFor={id} className="flex items-center justify-between gap-3">
      <span className="min-w-0 text-sm text-zinc-300">{label}</span>
      <span className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (!Number.isFinite(next)) return;
            onChange(Math.min(max, Math.max(min, Math.round(next))));
          }}
          className="w-16 rounded-xl border border-white/10 bg-black/30 px-2 py-2 text-right text-base font-medium text-white outline-none transition focus:border-white/30 focus:ring-2 focus:ring-white/10 sm:w-20 sm:px-3 sm:text-sm"
        />
        <span className="w-8 text-xs uppercase tracking-wide text-zinc-500">
          min
        </span>
      </span>
    </label>
  );
}

interface ToggleFieldProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function ToggleField({
  id,
  label,
  description,
  checked,
  onChange,
}: ToggleFieldProps) {
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-start justify-between gap-4"
    >
      <span>
        <span className="block text-sm text-zinc-200">{label}</span>
        <span className="mt-0.5 block text-xs text-zinc-500">
          {description}
        </span>
      </span>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className="relative mt-0.5 h-6 w-11 shrink-0 rounded-full bg-white/10 transition after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition peer-checked:bg-rose-500 peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-white/50"
      />
    </label>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-none stroke-current stroke-2">
      <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
    </svg>
  );
}
