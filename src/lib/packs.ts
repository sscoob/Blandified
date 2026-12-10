import type { Continent, Country, CountryProgress, GameModeId, ModeBest, PackId } from '../types';

export interface PackMeta {
  id: PackId;
  title: string;
  shortTitle: string;
  subtitle: string;
  group: 'difficulty' | 'region' | 'global' | 'review';
  continent?: Continent;
  difficulty?: 1 | 2 | 3;
  previewCodes: readonly string[];
}

export const DIFFICULTY_PACKS: readonly PackMeta[] = [
  {
    id: 'level-1',
    title: 'Level 1',
    shortTitle: 'Level 1',
    subtitle: 'Foundational nations',
    group: 'difficulty',
    difficulty: 1,
    previewCodes: ['us', 'jp', 'br', 'fr'],
  },
  {
    id: 'level-2',
    title: 'Level 2',
    shortTitle: 'Level 2',
    subtitle: 'Intermediate world',
    group: 'difficulty',
    difficulty: 2,
    previewCodes: ['hr', 'om', 'bo', 'gh'],
  },
  {
    id: 'level-3',
    title: 'Level 3',
    shortTitle: 'Level 3',
    subtitle: 'Deep mastery & islands',
    group: 'difficulty',
    difficulty: 3,
    previewCodes: ['ki', 'bt', 'st', 'dj'],
  },
];

export const REGION_PACKS: readonly PackMeta[] = [
  {
    id: 'europe',
    title: 'Europe',
    shortTitle: 'Europe',
    subtitle: '44 nations',
    group: 'region',
    continent: 'Europe',
    previewCodes: ['fr', 'de', 'it', 'gb'],
  },
  {
    id: 'asia',
    title: 'Asia',
    shortTitle: 'Asia',
    subtitle: '48 nations',
    group: 'region',
    continent: 'Asia',
    previewCodes: ['ph', 'jp', 'kr', 'in'],
  },
  {
    id: 'north-america',
    title: 'North America',
    shortTitle: 'N. America',
    subtitle: '23 nations',
    group: 'region',
    continent: 'North America',
    previewCodes: ['us', 'ca', 'mx', 'jm'],
  },
  {
    id: 'south-america',
    title: 'South America',
    shortTitle: 'S. America',
    subtitle: '12 nations',
    group: 'region',
    continent: 'South America',
    previewCodes: ['br', 'ar', 'co', 'pe'],
  },
  {
    id: 'africa',
    title: 'Africa',
    shortTitle: 'Africa',
    subtitle: '54 nations',
    group: 'region',
    continent: 'Africa',
    previewCodes: ['eg', 'za', 'ke', 'ma'],
  },
  {
    id: 'oceania',
    title: 'Oceania',
    shortTitle: 'Oceania',
    subtitle: '14 nations',
    group: 'region',
    continent: 'Oceania',
    previewCodes: ['au', 'nz', 'fj', 'pg'],
  },
];

export const SPECIAL_PACKS: readonly PackMeta[] = [
  {
    id: 'all',
    title: 'All Flags',
    shortTitle: 'World',
    subtitle: 'Complete world pool',
    group: 'global',
    previewCodes: ['ph', 'jp', 'br', 'ch'],
  },
  {
    id: 'weak-spots',
    title: 'Weak Spots',
    shortTitle: 'Weak Spots',
    subtitle: 'Spaced repetition review',
    group: 'review',
    previewCodes: [],
  },
];

export const ALL_PACKS: readonly PackMeta[] = [
  ...DIFFICULTY_PACKS,
  ...REGION_PACKS,
  ...SPECIAL_PACKS,
];

export const PACK_BY_ID: ReadonlyMap<PackId, PackMeta> = new Map(
  ALL_PACKS.map((p) => [p.id, p]),
);

export interface ModeMeta {
  id: GameModeId;
  title: string;
  description: string;
  category: 'flags' | 'blitz' | 'map' | 'capitals' | 'study';
  scorable: boolean;
}

export const PACK_MODES: readonly ModeMeta[] = [
  {
    id: 'four-countries',
    title: '4 Countries',
    description: 'Flag shown · pick 1 of 4 names',
    category: 'flags',
    scorable: true,
  },
  {
    id: 'four-flags',
    title: '4 Flags',
    description: 'Country name · pick 1 of 4 flags',
    category: 'flags',
    scorable: true,
  },
  {
    id: 'six-choices',
    title: 'Six Choices',
    description: 'Flag shown · pick 1 of 6 names',
    category: 'flags',
    scorable: true,
  },
  {
    id: 'blitz-countries',
    title: '1 Min: Countries',
    description: '60s speed drill · flags to names',
    category: 'blitz',
    scorable: true,
  },
  {
    id: 'blitz-flags',
    title: '1 Min: Flags',
    description: '60s speed drill · names to flags',
    category: 'blitz',
    scorable: true,
  },
  {
    id: 'map-identify',
    title: 'Map Identify',
    description: 'Highlighted nation · pick 1 of 4',
    category: 'map',
    scorable: true,
  },
  {
    id: 'map-locate',
    title: 'Locate on Map',
    description: 'Tap the nation directly on the map',
    category: 'map',
    scorable: true,
  },
  {
    id: 'capitals',
    title: 'Capitals Quiz',
    description: 'Country ↔ Capital recall',
    category: 'capitals',
    scorable: true,
  },
  {
    id: 'flashcards',
    title: 'Flashcards',
    description: 'Flip cards · feed Weak Spots',
    category: 'study',
    scorable: false,
  },
  {
    id: 'atlas',
    title: 'Reference Atlas',
    description: 'Searchable table & map details',
    category: 'study',
    scorable: false,
  },
];

export const SCORABLE_MENU_MODES: readonly ModeMeta[] = PACK_MODES.filter((m) => m.scorable);

export function modeKey(packId: PackId, modeId: GameModeId): string {
  return `${packId}:${modeId}`;
}

export function isCountryMastered(progress: CountryProgress | undefined): boolean {
  if (!progress) return false;
  return progress.correct >= 1 && progress.weakWeight === 0;
}

export function isCapitalsMastered(progress: CountryProgress | undefined): boolean {
  return Boolean(progress && (progress.capitalsCorrect ?? 0) >= 1 && progress.weakWeight === 0);
}

export function isMapMastered(progress: CountryProgress | undefined): boolean {
  return Boolean(progress && (progress.mapCorrect ?? 0) >= 1 && progress.weakWeight === 0);
}

export type TrackId = 'capitals' | 'geography';

export interface TrackStats {
  mastered: number;
  total: number;
  percent: number;
  starsEarned: number;
  totalStars: number;
}

// The 8 track modes shown on each track's hub, as persisted mode keys:
// two global modes on the 'all' pack + one regional mode per region pack
const CAPITALS_TRACK_KEYS: readonly string[] = [
  modeKey('all', 'capitals'),
  modeKey('all', 'capitals-reverse'),
  ...REGION_PACKS.map((r) => modeKey(r.id, 'capitals')),
];

const GEOGRAPHY_TRACK_KEYS: readonly string[] = [
  modeKey('all', 'map-identify'),
  modeKey('all', 'map-locate'),
  ...REGION_PACKS.map((r) => modeKey(r.id, 'map-locate')),
];

export function getTrackStats(
  track: TrackId,
  activeCountries: readonly Country[],
  progressMap: Record<string, CountryProgress>,
  modesMap: Record<string, ModeBest>,
): TrackStats {
  const total = activeCountries.length;
  const isMastered = track === 'capitals' ? isCapitalsMastered : isMapMastered;
  let mastered = 0;
  for (const c of activeCountries) {
    if (isMastered(progressMap[c.code])) mastered++;
  }
  const percent = total > 0 ? Math.round((mastered / total) * 100) : 0;

  // Stars across the exact 8 track modes shown on the track hub
  const trackKeys = track === 'capitals' ? CAPITALS_TRACK_KEYS : GEOGRAPHY_TRACK_KEYS;
  let starsEarned = 0;
  for (const key of trackKeys) {
    if (modesMap[key]?.starred) starsEarned++;
  }

  return { mastered, total, percent, starsEarned, totalStars: trackKeys.length };
}

export interface StarEarnParams {
  isBlitz: boolean;
  score: number;
  answeredCount: number;
  poolLength: number;
  accuracy: number;
  lives: number;
}

export function evaluateStarEarned({
  isBlitz,
  score,
  answeredCount,
  poolLength,
  accuracy,
  lives,
}: StarEarnParams): boolean {
  if (isBlitz) {
    return score >= 15;
  }
  const finishedFullRun = answeredCount >= poolLength && lives > 0 && accuracy >= 80;
  if (poolLength <= 25) {
    return finishedFullRun;
  }
  const milestoneScore = Math.min(25, Math.ceil(poolLength * 0.5));
  const hitMilestone = score >= milestoneScore && accuracy >= 85;
  return finishedFullRun || hitMilestone;
}

export function getStarRequirementHint({
  isBlitz,
  poolLength,
}: {
  isBlitz: boolean;
  poolLength: number;
}): string {
  if (isBlitz) return 'Star: score 15+ in 60s';
  if (poolLength <= 25) return 'Star: finish with 80%+ accuracy';
  const milestoneScore = Math.min(25, Math.ceil(poolLength * 0.5));
  return `Star: ${milestoneScore}+ correct at 85%+, or finish at 80%+`;
}

export function getWeakSpotCountries(
  activeCountries: readonly Country[],
  progressMap: Record<string, CountryProgress>,
): Country[] {
  return activeCountries
    .filter((c) => (progressMap[c.code]?.weakWeight ?? 0) > 0)
    .sort((a, b) => {
      const pa = progressMap[a.code];
      const pb = progressMap[b.code];
      const diff = (pb?.weakWeight ?? 0) - (pa?.weakWeight ?? 0);
      if (diff !== 0) return diff;
      return (pa?.lastSeen ?? 0) - (pb?.lastSeen ?? 0);
    });
}

export function getPackCountries(
  packId: PackId,
  activeCountries: readonly Country[],
  progressMap: Record<string, CountryProgress>,
): Country[] {
  if (packId === 'all') return [...activeCountries];
  if (packId === 'weak-spots') return getWeakSpotCountries(activeCountries, progressMap);
  const meta = PACK_BY_ID.get(packId);
  if (!meta) return [...activeCountries];
  if (meta.difficulty) {
    return activeCountries.filter((c) => c.difficulty === meta.difficulty);
  }
  if (meta.continent) {
    return activeCountries.filter((c) => c.continent === meta.continent);
  }
  return [...activeCountries];
}

export function getPackStats(
  packId: PackId,
  countries: readonly Country[],
  progressMap: Record<string, CountryProgress>,
  modesMap: Record<string, ModeBest>,
): { mastered: number; total: number; percent: number; starsEarned: number; totalStars: number } {
  const total = countries.length;
  let mastered = 0;
  for (const c of countries) {
    if (isCountryMastered(progressMap[c.code])) mastered++;
  }
  const percent = total > 0 ? Math.round((mastered / total) * 100) : 0;

  let starsEarned = 0;
  for (const m of SCORABLE_MENU_MODES) {
    if (m.id === 'capitals') {
      if (
        modesMap[modeKey(packId, 'capitals')]?.starred ||
        modesMap[modeKey(packId, 'capitals-reverse')]?.starred
      ) {
        starsEarned++;
      }
    } else if (modesMap[modeKey(packId, m.id)]?.starred) {
      starsEarned++;
    }
  }

  return {
    mastered,
    total,
    percent,
    starsEarned,
    totalStars: SCORABLE_MENU_MODES.length,
  };
}
