import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Compass,
  Flag as FlagIcon,
  RotateCcw,
  Settings,
  X,
} from 'lucide-react';
import { flagUrl } from '../data/countries';
import { buildPrioritizedQueue } from '../lib/quiz';
import { playSound } from '../lib/sound';
import type { Country, CountryProgress } from '../types';
import { Flag } from './Flag';
import { MapView } from './MapView';

interface FlashcardsViewProps {
  packTitle: string;
  packCountries: readonly Country[];
  allActiveCountries: readonly Country[];
  progressMap: Record<string, CountryProgress>;
  soundEnabled: boolean;
  onBack: () => void;
  onOpenSettings: () => void;
  onRateCard: (code: string, known: boolean) => void;
}

export function FlashcardsView({
  packTitle,
  packCountries,
  allActiveCountries,
  progressMap,
  soundEnabled,
  onBack,
  onOpenSettings,
  onRateCard,
}: FlashcardsViewProps) {
  const [frontMode, setFrontMode] = useState<'flag' | 'map'>('flag');
  const [deck, setDeck] = useState<Country[]>(() =>
    buildPrioritizedQueue(packCountries, progressMap),
  );
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [knownCount, setKnownCount] = useState(0);
  const [learningCount, setLearningCount] = useState(0);
  const [dragX, setDragX] = useState(0);

  const startXRef = useRef<number | null>(null);
  const draggedRef = useRef(false);
  const ratingLockRef = useRef(false);

  const card = useMemo(() => deck[index] ?? null, [deck, index]);
  const done = deck.length > 0 && index >= deck.length;

  // Preload next 3 cards' flag SVGs so card transitions have zero blank-box flash
  useEffect(() => {
    for (let offset = 0; offset < 4; offset++) {
      const nextCard = deck[index + offset];
      if (!nextCard) continue;
      const img = new Image();
      img.src = flagUrl(nextCard.code);
    }
  }, [deck, index]);

  // Reset rating lock whenever card index advances
  useEffect(() => {
    ratingLockRef.current = false;
  }, [index]);

  const rate = (known: boolean) => {
    if (!card || ratingLockRef.current) return;
    ratingLockRef.current = true;
    onRateCard(card.code, known);
    playSound(known ? 'correct' : 'wrong', soundEnabled);
    if (known) setKnownCount((n) => n + 1);
    else setLearningCount((n) => n + 1);
    setFlipped(false);
    setDragX(0);
    setIndex((i) => i + 1);
  };

  const restart = () => {
    ratingLockRef.current = false;
    setDeck(buildPrioritizedQueue(packCountries, progressMap));
    setIndex(0);
    setFlipped(false);
    setKnownCount(0);
    setLearningCount(0);
    setDragX(0);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    startXRef.current = e.clientX;
    draggedRef.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (startXRef.current === null) return;
    const dx = e.clientX - startXRef.current;
    if (Math.abs(dx) > 10) draggedRef.current = true;
    setDragX(Math.max(-140, Math.min(140, dx)));
  };

  const handlePointerUp = () => {
    if (startXRef.current === null) return;
    startXRef.current = null;
    if (dragX > 85) {
      rate(true);
      return;
    }
    if (dragX < -85) {
      rate(false);
      return;
    }
    setDragX(0);
  };

  if (deck.length === 0) {
    return (
      <div className="app-viewport flex w-full flex-col bg-[var(--bg)] text-[var(--text)]">
        <div className="mx-auto flex h-full w-full max-w-md flex-col justify-between px-4 safe-top safe-bottom">
          <header className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="btn-press flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface)]"
              style={{ border: '1px solid var(--border-card)' }}
            >
              <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </button>
            <span className="text-xs font-medium text-[var(--text-muted)]">{packTitle}</span>
            <div className="w-9" />
          </header>
          <div className="surface-static rounded-2xl p-6 text-center">
            <p className="text-sm font-medium">No cards in this deck</p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Pick a pack with countries to study flashcards.
            </p>
          </div>
          <div className="pb-2">
            <button
              type="button"
              onClick={onBack}
              className="btn-press w-full rounded-2xl bg-[var(--surface)] py-3 text-sm font-medium"
              style={{ border: '1px solid var(--border-card)' }}
            >
              Back
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (done || !card) {
    return (
      <div className="app-viewport flex w-full flex-col bg-[var(--bg)] text-[var(--text)]">
        <div className="mx-auto flex h-full w-full max-w-md flex-col justify-between px-4 safe-top safe-bottom">
          <header className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="btn-press flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface)]"
              style={{ border: '1px solid var(--border-card)' }}
            >
              <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </button>
            <span className="text-xs font-medium text-[var(--text-muted)]">{packTitle}</span>
            <div className="w-9" />
          </header>

          <div className="surface-static flex flex-col items-center rounded-2xl p-6 text-center">
            <h2 className="text-xl font-semibold">Deck Complete</h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Still-learning cards were added to your Weak Spots deck.
            </p>
            <div className="mt-5 grid w-full grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-[var(--success-soft)] py-3 text-[var(--success)]">
                <div className="tabular-nums text-xl font-semibold">{knownCount}</div>
                <div className="text-xs">Know it</div>
              </div>
              <div className="rounded-xl bg-[var(--error-soft)] py-3 text-[var(--error)]">
                <div className="tabular-nums text-xl font-semibold">{learningCount}</div>
                <div className="text-xs">Still learning</div>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 pb-2">
            <button
              type="button"
              onClick={restart}
              className="btn-press flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] py-3.5 text-sm font-semibold text-white"
            >
              <RotateCcw className="h-4 w-4" strokeWidth={2} />
              Study Deck Again
            </button>
            <button
              type="button"
              onClick={onBack}
              className="btn-press w-full rounded-2xl bg-[var(--surface)] py-3 text-sm font-medium text-[var(--text)]"
              style={{ border: '1px solid var(--border-card)' }}
            >
              Back to Pack
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-viewport flex w-full flex-col bg-[var(--bg)] text-[var(--text)]">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-4 safe-top safe-bottom">
        {/* Top Bar */}
        <header className="flex shrink-0 items-center justify-between gap-2 pb-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="btn-press flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface)]"
            style={{ border: '1px solid var(--border-card)' }}
          >
            <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.9} />
          </button>

          <div
            className="flex items-center rounded-xl bg-[var(--surface)] p-0.5 text-xs"
            style={{ border: '1px solid var(--border-card)' }}
          >
            <button
              type="button"
              onClick={() => {
                setFrontMode('flag');
                setFlipped(false);
              }}
              className={`flex items-center gap-1 rounded-[9px] px-2.5 py-1 font-medium transition-colors ${
                frontMode === 'flag'
                  ? 'bg-[var(--surface-active)] text-[var(--text)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              <FlagIcon className="h-3.5 w-3.5" strokeWidth={1.8} />
              Flag
            </button>
            <button
              type="button"
              onClick={() => {
                setFrontMode('map');
                setFlipped(false);
              }}
              className={`flex items-center gap-1 rounded-[9px] px-2.5 py-1 font-medium transition-colors ${
                frontMode === 'map'
                  ? 'bg-[var(--surface-active)] text-[var(--text)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              <Compass className="h-3.5 w-3.5" strokeWidth={1.8} />
              Map
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="tabular-nums text-xs font-medium text-[var(--text-muted)]">
              {index + 1}/{deck.length}
            </span>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open Settings"
              className="btn-press flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--text-muted)]"
              style={{ border: '1px solid var(--border-card)' }}
            >
              <Settings className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </header>

        {/* Progress Bar */}
        <div className="mb-3 h-1 w-full shrink-0 overflow-hidden rounded-full bg-[var(--surface-active)]">
          <div
            className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
            style={{ width: `${((index + 1) / Math.max(1, deck.length)) * 100}%` }}
          />
        </div>

        {/* Swipeable / Tappable Flashcard (clean non-glitchy iOS flip) */}
        <main className="flex min-h-0 flex-1 items-center justify-center py-1">
          <div
            role="button"
            tabIndex={0}
            aria-label={flipped ? `Card back: ${card.name}` : 'Tap to flip flashcard'}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onClick={() => {
              if (draggedRef.current) return;
              playSound('tap', soundEnabled);
              setFlipped((f) => !f);
            }}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                setFlipped((f) => !f);
              }
            }}
            className="surface-static answer-card-sheen relative flex h-full max-h-[500px] w-full flex-col items-center justify-between overflow-hidden rounded-3xl p-5 transition-[transform,border-color] duration-150"
            style={{
              transform: `translateX(${dragX}px) rotate(${dragX * 0.04}deg)`,
              borderColor:
                dragX > 45
                  ? 'var(--success)'
                  : dragX < -45
                    ? 'var(--error)'
                    : 'var(--border-strong)',
            }}
          >
            {!flipped ? (
              <>
                <span className="text-[11px] font-medium tracking-wider text-[var(--text-dim)] uppercase">
                  Tap card to reveal
                </span>
                <div className="flag-stage-vignette flex min-h-0 w-full flex-1 items-center justify-center rounded-2xl py-4">
                  {frontMode === 'flag' ? (
                    <Flag
                      code={card.code}
                      name="Flashcard flag"
                      priority
                      className="w-64 max-w-[78%] rounded-xl shadow-lg"
                    />
                  ) : (
                    <MapView
                      region={card.continent}
                      mode="preview"
                      activeCountries={allActiveCountries}
                      highlightCode={card.code}
                      className="h-full max-h-64 w-full"
                    />
                  )}
                </div>
                <span className="text-xs text-[var(--text-muted)]">
                  Swipe right if known · left to review
                </span>
              </>
            ) : (
              <div className="flex h-full w-full flex-col justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Flag code={card.code} name={card.name} priority className="w-16 shrink-0 rounded-lg" />
                  <div className="min-w-0">
                    <h2 className="truncate text-xl font-semibold tracking-tight">{card.name}</h2>
                    <p className="text-sm text-[var(--text-muted)]">
                      Capital: <span className="font-medium text-[var(--text)]">{card.capital}</span>
                    </p>
                    <p className="text-xs text-[var(--text-dim)]">
                      {card.continent} · Level {card.difficulty}
                    </p>
                  </div>
                </div>

                <MapView
                  region={card.continent}
                  mode="preview"
                  activeCountries={allActiveCountries}
                  highlightCode={card.code}
                  className="min-h-0 flex-1 w-full"
                />
              </div>
            )}
          </div>
        </main>

        {/* Bottom Action Buttons */}
        <footer className="mt-3 grid shrink-0 grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => rate(false)}
            className="btn-press flex items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-semibold"
            style={{
              backgroundColor: 'var(--error-soft)',
              color: 'var(--error)',
              border: '1px solid rgba(239, 68, 68, 0.28)',
            }}
          >
            <X className="h-4 w-4" strokeWidth={2.2} />
            Still learning
          </button>
          <button
            type="button"
            onClick={() => rate(true)}
            className="btn-press flex items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-semibold"
            style={{
              backgroundColor: 'var(--success-soft)',
              color: 'var(--success)',
              border: '1px solid rgba(34, 197, 94, 0.28)',
            }}
          >
            <Check className="h-4 w-4" strokeWidth={2.2} />
            Know it
          </button>
        </footer>
      </div>
    </div>
  );
}
