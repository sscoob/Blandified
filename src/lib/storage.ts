import type { GameProgress } from '../games/types.ts';
import { dailyProgress, isCalendarDate, DAILY_TOTAL } from './dailyProgress.ts';
import type { AppSettings, CountryProgress, ModeBest, PersistedData } from '../types';

const DB_NAME = 'atlas-geo-pwa';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const DATA_KEY = 'state-v1';
const FALLBACK_KEY = 'atlas-geo-state-v1';
let lastSavedAt = 0;
let pendingIdbSnapshot: (PersistedData & { savedAt: number }) | null = null;
let idbWriteChain: Promise<void> | null = null;

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  quizPace: 'normal',
  headerPosition: 'auto',
  includeTerritories: false,
  soundEnabled: false,
  hapticsEnabled: true,
  showFlagInMapLocate: true,
  gistToken: '',
  gistId: '',
  lastGistSync: 0,
};

export function createEmptyData(): PersistedData {
  return {
    version: 1,
    countries: {},
    modes: {},
    settings: { ...DEFAULT_SETTINGS },
    games: {},
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonNegInt(v: unknown, fallback = 0): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return fallback;
  return Math.floor(v);
}

/**
 * Resilient per-entry parser: ignores unknown/malformed keys instead of
 * wiping the entire dataset when loading from older/newer versions or imports.
 */
export function sanitizePersistedData(raw: unknown): PersistedData {
  const clean = createEmptyData();
  if (!isRecord(raw)) return clean;

  if (isRecord(raw.daily) && Array.isArray(raw.daily.completedDates)) {
    const dates = [...new Set(raw.daily.completedDates.filter(isCalendarDate))].sort();
    const last = dates.at(-1);
    const result = raw.daily.today;
    const score = isRecord(result) && result.date === last ? result.score : undefined;
    const valid = typeof score === 'number' && Number.isInteger(score) && score >= 0 && score <= DAILY_TOTAL;
    if (last) clean.daily = dailyProgress(dates, last, valid ? score : undefined);
  }

  if (isRecord(raw.countries)) {
    for (const [code, entry] of Object.entries(raw.countries)) {
      if (!/^[a-z]{2}$/.test(code) || !isRecord(entry)) continue;
      const capitalsCorrect = asNonNegInt(entry.capitalsCorrect);
      const capitalsWrong = asNonNegInt(entry.capitalsWrong);
      const mapCorrect = asNonNegInt(entry.mapCorrect);
      const mapWrong = asNonNegInt(entry.mapWrong);
      const parsed: CountryProgress = {
        correct: asNonNegInt(entry.correct),
        wrong: asNonNegInt(entry.wrong),
        streak: asNonNegInt(entry.streak),
        lastSeen: asNonNegInt(entry.lastSeen),
        weakWeight: asNonNegInt(entry.weakWeight),
      };
      // Keep explicitly present counters (including 0) so exported shapes stay stable.
      if (typeof entry.capitalsCorrect === 'number') parsed.capitalsCorrect = capitalsCorrect;
      if (typeof entry.capitalsWrong === 'number') parsed.capitalsWrong = capitalsWrong;
      if (typeof entry.mapCorrect === 'number') parsed.mapCorrect = mapCorrect;
      if (typeof entry.mapWrong === 'number') parsed.mapWrong = mapWrong;
      clean.countries[code] = parsed;
    }
  }

  if (isRecord(raw.modes)) {
    for (const [key, entry] of Object.entries(raw.modes)) {
      if (typeof key !== 'string' || key.length === 0 || key.length > 64 || !isRecord(entry)) {
        continue;
      }
      const parsed: ModeBest = {
        bestScore: asNonNegInt(entry.bestScore),
        bestStreak: asNonNegInt(entry.bestStreak),
        bestAccuracy: Math.min(100, asNonNegInt(entry.bestAccuracy)),
        starred: entry.starred === true,
        plays: asNonNegInt(entry.plays),
        lastPlayed: asNonNegInt(entry.lastPlayed),
      };
      clean.modes[key] = parsed;
    }
  }

  if (isRecord(raw.games)) {
    for (const [gameId, game] of Object.entries(raw.games)) {
      if (!/^[a-z][a-z0-9-]{0,31}$/.test(gameId) || !isRecord(game)) continue;
      const progress: GameProgress = { items: {}, modes: {} };
      if (isRecord(game.items)) {
        for (const [id, entry] of Object.entries(game.items)) {
          if (!/^[a-z0-9-]{1,48}$/.test(id) || !isRecord(entry)) continue;
          progress.items[id] = {
            correct: asNonNegInt(entry.correct),
            wrong: asNonNegInt(entry.wrong),
            streak: asNonNegInt(entry.streak),
            lastSeen: asNonNegInt(entry.lastSeen),
            weakWeight: Math.min(6, asNonNegInt(entry.weakWeight)),
          };
        }
      }
      if (isRecord(game.modes)) {
        for (const [key, entry] of Object.entries(game.modes)) {
          if (key.length === 0 || key.length > 64 || !isRecord(entry)) continue;
          progress.modes[key] = {
            bestScore: asNonNegInt(entry.bestScore),
            bestStreak: asNonNegInt(entry.bestStreak),
            bestAccuracy: Math.min(100, asNonNegInt(entry.bestAccuracy)),
            starred: entry.starred === true,
            plays: asNonNegInt(entry.plays),
            lastPlayed: asNonNegInt(entry.lastPlayed),
          };
        }
      }
      clean.games[gameId] = progress;
    }
  }

  if (isRecord(raw.settings)) {
    const s = raw.settings;
    clean.settings = {
      theme: s.theme === 'light' ? 'light' : 'dark',
      quizPace: s.quizPace === 'fast' ? 'fast' : 'normal',
      headerPosition: s.headerPosition === 'compact' || s.headerPosition === 'lower' ? s.headerPosition : 'auto',
      includeTerritories: s.includeTerritories === true,
      soundEnabled: s.soundEnabled === true,
      hapticsEnabled: s.hapticsEnabled !== false,
      showFlagInMapLocate: s.showFlagInMapLocate !== false,
      gistToken: typeof s.gistToken === 'string' ? s.gistToken : '',
      gistId: typeof s.gistId === 'string' ? s.gistId : '',
      lastGistSync: asNonNegInt(s.lastGistSync),
    };
  }

  return clean;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    let blocked = false;
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      if (blocked) req.result.close();
      else resolve(req.result);
    };
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
    req.onblocked = () => {
      blocked = true;
      reject(new Error('IndexedDB open blocked'));
    };
  });
}

async function idbGet(key: string): Promise<unknown> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('IndexedDB get failed'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error ?? new Error('IndexedDB get aborted'));
    };
    tx.oncomplete = () => db.close();
  });
}

async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(value, key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('IndexedDB put failed'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error ?? new Error('IndexedDB put aborted'));
    };
  });
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // Non-fatal on browsers without storage.persist support
  }
  return false;
}

export async function loadPersistedData(): Promise<PersistedData> {
  let mirror: unknown;
  try {
    const raw = window.localStorage.getItem(FALLBACK_KEY);
    if (raw) mirror = JSON.parse(raw);
  } catch {
    // Keep going with IndexedDB.
  }

  let stored: unknown;
  try {
    stored = await idbGet(DATA_KEY);
  } catch {
    // Keep going with the mirror.
  }

  const mirrorAt = isRecord(mirror) ? asNonNegInt(mirror.savedAt) : 0;
  const storedAt = isRecord(stored) ? asNonNegInt(stored.savedAt) : 0;
  lastSavedAt = Math.max(lastSavedAt, mirrorAt, storedAt);
  return sanitizePersistedData(!isRecord(stored) || mirrorAt > storedAt ? mirror : stored);
}

export async function savePersistedData(data: PersistedData): Promise<void> {
  // An immediate close can leave the synchronous mirror one save ahead of IndexedDB.
  lastSavedAt = Math.max(Date.now(), lastSavedAt + 1);
  const snapshot = { ...data, savedAt: lastSavedAt };
  try {
    window.localStorage.setItem(FALLBACK_KEY, JSON.stringify(snapshot));
  } catch {
    // Quota or private browsing fallback
  }
  // Coalesce rapid consecutive IndexedDB writes (e.g. Blitz mode) so only the newest snapshot writes.
  pendingIdbSnapshot = snapshot;
  if (!idbWriteChain) {
    idbWriteChain = (async () => {
      while (pendingIdbSnapshot) {
        const next = pendingIdbSnapshot;
        pendingIdbSnapshot = null;
        try {
          await idbSet(DATA_KEY, next);
        } catch {
          // The localStorage mirror already holds this update if it is available.
        }
      }
      idbWriteChain = null;
    })();
  }
  return idbWriteChain;
}

/**
 * Strip sensitive Gist token before exporting or pushing to Gist.
 */
export function buildExportPayload(data: PersistedData): string {
  const exportable: PersistedData = {
    version: data.version,
    countries: data.countries,
    modes: data.modes,
    games: data.games,
    daily: data.daily,
    settings: {
      ...data.settings,
      gistToken: '',
    },
  };
  return JSON.stringify(exportable, null, 2);
}

export function parseImportPayload(jsonText: string, currentSettings: AppSettings): PersistedData {
  const parsed: unknown = JSON.parse(jsonText);
  if (!isRecord(parsed) || (parsed.version !== undefined && parsed.version !== 1)) {
    throw new Error('Invalid Blandified backup format.');
  }
  // Require at least one real collection; a stray `{"version":1}` must not silently wipe progress.
  const hasKnownCollection =
    isRecord(parsed.countries) ||
    isRecord(parsed.modes) ||
    isRecord(parsed.games) ||
    (isRecord(parsed.daily) && Array.isArray(parsed.daily.completedDates));
  if (!hasKnownCollection) {
    throw new Error('Invalid Blandified backup format.');
  }
  const sanitized = sanitizePersistedData(parsed);
  // Keep credentials local. A backup can never replace this device's token.
  sanitized.settings.gistToken = currentSettings.gistToken;
  sanitized.settings.gistId = currentSettings.gistId || sanitized.settings.gistId;
  return sanitized;
}

const GIST_FILENAME = 'atlas-geo-progress.json';
const GIST_TIMEOUT_MS = 15_000;

interface GistApiResponse {
  id?: string;
  files?: Record<string, { content?: string }>;
  message?: string;
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), GIST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Request timed out. Check your connection and try again.');
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

async function safeReadJson(res: Response): Promise<GistApiResponse | null> {
  try {
    const data: unknown = await res.json();
    return isRecord(data) ? (data as GistApiResponse) : null;
  } catch {
    return null;
  }
}

export async function syncPushGist(
  data: PersistedData,
  token: string,
  gistId: string,
): Promise<{ gistId: string }> {
  const trimmedToken = token.trim();
  if (!trimmedToken) {
    throw new Error('Enter a GitHub Personal Access Token (gist scope).');
  }

  const content = buildExportPayload(data);
  const trimmedId = gistId.trim();
  const isUpdate = trimmedId.length > 0;
  const url = isUpdate
    ? `https://api.github.com/gists/${encodeURIComponent(trimmedId)}`
    : 'https://api.github.com/gists';

  const res = await fetchWithTimeout(url, {
    method: isUpdate ? 'PATCH' : 'POST',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${trimmedToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      description: 'Blandified progress backup',
      public: false,
      files: {
        [GIST_FILENAME]: { content },
      },
    }),
  });

  const body = await safeReadJson(res);
  if (!res.ok || !body?.id) {
    throw new Error(body?.message ?? `GitHub Gist sync failed (HTTP ${res.status})`);
  }

  return { gistId: body.id };
}

export async function syncPullGist(
  token: string,
  gistId: string,
  currentSettings: AppSettings,
): Promise<PersistedData> {
  const trimmedToken = token.trim();
  const trimmedId = gistId.trim();
  if (!trimmedToken || !trimmedId) {
    throw new Error('Enter both your GitHub token and Gist ID to pull.');
  }

  const res = await fetchWithTimeout(
    `https://api.github.com/gists/${encodeURIComponent(trimmedId)}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${trimmedToken}`,
      },
    },
  );

  const body = await safeReadJson(res);
  if (!res.ok) {
    throw new Error(body?.message ?? `Could not fetch Gist (HTTP ${res.status})`);
  }

  const fileContent = body?.files?.[GIST_FILENAME]?.content;
  if (!fileContent) {
    throw new Error(`Gist does not contain ${GIST_FILENAME}`);
  }

  return parseImportPayload(fileContent, currentSettings);
}
