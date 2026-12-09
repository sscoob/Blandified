import { carsGame } from './cars/index.tsx';
import { elementsGame } from './elements/index.tsx';
import { monumentsGame } from './monuments/index.tsx';
import type { GameDef, GameId } from './types.ts';

export const GAMES: readonly GameDef[] = [elementsGame, monumentsGame, carsGame];
export const GAME_BY_ID = new Map<string, GameDef>(GAMES.map((g) => [g.id, g]));
export const GAME_IDS: readonly GameId[] = GAMES.map((g) => g.id);
