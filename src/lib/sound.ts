/**
 * iOS Safari WebKit requires AudioContext to be created AND resumed
 * synchronously inside a real user-gesture handler. Any call to
 * ctx.resume() outside a gesture is silently ignored until iOS 17.4+.
 *
 * Strategy:
 *  1. The first user gesture (pointerdown / touchstart / keydown) installs
 *     a one-time listener that creates the AudioContext, resumes it, and
 *     plays a 1-sample silent buffer — the canonical WebKit unlock sequence.
 *  2. playTone() guards ctx.state === 'suspended' by chaining on resume()
 *     before scheduling the oscillator, so the very first audible sound
 *     after enabling Sound Effects never silently drops.
 *  3. All AudioContext calls are wrapped in try/catch so browsers without
 *     Web Audio API never throw.
 *  4. Sound stays 100% silent when enabled === false.
 */

let audioCtx: AudioContext | null = null;
let unlockListenerInstalled = false;

function getAudioCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ??
    null
  );
}

/** Create the AudioContext lazily — but do NOT resume here, only inside a gesture. */
function getCtx(): AudioContext | null {
  const Ctor = getAudioCtor();
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return audioCtx;
}

/**
 * Play a 1-frame silent buffer to unlock WebKit's audio system.
 * Must be called synchronously inside a trusted user-gesture handler.
 */
function iosUnlockAudio(): void {
  const ctx = getCtx();
  if (!ctx) return;
  if (ctx.state !== 'suspended') return; // already running

  // Resume synchronously inside the gesture — WebKit requires this.
  void ctx.resume().catch(() => {});

  // Play a 1-sample silent buffer: the classic WebKit unlock trick.
  try {
    const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
    src.disconnect();
  } catch {
    // Non-fatal — resume() alone is usually sufficient on modern WebKit.
  }
}

/** Install a one-time passive listener that unlocks audio on first user gesture. */
function ensureUnlockListener(): void {
  if (unlockListenerInstalled || typeof window === 'undefined') return;
  unlockListenerInstalled = true;

  const unlock = () => {
    iosUnlockAudio();
    // Remove all three listeners once fired.
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('touchstart', unlock, true);
    window.removeEventListener('keydown', unlock, true);
  };

  // Capture phase so we fire before React synthetic event handlers.
  window.addEventListener('pointerdown', unlock, { capture: true, passive: true, once: true });
  window.addEventListener('touchstart', unlock, { capture: true, passive: true, once: true });
  window.addEventListener('keydown', unlock, { capture: true, passive: true, once: true });
}

function scheduleOscillator(
  ctx: AudioContext,
  freq: number,
  durationSec: number,
  gainPeak: number,
  type: OscillatorType,
  delaySec: number,
): void {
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
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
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

  if (ctx.state === 'suspended') {
    // The context is still suspended (e.g. iOS WebKit has not been unlocked yet,
    // or the browser paused it after inactivity). Attempt to resume and schedule
    // the oscillator only after the state flips to running so the note isn't lost.
    ctx.resume().then(() => {
      try {
        scheduleOscillator(ctx, freq, durationSec, gainPeak, type, delaySec);
      } catch {
        // Non-fatal — oscillator scheduling can fail on some browsers.
      }
    }).catch(() => {});
    return;
  }

  try {
    scheduleOscillator(ctx, freq, durationSec, gainPeak, type, delaySec);
  } catch {
    // Non-fatal
  }
}

/** Installs the one-time gesture unlock at app start, even while sound is still muted. */
export function primeSound(): void {
  ensureUnlockListener();
}

export type HapticKind = 'light' | 'success' | 'error';

let hapticsEnabled = true;

/** Mirrors the persisted Haptics setting into this module without prop-drilling it everywhere. */
export function setHapticsEnabled(enabled: boolean): void {
  hapticsEnabled = enabled;
}

/**
 * Short vibration on browsers that support it (Android Chrome).
 * iOS Safari has no Vibration API, so this is a silent no-op there.
 */
export function haptic(kind: HapticKind): void {
  if (!hapticsEnabled) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  const pattern = kind === 'error' ? [12, 45, 12] : kind === 'success' ? [8, 26, 10] : 6;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Non-fatal: some browsers expose vibrate but reject the call.
  }
}

export function playSound(
  kind: 'correct' | 'wrong' | 'complete' | 'star' | 'tap',
  enabled: boolean,
  streak = 0,
): void {
  if (!enabled) return;
  // Install the iOS unlock listener the first time the user enables sound.
  ensureUnlockListener();

  if (kind === 'correct') {
    // Gentle ascending pitch lift across streaks (capped at +6 semitones so it stays warm).
    const lift = Math.pow(2, Math.min(streak, 6) / 12);
    playTone(660 * lift, 0.11, 0.055, 'sine', 0);
    playTone(880 * lift, 0.14, 0.048, 'sine', 0.045);
  } else if (kind === 'wrong') {
    playTone(210, 0.14, 0.07, 'triangle', 0);
    playTone(165, 0.16, 0.055, 'triangle', 0.06);
  } else if (kind === 'star') {
    playTone(523.25, 0.14, 0.05, 'sine', 0);
    playTone(659.25, 0.14, 0.05, 'sine', 0.065);
    playTone(783.99, 0.16, 0.055, 'sine', 0.13);
    playTone(1046.5, 0.28, 0.06, 'sine', 0.195);
  } else if (kind === 'complete') {
    playTone(523.25, 0.14, 0.05, 'sine', 0);
    playTone(659.25, 0.14, 0.05, 'sine', 0.07);
    playTone(783.99, 0.22, 0.06, 'sine', 0.14);
  } else {
    playTone(520, 0.045, 0.03, 'sine', 0);
  }
}
