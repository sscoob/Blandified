import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ReferencePager } from '../components/ReferenceSearch';
import { evaluateSwipeRelease } from '../lib/gestures';
import { masteryLabel } from './engine';
import type { ItemProgress } from './types';
import { createPortal } from 'react-dom';
import { ArrowLeft, Settings, X } from 'lucide-react';
import { useFocusTrap } from '../lib/useFocusTrap';

export function FactList({ facts }: { facts: ReadonlyArray<readonly [string, string]> }) {
  return (
    <dl className="surface-static w-full divide-y divide-[var(--border)] rounded-2xl text-sm">
      {facts.map(([k, v]) => (
        <div key={k} className="flex items-baseline justify-between gap-4 px-3.5 py-2.5">
          <dt className="shrink-0 text-[var(--text-muted)]">{k}</dt>
          <dd className="text-right font-medium">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const SHEET_DISMISS_PX = 96;
const SHEET_DISMISS_VELOCITY = 0.5; // px/ms

/**
 * Bottom sheet with backdrop tap, close button, Escape, background scroll lock,
 * swipe-down-to-dismiss on touch and a contained focus loop.
 */
export function DetailSheet<T>({ title, progress, items, selected, onSelect, onClose, children }: {
  items: readonly T[];
  selected: T;
  onSelect: (item: T) => void;
  title: string;
  progress: ItemProgress | undefined;
  onClose: () => void;
  children: ReactNode;
}) {
  const status = masteryLabel(progress);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const dragRef = useRef<{ id: number; startY: number; startAt: number } | null>(null);
  const swipeRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const [dragDy, setDragDy] = useState(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useFocusTrap(sheetRef, true, closeRef);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey, true);
    };
  }, []);

  const onGrabberDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!e.isPrimary || e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events in tests or edge touch cancels may not allow capture
    }
    dragRef.current = {
      id: e.pointerId,
      startY: e.clientY,
      startAt: e.timeStamp,
    };
  };

  const onGrabberMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    setDragDy(Math.max(0, e.clientY - drag.startY));
  };

  const onGrabberUp = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    dragRef.current = null;
    setDragDy(0);
    const distance = e.clientY - drag.startY;
    const velocity = distance / Math.max(1, e.timeStamp - drag.startAt);
    if (distance >= SHEET_DISMISS_PX || (distance > 32 && velocity > SHEET_DISMISS_VELOCITY)) {
      onClose();
    }
  };

  const onGrabberCancel = (e: React.PointerEvent<HTMLElement>) => {
    if (dragRef.current?.id !== e.pointerId) return;
    dragRef.current = null;
    setDragDy(0);
  };

  const onBodyTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    swipeRef.current = null;
    const touch = e.touches[0];
    if (items.length < 2 || e.touches.length !== 1 || !touch) return;
    if (e.target instanceof Element && e.target.closest('button, a[href], input, select, textarea, svg[aria-label$=" vector map"], [data-no-sheet-swipe]')) return;
    swipeRef.current = { x: touch.clientX, y: touch.clientY, time: e.timeStamp };
  };

  const onBodyTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeRef.current;
    swipeRef.current = null;
    const touch = e.changedTouches[0];
    if (!start || !touch || e.touches.length) return;
    const dx = touch.clientX - start.x;
    const decision = evaluateSwipeRelease(dx, dx / Math.max(1, e.timeStamp - start.time), touch.clientY - start.y);
    if (!decision) return;
    const idx = items.indexOf(selected);
    if (idx < 0) return;
    // Swipe left -> Next item; swipe right -> Previous item.
    const nextItem = items[idx + (decision === 'learn' ? 1 : -1)];
    if (nextItem !== undefined) onSelect(nextItem);
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div aria-hidden="true" className="animate-backdrop-in absolute inset-0 bg-black/55" onClick={onClose} />
      {/* Drag transform lives on this wrapper: the entrance animation owns transform on the sheet itself. */}
      <div
        className={`relative flex w-full max-w-md flex-col ${dragDy === 0 ? 'motion-safe:transition-transform motion-safe:duration-200' : ''}`}
        style={{ transform: `translate3d(0, ${dragDy}px, 0)` }}
      >
        <div
          ref={sheetRef}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          tabIndex={-1}
          className="animate-sheet-up surface-static flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-3xl px-4 pt-1 safe-bottom sm:rounded-3xl sm:pb-5"
        >
          <div
            className="flex min-h-10 shrink-0 cursor-grab touch-none items-center justify-center sm:hidden"
            onPointerDown={onGrabberDown}
            onPointerMove={onGrabberMove}
            onPointerUp={onGrabberUp}
            onPointerCancel={onGrabberCancel}
            onLostPointerCapture={onGrabberCancel}
            aria-hidden="true"
            data-sheet-grabber
          >
            <span className="pointer-events-none h-1 w-10 rounded-full bg-[var(--text-dim)]/70" />
          </div>
          <div className="mb-3 flex shrink-0 items-center justify-between">
            <span data-mastery={status} className={`rounded-full px-3 py-1 text-xs font-semibold ${
              status === 'Mastered' ? 'bg-[var(--success-soft)] text-[var(--success-text)]'
                : status === 'Weak spot' ? 'bg-[var(--star-soft)] text-[var(--star-text)]'
                  : 'bg-[var(--surface-active)] text-[var(--text-muted)]'
            }`}>{status}</span>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="btn-press flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--surface-active)] text-[var(--text-muted)]"
            >
              <X className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
          <div
            key={title}
            data-sheet-body
            className="min-h-0 overflow-y-auto overscroll-contain"
            onTouchStart={onBodyTouchStart}
            onTouchEnd={onBodyTouchEnd}
            onTouchCancel={() => { swipeRef.current = null; }}
          >
            {children}
          </div>
          <ReferencePager items={items} selected={selected} onSelect={onSelect} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="btn-press flex size-11 shrink-0 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--text)]"
      style={{ border: '1px solid var(--border-card)' }}
    >
      {children}
    </button>
  );
}

export function PageHeader({
  title,
  subtitle,
  onBack,
  onOpenSettings,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  onOpenSettings: () => void;
}) {
  return (
    <header className="sticky-header w-full">
      <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-3 px-4 pb-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {onBack && (
            <IconButton label="Go Back" onClick={onBack}>
              <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </IconButton>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold leading-tight tracking-tight">{title}</h1>
            {subtitle && <p className="truncate text-xs text-[var(--text-muted)] tabular-nums">{subtitle}</p>}
          </div>
        </div>
        <IconButton label="Open Settings" onClick={onOpenSettings}>
          <Settings className="h-[18px] w-[18px] text-[var(--text-muted)]" strokeWidth={1.75} />
        </IconButton>
      </div>
    </header>
  );
}
