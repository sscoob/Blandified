import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export type GameId = 'elements' | 'monuments' | 'cars';

/** Minimal shape every quiz item shares. Game-specific data is looked up by id. */
export interface GameItem {
  id: string;
  name: string;
  level: number;
  aliases?: readonly string[];
}

export interface GamePack {
  id: string; // 'level-1' | ... | 'all' | 'weak-spots'
  title: string;
  subtitle: string;
  filter: (item: GameItem) => boolean;
}

/** Where a face is drawn: the big prompt, an answer button, a flashcard, or a small list thumb. */
export type FaceRole = 'prompt' | 'choice' | 'card' | 'thumb';

export interface ChoiceModeDef {
  kind: 'choice';
  id: string;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  prompt: string; // face id shown as the question
  answer: string; // face id shown on the answer buttons
  question: string; // e.g. "Which element is this?"
  choices: 4 | 6;
  blitz?: boolean;
  /** Answer buttons hold pictures (logos, photos) rather than text. */
  visualAnswers?: boolean;
}

export interface LocateModeDef {
  kind: 'locate';
  id: string;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  prompt: string;
  question: string;
}

export interface FlashcardModeDef {
  kind: 'flashcards';
  id: 'flashcards';
  title: string;
  subtitle: string;
  icon: LucideIcon;
  front: string;
}

export interface ReferenceModeDef {
  kind: 'reference';
  id: 'reference';
  title: string;
  subtitle: string;
  icon: LucideIcon;
}

export type GameModeDef = ChoiceModeDef | LocateModeDef | FlashcardModeDef | ReferenceModeDef;

export interface LocatorProps {
  items: readonly GameItem[]; // pickable items in this session's pack
  targetId: string;
  picked: string | null; // wrong pick shown in red, target shown in green once answered
  answered: boolean;
  onPick: (id: string) => void;
}

export interface ReferenceProps {
  items: readonly GameItem[];
  progress: Record<string, ItemProgress>;
}

export interface GameDef {
  id: GameId;
  title: string;
  tagline: string;
  noun: string; // singular, e.g. "element"
  nounPlural: string;
  items: readonly GameItem[];
  packs: readonly GamePack[];
  modes: readonly GameModeDef[];
  /** Plain text for a face: used for unique choices, accessibility and search. */
  faceText: (item: GameItem, face: string) => string;
  renderFace: (item: GameItem, face: string, role: FaceRole) => ReactNode;
  renderDetail: (item: GameItem) => ReactNode;
  /** Items in the same group make harder, more useful distractors. */
  distractorGroup: (item: GameItem) => string;
  /** Hub cover art. */
  renderCover: () => ReactNode;
  Locator?: (props: LocatorProps) => ReactNode;
  Reference?: (props: ReferenceProps) => ReactNode;
  credits?: ReactNode;
  /** Image URLs to warm up before a question shows. */
  preloadUrl?: (item: GameItem) => string | null;
}

export interface ItemProgress {
  correct: number;
  wrong: number;
  streak: number;
  lastSeen: number;
  weakWeight: number;
}

export interface GameModeBest {
  bestScore: number;
  bestStreak: number;
  bestAccuracy: number;
  starred: boolean;
  plays: number;
  lastPlayed: number;
}

export interface GameProgress {
  items: Record<string, ItemProgress>;
  modes: Record<string, GameModeBest>; // key `${packId}:${modeId}`
}
