import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CalendarCheck, CalendarDays, ChevronRight, RotateCcw, Settings } from 'lucide-react';
import { currentStreak, dailyWeek, formatCountdownToMidnight, localDateKey } from '../lib/dailyProgress';
import type { DailyProgress } from '../types';
import { getGamePackStats, getWeakItems } from '../games/engine.ts';
import { GAMES } from '../games/registry.ts';
import type { GameId, GameProgress } from '../games/types.ts';
import type { ResumePoint } from '../lib/resume';
import { Flag } from './Flag';
import { ResumeBanner } from './ResumeBanner';
import { StatsSheet, type GameSummaryRow } from './StatsSheet';

interface Props {
  daily?: DailyProgress;
  onOpenDaily: () => void;
  atlasMastered: number;
  atlasTotal: number;
  atlasWeak: number;
  atlasStars: number;
  atlasTotalStars: number;
  onReview: (id: GameId | 'atlas') => void;
  games: Partial<Record<GameId, GameProgress>>;
  resume: ResumePoint | null;
  onOpenResume: (path: string) => void;
  onDismissResume: () => void;
  onOpenAtlas: () => void;
  onOpenGame: (id: GameId) => void;
  onOpenSettings: () => void;
}

function GameCard({
  id,
  title,
  tagline,
  cover,
  mastered,
  weak,
  total,
  index,
  onClick,
}: {
  id: string;
  title: string;
  tagline: string;
  cover: ReactNode;
  mastered: number;
  weak: number;
  total: number;
  index: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-game-card={id}
      className="surface-card group stagger-item flex w-full items-center gap-3.5 rounded-[20px] p-3.5 text-left"
      style={{ ['--stagger-i' as string]: index }}
    >
      <div className="w-[76px] shrink-0 transition-transform duration-200 group-hover:scale-[1.03]">{cover}</div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="truncate text-[17px] font-semibold tracking-tight">{title}</h2>
          <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-dim)]" strokeWidth={2} />
        </div>
        <p className="text-[13px] leading-snug text-[var(--text-muted)]">{tagline}</p>
        <div className="mt-0.5 flex items-center gap-2">
          {weak > 0 && <span data-weak-count className="shrink-0 rounded-full bg-[var(--star-soft)] px-2 text-[11px] font-semibold text-[var(--star-text)]">{weak} weak</span>}
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--border-card)]" aria-hidden="true">
            <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: total && mastered ? `max(4px, ${100 * mastered / total}%)` : 0 }} />
          </div>
          <span className="tabular-nums text-xs font-medium text-[var(--text-muted)]">
            {mastered}/{total}<span className="sr-only"> mastered</span>
          </span>
        </div>
      </div>
    </button>
  );
}

function DailyCard({ daily, onOpenDaily }: Pick<Props, 'daily' | 'onOpenDaily'>) {
  const [now, setNow] = useState(() => new Date());
  const date = localDateKey(now);
  useEffect(() => {
    let timer: number;
    const refresh = () => {
      const current = new Date();
      setNow(current);
      // Update on the minute when completed so the countdown stays fresh, otherwise wait for midnight.
      const msToNextMinute = 60_000 - (current.getSeconds() * 1000 + current.getMilliseconds());
      const midnight = new Date(current).setHours(24, 0, 0, 0);
      const wait = daily?.lastCompletedDate === localDateKey(current)
        ? Math.min(msToNextMinute + 250, midnight - current.getTime())
        : midnight - current.getTime();
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, Math.max(1000, wait));
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [daily?.lastCompletedDate]);
  const done = daily?.lastCompletedDate === date;
  const streak = currentStreak(daily, date);
  const Calendar = done ? CalendarCheck : CalendarDays;
  const week = dailyWeek(daily, date);
  const nextIn = done ? formatCountdownToMidnight(now) : null;
  return (
    <button type="button" data-daily-card data-completed={done} onClick={onOpenDaily}
      className="surface-card daily-card w-full rounded-[20px] p-4 text-left tabular-nums">
      <span className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[var(--daily-tone)] text-white shadow-sm">
          <Calendar aria-hidden="true" className="size-6" />
        </span>
        <span className="flex-1">
          <span className="block text-lg font-semibold tracking-tight">Daily Challenge</span>
          <span className="block text-xs text-[var(--text-muted)]">
            {done ? <>Completed today{daily.today && ` · ${daily.today.score}/${daily.today.total}`} · {streak}-day streak</>
              : '10 questions across all 4 games'}
          </span>
        </span>
        {done ? <RotateCcw aria-label="Replay" className="size-5 text-[var(--text-muted)]" /> : <ChevronRight aria-hidden className="size-5 text-[var(--text-dim)]" />}
      </span>
      <span className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-card)] pt-3 text-xs font-medium">
        <span role="img" aria-label={`Last 7 days, ${week.filter(day => day.completed).length} completed, today last`}
          className="flex items-center gap-2">
          {week.map(day => (
            <span key={day.date} className="flex flex-col items-center gap-1">
              <span title={day.date} data-day={day.date} data-filled={day.completed} data-today={day.isToday || undefined} />
              <span aria-hidden="true" className={`text-[9px] leading-none ${day.isToday ? 'font-semibold text-[var(--text)]' : 'text-[var(--text-dim)]'}`}>
                {day.weekday}
              </span>
            </span>
          ))}
        </span>
        <span className="text-[var(--text-muted)]">
          {nextIn && <>Next in {nextIn} · </>}
          {!done && streak > 0 && `${streak}-day streak · `}
          {daily ? `Best streak · ${daily.bestStreak} ${daily.bestStreak === 1 ? 'day' : 'days'}` : 'Last 7 days'}
        </span>
      </span>
    </button>
  );
}

export function BlandifiedHome({
  daily,
  onOpenDaily,
  atlasMastered,
  atlasTotal,
  atlasWeak,
  atlasStars,
  atlasTotalStars,
  onReview,
  games,
  resume,
  onOpenResume,
  onDismissResume,
  onOpenAtlas,
  onOpenGame,
  onOpenSettings,
}: Props) {
  const [statsOpen, setStatsOpen] = useState(false);
  const gameStats = useMemo(
    () =>
      GAMES.map((g) => {
        const p = games[g.id] ?? { items: {}, modes: {} };
        return { game: g, weak: getWeakItems(g, p.items).length, stats: getGamePackStats(g, 'all', g.items, p) };
      }),
    [games],
  );
  const { totalMastered, totalItems, totalWeak, review, summaryRows } = useMemo(() => {
    let totalMastered = atlasMastered;
    let totalItems = atlasTotal;
    let totalWeak = atlasWeak;
    let review: { id: GameId | 'atlas'; title: string; weak: number } =
      { id: 'atlas', title: 'Atlas', weak: atlasWeak };
    const summaryRows: GameSummaryRow[] = [
      {
        id: 'atlas',
        title: 'Atlas',
        mastered: atlasMastered,
        total: atlasTotal,
        weak: atlasWeak,
        stars: atlasStars,
        totalStars: atlasTotalStars,
      },
    ];
    for (const { game, stats, weak } of gameStats) {
      totalMastered += stats.mastered;
      totalItems += stats.total;
      totalWeak += weak;
      if (weak > review.weak) review = { id: game.id, title: game.title, weak };
      summaryRows.push({
        id: game.id,
        title: game.title,
        mastered: stats.mastered,
        total: stats.total,
        weak,
        stars: stats.stars,
        totalStars: stats.totalStars,
      });
    }
    return { totalMastered, totalItems, totalWeak, review, summaryRows };
  }, [atlasMastered, atlasTotal, atlasWeak, atlasStars, atlasTotalStars, gameStats]);

  return (
    <div className="min-h-dvh w-full bg-[var(--bg)] text-[var(--text)]" data-blandified-home>
      <header className="sticky-header w-full">
        <div className="mx-auto flex w-full max-w-xl items-center justify-between px-4 pb-3">
          <div className="flex items-center gap-2.5">
            <h1 className="text-[22px] font-semibold tracking-tight">Blandified</h1>
            <button
              type="button"
              onClick={() => setStatsOpen(true)}
              aria-label={`Open Mastery Overview: ${totalMastered} of ${totalItems} mastered`}
              data-mastery-pill
              className="btn-press group inline-flex min-h-11 items-center"
            >
              <span
                className="tabular-nums inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-muted)] transition-colors group-hover:text-[var(--text)]"
                style={{ border: '1px solid var(--border-card)' }}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
                {totalMastered} / {totalItems}
                <ChevronRight className="size-3 text-[var(--text-dim)]" aria-hidden="true" />
              </span>
            </button>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            className="btn-press flex size-11 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--text-muted)]"
            style={{ border: '1px solid var(--border-card)' }}
          >
            <Settings className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-xl flex-col gap-3 px-4 pt-4 safe-bottom pb-10">
        <DailyCard daily={daily} onOpenDaily={onOpenDaily} />
        {resume && <ResumeBanner resume={resume} onOpen={onOpenResume} onDismiss={onDismissResume} />}
        {totalWeak > 0 && (
          <button type="button" onClick={() => onReview(review.id)}
            className="surface-card flex min-h-12 items-center gap-1.5 rounded-2xl px-3.5 text-left text-[13px] font-semibold">
            Weak Spots ({totalWeak})
            <span className="ml-auto text-right text-[var(--accent-strong)]">Review {review.title}</span>
            <ChevronRight className="size-4 text-[var(--accent-strong)]" />
          </button>
        )}
        <GameCard
          weak={atlasWeak}
          id="atlas"
          title="Atlas"
          tagline="Flags, capitals and maps"
          cover={
            <div className="grid grid-cols-2 gap-1.5">
              {['jp', 'br', 'ph', 'ca'].map((c) => (
                <Flag key={c} code={c} name={c.toUpperCase()} className="rounded-md" />
              ))}
            </div>
          }
          mastered={atlasMastered}
          total={atlasTotal}
          index={0}
          onClick={onOpenAtlas}
        />
        {gameStats.map(({ game: g, weak, stats: s }, i) => (
            <GameCard
              key={g.id}
              weak={weak}
              id={g.id}
              title={g.title}
              tagline={g.tagline}
              cover={g.renderCover()}
              mastered={s.mastered}
              total={s.total}
              index={i + 1}
              onClick={() => onOpenGame(g.id)}
            />
          ))}
        <p className="text-center text-xs text-[var(--text-muted)]">Learning games. Free, no ads, works offline.</p>
      </div>
      {statsOpen && (
        <StatsSheet
          daily={daily}
          rows={summaryRows}
          totalMastered={totalMastered}
          totalItems={totalItems}
          totalWeak={totalWeak}
          onSelectGame={(id) => (id === 'atlas' ? onOpenAtlas() : onOpenGame(id))}
          onReviewWeak={totalWeak > 0 ? () => onReview(review.id) : undefined}
          onClose={() => setStatsOpen(false)}
        />
      )}
    </div>
  );
}
