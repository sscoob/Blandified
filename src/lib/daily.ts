import { SOVEREIGN_COUNTRIES } from '../data/countries';
import { buildItemChoices } from '../games/engine';
import { GAMES } from '../games/registry';
import type { GameId, GameItem } from '../games/types';
import type { Country } from '../types';
import { buildChoices, shuffle } from './quiz';

export type DailyQuestion = {
  answerId: string;
  choices: { id: string; label: string }[];
  question: string;
} & (
  | { gameId: 'atlas'; target: Country; mode: 'four-countries' | 'capitals' }
  | { gameId: GameId; target: GameItem; prompt: string }
);

// A private random stream keeps targets, distractors and slots independent of study progress.
export function generateDaily(date: string): DailyQuestion[] {
  let seed = Number(date.replaceAll('-', ''));
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const questions: DailyQuestion[] = [];
  // Use the common pool even when optional territories are enabled.
  const pool = SOVEREIGN_COUNTRIES;
  shuffle(pool, random).slice(0, 4).forEach((target, i) => {
    const capital = i >= 2;
    const field = capital ? 'capital' : 'name';
    questions.push({
      gameId: 'atlas', target, answerId: target.code,
      mode: capital ? 'capitals' : 'four-countries',
      question: capital ? 'What is the capital of' : 'Which country is this?',
      choices: buildChoices(target, 4, pool, pool, field, random)
        .map(country => ({ id: country.code, label: country[field] })),
    });
  });

  for (const game of GAMES) {
    const mode = game.modes.find(m => m.id === 'names');
    if (mode?.kind !== 'choice') throw new Error(`Missing names mode for ${game.id}`);
    for (const target of shuffle(game.items, random).slice(0, 2)) {
      const choices = buildItemChoices(target, 4, game.items, game.items, item => item.name, game.distractorGroup, random);
      questions.push({
        gameId: game.id, target, answerId: target.id, question: mode.question, prompt: mode.prompt,
        choices: choices.map(item => ({ id: item.id, label: item.name })),
      });
    }
  }
  return shuffle(questions, random);
}
