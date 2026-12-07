"use client";

import { MODE_META, type Mode, type TimerStatus } from "@/lib/constants";

interface ControlsProps {
  mode: Mode;
  status: TimerStatus;
  onStart: () => void;
  onPause: () => void;
  onReset: () => void;
  onSkip: () => void;
}

const secondaryButton =
  "inline-flex h-10 items-center justify-center rounded-full border border-white/10 px-4 text-xs font-medium text-zinc-300 transition hover:border-white/20 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 active:scale-[0.98] sm:h-11 sm:px-5 sm:text-sm";

export function Controls({
  mode,
  status,
  onStart,
  onPause,
  onReset,
  onSkip,
}: ControlsProps) {
  const isRunning = status === "running";
  const meta = MODE_META[mode] ?? MODE_META.focus;

  return (
    <div className="relative flex flex-col items-center gap-3">
      <div className="flex w-full max-w-sm items-center justify-center gap-2 sm:w-auto sm:max-w-none sm:gap-3">
        <button
          type="button"
          onClick={onReset}
          className={`${secondaryButton} flex-1 sm:flex-none`}
        >
          Reset
        </button>
        <button
          type="button"
          onClick={isRunning ? onPause : onStart}
          className={`inline-flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold text-white shadow-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950 active:scale-[0.98] short:h-11 sm:h-14 sm:min-w-[150px] sm:flex-none sm:px-8 sm:text-base ${meta.button}`}
        >
          {isRunning ? <PauseIcon /> : <PlayIcon />}
          {isRunning ? "Pause" : "Start"}
        </button>
        <button
          type="button"
          onClick={onSkip}
          className={`${secondaryButton} flex-1 sm:flex-none`}
        >
          Skip
        </button>
      </div>
      <p className="text-[11px] text-zinc-500 short:hidden sm:text-xs">
        Press Space to start or pause
      </p>
    </div>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-current">
      <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14Z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-current">
      <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
    </svg>
  );
}
