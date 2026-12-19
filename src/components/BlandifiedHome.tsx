import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CalendarCheck, CalendarDays, ChevronRight, RotateCcw, Settings } from 'lucide-react';
import { currentStreak, localDateKey } from '../lib/dailyProgress';
import type { DailyProgress } from '../types';
import { getGamePackStats } from '../games/engine.ts';
import { GAMES } from '../games/registry.ts';
import type { GameId, GameProgress } from '../games/types.ts';
import type { ResumePoint } from '../lib/resume';
import { Flag } from './Flag';
import { ResumeBanner } from './ResumeBanner';

interface Props {
  daily?: DailyProgress;
  onOpenDaily: () => void;
  atlasMastered: number;
  atlasTotal: number;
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
  total,
  index,
  onClick,
}: {
  id: string;
  title: string;
  tagline: string;
  cover: ReactNode;
  mastered: number;
  total: number;
  index: number;
  onClick: () => void;
}) {
  const pct = total ? Math.round((mastered / total) * 100) : 0;
  return (
    <button
      type="button"
      onClick={onClick}
      data-game-card={id}
      className="surface-card stagger-item flex w-full items-center gap-4 rounded-3xl p-3.5 text-left"
      style={{ ['--stagger-i' as string]: index }}
    >
      <div className="w-[84px] shrink-0">{cover}</div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="truncate text-[17px] font-semibold tracking-tight">{title}</h2>
          <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-dim)]" strokeWidth={2} />
        </div>
        <p className="line-clamp-2 text-xs leading-snug text-[var(--text-muted)]">{tagline}</p>
        <div className="mt-0.5 flex items-center gap-2">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--surface-active)]">
            <div className="h-full w-full origin-left rounded-full bg-[var(--accent)]" style={{ transform: `scaleX(${pct / 100})` }} />
          </div>
          <span className="tabular-nums text-[11px] text-[var(--text-muted)]">
            {mastered}/{total}
          </span>
        </div>
      </div>
    </button>
  );
}

function DailyCard({ daily, onOpenDaily }: Pick<Props, 'daily' | 'onOpenDaily'>) {
  const [date, setDate] = useState(() => localDateKey());
  useEffect(() => {
    let timer: number;
    const refresh = () => {
      const now = new Date();
      setDate(localDateKey(now));
      const midnight = new Date(now).setHours(24, 0, 0, 0);
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, midnight - now.getTime());
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  const done = daily?.lastCompletedDate === date;
  const streak = currentStreak(daily, date);
  const Calendar = done ? CalendarCheck : CalendarDays;
  return (
    <button type="button" data-daily-card onClick={onOpenDaily}
      className="surface-card flex w-full items-center gap-3 rounded-3xl p-3.5 text-left">
      <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[var(--accent)]/15 text-[var(--accent-strong)]">
        <Calendar aria-hidden="true" className="size-6" />
      </span>
      <span className="flex-1">
        <span className="text-[17px] font-semibold tracking-tight">Daily Challenge</span>
        <span className="mt-1 block text-xs text-[var(--text-muted)]">
          {done ? <>Completed today{daily.today && ` · ${daily.today.score}/${daily.today.total}`} · {streak}-day streak</>
            : <>10 questions across all 4 games{streak > 0 &&
              <span className="mt-1 block w-fit rounded-full bg-[var(--accent)]/15 px-2 py-0.5 text-[var(--accent-strong)]">{streak}-day streak</span>}</>}
        </span>
      </span>
      {done ? <RotateCcw aria-label="Replay" className="size-4 text-[var(--text-muted)]" />
        : <ChevronRight aria-hidden="true" className="size-4 text-[var(--text-muted)]" />}
    </button>
  );
}

export function BlandifiedHome({
  daily,
  onOpenDaily,
  atlasMastered,
  atlasTotal,
  games,
  resume,
  onOpenResume,
  onDismissResume,
  onOpenAtlas,
  onOpenGame,
  onOpenSettings,
}: Props) {
  const gameStats = useMemo(
    () =>
      GAMES.map((g) => {
        const p = games[g.id] ?? { items: {}, modes: {} };
        return { game: g, stats: getGamePackStats(g, 'all', g.items, p) };
      }),
    [games],
  );
  const totalMastered = atlasMastered + gameStats.reduce((sum, x) => sum + x.stats.mastered, 0);
  const totalItems = atlasTotal + gameStats.reduce((sum, x) => sum + x.stats.total, 0);

  return (
    <div className="min-h-dvh w-full bg-[var(--bg)] text-[var(--text)]" data-blandified-home>
      <header className="sticky-header w-full">
        <div className="mx-auto flex w-full max-w-xl items-center justify-between px-4 pb-3">
          <div className="flex items-center gap-2.5">
            <h1 className="text-[22px] font-semibold tracking-tight">Blandified</h1>
            <span
              className="tabular-nums inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-muted)]"
              style={{ border: '1px solid var(--border-card)' }}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
              {totalMastered} / {totalItems}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            className="btn-press flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--text-muted)]"
            style={{ border: '1px solid var(--border-card)' }}
          >
            <Settings className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-xl flex-col gap-3 px-4 pt-4 safe-bottom pb-10">
        <DailyCard daily={daily} onOpenDaily={onOpenDaily} />
        {resume && <ResumeBanner resume={resume} onOpen={onOpenResume} onDismiss={onDismissResume} />}
        <GameCard
          id="atlas"
          title="Atlas"
          tagline={`World flags, capitals and maps for all ${atlasTotal} countries`}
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
        {gameStats.map(({ game: g, stats: s }, i) => (
            <GameCard
              key={g.id}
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
        <p className="pt-3 text-center text-xs text-[var(--text-muted)]">Learning games. Free, no ads, works offline.</p>
      </div>
    </div>
  );
}
