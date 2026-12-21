import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
import { evaluateSwipeRelease, getSwipeTintDirection, getSwipeTintStrength, isTapGesture } from '../lib/gestures';
import { buildPrioritizedQueue } from '../lib/quiz';
import { haptic, playSound } from '../lib/sound';
import type { Country, CountryProgress } from '../types';
import { Flag } from './Flag';
import type { RatingSnapshot } from '../lib/flashcardUndo';
import { FlashcardProgress, UndoRating } from './FlashcardProgress';
import { MapView } from './MapView';

interface FlashcardsViewProps {
  packTitle: string;
  packCountries: readonly Country[];
  allActiveCountries: readonly Country[];
  progressMap: Record<string, CountryProgress>;
  soundEnabled: boolean;
  paused?: boolean;
  onBack: () => void;
  onOpenSettings: () => void;
  onUndo: (id: string, previous: CountryProgress | undefined) => void;
  onRateCard: (code: string, known: boolean) => void;
}

interface CardDrag {
  pointerId: number;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  lastX: number;
  lastTime: number;
  velocityX: number;
  totalTravel: number;
}

const RELEASE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

export function FlashcardsView({
  packTitle,
  packCountries,
  progressMap,
  soundEnabled,
  paused = false,
  onBack,
  onOpenSettings,
  onUndo,
  onRateCard,
}: FlashcardsViewProps) {
  const [frontMode, setFrontMode] = useState<'flag' | 'map'>('flag');
  const [deck, setDeck] = useState<Country[]>(() =>
    buildPrioritizedQueue(packCountries, progressMap),
  );
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [reviewCards, setReviewCards] = useState<Country[]>([]);
  const cardRef = useRef<HTMLDivElement>(null);
  const motionRef = useRef<HTMLDivElement>(null);
  const tintRef = useRef<HTMLDivElement>(null);
  const knowBadgeRef = useRef<HTMLSpanElement>(null);
  const learnBadgeRef = useRef<HTMLSpanElement>(null);
  // A populated drag ref means this pointer owns the card until release or cancellation.
  const dragRef = useRef<CardDrag | null>(null);
  const frameRef = useRef<number | null>(null);
  const ratingTimerRef = useRef<number | null>(null);

  const [last, setLast] = useState<RatingSnapshot<Country, CountryProgress> | null>(null);
  const card = deck[index];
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

  useLayoutEffect(() => () => {
    if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
    if (ratingTimerRef.current !== null) window.clearTimeout(ratingTimerRef.current);
  }, []);

  const paintCard = (dx: number, dy: number) => {
    const rotation = Math.max(-22, Math.min(22, dx * 0.045));
    const direction = getSwipeTintDirection(dx);
    const strength = getSwipeTintStrength(dx);
    const tone = direction === 'know' ? 'var(--success)' : 'var(--error)';
    const motion = motionRef.current;
    const tint = tintRef.current;
    if (motion) motion.style.transform = `translate3d(${dx}px, ${dy}px, 0) rotate(${rotation}deg)`;
    if (tint) {
      if (direction) tint.style.color = tone;
      tint.style.opacity = String(strength);
    }
    if (knowBadgeRef.current) knowBadgeRef.current.style.opacity = direction === 'know' ? String(strength) : '0';
    if (learnBadgeRef.current) learnBadgeRef.current.style.opacity = direction === 'learn' ? String(strength) : '0';
  };

  const stopDrag = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    const element = cardRef.current;
    if (drag && element) {
      try {
        if (element.hasPointerCapture(drag.pointerId)) {
          element.releasePointerCapture(drag.pointerId);
        }
      } catch {
        // Ignore synthetic or already-released pointer captures
      }
    }
  };

  const setReleaseTransition = (duration: number) => {
    if (motionRef.current) motionRef.current.style.transition = duration ? `transform ${duration}ms ${RELEASE_EASING}` : 'none';
    const fade = duration ? `opacity ${duration}ms ${RELEASE_EASING}` : 'none';
    if (tintRef.current) tintRef.current.style.transition = fade;
    if (knowBadgeRef.current) knowBadgeRef.current.style.transition = fade;
    if (learnBadgeRef.current) learnBadgeRef.current.style.transition = fade;
  };

  const resetMotion = () => {
    stopDrag();
    if (ratingTimerRef.current !== null) window.clearTimeout(ratingTimerRef.current);
    ratingTimerRef.current = null;
    setReleaseTransition(0);
    paintCard(0, 0);
  };

  const rate = (known: boolean) => {
    if (paused || !card || !motionRef.current || ratingTimerRef.current !== null) return;
    stopDrag();
    const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220;
    setReleaseTransition(duration);
    paintCard((known ? 1 : -1) * (window.innerWidth + 80), 0);
    setLast(index + 1 < deck.length ? { index, review: reviewCards, id: card.code, previous: progressMap[card.code] } : null);
    ratingTimerRef.current = window.setTimeout(() => {
      setFlipped(false);
      setIndex((i) => i + 1);
      ratingTimerRef.current = null;
    }, duration);
    // Save on release. Leaving the screen can cancel the exit animation.
    onRateCard(card.code, known);
    playSound(known ? 'correct' : 'wrong', soundEnabled);
    haptic(known ? 'success' : 'error');
    if (!known) setReviewCards((cards) => [...cards, card]);
  };

  // keyboard handler must always call the newest `rate` without re-binding the listener every render
  const rateRef = useRef(rate);
  rateRef.current = rate;

  const restart = (cards: readonly Country[]) => {
    resetMotion();
    setLast(null);
    setDeck(buildPrioritizedQueue(cards, progressMap));
    setIndex(0);
    setFlipped(false);
    setReviewCards([]);
  };

  const changeFrontMode = (mode: typeof frontMode) => {
    if (ratingTimerRef.current !== null || mode === frontMode) return;
    resetMotion();
    setFlipped(false);
    setFrontMode(mode);
  };

  const flipCard = () => {
    if (dragRef.current || ratingTimerRef.current !== null) return;
    playSound('tap', soundEnabled);
    setFlipped((value) => !value);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary && dragRef.current) {
      stopDrag();
      snapBack();
      return;
    }
    if (paused || e.button !== 0 || !e.isPrimary || dragRef.current || ratingTimerRef.current !== null) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events in tests or edge touch cancels may not allow capture
    }
    setReleaseTransition(0);
    paintCard(0, 0);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      currentX: e.clientX,
      currentY: e.clientY,
      lastX: e.clientX,
      lastTime: e.timeStamp,
      velocityX: 0,
      totalTravel: 0,
    };
  };

  const samplePointer = (drag: CardDrag, e: React.PointerEvent<HTMLDivElement>) => {
    const elapsed = e.timeStamp - drag.lastTime;
    if (elapsed > 80) drag.velocityX = 0;
    if (e.clientX === drag.currentX && e.clientY === drag.currentY) return;
    if (elapsed > 0) drag.velocityX = (e.clientX - drag.lastX) / elapsed;
    drag.totalTravel += Math.hypot(e.clientX - drag.currentX, e.clientY - drag.currentY);
    drag.currentX = drag.lastX = e.clientX;
    drag.currentY = e.clientY;
    drag.lastTime = e.timeStamp;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag?.pointerId !== e.pointerId) return;
    samplePointer(drag, e);
    if (frameRef.current !== null) return;
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      paintCard(drag.currentX - drag.startX, (drag.currentY - drag.startY) * 0.25);
    });
  };

  const snapBack = () => {
    setReleaseTransition(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 240);
    paintCard(0, 0);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag?.pointerId !== e.pointerId) return;
    samplePointer(drag, e);
    stopDrag();
    if (isTapGesture(drag.totalTravel)) {
      paintCard(0, 0);
      flipCard();
      return;
    }
    const decision = evaluateSwipeRelease(drag.currentX - drag.startX, drag.velocityX, drag.currentY - drag.startY);
    if (decision) rate(decision === 'know');
    else snapBack();
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== e.pointerId) return;
    stopDrag();
    snapBack();
  };

  // Desktop keyboard shortcuts: Left = Still learning, Right = Know it
  useEffect(() => {
    if (paused || done || !card) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        rateRef.current(true);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        rateRef.current(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, done, card]);

  if (deck.length === 0) {
    return (
      <div className="app-viewport flex w-full flex-col bg-[var(--bg)] text-[var(--text)]">
        <div className="mx-auto flex h-full w-full max-w-md flex-col justify-between px-4 safe-bottom">
          <header className="sticky-header -mx-4 flex shrink-0 items-center justify-between px-4 pb-2">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="btn-press flex size-11 items-center justify-center rounded-xl bg-[var(--surface)]"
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
        <div className="mx-auto flex h-full w-full max-w-md flex-col justify-between px-4 safe-bottom">
          <header className="sticky-header -mx-4 flex shrink-0 items-center justify-between px-4 pb-2">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="btn-press flex size-11 items-center justify-center rounded-xl bg-[var(--surface)]"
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
              <div className="rounded-xl bg-[var(--success-soft)] py-3 text-[var(--success-text)]">
                <div className="tabular-nums text-xl font-semibold">{index - reviewCards.length}</div>
                <div className="text-xs">Know it</div>
              </div>
              <div className="rounded-xl bg-[var(--error-soft)] py-3 text-[var(--error-text)]">
                <div className="tabular-nums text-xl font-semibold">{reviewCards.length}</div>
                <div className="text-xs">Still learning</div>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 pb-2">
            {reviewCards.length > 0 && (
              <button
                type="button"
                onClick={() => restart(reviewCards)}
                className="btn-press w-full rounded-2xl bg-[var(--accent)] py-3.5 text-sm font-semibold text-white"
              >
                Review {reviewCards.length} again
              </button>
            )}
            <button
              type="button"
              onClick={() => restart(packCountries)}
              disabled={!packCountries.length}
              className="btn-press flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--surface)] py-3.5 text-sm font-semibold disabled:opacity-40"
              style={{ border: '1px solid var(--border-card)' }}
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
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-4 safe-bottom">
        {/* Top Bar */}
        <header className="sticky-header -mx-4 flex shrink-0 items-center justify-between gap-2 px-4 pb-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="btn-press flex size-11 items-center justify-center rounded-xl bg-[var(--surface)]"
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
              onClick={() => changeFrontMode('flag')}
              aria-pressed={frontMode === 'flag'}
              className={`flex min-h-11 items-center gap-1 rounded-[9px] px-3 py-1 font-medium transition-colors ${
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
              onClick={() => changeFrontMode('map')}
              aria-pressed={frontMode === 'map'}
              className={`flex min-h-11 items-center gap-1 rounded-[9px] px-3 py-1 font-medium transition-colors ${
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
              className="btn-press flex size-11 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--text-muted)]"
              style={{ border: '1px solid var(--border-card)' }}
            >
              <Settings className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </header>

        <FlashcardProgress reviewed={index} total={deck.length} />

        {/* Swipeable / Tappable Flashcard (clean non-glitchy iOS flip) */}
        <main className="mt-3 flex min-h-0 flex-1 items-center justify-center py-1">
          <div
            key={`${card.code}:${index}`}
            ref={cardRef}
            role="button"
            tabIndex={0}
            aria-label={flipped ? `Card back: ${card.name}` : 'Tap to flip flashcard'}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            onLostPointerCapture={handlePointerCancel}
            onClick={(e) => {
              if (e.detail === 0) flipCard();
            }}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                if (!e.repeat) flipCard();
              }
            }}
            className="flashcard-enter relative h-full max-h-[500px] w-full select-none"
            style={{ touchAction: 'pinch-zoom' }}
          >
            <div ref={motionRef} className="flashcard-scene relative h-full w-full" style={{ transition: 'none' }}>
              <div key={frontMode} className={`flashcard-inner relative h-full w-full ${flipped ? 'is-flipped' : ''}`}>
                <div aria-hidden={flipped} className="flashcard-face surface-static answer-card-sheen absolute inset-0 flex flex-col items-center justify-between rounded-3xl p-5">
                  <span className="text-[11px] font-medium tracking-wider text-[var(--text-muted)] uppercase">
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
                        activeCountries={packCountries}
                        resetKey={`${card.code}:${frontMode}`}
                        highlightCode={card.code}
                        className="h-full max-h-64 w-full"
                      />
                    )}
                  </div>
                  <span className="text-xs text-[var(--text-muted)]">
                    Swipe right if known · left to review
                  </span>
                </div>
                <div aria-hidden={!flipped} className="flashcard-face flashcard-back surface-static answer-card-sheen absolute inset-0 flex flex-col justify-between gap-3 rounded-3xl p-5">
                  <div className="flex items-center gap-3">
                    <Flag code={card.code} name={card.name} priority className="w-16 shrink-0 rounded-lg" />
                    <div className="min-w-0">
                      <h2 className="text-xl font-semibold leading-tight tracking-tight">{card.name}</h2>
                      <p className="text-sm text-[var(--text-muted)]">
                        Capital: <span className="font-medium text-[var(--text)]">{card.capital}</span>
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {card.continent} · Level {card.difficulty}
                      </p>
                    </div>
                  </div>

                  {flipped && (
                    <MapView
                      region={card.continent}
                      mode="preview"
                      activeCountries={packCountries}
                      resetKey={`${card.code}:${frontMode}`}
                      highlightCode={card.code}
                      className="min-h-0 flex-1 w-full"
                    />
                  )}
                </div>
              </div>
              <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                <div ref={tintRef} className="absolute inset-0 rounded-3xl border-2 border-current bg-[color-mix(in_srgb,currentColor_12%,transparent)] opacity-0" />
                <span ref={learnBadgeRef} className="absolute left-4 top-4 rounded-full border border-[var(--error)] bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold text-[var(--error-text)] opacity-0">
                  Still learning
                </span>
                <span ref={knowBadgeRef} className="absolute right-4 top-4 rounded-full border border-[var(--success)] bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold text-[var(--success-text)] opacity-0">
                  Know it
                </span>
              </div>
            </div>
          </div>
        </main>

        <UndoRating enabled={Boolean(last) && !paused} onUndo={() => {
          if (!last || paused) return;
          resetMotion();
          onUndo(last.id, last.previous);
          setIndex(last.index);
          setReviewCards(last.review);
          setFlipped(false);
          setLast(null);
        }} />
        <footer className="grid shrink-0 grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => rate(false)}
            className="btn-press flex items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-semibold"
            style={{
              backgroundColor: 'var(--error-soft)',
              color: 'var(--error-text)',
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
              color: 'var(--success-text)',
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
