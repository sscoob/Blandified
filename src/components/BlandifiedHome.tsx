import type { ReactNode } from 'react';
import { ChevronRight, Settings } from 'lucide-react';
import { getGamePackStats } from '../games/engine.ts';
import { GAMES } from '../games/registry.ts';
import type { GameId, GameProgress } from '../games/types.ts';
import type { ResumePoint } from '../lib/resume';
import { Flag } from './Flag';
import { ResumeBanner } from './ResumeBanner';

interface Props {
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

export function BlandifiedHome({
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
  return (
    <div className="min-h-dvh w-full bg-[var(--bg)] text-[var(--text)]" data-blandified-home>
      <header className="sticky-header w-full">
        <div className="mx-auto flex w-full max-w-xl items-center justify-between px-4 pb-3">
          <h1 className="text-[22px] font-semibold tracking-tight">Blandified</h1>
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
        <p className="px-0.5 pb-1 text-sm text-[var(--text-muted)]">Learning games. Free, no ads, works offline.</p>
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
        {GAMES.map((g, i) => {
          const p = games[g.id] ?? { items: {}, modes: {} };
          const s = getGamePackStats(g, 'all', g.items, p);
          return (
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
          );
        })}
        <p className="pt-3 text-center text-[11px] text-[var(--text-dim)]">More games coming soon.</p>
      </div>
    </div>
  );
}
