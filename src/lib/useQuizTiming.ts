import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { AppSettings } from '../types';

export function feedbackDelay(pace: AppSettings['quizPace'], correct: boolean, normalMs: number) {
  return pace === 'fast' ? (correct ? 320 : 650) : normalMs;
}

export const BLITZ_SECONDS = 60;

// Both the round and the answer reveal count only time spent playing.
class ActiveTimer {
  private timeout = 0;
  private deadline = 0;
  private remaining = 0;
  private paused = false;
  private callback: (() => void) | null = null;
  private tick?: (seconds: number) => void;

  start(ms: number, done: () => void, tick?: (seconds: number) => void) {
    this.cancel();
    this.callback = done;
    this.tick = tick;
    this.remaining = ms;
    if (!this.paused) this.arm();
  }

  private arm() {
    this.deadline = performance.now() + this.remaining;
    const update = () => {
      this.remaining = Math.max(0, this.deadline - performance.now());
      this.tick?.(Math.ceil(this.remaining / 1000));
      if (!this.remaining) this.finish();
      else this.timeout = window.setTimeout(update, this.tick ? this.remaining % 1000 || 1000 : this.remaining);
    };
    update();
  }

  setPaused(paused: boolean) {
    if (paused === this.paused) return;
    this.paused = paused;
    if (!this.callback) return;
    if (paused) {
      this.remaining = Math.max(0, this.deadline - performance.now());
      window.clearTimeout(this.timeout);
    } else this.arm();
  }

  get expired() {
    return !this.callback || (!this.paused && performance.now() >= this.deadline);
  }

  finish() {
    if (this.paused) return;
    const done = this.callback;
    this.cancel();
    done?.();
  }

  cancel() {
    window.clearTimeout(this.timeout);
    this.callback = null;
  }
}

export function useQuizTiming(
  timed: boolean,
  active: boolean,
  sessionId: number,
  settingsOpen: boolean,
  onExpire: () => void,
) {
  const [clocks] = useState(() => ({ round: new ActiveTimer(), feedback: new ActiveTimer() }));
  const [timeLeft, setTimeLeft] = useState(BLITZ_SECONDS);
  const [onBreak, setOnBreak] = useState(false);
  const expireRef = useRef(onExpire);
  useLayoutEffect(() => { expireRef.current = onExpire; }, [onExpire]);

  const pause = useCallback(() => {
    clocks.round.setPaused(true);
    clocks.feedback.setPaused(true);
    setOnBreak(true);
  }, [clocks]);

  useLayoutEffect(() => {
    setOnBreak(false);
  }, [sessionId]);

  useLayoutEffect(() => {
    if (!active) {
      setOnBreak(false);
      clocks.round.setPaused(true);
      clocks.feedback.setPaused(true);
      return;
    }
    const visibilityChanged = () => { if (document.hidden) pause(); };
    if (document.hidden) pause();
    else {
      clocks.round.setPaused(settingsOpen || onBreak);
      clocks.feedback.setPaused(settingsOpen || onBreak);
    }
    document.addEventListener('visibilitychange', visibilityChanged);
    return () => document.removeEventListener('visibilitychange', visibilityChanged);
  }, [clocks, active, onBreak, settingsOpen, pause]);

  useLayoutEffect(() => {
    if (timed && active) clocks.round.start(BLITZ_SECONDS * 1000, () => {
      clocks.feedback.cancel();
      expireRef.current();
    }, setTimeLeft);
    return () => clocks.round.cancel();
  }, [clocks, timed, active, sessionId]);

  useLayoutEffect(() => () => clocks.feedback.cancel(), [clocks, sessionId]);
  return { ...clocks, timeLeft, onBreak, pause, resume: () => setOnBreak(false) };
}
