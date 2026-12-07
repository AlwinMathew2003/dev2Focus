export interface TimerSchedule {
  token: string;
  deadline: number;
}

export interface TimerCompleteEvent {
  token?: string;
  deadline?: number;
  completedAt?: number;
}

export interface PowerEvent {
  at?: number;
}

interface TimerControlBridge {
  setActive: (active: boolean) => Promise<boolean>;
  schedule: (payload: TimerSchedule) => Promise<boolean>;
  cancel: (token?: string) => Promise<boolean>;
  onComplete: (callback: (payload: TimerCompleteEvent) => void) => () => void;
  onResume: (callback: (payload: PowerEvent) => void) => () => void;
  onSuspend: (callback: (payload: PowerEvent) => void) => () => void;
}

type TimerControlWindow = Window & {
  timerControl?: TimerControlBridge;
};

function getTimerControl(): TimerControlBridge | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as TimerControlWindow).timerControl;
}

/** Keep the CPU, timers, and audio alive while a session is running. */
export async function setTimerPowerActive(active: boolean): Promise<void> {
  try {
    await getTimerControl()?.setActive(active);
  } catch {
    // Browser builds and blocked IPC calls should never break the timer.
  }
}

/** Ask the main process to fire a completion event at the exact deadline. */
export async function scheduleTimerCompletion(
  payload: TimerSchedule,
): Promise<void> {
  try {
    await getTimerControl()?.schedule(payload);
  } catch {
    // The renderer interval remains the fallback source of truth.
  }
}

/** Cancel a previously scheduled main-process completion. */
export async function cancelTimerCompletion(token?: string): Promise<void> {
  try {
    await getTimerControl()?.cancel(token);
  } catch {
    // Ignore bridge errors; a new schedule also replaces the old timer.
  }
}

export function onTimerComplete(
  callback: (payload: TimerCompleteEvent) => void,
): () => void {
  const bridge = getTimerControl();
  if (!bridge?.onComplete) return () => undefined;

  try {
    return bridge.onComplete(callback);
  } catch {
    return () => undefined;
  }
}

export function onPowerResume(
  callback: (payload: PowerEvent) => void,
): () => void {
  const bridge = getTimerControl();
  if (!bridge?.onResume) return () => undefined;

  try {
    return bridge.onResume(callback);
  } catch {
    return () => undefined;
  }
}

export function onPowerSuspend(
  callback: (payload: PowerEvent) => void,
): () => void {
  const bridge = getTimerControl();
  if (!bridge?.onSuspend) return () => undefined;

  try {
    return bridge.onSuspend(callback);
  } catch {
    return () => undefined;
  }
}
