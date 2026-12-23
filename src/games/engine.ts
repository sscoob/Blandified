import { normalizeSearch, shuffle } from '../lib/quiz.ts';
import type { GameDef, GameItem, GameModeBest, GameProgress, ItemProgress } from './types.ts';

export function emptyGameProgress(): GameProgress {
  return { items: {}, modes: {} };
}

export function isItemMastered(p: ItemProgress | undefined): boolean {
  return Boolean(p && p.correct >= 1 && p.weakWeight === 0);
}

export function masteryLabel(progress: ItemProgress | undefined) {
  if (progress?.weakWeight) return 'Weak spot';
  return isItemMastered(progress) ? 'Mastered' : 'Unseen';
}

export function applyItemResult(prev: ItemProgress | undefined, correct: boolean, now = Date.now()): ItemProgress {
  const base = prev ?? { correct: 0, wrong: 0, streak: 0, lastSeen: 0, weakWeight: 0 };
  return correct
    ? {
        correct: base.correct + 1,
        wrong: base.wrong,
        streak: base.streak + 1,
        lastSeen: now,
        weakWeight: Math.max(0, base.weakWeight - 1),
      }
    : {
        correct: base.correct,
        wrong: base.wrong + 1,
        streak: 0,
        lastSeen: now,
        weakWeight: Math.min(6, base.weakWeight + 2),
      };
}

/** Missed items first, then unlearned, then mastered — shuffled inside each tier. */
export function buildItemQueue(pool: readonly GameItem[], progress: Record<string, ItemProgress>): GameItem[] {
  const weak: GameItem[] = [];
  const learning: GameItem[] = [];
  const mastered: GameItem[] = [];
  for (const item of pool) {
    const p = progress[item.id];
    if (p && p.weakWeight > 0) weak.push(item);
    else if (isItemMastered(p)) mastered.push(item);
    else learning.push(item);
  }
  return [...shuffle(weak), ...shuffle(learning), ...shuffle(mastered)];
}

/**
 * Unique choices for one question. Never repeats an id or a visible answer text,
 * prefers distractors from the same group (category, continent, country) inside the pack,
 * then the same group anywhere, then anything.
 */
export function buildItemChoices(
  target: GameItem,
  count: number,
  packPool: readonly GameItem[],
  allPool: readonly GameItem[],
  answerText: (item: GameItem) => string,
  group: (item: GameItem) => string,
  random = Math.random,
): GameItem[] {
  const chosen: GameItem[] = [target];
  const ids = new Set([target.id]);
  const texts = new Set([normalizeSearch(answerText(target))]);
  const targetGroup = group(target);
  const add = (cands: readonly GameItem[]) => {
    for (const c of shuffle(cands, random)) {
      if (chosen.length >= count) return;
      if (ids.has(c.id)) continue;
      const t = normalizeSearch(answerText(c));
      if (!t || texts.has(t)) continue;
      ids.add(c.id);
      texts.add(t);
      chosen.push(c);
    }
  };
  add(packPool.filter((c) => group(c) === targetGroup));
  if (chosen.length < count) add(packPool);
  if (chosen.length < count) add(allPool.filter((c) => group(c) === targetGroup));
  if (chosen.length < count) add(allPool);
  return shuffle(chosen, random);
}

export function getWeakItems(game: GameDef, progress: Record<string, ItemProgress>): GameItem[] {
  return game.items.filter((i) => (progress[i.id]?.weakWeight ?? 0) > 0);
}

export function getPackItems(game: GameDef, packId: string, progress: Record<string, ItemProgress>): GameItem[] {
  if (packId === 'weak-spots') return getWeakItems(game, progress);
  const pack = game.packs.find((p) => p.id === packId);
  return pack ? game.items.filter(pack.filter) : [...game.items];
}

export function gameModeKey(packId: string, modeId: string): string {
  return `${packId}:${modeId}`;
}

export interface GamePackStats {
  mastered: number;
  total: number;
  percent: number;
  stars: number;
  totalStars: number;
}

export function getGamePackStats(
  game: GameDef,
  packId: string,
  items: readonly GameItem[],
  progress: GameProgress,
): GamePackStats {
  let mastered = 0;
  for (const i of items) if (isItemMastered(progress.items[i.id])) mastered++;
  const scored = game.modes.filter((m) => m.kind === 'choice' || m.kind === 'locate');
  const stars = scored.filter((m) => progress.modes[gameModeKey(packId, m.id)]?.starred).length;
  return {
    mastered,
    total: items.length,
    percent: items.length ? Math.round((mastered / items.length) * 100) : 0,
    stars,
    totalStars: scored.length,
  };
}

export function mergeModeBest(
  cur: GameModeBest | undefined,
  s: { score: number; bestStreak: number; accuracy: number; starred: boolean },
  now = Date.now(),
): GameModeBest {
  return {
    bestScore: Math.max(cur?.bestScore ?? 0, s.score),
    bestStreak: Math.max(cur?.bestStreak ?? 0, s.bestStreak),
    bestAccuracy: Math.max(cur?.bestAccuracy ?? 0, s.accuracy),
    starred: Boolean(cur?.starred || s.starred),
    plays: (cur?.plays ?? 0) + 1,
    lastPlayed: now,
  };
}

export function matchesSearch(game: GameDef, item: GameItem, query: string, extraFaces: readonly string[] = []): boolean {
  const q = normalizeSearch(query);
  if (!q) return true;
  const fields = [item.name, ...(item.aliases ?? []), ...extraFaces.map((f) => game.faceText(item, f))];
  return fields.some((f) => normalizeSearch(f).includes(q));
}
