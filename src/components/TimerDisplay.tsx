import { MODE_META, type Mode, type TimerStatus } from "@/lib/constants";
import { formatTime } from "@/lib/format";

interface TimerDisplayProps {
  mode: Mode;
  status: TimerStatus;
  remainingMs: number;
  progress: number;
}

const statusLabel: Record<TimerStatus, string> = {
  idle: "Ready",
  running: "In progress",
  paused: "Paused",
};

export function TimerDisplay({
  mode,
  status,
  remainingMs,
  progress,
}: TimerDisplayProps) {
  const meta = MODE_META[mode] ?? MODE_META.focus;
  const clamped = Math.min(1, Math.max(0, progress));
  const elapsed = 1 - clamped;
  const elapsedPercent = Math.round(elapsed * 100);

  return (
    <div className="flex w-full flex-col items-center text-center">
      <div className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.28em] sm:text-[11px]">
        <span
          className={`h-1.5 w-1.5 rounded-full transition-colors ${
            status === "running" ? `animate-pulse ${meta.dot}` : "bg-zinc-600"
          }`}
        />
        <span className={status === "running" ? meta.text : "text-zinc-500"}>
          {statusLabel[status] ?? "Ready"}
        </span>
      </div>

      <p
        role="timer"
        aria-label={`${formatTime(remainingMs)} remaining`}
        className="mt-3 font-mono text-[3.25rem] font-semibold leading-none tabular-nums tracking-tight text-white short:mt-2 short:text-5xl sm:text-7xl"
      >
        {formatTime(remainingMs)}
      </p>

      <div className="mt-5 h-1.5 w-full max-w-[18rem] overflow-hidden rounded-full bg-white/[0.07] short:mt-3">
        <div
          className={`h-full rounded-full transition-[width] duration-200 ease-linear ${meta.bar}`}
          style={{ width: `${elapsed > 0 ? Math.max(0.5, elapsed * 100) : 0}%` }}
        />
      </div>

      <div className="mt-2 flex w-full max-w-[18rem] items-center justify-between gap-3 text-[10px] uppercase tracking-[0.18em] text-zinc-600">
        <span>{elapsedPercent}% elapsed</span>
        <span className="truncate normal-case tracking-normal text-zinc-500">
          {meta.tagline}
        </span>
      </div>
    </div>
  );
}
