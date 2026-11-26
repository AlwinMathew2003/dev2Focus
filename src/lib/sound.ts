let audioContext: AudioContext | null = null;
let customAudio: HTMLAudioElement | null = null;

export function playChime(customTuneDataUrl = ""): void {
  if (typeof window === "undefined") return;

  if (customTuneDataUrl) {
    try {
      customAudio ??= new Audio();
      customAudio.pause();
      customAudio.src = customTuneDataUrl;
      customAudio.currentTime = 0;
      void customAudio.play().catch(() => undefined);
    } catch {
      return;
    }
    return;
  }

  const AudioContextClass =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioContextClass) return;

  try {
    audioContext ??= new AudioContextClass();
    const ctx = audioContext;
    if (ctx.state === "suspended") void ctx.resume();

    const now = ctx.currentTime;
    const notes = [880, 1108.73, 1318.51];

    notes.forEach((frequency, index) => {
      const start = now + index * 0.16;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();

      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);

      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.55);
    });
  } catch {
    return;
  }
}
