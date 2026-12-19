import { SOVEREIGN_COUNTRIES } from '../data/countries.ts';
import type { Country, CountryProgress } from '../types';
import { isCountryMastered } from './packs.ts';

export function shuffle<T>(items: readonly T[], random = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j] as T;
    arr[j] = tmp as T;
  }
  return arr;
}

/**
 * Build a study/quiz queue that prioritizes missed countries (weakWeight > 0),
 * then unseen/unmastered countries, then mastered ones — with organic shuffling within tiers.
 */
export function buildPrioritizedQueue(
  pool: readonly Country[],
  progressMap: Record<string, CountryProgress>,
): Country[] {
  const weak: Country[] = [];
  const learning: Country[] = [];
  const mastered: Country[] = [];

  for (const c of pool) {
    const p = progressMap[c.code];
    if (p && p.weakWeight > 0) {
      weak.push(c);
    } else if (isCountryMastered(p)) {
      mastered.push(c);
    } else {
      learning.push(c);
    }
  }

  return [...shuffle(weak), ...shuffle(learning), ...shuffle(mastered)];
}

/**
 * Pick smart distractors for a multiple-choice question:
 * - Never duplicates target or another distractor
 * - Every choice has a distinct capital string
 * - Prefers distractors from the same pack first, then same continent, then global fallback
 */
export function buildChoices(
  target: Country,
  count: number,
  packPool: readonly Country[],
  allPool: readonly Country[],
  uniqueField: 'name' | 'capital' = 'name',
  random = Math.random,
): Country[] {
  const chosen: Country[] = [target];
  const seenCodes = new Set<string>([target.code]);
  const seenValues = new Set([normalizeSearch(target[uniqueField])]);
  const seenCapitals = new Set([normalizeSearch(target.capital)]);

  const tryAddFrom = (candidates: readonly Country[]) => {
    for (const cand of shuffle(candidates, random)) {
      if (chosen.length >= count) break;
      if (seenCodes.has(cand.code)) continue;
      const val = normalizeSearch(cand[uniqueField]);
      const capital = normalizeSearch(cand.capital);
      if (!val || !capital || seenValues.has(val) || seenCapitals.has(capital)) continue;
      seenCodes.add(cand.code);
      seenValues.add(val);
      seenCapitals.add(capital);
      chosen.push(cand);
    }
  };

  // Tier 1: same pack & same continent (hardest, most educational distractors)
  tryAddFrom(packPool.filter((c) => c.continent === target.continent));
  // Tier 2: same pack
  if (chosen.length < count) tryAddFrom(packPool);
  // Tier 3: same continent globally
  if (chosen.length < count) {
    tryAddFrom(allPool.filter((c) => c.continent === target.continent));
  }
  // Tier 4: global fallback (ensures small Weak Spots decks still always have 4 or 6 choices)
  if (chosen.length < count) tryAddFrom(allPool);
  if (chosen.length < count) tryAddFrom(SOVEREIGN_COUNTRIES);

  return shuffle(chosen, random);
}

export type AnswerTrack = 'flags' | 'capitals' | 'map';

export function applyCountryResult(
  prev: CountryProgress | undefined,
  correct: boolean,
  now = Date.now(),
  track: AnswerTrack = 'flags',
): CountryProgress {
  const base: CountryProgress = prev ?? {
    correct: 0,
    wrong: 0,
    streak: 0,
    lastSeen: 0,
    weakWeight: 0,
  };

  const capitalsCorrect = base.capitalsCorrect ?? 0;
  const capitalsWrong = base.capitalsWrong ?? 0;
  const mapCorrect = base.mapCorrect ?? 0;
  const mapWrong = base.mapWrong ?? 0;

  if (correct) {
    const result: CountryProgress = {
      correct: base.correct + 1,
      wrong: base.wrong,
      streak: base.streak + 1,
      lastSeen: now,
      weakWeight: Math.max(0, base.weakWeight - 1),
      capitalsCorrect,
      capitalsWrong,
      mapCorrect,
      mapWrong,
    };
    if (track === 'capitals') result.capitalsCorrect = capitalsCorrect + 1;
    if (track === 'map') result.mapCorrect = mapCorrect + 1;
    return result;
  }

  const result: CountryProgress = {
    correct: base.correct,
    wrong: base.wrong + 1,
    streak: 0,
    lastSeen: now,
    weakWeight: Math.min(6, base.weakWeight + 2),
    capitalsCorrect,
    capitalsWrong,
    mapCorrect,
    mapWrong,
  };
  if (track === 'capitals') result.capitalsWrong = capitalsWrong + 1;
  if (track === 'map') result.mapWrong = mapWrong + 1;
  return result;
}

export function normalizeSearch(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}
