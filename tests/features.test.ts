import { afterEach, describe, expect, it, vi } from 'vitest';
import { getProjectedRegionData } from '../src/lib/mapData';
import { clearResume, isResumePath, readResume, saveResume } from '../src/lib/resume';
import { formatResultText } from '../src/lib/share';
import { buildExportPayload, createEmptyData, loadPersistedData, parseImportPayload, sanitizePersistedData, savePersistedData } from '../src/lib/storage';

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

describe('Backup safety', () => {
  it('rejects version-only, settings-only and unsupported future backups before replacing progress', () => {
    const { settings } = createEmptyData();
    for (const payload of ['{"version":1}', '{"settings":{"theme":"light"}}', '{"version":2,"games":{}}']) {
      expect(() => parseImportPayload(payload, settings)).toThrow('Invalid Blandified backup format.');
    }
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
