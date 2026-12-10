import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, RotateCcw, Settings, X } from 'lucide-react';
import { haptic, playSound } from '../lib/sound.ts';
import { buildItemQueue } from './engine.ts';
import type { FlashcardModeDef, GameDef, GameItem, ItemProgress } from './types.ts';

interface Props {
  game: GameDef;
  mode: FlashcardModeDef;
  packTitle: string;
  packItems: readonly GameItem[];
  progress: Record<string, ItemProgress>;
  soundEnabled: boolean;
  paused: boolean;
  onBack: () => void;
  onOpenSettings: () => void;
  onRateCard: (itemId: string, known: boolean) => void;
}

export function GameFlashcardsView({
  game,
  mode,
  packTitle,
  packItems,
  progress,
  soundEnabled,
  paused,
  onBack,
  onOpenSettings,
  onRateCard,
}: Props) {
  const [deck, setDeck] = useState<GameItem[]>(() => buildItemQueue(packItems, progress));
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);
  const [again, setAgain] = useState<GameItem[]>([]);
  const card = deck[index];
  const done = index >= deck.length;
  const rating = useRef(false);
  useLayoutEffect(() => {
    rating.current = false;
  }, [deck, index]);

  const rate = useCallback(
    (isKnown: boolean) => {
      if (!card || !flipped || paused || rating.current) return;
      rating.current = true;
      onRateCard(card.id, isKnown);
      playSound(isKnown ? 'correct' : 'tap', soundEnabled);
      haptic(isKnown ? 'success' : 'light');
      if (isKnown) setKnown((k) => k + 1);
      else setAgain((a) => [...a, card]);
      setFlipped(false);
      setIndex((i) => i + 1);
    },
    [card, flipped, paused, onRateCard, soundEnabled],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (paused || done || e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === ' ' || e.key === 'Enter') {
        if (e.target instanceof Element && e.target.closest('button, a[href], input, select, textarea, [contenteditable]')) return;
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        e.preventDefault();
        rate(e.key === 'ArrowRight');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, done, flipped, rate]);

  const restart = (items: readonly GameItem[]) => {
    setDeck(buildItemQueue(items, {}));
    setIndex(0);
    setFlipped(false);
    setKnown(0);
    setAgain([]);
  };

  return (
    <div className="app-viewport flex w-full flex-col bg-[var(--bg)] text-[var(--text)]" data-game-flashcards={game.id}>
      <div className="mx-auto flex h-full w-full max-w-md flex-col px-4 safe-bottom">
        <header className="sticky-header -mx-4 grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 pb-2 tabular-nums">
          <button
            type="button"
            onClick={onBack}
            aria-label="Go Back"
            className="btn-press flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface)]"
            style={{ border: '1px solid var(--border-card)' }}
          >
            <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.9} />
          </button>
          <span className="text-xs font-medium text-[var(--text-muted)]">
            {done ? packTitle : `${index + 1} / ${deck.length}`}
          </span>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            className="btn-press flex h-9 w-9 items-center justify-center justify-self-end rounded-xl bg-[var(--surface)] text-[var(--text-muted)]"
            style={{ border: '1px solid var(--border-card)' }}
          >
            <Settings className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </header>

        {done || !card ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
            <div>
              <h2 className="text-xl font-semibold tracking-tight">{deck.length ? 'Deck complete' : 'No cards in this pack yet'}</h2>
              {deck.length > 0 && <p className="mt-1 text-sm text-[var(--text-muted)] tabular-nums">
                {known} known · {again.length} still learning
              </p>}
            </div>
            <div className="flex w-full flex-col gap-2.5">
              {again.length > 0 && (
                <button
                  type="button"
                  onClick={() => restart(again)}
                  className="btn-press w-full rounded-2xl bg-[var(--accent)] py-3.5 text-sm font-semibold text-white"
                >
                  Review {again.length} again
                </button>
              )}
              <button
                type="button"
                disabled={!packItems.length}
                onClick={() => restart(packItems)}
                className="btn-press flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--surface)] py-3.5 text-sm font-semibold disabled:opacity-40"
                style={{ border: '1px solid var(--border-card)' }}
              >
                <RotateCcw className="h-4 w-4" strokeWidth={1.9} /> Restart deck
              </button>
              <button type="button" onClick={onBack} className="btn-press w-full py-3 text-sm font-medium text-[var(--text-muted)]">
                Back to modes
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="surface-static mt-2 flex min-h-0 flex-1 flex-col overflow-y-auto rounded-3xl" data-flashcard-flipped={flipped}>
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                aria-label={flipped ? 'Show front of card' : 'Reveal answer'}
                aria-expanded={flipped}
                className={flipped
                  ? 'btn-press min-h-11 shrink-0 self-end px-5 text-xs font-medium text-[var(--text-muted)]'
                  : 'flex flex-1 flex-col items-center justify-center gap-4 p-5'}
              >
                {flipped ? 'Show front' : <>
                  {game.renderFace(card, mode.front, 'card')}
                  <span className="text-xs font-medium text-[var(--text-muted)]">Tap to reveal</span>
                </>}
              </button>
              {flipped && <div className="animate-modal-pop px-5 pb-5">{game.renderDetail(card)}</div>}
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-2.5 py-3">
              <button
                type="button"
                disabled={!flipped}
                onClick={() => rate(false)}
                className="btn-press flex items-center justify-center gap-2 rounded-2xl bg-[var(--error-soft)] py-3.5 text-sm font-semibold text-[var(--error-text)] disabled:opacity-35"
              >
                <X className="h-4 w-4" strokeWidth={2.4} /> Still learning
              </button>
              <button
                type="button"
                disabled={!flipped}
                onClick={() => rate(true)}
                className="btn-press flex items-center justify-center gap-2 rounded-2xl bg-[var(--success-soft)] py-3.5 text-sm font-semibold text-[var(--success-text)] disabled:opacity-35"
              >
                <Check className="h-4 w-4" strokeWidth={2.4} /> Got it
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
