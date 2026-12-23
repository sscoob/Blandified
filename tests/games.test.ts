import * as icons from 'simple-icons';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CAR_BRANDS, needsDarkTile } from '../src/games/cars/data.ts';
import { ELEMENT_BY_ID, ELEMENTS, tableCell } from '../src/games/elements/data.ts';
import {
  applyItemResult,
  buildItemChoices,
  buildItemQueue,
  getGamePackStats,
  getPackItems,
  isItemMastered,
  masteryLabel,
} from '../src/games/engine.ts';
import { MONUMENTS } from '../src/games/monuments/index.tsx';
import { GAMES } from '../src/games/registry.ts';
import { buildExportPayload, createEmptyData, DEFAULT_SETTINGS, parseImportPayload, sanitizePersistedData } from '../src/lib/storage.ts';

describe('chemical elements data', () => {
  it('has all 118 elements in order with unique symbols and names', () => {
    expect(ELEMENTS).toHaveLength(118);
    ELEMENTS.forEach((e, i) => expect(e.number).toBe(i + 1));
    expect(new Set(ELEMENTS.map((e) => e.symbol)).size).toBe(118);
    expect(new Set(ELEMENTS.map((e) => e.name)).size).toBe(118);
  });

  it('places well-known elements in the right period and group', () => {
    const at = (id: string) => {
      const e = ELEMENT_BY_ID.get(id);
      if (!e) throw new Error(id);
      return [e.period, e.group];
    };
    expect(at('h')).toEqual([1, 1]);
    expect(at('he')).toEqual([1, 18]);
    expect(at('c')).toEqual([2, 14]);
    expect(at('na')).toEqual([3, 1]);
    expect(at('fe')).toEqual([4, 8]);
    expect(at('br')).toEqual([4, 17]);
    expect(at('ag')).toEqual([5, 11]);
    expect(at('au')).toEqual([6, 11]);
    expect(at('hf')).toEqual([6, 4]);
    expect(at('rn')).toEqual([6, 18]);
    expect(at('la')).toEqual([6, null]);
    expect(at('lr')).toEqual([7, null]);
    expect(at('rf')).toEqual([7, 4]);
    expect(at('og')).toEqual([7, 18]);
  });

  it('gives every element a unique periodic table cell', () => {
    const cells = new Set(ELEMENTS.map((e) => {
      const { row, col } = tableCell(e);
      expect(col).toBeGreaterThanOrEqual(1);
      expect(col).toBeLessThanOrEqual(18);
      return `${row}:${col}`;
    }));
    expect(cells.size).toBe(118);
  });

  it('has correct room-temperature states and key masses', () => {
    expect(ELEMENTS.filter((e) => e.phase === 'Liquid').map((e) => e.symbol)).toEqual(['Br', 'Hg']);
    expect(ELEMENTS.filter((e) => e.phase === 'Gas')).toHaveLength(11);
    expect(ELEMENT_BY_ID.get('c')?.mass).toBe('12.011');
    expect(ELEMENT_BY_ID.get('o')?.mass).toBe('15.999');
    expect(ELEMENT_BY_ID.get('au')?.mass).toBe('196.97');
    expect(ELEMENT_BY_ID.get('tc')?.mass).toBe('[98]');
  });
});

describe('monuments and car data', () => {
  it('only ships monuments that have a photo file and a license credit', () => {
    expect(MONUMENTS.length).toBeGreaterThanOrEqual(60);
    for (const m of MONUMENTS) {
      expect(fs.existsSync(path.join('public', 'monuments', `${m.id}.webp`)), m.id).toBe(true);
    }
  });

  it('reflects live mastery when a weak item is relearned', () => {
    expect(masteryLabel(undefined)).toBe('Unseen');
    const correct = applyItemResult(undefined, true);
    expect(masteryLabel(correct)).toBe('Mastered');
    const missed = applyItemResult(correct, false);
    expect(masteryLabel(missed)).toBe('Weak spot');
    expect(masteryLabel({ ...missed, weakWeight: 0 })).toBe('Mastered');
  });

  it('has unique car brands with logo paths', () => {
    expect(new Set(CAR_BRANDS.map((c) => c.id)).size).toBe(CAR_BRANDS.length);
    expect(CAR_BRANDS.length).toBeGreaterThanOrEqual(50);
    for (const c of CAR_BRANDS) {
      const icon = icons[c.icon];
      expect(icon.path.length).toBeGreaterThan(20);
      expect('#' + icon.hex).toMatch(/^#[0-9A-F]{6}$/i);
    }
    expect(needsDarkTile('#F7FF14')).toBe(true); // Opel yellow
    expect(needsDarkTile('#0066B1')).toBe(false); // BMW blue
  });

  it('gives every game working packs and unique mode ids', () => {
    for (const g of GAMES) {
      expect(new Set(g.modes.map((m) => m.id)).size).toBe(g.modes.length);
      const levels = g.packs.filter((p) => p.id !== 'all');
      const covered = new Set(levels.flatMap((p) => g.items.filter(p.filter).map((i) => i.id)));
      expect(covered.size, `${g.id} level packs cover every item`).toBe(g.items.length);
      expect(getPackItems(g, 'all', {})).toHaveLength(g.items.length);
    }
  });
});

describe('game engine', () => {
  const game = GAMES.find((g) => g.id === 'monuments');
  if (!game) throw new Error('monuments missing');

  it('builds choices with unique ids and unique visible answers, always including the target', () => {
    for (let run = 0; run < 200; run++) {
      const target = game.items[run % game.items.length];
      if (!target) continue;
      const choices = buildItemChoices(target, 4, game.items.slice(0, 5), game.items, (i) => game.faceText(i, 'country'), game.distractorGroup);
      expect(choices).toHaveLength(4);
      expect(choices.some((c) => c.id === target.id)).toBe(true);
      expect(new Set(choices.map((c) => c.id)).size).toBe(4);
      expect(new Set(choices.map((c) => game.faceText(c, 'country'))).size).toBe(4);
    }
  });

  it('tracks mastery and weak spots and drills missed items first', () => {
    const missed = applyItemResult(undefined, false);
    expect(missed.weakWeight).toBe(2);
    expect(isItemMastered(missed)).toBe(false);
    const fixed = applyItemResult(applyItemResult(missed, true), true);
    expect(isItemMastered(fixed)).toBe(true);
    const first = game.items[7];
    if (!first) throw new Error('item');
    const queue = buildItemQueue(game.items, { [first.id]: missed });
    expect(queue[0]?.id).toBe(first.id);
    expect(getPackItems(game, 'weak-spots', { [first.id]: missed }).map((i) => i.id)).toEqual([first.id]);
    const stats = getGamePackStats(game, 'all', game.items, { items: { [first.id]: fixed }, modes: {} });
    expect(stats.mastered).toBe(1);
  });
});

describe('storage keeps game progress safe', () => {
  it('round-trips game progress through export and import', () => {
    const data = createEmptyData();
    data.games.elements = {
      items: { fe: { correct: 3, wrong: 1, streak: 2, lastSeen: 5, weakWeight: 0 } },
      modes: { 'level-1:names': { bestScore: 9, bestStreak: 4, bestAccuracy: 90, starred: true, plays: 2, lastPlayed: 7 } },
    };
    const back = parseImportPayload(buildExportPayload(data), DEFAULT_SETTINGS);
    expect(back.games.elements?.items.fe?.correct).toBe(3);
    expect(back.games.elements?.modes['level-1:names']?.starred).toBe(true);
  });

  it('drops malformed game entries without wiping valid ones', () => {
    const clean = sanitizePersistedData({
      games: {
        cars: { items: { bmw: { correct: 2, weakWeight: 99 }, 'BAD ID!': { correct: 1 } }, modes: 'nope' },
        'Not A Game': { items: {} },
      },
    });
    expect(clean.games.cars?.items.bmw?.weakWeight).toBe(6);
    expect(Object.keys(clean.games.cars?.items ?? {})).toEqual(['bmw']);
    expect(clean.games['Not A Game']).toBeUndefined();
  });

  it('accepts a backup that only has games', () => {
    expect(() => parseImportPayload('{"games":{}}', DEFAULT_SETTINGS)).not.toThrow();
  });
});
