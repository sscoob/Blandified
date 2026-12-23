import { describe, expect, it } from 'vitest';
import { ALL_COUNTRIES, SOVEREIGN_COUNTRIES, TERRITORY_COUNTRIES } from '../src/data/countries';
import {
  evaluateSwipeRelease,
  getSwipeTintDirection,
  getSwipeTintStrength,
  isTapGesture,
  shouldSuppressMapTap,
} from '../src/lib/gestures';
import {
  createRegionProjection,
  getAtlasFeatures,
  MAP_HEIGHT,
  MAP_WIDTH,
  separateOverlappingPins,
} from '../src/lib/mapData';
import {
  evaluateStarEarned,
  getStarRequirementHint,
  getTrackStats,
  isCapitalsMastered,
  isCountryMastered,
  isMapMastered,
  modeKey,
} from '../src/lib/packs';
import { applyCountryResult, buildChoices, buildPrioritizedQueue, normalizeSearch } from '../src/lib/quiz';
import {
  buildExportPayload,
  DEFAULT_SETTINGS,
  parseImportPayload,
  sanitizePersistedData,
  syncPullGist,
  syncPushGist,
} from '../src/lib/storage';
import type { CountryProgress, ModeBest } from '../src/types';

describe('Flashcard swipe physics & thresholds', () => {
  it('suppresses tint inside +/-18px deadzone so borders never flicker near center', () => {
    expect(getSwipeTintDirection(-90, 90)).toBeNull();
    expect(getSwipeTintDirection(95, -125)).toBeNull();
    expect(getSwipeTintDirection(-90, 20)).toBe('learn');
    expect(getSwipeTintDirection(0)).toBeNull();
    expect(getSwipeTintDirection(17.9)).toBeNull();
    expect(getSwipeTintDirection(-17.9)).toBeNull();
    expect(getSwipeTintStrength(10)).toBe(0);
    expect(getSwipeTintDirection(18)).toBe('know');
    expect(getSwipeTintDirection(-18)).toBe('learn');
    expect(getSwipeTintStrength(85)).toBe(1);
  });

  it('commits right/left on distance threshold (>85px) or velocity threshold (>35px & >0.45px/ms)', () => {
    expect(evaluateSwipeRelease(90, 0)).toBe('know');
    expect(evaluateSwipeRelease(-90, 0)).toBe('learn');
    expect(evaluateSwipeRelease(40, 0.6)).toBe('know');
    expect(evaluateSwipeRelease(-40, -0.6)).toBe('learn');
  });

  it('snaps back cleanly when below both distance and velocity thresholds', () => {
    expect(evaluateSwipeRelease(50, 0.1)).toBeNull();
    expect(evaluateSwipeRelease(-50, -0.1)).toBeNull();
    expect(evaluateSwipeRelease(20, 0.8)).toBeNull(); // below 35px velocity min distance
    expect(evaluateSwipeRelease(-20, -0.8)).toBeNull();
  });

  it('cleanly separates taps (<8px) from drags (>=8px)', () => {
    expect(isTapGesture(0)).toBe(true);
    expect(isTapGesture(7.9)).toBe(true);
    expect(isTapGesture(8)).toBe(false);
    expect(isTapGesture(16)).toBe(false);
  });

  it('never rates a card from a mostly vertical drag, even with horizontal speed', () => {
    expect(evaluateSwipeRelease(110, 1, 170)).toBeNull();
    expect(evaluateSwipeRelease(-45, -1, -45)).toBeNull();
    expect(evaluateSwipeRelease(-95, 0, 30)).toBe('learn');
  });
});

describe('Map tap-vs-pan suppression', () => {
  it('allows clean taps and suppresses guesses after panning (>6px) or pinching', () => {
    expect(shouldSuppressMapTap(0, false)).toBe(false);
    expect(shouldSuppressMapTap(5.9, false)).toBe(false);
    expect(shouldSuppressMapTap(6.1, false)).toBe(true);
    expect(shouldSuppressMapTap(2, true)).toBe(true);
  });
});

describe('Track-specific Capitals & World Geography mastery and stars', () => {
  it('tracks Capitals and Map mastery independently from Flags mastery', () => {
    const progress: Record<string, CountryProgress> = {};
    const modes: Record<string, ModeBest> = {};

    // Answer France in Flags only -> global mastered, NOT capitals or map mastered
    progress.fr = applyCountryResult(undefined, true, 1000, 'flags');
    expect(isCountryMastered(progress.fr)).toBe(true);
    expect(isCapitalsMastered(progress.fr)).toBe(false);
    expect(isMapMastered(progress.fr)).toBe(false);

    // Answer Japan in Capitals -> Capitals mastery increments, Geography stays 0
    progress.jp = applyCountryResult(undefined, true, 2000, 'capitals');
    expect(isCapitalsMastered(progress.jp)).toBe(true);
    expect(isMapMastered(progress.jp)).toBe(false);

    // Answer Brazil in Map -> Geography mastery increments, Capitals stays 1
    progress.br = applyCountryResult(undefined, true, 3000, 'map');
    expect(isMapMastered(progress.br)).toBe(true);
    expect(isCapitalsMastered(progress.br)).toBe(false);

    // Stars are counted strictly against each track's 8 modes
    modes[modeKey('all', 'four-countries')] = {
      bestScore: 50,
      bestStreak: 30,
      bestAccuracy: 94,
      starred: true,
      plays: 1,
      lastPlayed: 1000,
    };
    modes[modeKey('all', 'capitals')] = {
      bestScore: 30,
      bestStreak: 20,
      bestAccuracy: 90,
      starred: true,
      plays: 1,
      lastPlayed: 2000,
    };
    modes[modeKey('europe', 'map-locate')] = {
      bestScore: 40,
      bestStreak: 15,
      bestAccuracy: 91,
      starred: true,
      plays: 1,
      lastPlayed: 3000,
    };

    const capStats = getTrackStats('capitals', SOVEREIGN_COUNTRIES, progress, modes);
    const geoStats = getTrackStats('geography', SOVEREIGN_COUNTRIES, progress, modes);

    expect(capStats.mastered).toBe(1);
    expect(capStats.total).toBe(195);
    expect(capStats.starsEarned).toBe(1);
    expect(capStats.totalStars).toBe(8);

    expect(geoStats.mastered).toBe(1);
    expect(geoStats.total).toBe(195);
    expect(geoStats.starsEarned).toBe(1);
    expect(geoStats.totalStars).toBe(8);
  });

  it('drops track mastery if country is missed until weakWeight clears to 0', () => {
    let p = applyCountryResult(undefined, true, 1000, 'capitals');
    expect(isCapitalsMastered(p)).toBe(true);
    p = applyCountryResult(p, false, 2000, 'capitals');
    expect(p.weakWeight).toBe(2);
    expect(isCapitalsMastered(p)).toBe(false);
    p = applyCountryResult(p, true, 3000, 'capitals');
    expect(isCapitalsMastered(p)).toBe(false);
    p = applyCountryResult(p, true, 4000, 'capitals');
    expect(p.weakWeight).toBe(0);
    expect(isCapitalsMastered(p)).toBe(true);
  });
});

describe('Fair star unlock rules', () => {
  it('awards stars for 1-Min Blitz >= 15 and rejects 14', () => {
    expect(
      evaluateStarEarned({ isBlitz: true, score: 15, answeredCount: 16, poolLength: 195, accuracy: 94, lives: 3 }),
    ).toBe(true);
    expect(
      evaluateStarEarned({ isBlitz: true, score: 14, answeredCount: 14, poolLength: 195, accuracy: 100, lives: 3 }),
    ).toBe(false);
  });

  it('awards star on large deck milestone (e.g. 46/49 = 94% on All Flags even at 0 lives)', () => {
    expect(
      evaluateStarEarned({ isBlitz: false, score: 46, answeredCount: 49, poolLength: 195, accuracy: 94, lives: 0 }),
    ).toBe(true);
    expect(
      evaluateStarEarned({ isBlitz: false, score: 20, answeredCount: 23, poolLength: 195, accuracy: 87, lives: 0 }),
    ).toBe(false);
    expect(getStarRequirementHint({ isBlitz: false, poolLength: 195 })).toContain('25+');
  });

  it('requires full run at >= 80% on small packs (<= 25)', () => {
    expect(
      evaluateStarEarned({ isBlitz: false, score: 10, answeredCount: 12, poolLength: 12, accuracy: 83, lives: 1 }),
    ).toBe(true);
    expect(
      evaluateStarEarned({ isBlitz: false, score: 9, answeredCount: 12, poolLength: 12, accuracy: 75, lives: 1 }),
    ).toBe(false);
    expect(
      evaluateStarEarned({ isBlitz: false, score: 10, answeredCount: 11, poolLength: 12, accuracy: 91, lives: 0 }),
    ).toBe(false);
  });
});

describe('Quiz distractors, Weak Spots, accented search, and resilient storage', () => {
  it('generates 4 and 6 unique valid choices with distinct capitals even on a 1-country Weak Spots pack', () => {
    const solo = SOVEREIGN_COUNTRIES[0]!;
    const c4 = buildChoices(solo, 4, [solo], SOVEREIGN_COUNTRIES, 'name');
    expect(c4).toHaveLength(4);
    expect(new Set(c4.map((c) => c.code)).size).toBe(4);
    expect(c4.some((c) => c.code === solo.code)).toBe(true);

    const c6 = buildChoices(solo, 6, [solo], SOVEREIGN_COUNTRIES, 'capital');
    expect(c6).toHaveLength(6);
    expect(new Set(c6.map((c) => c.code)).size).toBe(6);
    expect(new Set(c6.map((c) => normalizeSearch(c.capital))).size).toBe(6);
  });

  it('prioritizes weak spots ahead of learning and mastered countries', () => {
    const subset = SOVEREIGN_COUNTRIES.slice(0, 6);
    const map: Record<string, CountryProgress> = {
      [subset[0]!.code]: { correct: 3, wrong: 0, streak: 3, lastSeen: 1000, weakWeight: 0 },
      [subset[1]!.code]: { correct: 0, wrong: 1, streak: 0, lastSeen: 1000, weakWeight: 2 },
    };
    const queue = buildPrioritizedQueue(subset, map);
    expect(queue[0]?.code).toBe(subset[1]!.code);
    expect(queue[queue.length - 1]?.code).toBe(subset[0]!.code);
  });

  it('normalizes accented country and capital names cleanly for search', () => {
    expect(normalizeSearch("Côte d'Ivoire")).toContain('cote');
    expect(normalizeSearch('São Tomé and Príncipe')).toContain('sao tome');
    expect(normalizeSearch('Türkiye')).toBe('turkiye');
    expect(normalizeSearch('Malé')).toBe('male');
  });

  it('preserves track counters in storage sanitization and rejects malformed JSON cleanly', () => {
    const clean = sanitizePersistedData({
      version: 1,
      countries: {
        ph: {
          correct: 4,
          wrong: 1,
          streak: 2,
          lastSeen: 123,
          weakWeight: 0,
          capitalsCorrect: 2,
          mapCorrect: 1,
        },
        BAD: { correct: 10 },
      },
      modes: {},
      settings: { theme: 'light' },
    });
    expect(clean.countries.ph?.capitalsCorrect).toBe(2);
    expect(clean.countries.ph?.mapCorrect).toBe(1);
    expect('BAD' in clean.countries).toBe(false);

    const exported = buildExportPayload(clean);
    const reimported = parseImportPayload(exported, DEFAULT_SETTINGS);
    expect(reimported.countries.ph?.capitalsCorrect).toBe(2);
    expect(() => parseImportPayload('{not valid json', DEFAULT_SETTINGS)).toThrow();
    expect(() => parseImportPayload('null', DEFAULT_SETTINGS)).toThrow(/Invalid Blandified backup/);
    expect(() => parseImportPayload('[]', DEFAULT_SETTINGS)).toThrow(/Invalid Blandified backup/);
    expect(() => parseImportPayload('123', DEFAULT_SETTINGS)).toThrow(/Invalid Blandified backup/);
    expect(() => parseImportPayload('{"unrelated":true}', DEFAULT_SETTINGS)).toThrow(/Invalid Blandified backup/);
  });

  it('handles non-JSON HTTP 502 error bodies cleanly in Gist sync', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response('<html>502 Bad Gateway</html>', {
        status: 502,
        headers: { 'Content-Type': 'text/html' },
      })) as typeof fetch;
    try {
      await expect(
        syncPushGist(sanitizePersistedData({}), 'ghp_test', 'gist123'),
      ).rejects.toThrow(/HTTP 502/);
      await expect(
        syncPullGist('ghp_test', 'gist123', DEFAULT_SETTINGS),
      ).rejects.toThrow(/HTTP 502/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('World-atlas geometry & tight regional projection integrity', () => {
  it('maps tricky sovereign & territory features and projects every microstate inside its regional canvas', () => {
    expect(SOVEREIGN_COUNTRIES).toHaveLength(195);
    expect(TERRITORY_COUNTRIES.length).toBeGreaterThanOrEqual(30);

    const features = getAtlasFeatures();
    const mappedCodes = new Set(features.map((f) => f.countryCode).filter(Boolean));
    for (const code of ['fr', 'no', 'xk', 'ps', 'cy', 'so', 'tw', 'ss', 'fj', 'au']) {
      expect(mappedCodes.has(code)).toBe(true);
    }
    // Verify N. Cyprus and Somaliland map without dead click zones
    expect(features.find((f) => f.atlasName === 'N. Cyprus')?.countryCode).toBe('cy');
    expect(features.find((f) => f.atlasName === 'Somaliland')?.countryCode).toBe('so');

    // Every microstate projects cleanly inside its continent map bounds
    for (const c of ALL_COUNTRIES) {
      if (!c.isMicrostate) continue;
      const proj = createRegionProjection(c.continent, MAP_WIDTH, MAP_HEIGHT);
      const pt = proj([c.lng, c.lat]);
      expect(pt).not.toBeNull();
      expect(Number.isFinite(pt![0])).toBe(true);
      expect(Number.isFinite(pt![1])).toBe(true);
      expect(pt![0]).toBeGreaterThanOrEqual(-20);
      expect(pt![0]).toBeLessThanOrEqual(MAP_WIDTH + 20);
      expect(pt![1]).toBeGreaterThanOrEqual(-20);
      expect(pt![1]).toBeLessThanOrEqual(MAP_HEIGHT + 20);
    }
  });

  it('keeps portrait 358x540 regional projections unclipped for key edge landmarks', () => {
    const W = 358;
    const H = 540;
    const checks: Array<{ region: Parameters<typeof createRegionProjection>[0]; label: string; coord: [number, number] }> = [
      { region: 'Europe', label: 'Iceland', coord: [-19.02, 64.96] },
      { region: 'Europe', label: 'Northern Svalbard', coord: [20.3, 80.8] },
      { region: 'Europe', label: 'Portugal', coord: [-8.22, 39.40] },
      { region: 'Europe', label: 'Malta', coord: [14.38, 35.94] },
      { region: 'Asia', label: 'Japan', coord: [138.25, 36.20] },
      { region: 'Asia', label: 'Saudi Arabia', coord: [45.08, 23.89] },
      { region: 'Asia', label: 'Singapore', coord: [103.82, 1.35] },
      { region: 'World', label: 'Australia', coord: [133.78, -25.27] },
      { region: 'World', label: 'New Zealand', coord: [174.89, -40.90] },
      { region: 'World', label: 'Alaska/USA', coord: [-150.0, 64.0] },
    ];
    for (const item of checks) {
      const proj = createRegionProjection(item.region, W, H);
      const pt = proj(item.coord);
      expect(pt, `${item.region} ${item.label}`).not.toBeNull();
      expect(pt![0], `${item.region} ${item.label} X`).toBeGreaterThanOrEqual(0);
      expect(pt![0], `${item.region} ${item.label} X`).toBeLessThanOrEqual(W);
      expect(pt![1], `${item.region} ${item.label} Y`).toBeGreaterThanOrEqual(0);
      expect(pt![1], `${item.region} ${item.label} Y`).toBeLessThanOrEqual(H);
    }
  });

  it('separates overlapping clustered microstate pins (e.g. Hong Kong and Macau)', () => {
    const hk = ALL_COUNTRIES.find((c) => c.code === 'hk')!;
    const mo = ALL_COUNTRIES.find((c) => c.code === 'mo')!;
    const separated = separateOverlappingPins(
      [
        { country: hk, x: 200, y: 200 },
        { country: mo, x: 201, y: 200.5 },
      ],
      10,
    );
    const dist = Math.hypot(
      separated[1]!.x - separated[0]!.x,
      separated[1]!.y - separated[0]!.y,
    );
    expect(dist).toBeGreaterThanOrEqual(9.5);
  });
});
