import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, RotateCcw, Settings, X } from 'lucide-react';
import type { RatingSnapshot } from '../lib/flashcardUndo';
import { FlashcardProgress, paintSwipeHint, SwipeHint, UndoRating } from '../components/FlashcardProgress';
import { evaluateSwipeRelease } from '../lib/gestures';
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
  onUndo: (id: string, previous: ItemProgress | undefined) => void;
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
  onUndo,
  onRateCard,
}: Props) {
  const [deck, setDeck] = useState<GameItem[]>(() => buildItemQueue(packItems, progress));
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [again, setAgain] = useState<GameItem[]>([]);
  const [last, setLast] = useState<RatingSnapshot<GameItem, ItemProgress> | null>(null);
  const card = deck[index];
  const done = index >= deck.length;
  const rating = useRef(false);
  const hintRef = useRef<HTMLDivElement>(null);
  const frame = useRef<number | null>(null);
  const swipeStart = useRef<{ x: number; y: number; time: number } | null>(null);
  const cancelSwipe = () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    swipeStart.current = null;
    paintSwipeHint(hintRef.current, 0, 0);
  };
  useLayoutEffect(() => {
    rating.current = false;
  }, [deck, index]);
  useLayoutEffect(() => cancelSwipe, [deck, index, flipped, paused]);

  // Preload & decode the next 3 cards so fast swipes have zero image pop-in.
  useEffect(() => {
    if (!game.preloadUrl) return;
    for (let offset = 1; offset <= 3; offset++) {
      const next = deck[index + offset];
      const url = next && game.preloadUrl(next);
      if (!url) continue;
      const img = new Image();
      img.src = url;
      void img.decode().catch(() => {});
    }
  }, [deck, index, game]);

  const undoLast = useCallback(() => {
    if (!last || paused || rating.current) return;
    onUndo(last.id, last.previous);
    setIndex(last.index);
    setAgain(last.review);
    setFlipped(false);
    setLast(null);
  }, [last, paused, onUndo]);

  const flipCard = useCallback(() => {
    playSound('tap', soundEnabled);
    setFlipped((f) => !f);
  }, [soundEnabled]);

  const rate = useCallback(
    (isKnown: boolean) => {
      if (!card || !flipped || paused || rating.current) return;
      rating.current = true;
      setLast({ index, review: again, id: card.id, previous: progress[card.id] });
      onRateCard(card.id, isKnown);
      const isLastCard = index + 1 >= deck.length;
      playSound(isLastCard ? 'complete' : isKnown ? 'correct' : 'wrong', soundEnabled);
      haptic(isKnown ? 'success' : 'error');
      if (!isKnown) setAgain((a) => [...a, card]);
      setFlipped(false);
      setIndex((i) => i + 1);
    },
    [card, flipped, paused, onRateCard, soundEnabled, index, deck.length, again, progress],
  );

  const startSwipe = (event: React.TouchEvent<HTMLDivElement>) => {
    cancelSwipe();
    const touch = event.touches[0];
    if (paused || !flipped || event.touches.length !== 1 || !touch) return;
    if (event.target instanceof Element && event.target.closest('button, a[href]')) return;
    swipeStart.current = { x: touch.clientX, y: touch.clientY, time: event.timeStamp };
  };

  const moveSwipe = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeStart.current;
    const touch = event.touches[0];
    if (!start || !touch || event.touches.length !== 1) return;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      paintSwipeHint(hintRef.current, touch.clientX - start.x, touch.clientY - start.y);
    });
  };

  const finishSwipe = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeStart.current;
    cancelSwipe();
    const touch = event.changedTouches[0];
    if (!start || !touch || event.touches.length) return;
    const dx = touch.clientX - start.x;
    const decision = evaluateSwipeRelease(dx, dx / Math.max(1, event.timeStamp - start.time), touch.clientY - start.y);
    if (decision) rate(decision === 'know');
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (paused || e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest('input, select, textarea, [contenteditable]')) return;
      if ((e.key === 'u' || e.key === 'U' || e.key === 'z' || e.key === 'Z') && last) {
        e.preventDefault();
        undoLast();
        return;
      }
      if (done) return;
      if (e.key === ' ' || e.key === 'Enter') {
        if (e.target instanceof Element && e.target.closest('button, a[href]')) return;
        e.preventDefault();
        flipCard();
      } else if (flipped && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        e.preventDefault();
        rate(e.key === 'ArrowRight');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, done, flipped, rate, flipCard, last, undoLast]);

  const restart = (items: readonly GameItem[]) => {
    setLast(null);
    setDeck(buildItemQueue(items, progress));
    setIndex(0);
    setFlipped(false);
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
            className="btn-press flex size-11 items-center justify-center rounded-xl bg-[var(--surface)]"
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
            className="btn-press flex size-11 items-center justify-center justify-self-end rounded-xl bg-[var(--surface)] text-[var(--text-muted)]"
            style={{ border: '1px solid var(--border-card)' }}
          >
            <Settings className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </header>

        {done || !card ? (
          <div className="flex flex-1 flex-col justify-between py-4">
            <div className="my-auto surface-static flex w-full flex-col items-center rounded-2xl p-6 text-center" data-deck-complete>
              <h2 className="text-xl font-semibold tracking-tight">{deck.length ? 'Deck complete' : 'No cards in this pack yet'}</h2>
              {deck.length > 0 && (
                <>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Still-learning cards were added to your Weak Spots deck.
                  </p>
                  <div className="mt-5 grid w-full grid-cols-2 gap-2.5 tabular-nums">
                    <div className="rounded-xl bg-[var(--success-soft)] py-3 text-[var(--success-text)]">
                      <div className="text-xl font-semibold">{index - again.length}</div>
                      <div className="text-xs">Got it</div>
                    </div>
                    <div className="rounded-xl bg-[var(--error-soft)] py-3 text-[var(--error-text)]">
                      <div className="text-xl font-semibold">{again.length}</div>
                      <div className="text-xs">Still learning</div>
                    </div>
                  </div>
                </>
              )}
            </div>
            <div className="flex w-full flex-col gap-2.5">
              {last && <UndoRating enabled={!paused} onUndo={undoLast} />}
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
            <FlashcardProgress reviewed={index} total={deck.length} />
            <div className="relative mt-2 min-h-0 flex-1">
              <div
                key={card.id}
                className="surface-static flex h-full flex-col overflow-y-auto overscroll-contain rounded-3xl"
                style={{ touchAction: 'pan-y pinch-zoom' }}
                data-flashcard-flipped={flipped}
                onTouchStart={startSwipe}
                onTouchMove={moveSwipe}
                onTouchCancel={cancelSwipe}
                onTouchEnd={finishSwipe}
              >
                <button
                  type="button"
                  onClick={flipCard}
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
                {flipped && (
                  <div className="animate-modal-pop flex-1 px-5 pb-5">
                    {game.renderDetail(card)}
                    <p className="mt-4 text-center text-xs text-[var(--text-muted)]">Swipe left to review · right if known</p>
                  </div>
                )}
              </div>
              <SwipeHint ref={hintRef} />
            </div>
            <UndoRating enabled={Boolean(last) && !paused} onUndo={undoLast} />
            <div className="grid shrink-0 grid-cols-2 gap-2.5 pb-3">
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
