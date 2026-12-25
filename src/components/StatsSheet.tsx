import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, Flame, Star, X } from 'lucide-react';
import { currentStreak, dailyCalendar, localDateKey } from '../lib/dailyProgress';
import { useFocusTrap } from '../lib/useFocusTrap';
import type { GameId } from '../games/types';
import type { DailyProgress } from '../types';

const SHEET_DISMISS_PX = 96;
const SHEET_DISMISS_VELOCITY = 0.5; // px/ms

export interface GameSummaryRow {
  id: GameId | 'atlas';
  title: string;
  mastered: number;
  total: number;
  weak: number;
  stars: number;
  totalStars: number;
}

interface StatsSheetProps {
  daily?: DailyProgress;
  rows: readonly GameSummaryRow[];
  totalMastered: number;
  totalItems: number;
  totalWeak: number;
  onSelectGame: (id: GameId | 'atlas') => void;
  onReviewWeak?: () => void;
  onClose: () => void;
}

export function StatsSheet({
  daily,
  rows,
  totalMastered,
  totalItems,
  totalWeak,
  onSelectGame,
  onReviewWeak,
  onClose,
}: StatsSheetProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const dragRef = useRef<{ id: number; startY: number; startAt: number } | null>(null);
  const [dragDy, setDragDy] = useState(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useFocusTrap(sheetRef, true, closeRef);

  const onGrabberDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!e.isPrimary || e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events in tests or edge touch cancels may not allow capture
    }
    dragRef.current = { id: e.pointerId, startY: e.clientY, startAt: e.timeStamp };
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

  const today = localDateKey();
  const calendar = dailyCalendar(daily, today, 28);
  const streak = currentStreak(daily, today);
  const totalDays = daily?.completedDates.length ?? 0;
  const percent = totalItems > 0 ? Math.round((totalMastered / totalItems) * 100) : 0;
  const totalStars = rows.reduce((sum, r) => sum + r.stars, 0);
  const maxStars = rows.reduce((sum, r) => sum + r.totalStars, 0);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div
        aria-hidden="true"
        className="animate-backdrop-in absolute inset-0 bg-black/60 backdrop-blur-xs"
        onClick={onClose}
      />
      <div
        className={`relative flex w-full max-w-md flex-col ${dragDy === 0 ? 'motion-safe:transition-transform motion-safe:duration-200' : ''}`}
        style={{ transform: `translate3d(0, ${dragDy}px, 0)` }}
      >
        <div
          ref={sheetRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="stats-sheet-title"
          tabIndex={-1}
          data-stats-sheet
          className="animate-sheet-up surface-static relative flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-3xl px-4 pt-1 safe-bottom sm:rounded-3xl sm:pt-3 sm:pb-5"
        >
          <div
            className="flex min-h-10 shrink-0 cursor-grab touch-none items-center justify-center sm:hidden"
            onPointerDown={onGrabberDown}
            onPointerMove={onGrabberMove}
            onPointerUp={onGrabberUp}
            onPointerCancel={onGrabberCancel}
            onLostPointerCapture={onGrabberCancel}
            aria-hidden="true"
            data-stats-grabber
          >
            <span className="pointer-events-none h-1 w-10 rounded-full bg-[var(--text-dim)]/70" />
          </div>
          <div className="mb-3 flex shrink-0 items-center justify-between">
            <div>
              <h2 id="stats-sheet-title" className="text-lg font-semibold tracking-tight">Mastery Overview</h2>
              <p className="text-xs text-[var(--text-muted)]">All progress stored locally offline</p>
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close mastery overview"
              className="btn-press flex size-11 items-center justify-center rounded-xl bg-[var(--surface-active)] text-[var(--text-muted)]"
            >
              <X className="size-4" strokeWidth={2} />
            </button>
          </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto overscroll-contain pb-2 tabular-nums">
          {/* Overall Ring + Key Counters */}
          <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--surface-subtle)] p-4">
            <div className="flex items-center gap-4">
              <div className="relative grid size-20 shrink-0 place-items-center">
                <svg viewBox="0 0 80 80" className="absolute inset-0 size-full -rotate-90" fill="none" strokeWidth="6" aria-hidden="true">
                  <circle cx="40" cy="40" r="35" stroke="var(--border-card)" />
                  {percent > 0 && (
                    <circle
                      cx="40"
                      cy="40"
                      r="35"
                      pathLength="100"
                      className="accuracy-ring"
                      stroke="var(--accent)"
                      strokeLinecap="round"
                      strokeDasharray="100"
                      strokeDashoffset={100 - percent}
                    />
                  )}
                </svg>
                <span className="text-lg font-semibold tracking-tight">{percent}%</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xl font-semibold tracking-tight">
                  {totalMastered} <span className="text-sm font-medium text-[var(--text-muted)]">/ {totalItems}</span>
                </div>
                <div className="mt-0.5 text-xs text-[var(--text-muted)]">Items mastered across 4 games</div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--star-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--star-text)]">
                    <Star className="size-3 fill-current" aria-hidden="true" />
                    {totalStars}/{maxStars} stars
                  </span>
                  {totalWeak > 0 && (
                    onReviewWeak ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onReviewWeak();
                        }}
                        className="btn-press inline-flex items-center gap-0.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-strong)]"
                      >
                        {totalWeak} weak
                        <ChevronRight className="size-3" aria-hidden="true" />
                      </button>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-strong)]">
                        {totalWeak} weak
                      </span>
                    )
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Per-game Breakdown */}
          <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--surface)] divide-y divide-[var(--border)] overflow-hidden">
            {rows.map((r) => {
              const pct = r.total > 0 ? Math.round((r.mastered / r.total) * 100) : 0;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    onSelectGame(r.id);
                  }}
                  className="btn-press flex min-h-14 w-full flex-col gap-1.5 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-active)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{r.title}</span>
                    <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                      {r.stars > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-[var(--star-text)]">
                          <Star className="size-3 fill-current" aria-hidden="true" />
                          {r.stars}
                        </span>
                      )}
                      <span>{r.mastered}/{r.total}</span>
                      <ChevronRight className="size-3.5 text-[var(--text-dim)]" aria-hidden="true" />
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-card)]" aria-hidden="true">
                    <div
                      className="h-full rounded-full bg-[var(--accent)]"
                      style={{ width: r.mastered ? `max(4px, ${pct}%)` : 0 }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* 28-Day Daily Activity Calendar */}
          <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--surface)] p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text)]">Daily Activity · Last 28 days</span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-muted)]">
                <Flame className="size-3.5 text-[var(--star)]" aria-hidden="true" />
                {streak}d streak · {totalDays} total
              </span>
            </div>
            <div
              role="img"
              aria-label={`Last 28 days of Daily Challenge: ${calendar.filter((d) => d.completed).length} completed`}
              data-activity-heatmap
              className="grid grid-cols-7 gap-1.5"
            >
              {calendar.map((day) => (
                <div
                  key={day.date}
                  title={`${day.date}${day.completed ? ' · Completed' : ''}`}
                  data-heatmap-day={day.date}
                  data-filled={day.completed}
                  className={`flex h-7 items-center justify-center rounded-lg text-[10px] font-medium ${
                    day.completed
                      ? 'bg-[var(--accent)] text-white'
                      : 'bg-[var(--surface-active)] text-[var(--text-dim)]'
                  } ${day.isToday ? 'ring-2 ring-[var(--accent-strong)] ring-offset-1 ring-offset-[var(--surface)]' : ''}`}
                >
                  {day.weekday}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      </div>
    </div>,
    document.body,
  );
}
