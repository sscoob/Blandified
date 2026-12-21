export type Continent =
  | 'Europe'
  | 'Asia'
  | 'North America'
  | 'South America'
  | 'Africa'
  | 'Oceania';

export type Difficulty = 1 | 2 | 3;

export interface Country {
  code: string; // ISO 3166-1 alpha-2 lowercase matching public/flags/<code>.svg
  numericCode: string; // ISO 3166-1 numeric 3-digit string matching world-atlas TopoJSON
  name: string;
  capital: string;
  continent: Continent;
  difficulty: Difficulty;
  lat: number;
  lng: number;
  isMicrostate: boolean;
  isTerritory: boolean;
  aliases?: readonly string[];
  mapFeatureName?: string; // fallback match for world-atlas features whose id is null (e.g. Kosovo)
}

export type PackId =
  | 'level-1'
  | 'level-2'
  | 'level-3'
  | 'europe'
  | 'asia'
  | 'north-america'
  | 'south-america'
  | 'africa'
  | 'oceania'
  | 'all'
  | 'weak-spots';

export type GameModeId =
  | 'four-countries'
  | 'four-flags'
  | 'six-choices'
  | 'blitz-countries'
  | 'blitz-flags'
  | 'map-identify'
  | 'map-locate'
  | 'capitals'
  | 'capitals-reverse'
  | 'flashcards'
  | 'atlas';

export type ScoredModeId = Exclude<GameModeId, 'flashcards' | 'atlas'>;

export interface CountryProgress {
  correct: number;
  wrong: number;
  streak: number;
  lastSeen: number; // epoch ms
  weakWeight: number; // > 0 means it appears in Weak Spots deck
  capitalsCorrect?: number; // per-track counters (backwards compatible)
  capitalsWrong?: number;
  mapCorrect?: number;
  mapWrong?: number;
}

export interface ModeBest {
  bestScore: number;
  bestStreak: number;
  bestAccuracy: number; // 0..100
  starred: boolean;
  plays: number;
  lastPlayed: number;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  quizPace: 'normal' | 'fast';
  headerPosition: 'auto' | 'compact' | 'lower';
  includeTerritories: boolean;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  showFlagInMapLocate: boolean;
  gistToken: string;
  gistId: string;
  lastGistSync: number;
}

import type { GameProgress } from './games/types.ts';

export interface DailyProgress {
  lastCompletedDate: string;
  streak: number;
  bestStreak: number;
  completedDates: string[];
  today?: { date: string; score: number; total: number; accuracy: number };
}

export interface PersistedData {
  daily?: DailyProgress;
  version: number;
  countries: Record<string, CountryProgress>;
  modes: Record<string, ModeBest>; // key: `${packId}:${modeId}`
  settings: AppSettings;
  games: Record<string, GameProgress>; // Blandified games other than Atlas, keyed by game id
}
