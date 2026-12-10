/**
 * "Continue where you left off" memory.
 *
 * Kept in its own storage bucket (not inside the progress state) so an old or
 * corrupt resume entry can never block hydration or a backup import.
 */

export interface ResumePoint {
  /** Hash path without the leading `#/`, e.g. `play/level-1/four-countries`. */
  path: string;
  /** Pack or game title, e.g. `Level 1`. */
  title: string;
  /** Mode title, e.g. `4 Countries`. */
  mode: string;
  /** Epoch ms so a very old pointer can be ignored. */
  at: number;
}

const RESUME_KEY = 'blandified:resume-v1';
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_FIELD = 80;

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    // Private mode / blocked storage
    return null;
  }
}

function cleanField(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_FIELD) return null;
  return trimmed;
}

/** Only accept the exact two route shapes a playable session can have. */
export function isResumePath(path: string): boolean {
  return (
    /^play\/[a-z0-9-]+\/[a-z0-9-]+$/.test(path) ||
    /^g\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+$/.test(path)
  );
}

export function readResume(now = Date.now()): ResumePoint | null {
  const storage = getStorage();
  if (!storage) return null;
  let raw: string | null = null;
  try {
    raw = storage.getItem(RESUME_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;

  const record = parsed as Record<string, unknown>;
  const path = cleanField(record.path);
  const title = cleanField(record.title);
  const mode = cleanField(record.mode);
  const at = typeof record.at === 'number' && Number.isFinite(record.at) ? record.at : 0;
  if (!path || !title || !mode || !isResumePath(path)) return null;
  if (at <= 0 || at > now + 60_000 || now - at > MAX_AGE_MS) return null;

  return { path, title, mode, at };
}

export function saveResume(point: Omit<ResumePoint, 'at'>, now = Date.now()): ResumePoint | null {
  if (!isResumePath(point.path)) return null;
  const title = cleanField(point.title);
  const mode = cleanField(point.mode);
  if (!title || !mode) return null;
  const next: ResumePoint = { path: point.path, title, mode, at: now };
  try {
    getStorage()?.setItem(RESUME_KEY, JSON.stringify(next));
  } catch {
    // Storage is best-effort only; never break play for it.
  }
  return next;
}

export function clearResume(): void {
  try {
    getStorage()?.removeItem(RESUME_KEY);
  } catch {
    // Ignore blocked storage
  }
}
