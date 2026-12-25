import { prefetchOnIdle } from '../src/lib/prefetch';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { restoreRating } from '../src/lib/flashcardUndo';
import { feedbackDelay } from '../src/lib/useQuizTiming';
import { generateDaily } from '../src/lib/daily';
import { completeDaily, currentStreak, dailyCalendar, dailyWeek, formatCountdownToMidnight, localDateKey } from '../src/lib/dailyProgress';
import { GAMES } from '../src/games/registry';
import { SOVEREIGN_COUNTRIES } from '../src/data/countries';
import { getProjectedRegionData } from '../src/lib/mapData';
import { clearResume, isResumePath, readResume, saveResume } from '../src/lib/resume';
import { formatResultText } from '../src/lib/share';
import {
  buildExportPayload, createEmptyData, loadPersistedData, parseImportPayload,
  sanitizePersistedData, savePersistedData, syncPullGist, syncPushGist,
} from '../src/lib/storage';

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
  } satisfies Storage;
}

function installWindow(storage: Storage) {
  vi.stubGlobal('window', { localStorage: storage });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Study controls', () => {
  it('defaults invalid and legacy pacing to normal and preserves fast backups', () => {
    for (const quizPace of [undefined, 'quick', true, 1, null]) {
      expect(sanitizePersistedData({ settings: { quizPace } }).settings.quizPace).toBe('normal');
    }
    const data = createEmptyData();
    expect(data.settings.quizPace).toBe('normal');
    data.settings.quizPace = 'fast';
    expect(parseImportPayload(buildExportPayload(data), createEmptyData().settings).settings.quizPace).toBe('fast');
    expect(feedbackDelay('normal', false, 1500)).toBe(1500);
    expect(feedbackDelay('fast', false, 1500)).toBe(650);
    expect(feedbackDelay('fast', true, 450)).toBe(320);
  });

  it('restores exact track counters and removes first ratings without mutating saves', () => {
    const previous = { correct: 4, wrong: 2, streak: 1, lastSeen: 33, weakWeight: 2, mapCorrect: 2 };
    const current = { ...previous, correct: 5, streak: 2, lastSeen: 77, weakWeight: 1 };
    const saved = { jp: current, au: current };
    expect(restoreRating(saved, 'jp', previous)).toEqual({ jp: previous, au: current });
    expect(restoreRating(saved, 'jp', undefined)).toEqual({ au: current });
    expect(saved.jp).toBe(current);
  });
});

describe('Daily Challenge', () => {
  it('reconstructs a missing best from legacy history and keeps it after a missed day', () => {
    const daily = sanitizePersistedData({ daily: {
      completedDates: ['2026-12-30', '2026-12-31', '2027-01-01'], streak: 3, lastCompletedDate: '2027-01-01',
    } }).daily;
    expect(daily).toMatchObject({ bestStreak: 3, streak: 3 });
    expect(completeDaily(daily, '2027-01-03', 5)).toMatchObject({ bestStreak: 3, streak: 1 });
  });

  it('uses local midnight and freezes the full mixed round for each date', () => {
    expect(localDateKey(new Date(2026, 0, 2, 0, 1))).toBe('2026-01-02');
    expect(localDateKey(new Date(2026, 0, 1, 23, 59))).toBe('2026-01-01');
    const questions = generateDaily('2026-12-19');
    expect(generateDaily('2026-12-19')).toEqual(questions);
    expect(generateDaily('2026-12-20').map(q => q.answerId)).not.toEqual(questions.map(q => q.answerId));
    expect(questions).toHaveLength(10);
    expect(new Set(questions.map(q => q.gameId + ':' + q.answerId)).size).toBe(10);
    expect(questions.filter(q => q.gameId === 'atlas').map(q => q.mode).sort())
      .toEqual(['capitals', 'capitals', 'four-countries', 'four-countries']);
    for (const game of GAMES) expect(questions.filter(q => q.gameId === game.id)).toHaveLength(2);
    for (const q of questions) {
      const active = q.gameId === 'atlas' ? SOVEREIGN_COUNTRIES.map(c => c.code)
        : GAMES.find(g => g.id === q.gameId)?.items.map(item => item.id);
      expect(q.choices).toHaveLength(4);
      expect(new Set(q.choices.map(c => c.label)).size).toBe(4);
      expect(new Set(q.choices.map(c => c.id)).size).toBe(4);
      expect(q.choices.filter(c => c.id === q.answerId)).toHaveLength(1);
      for (const choice of q.choices) expect(active).toContain(choice.id);
    }
  });

  it('counts a date once, keeps the first score and resets after a missed day', () => {
    const first = completeDaily(undefined, '2026-12-31', 0);
    const second = completeDaily(first, '2027-01-01', 7);
    expect(second.streak).toBe(2);
    expect(completeDaily(second, '2027-01-01', 10)).toBe(second);
    expect(second.today?.score).toBe(7);
    expect(currentStreak(second, '2027-01-02')).toBe(2);
    expect(currentStreak(second, '2027-01-03')).toBe(0);
    expect(completeDaily(second, '2027-01-03', 5)).toMatchObject({ streak: 1, bestStreak: 2 });
  });

  it('repairs malformed dates, counters and scores without losing valid history', () => {
    const daily = {
      completedDates: ['2024-03-01', '2024-02-29', '2024-02-29', '2024-02-30', '2024-3-2', null, 7],
      streak: -1, bestStreak: 900, today: { date: '2024-03-01', score: 20 },
    };
    const result = sanitizePersistedData({ daily }).daily;
    expect(result).toMatchObject({
      completedDates: ['2024-02-29', '2024-03-01'], lastCompletedDate: '2024-03-01', streak: 2, bestStreak: 2,
    });
    expect(result?.today).toBeUndefined();
    expect(sanitizePersistedData({ daily: { completedDates: 'broken' } }).daily).toBeUndefined();
  });

  it('round-trips daily progress through JSON export and import', () => {
    const data = createEmptyData();
    expect(data.daily).toBeUndefined();
    data.daily = completeDaily(undefined, '2026-12-19', 8);
    expect(data.daily.today).toMatchObject({ score: 8, total: 10, accuracy: 80 });
    expect(parseImportPayload(buildExportPayload(data), data.settings).daily).toEqual(data.daily);
  });

  it('preserves daily results on Gist push and pull without sending the token in the backup', async () => {
    const data = createEmptyData();
    data.daily = completeDaily(undefined, '2026-12-19', 6);
    data.settings.gistToken = 'local-secret';
    let files: unknown;
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      if (typeof init.body === 'string') {
        expect(init.body).not.toContain(data.settings.gistToken);
        files = JSON.parse(init.body).files;
      }
      return Response.json({ id: 'mock', files });
    });
    const { gistId } = await syncPushGist(data, data.settings.gistToken, '');
    const restored = await syncPullGist(data.settings.gistToken, gistId, data.settings);
    expect(restored.daily).toEqual(data.daily);
  });
});

describe('Backup safety', () => {
  it('rejects version-only, settings-only and unsupported future backups before replacing progress', () => {
    const { settings } = createEmptyData();
    for (const payload of ['{"version":1}', '{"settings":{"theme":"light"}}', '{"version":2,"games":{}}', '{"version":1,"daily":{"completedDates":"bad"}}']) {
      expect(() => parseImportPayload(payload, settings)).toThrow('Invalid Blandified backup format.');
    }
    const dailyOnly = parseImportPayload('{"version":1,"daily":{"completedDates":["2026-12-25"]}}', settings);
    expect(dailyOnly.daily).toMatchObject({ lastCompletedDate: '2026-12-25', streak: 1, bestStreak: 1 });
  });

  it('round-trips the vibration preference and keeps the restore token local', () => {
    const data = createEmptyData();
    data.settings.hapticsEnabled = false;
    data.settings.gistToken = 'private-local-value';
    const exported = buildExportPayload(data);
    expect(exported).not.toContain(data.settings.gistToken);
    const foreign = JSON.parse(exported);
    foreign.settings.gistToken = 'foreign-token';
    const restored = parseImportPayload(JSON.stringify(foreign), data.settings);
    expect(restored.settings.hapticsEnabled).toBe(false);
    expect(restored.settings.gistToken).toBe(data.settings.gistToken);
  });

  it('writes the newest local mirror before an IndexedDB open finishes', async () => {
    const storage = fakeStorage();
    installWindow(storage);
    const oldest = createEmptyData();
    const newest = createEmptyData();
    newest.settings.theme = 'light';
    const writes = [savePersistedData(oldest), savePersistedData(newest)];
    expect(JSON.parse(storage.getItem('atlas-geo-state-v1') ?? '{}').settings?.theme).toBe('light');
    await Promise.all(writes);
  });

  it('recovers the newer mirror when a close interrupts the IndexedDB write', async () => {
    const storage = fakeStorage();
    installWindow(storage);
    const old = { ...createEmptyData(), savedAt: 1 };
    storage.setItem('atlas-geo-state-v1', JSON.stringify({ ...old, savedAt: 2, settings: { theme: 'light' } }));
    const request = { result: old, onsuccess: () => {} };
    const transaction = {
      objectStore: () => ({ get: () => {
        queueMicrotask(() => {
          request.onsuccess();
          transaction.oncomplete();
        });
        return request;
      } }),
      oncomplete: () => {},
    };
    const open = { result: { transaction: () => transaction, close: () => {} }, onsuccess: () => {} };
    vi.stubGlobal('indexedDB', { open: () => {
      queueMicrotask(() => open.onsuccess());
      return open;
    } });
    expect((await loadPersistedData()).settings.theme).toBe('light');
  });
});

describe('Continue-where-you-left-off memory', () => {
  it('round-trips a playable session', () => {
    installWindow(fakeStorage());
    const saved = saveResume({ path: 'play/level-1/four-countries', title: 'Level 1', mode: '4 Countries' });
    expect(saved).not.toBeNull();
    const back = readResume();
    expect(back?.path).toBe('play/level-1/four-countries');
    expect(back?.title).toBe('Level 1');
    expect(back?.mode).toBe('4 Countries');
  });

  it('accepts game routes and rejects non-playable or malformed paths', () => {
    expect(isResumePath('g/elements/level-1/names')).toBe(true);
    expect(isResumePath('play/all/blitz-countries')).toBe(true);
    expect(isResumePath('atlas')).toBe(false);
    expect(isResumePath('play')).toBe(false);
    expect(isResumePath('pack/level-1')).toBe(false);
    expect(isResumePath('play/level-1/four-countries/extra')).toBe(false);
  });

  it('refuses to save or read an unusable entry', () => {
    const storage = fakeStorage();
    installWindow(storage);
    expect(saveResume({ path: 'atlas', title: 'Atlas', mode: 'Home' })).toBeNull();
    expect(saveResume({ path: 'play/level-1/four-countries', title: '   ', mode: '4 Countries' })).toBeNull();
    storage.setItem('blandified:resume-v1', '{"path":"play/x/y","title":"x","mode":"y"');
    expect(readResume()).toBeNull();
    storage.setItem('blandified:resume-v1', JSON.stringify({ path: 'play/x/y', title: 'x', mode: 'y', at: 'soon' }));
    expect(readResume()).toBeNull();
  });

  it('ignores stale entries older than 30 days and clears on demand', () => {
    installWindow(fakeStorage());
    saveResume({ path: 'play/level-1/four-countries', title: 'Level 1', mode: '4 Countries' });
    expect(readResume(Date.now())).not.toBeNull();
    const later = Date.now() + 31 * 24 * 60 * 60 * 1000;
    expect(readResume(later)).toBeNull();
    clearResume();
    expect(readResume()).toBeNull();
  });

  it('never throws when storage is blocked', () => {
    const blocked: Storage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
      clear: () => undefined,
      key: () => null,
      length: 0,
    };
    installWindow(blocked);
    expect(() => readResume()).not.toThrow();
    expect(readResume()).toBeNull();
    expect(() => clearResume()).not.toThrow();
  });
});

describe('Share result text', () => {
  it('formats score and accuracy without personal data', () => {
    const text = formatResultText({ title: '4 Countries · Level 1', score: 9, total: 10, accuracy: 90 });
    expect(text).toBe('Blandified · 4 Countries · Level 1\n9/10 correct · 90%');
  });

  it('mentions the star only when one was earned', () => {
    const starred = formatResultText({ title: 'Names', score: 10, total: 10, accuracy: 100, starred: true });
    expect(starred.endsWith('Star earned')).toBe(true);
    const plain = formatResultText({ title: 'Names', score: 6, total: 10, accuracy: 60, starred: false });
    expect(plain).not.toContain('Star earned');
  });
});

describe('Header position setting sanitization', () => {
  it('accepts valid modes and defaults unknown values to auto', () => {
    expect(sanitizePersistedData({ settings: { headerPosition: 'compact' } }).settings.headerPosition).toBe('compact');
    expect(sanitizePersistedData({ settings: { headerPosition: 'lower' } }).settings.headerPosition).toBe('lower');
    expect(sanitizePersistedData({ settings: { headerPosition: 'auto' } }).settings.headerPosition).toBe('auto');
    expect(sanitizePersistedData({ settings: { headerPosition: 'bogus' } }).settings.headerPosition).toBe('auto');
  });
});

describe('Performance guardrails', () => {
  it('caches projected region SVG paths for identical dimensions and refreshes on resize', () => {
    const first = getProjectedRegionData('Europe', 360, 480);
    const second = getProjectedRegionData('Europe', 360, 480);
    const resized = getProjectedRegionData('Europe', 420, 480);
    expect(second).toBe(first);
    expect(first.features.length).toBeGreaterThan(200);
    expect(resized).not.toBe(first);
  });

  it('coalesces rapid IndexedDB writes so only the newest snapshot is written', async () => {
    const storage = fakeStorage();
    installWindow(storage);
    const written: unknown[] = [];
    let releaseFirstOpen: (() => void) | null = null;
    vi.stubGlobal('indexedDB', {
      open: () => {
        const tx = {
          objectStore: () => ({
            put: (value: unknown) => {
              written.push(value);
              queueMicrotask(() => tx.oncomplete());
            },
          }),
          oncomplete: () => {},
        };
        const req = {
          result: { transaction: () => tx, close: () => {} },
          onsuccess: () => {},
        };
        if (!releaseFirstOpen) {
          releaseFirstOpen = () => req.onsuccess();
        } else {
          queueMicrotask(() => req.onsuccess());
        }
        return req;
      },
    });
    const d1 = createEmptyData();
    const d2 = createEmptyData();
    const d3 = createEmptyData();
    d3.settings.theme = 'light';
    const p1 = savePersistedData(d1);
    const p2 = savePersistedData(d2);
    const p3 = savePersistedData(d3);
    releaseFirstOpen!();
    await Promise.all([p1, p2, p3]);
    expect(written.length).toBeLessThanOrEqual(2);
    expect((written.at(-1) as { settings: { theme: string } }).settings.theme).toBe('light');
  });
});

it('shows the last seven local dates, including gaps, leap day and an unplayed today', () => {
  const history = completeDaily(completeDaily(undefined, '2024-02-25', 5), '2024-02-29', 7);
  const week = dailyWeek(history, '2024-03-02');
  expect(week.map(day => day.date)).toEqual([
    '2024-02-25', '2024-02-26', '2024-02-27', '2024-02-28', '2024-02-29', '2024-03-01', '2024-03-02',
  ]);
  expect(week.map(day => day.completed)).toEqual([true, false, false, false, true, false, false]);
  expect(week.map(day => day.weekday)).toEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S']);
  expect(week.at(-1)?.isToday).toBe(true);
  expect(dailyWeek(undefined, '2025-01-01').some(day => day.completed)).toBe(false);
  expect(dailyWeek(completeDaily(history, '2024-03-02', 10), '2024-03-02').at(-1)?.completed).toBe(true);
});

it('builds a 28-day activity calendar and formats local countdown to midnight', () => {
  const history = completeDaily(completeDaily(undefined, '2026-12-01', 8), '2026-12-25', 10);
  const cal = dailyCalendar(history, '2026-12-25', 28);
  expect(cal).toHaveLength(28);
  expect(cal[0]?.date).toBe('2026-11-28');
  expect(cal.at(-1)).toMatchObject({ date: '2026-12-25', weekday: 'F', completed: true, isToday: true });
  expect(cal.filter((d) => d.completed)).toHaveLength(2);
  expect(formatCountdownToMidnight(new Date(2026, 11, 25, 22, 15, 0))).toBe('1h 45m');
  expect(formatCountdownToMidnight(new Date(2026, 11, 25, 23, 45, 0))).toBe('15m');
  expect(formatCountdownToMidnight(new Date(2026, 11, 25, 23, 59, 30))).toBe('< 1m');
});

it('warms one chunk at a time and cancels remaining idle work on navigation', async () => {
  const idle: Array<() => void> = [];
  const cancelIdleCallback = vi.fn();
  vi.stubGlobal('window', { requestIdleCallback: (fn: () => void) => idle.push(fn), cancelIdleCallback });
  const next = vi.fn(async () => {});
  const stop = prefetchOnIdle([async () => { throw new Error('unavailable'); }, next]);
  expect(idle).toHaveLength(1);
  idle[0]?.();
  await Promise.resolve();
  expect(idle).toHaveLength(2);
  stop();
  expect(cancelIdleCallback).toHaveBeenCalledWith(2);
  idle[1]?.();
  expect(next).not.toHaveBeenCalled();
});

it('uses the timeout fallback where idle callbacks are unavailable', async () => {
  const load = vi.fn(async () => {});
  const setTimeout = vi.fn();
  vi.stubGlobal('window', { setTimeout });
  prefetchOnIdle([load]);
  expect(load).not.toHaveBeenCalled();
  setTimeout.mock.calls[0]?.[0]();
  expect(load).toHaveBeenCalledOnce();
});
