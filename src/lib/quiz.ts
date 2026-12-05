import type { Country, CountryProgress } from '../types';

export function shuffle<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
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
    } else if (p && p.weakWeight === 0 && (p.streak >= 2 || p.correct >= 3)) {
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
 * - When uniqueField === 'capital', guarantees every choice has a distinct capital string
 * - Prefers distractors from the same pack first, then same continent, then global fallback
 */
export function buildChoices(
  target: Country,
  count: number,
  packPool: readonly Country[],
  allPool: readonly Country[],
  uniqueField: 'name' | 'capital' = 'name',
): Country[] {
  const chosen: Country[] = [target];
  const seenCodes = new Set<string>([target.code]);
  const seenValues = new Set<string>([target[uniqueField].toLowerCase()]);

  const tryAddFrom = (candidates: readonly Country[]) => {
    for (const cand of shuffle(candidates)) {
      if (chosen.length >= count) break;
      if (seenCodes.has(cand.code)) continue;
      const val = cand[uniqueField].toLowerCase();
      if (seenValues.has(val)) continue;
      seenCodes.add(cand.code);
      seenValues.add(val);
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

  return shuffle(chosen);
}

export function applyCountryResult(
  prev: CountryProgress | undefined,
  correct: boolean,
  now = Date.now(),
): CountryProgress {
  const base: CountryProgress = prev ?? {
    correct: 0,
    wrong: 0,
    streak: 0,
    lastSeen: 0,
    weakWeight: 0,
  };

  if (correct) {
    return {
      correct: base.correct + 1,
      wrong: base.wrong,
      streak: base.streak + 1,
      lastSeen: now,
      weakWeight: Math.max(0, base.weakWeight - 1),
    };
  }

  return {
    correct: base.correct,
    wrong: base.wrong + 1,
    streak: 0,
    lastSeen: now,
    weakWeight: Math.min(6, base.weakWeight + 2),
  };
}

export function normalizeSearch(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}
