let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  durationSec: number,
  gainPeak: number,
  type: OscillatorType = 'sine',
  delaySec = 0,
): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function playSound(kind: 'correct' | 'wrong' | 'complete' | 'tap', enabled: boolean): void {
  if (!enabled) return;
  if (kind === 'correct') {
    playTone(660, 0.11, 0.06, 'sine', 0);
    playTone(880, 0.14, 0.05, 'sine', 0.045);
  } else if (kind === 'wrong') {
    playTone(210, 0.14, 0.07, 'triangle', 0);
    playTone(165, 0.16, 0.055, 'triangle', 0.06);
  } else if (kind === 'complete') {
    playTone(523.25, 0.14, 0.05, 'sine', 0);
    playTone(659.25, 0.14, 0.05, 'sine', 0.07);
    playTone(783.99, 0.22, 0.06, 'sine', 0.14);
  } else {
    playTone(520, 0.045, 0.03, 'sine', 0);
  }
}
