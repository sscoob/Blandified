import type { RefObject } from 'react';
import { getSwipeTintDirection, getSwipeTintStrength } from '../lib/gestures';
import { ArrowLeft, ArrowRight, Undo2 } from 'lucide-react';

export function UndoRating({ enabled, onUndo }: { enabled: boolean; onUndo: () => void }) {
  return (
    <button type="button" aria-label="Undo last rating" disabled={!enabled} onClick={onUndo}
      className="btn-press flex min-h-11 shrink-0 items-center justify-center gap-1.5 self-center px-4 text-sm font-medium text-[var(--accent-strong)] disabled:text-[var(--text-dim)]">
      <Undo2 className="size-4" /> Undo
    </button>
  );
}

export function FlashcardProgress({ reviewed, total }: { reviewed: number; total: number }) {
  return (
    <div
      role="progressbar"
      aria-label="Cards reviewed"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={reviewed}
      aria-valuetext={`${reviewed} of ${total} cards reviewed`}
      className="h-1 w-full shrink-0 overflow-hidden rounded-full bg-[var(--surface-active)]"
    >
      <div
        className="h-full w-full origin-left rounded-full bg-[var(--accent)] motion-safe:transition-transform motion-safe:duration-300"
        style={{ transform: `scaleX(${total > 0 ? reviewed / total : 0})` }}
      />
    </div>
  );
}

export function paintSwipeHint(el: HTMLDivElement | null, dx: number, dy: number) {
  if (!el) return;
  const direction = getSwipeTintDirection(dx, dy);
  el.dataset.swipe = direction ?? '';
  el.style.opacity = direction ? String(Math.min(1, 0.55 + getSwipeTintStrength(dx))) : '0';
}

export function SwipeHint({ ref }: { ref: RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={ref} aria-hidden data-swipe="" className="swipe-hint pointer-events-none absolute inset-0 z-10 rounded-3xl opacity-0">
      <span data-hint="learn"><ArrowLeft className="size-4" /> Still learning</span>
      <span data-hint="know">Know it <ArrowRight className="size-4" /></span>
    </div>
  );
}
