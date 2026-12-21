import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, RotateCcw, Sparkles, Star } from 'lucide-react';
import { useFocusTrap } from '../lib/useFocusTrap';
import { gameModeKey, getGamePackStats, getPackItems, getWeakItems } from './engine.ts';
import type { GameDef, GameProgress } from './types.ts';
import { PageHeader } from './ui.tsx';

interface Props {
  game: GameDef;
  packId: string;
  progress: GameProgress;
  onBack: () => void;
  onSelectPack: (packId: string) => void;
  onStartMode: (packId: string, modeId: string) => void;
  onResetPack: (packId: string, itemIds: readonly string[]) => void;
  onOpenSettings: () => void;
}

export function GameHubView({ game, packId, progress, onBack, onSelectPack, onStartMode, onResetPack, onOpenSettings }: Props) {
  const [confirmReset, setConfirmReset] = useState(false);
  const resetDialogRef = useRef<HTMLDivElement | null>(null);
  const cancelResetRef = useRef<HTMLButtonElement | null>(null);
  useFocusTrap(resetDialogRef, confirmReset, cancelResetRef);
  const activeTab = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeTab.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [packId]);

  const items = useMemo(() => getPackItems(game, packId, progress.items), [game, packId, progress.items]);
  const weak = useMemo(() => getWeakItems(game, progress.items), [game, progress.items]);
  const stats = useMemo(() => getGamePackStats(game, packId, items, progress), [game, packId, items, progress]);
  const all = useMemo(() => getGamePackStats(game, 'all', game.items, progress), [game, progress]);
  const packs = weak.length
    ? [...game.packs, { id: 'weak-spots', title: `Weak Spots (${weak.length})`, subtitle: '', filter: () => false }]
    : game.packs;
  const pack = packs.find((p) => p.id === packId);

  useEffect(() => {
    if (!confirmReset) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setConfirmReset(false);
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [confirmReset]);

  return (
    <div className="min-h-dvh w-full bg-[var(--bg)] text-[var(--text)]" data-game-hub={game.id}>
      <PageHeader
        title={game.title}
        subtitle={`${all.mastered} / ${all.total} ${game.nounPlural} mastered`}
        onBack={onBack}
        onOpenSettings={onOpenSettings}
      />
      <div className="mx-auto flex w-full max-w-xl flex-col gap-5 px-4 pt-4 safe-bottom pb-10">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist" aria-label="Packs" style={{ scrollbarWidth: 'none' }}>
          {packs.map((p) => {
            const active = p.id === packId;
            return (
              <button
                key={p.id}
                type="button"
                ref={active ? activeTab : null}
                role="tab"
                aria-selected={active}
                onClick={() => onSelectPack(p.id)}
                className={`btn-press min-h-11 shrink-0 rounded-full px-3.5 py-2 text-[13px] font-semibold ${
                  active ? 'bg-[var(--accent)] text-white' : 'bg-[var(--surface)] text-[var(--text-muted)]'
                } ${p.id === 'weak-spots' && !active ? 'text-[var(--accent-strong)]' : ''}`}
                style={{ border: `1px solid ${active ? 'transparent' : 'var(--border-card)'}` }}
              >
                {p.id === 'weak-spots' && <Sparkles className="-mt-0.5 mr-1 inline h-3.5 w-3.5" strokeWidth={2} />}
                {p.title}
              </button>
            );
          })}
        </div>

        <div className="surface-static flex flex-col gap-2 rounded-2xl p-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--text-muted)]">
              {pack?.subtitle || 'Missed items, drilled first'} · {items.length} {items.length === 1 ? game.noun : game.nounPlural}
            </span>
            <span className="tabular-nums font-medium">
              {stats.stars} / {stats.totalStars} stars
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-active)]">
            <div
              className="h-full w-full origin-left rounded-full bg-[var(--accent)] transition-transform duration-500 ease-out"
              style={{ transform: `scaleX(${stats.percent / 100})` }}
            />
          </div>
          <div className="text-[11px] text-[var(--text-dim)] tabular-nums">
            {stats.mastered} / {stats.total} mastered · {stats.percent}%
          </div>
        </div>

        <section className="grid grid-cols-2 gap-2.5">
          {game.modes.map((m, idx) => {
            const best = progress.modes[gameModeKey(packId, m.id)];
            const scored = m.kind === 'choice' || m.kind === 'locate';
            const wide = m.kind === 'reference';
            return (
              <button
                key={m.id}
                type="button"
                disabled={items.length === 0 && m.kind !== 'reference'}
                onClick={() => onStartMode(packId, m.id)}
                data-mode={m.id}
                className={`surface-card stagger-item flex items-center gap-3 rounded-2xl p-3 text-left disabled:opacity-40 ${wide ? 'col-span-2' : ''}`}
                style={{ ['--stagger-i' as string]: idx }}
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-active)]">
                  <m.icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold leading-tight">{m.title}</div>
                  <div className="truncate text-[11px] text-[var(--text-muted)] tabular-nums">
                    {scored && best ? `Best ${best.bestScore} · ${best.bestAccuracy}%` : m.subtitle}
                  </div>
                </div>
                {scored ? (
                  <Star
                    aria-label={best?.starred ? 'Starred' : 'Not starred yet'}
                    className={`h-4 w-4 shrink-0 ${best?.starred ? 'fill-[var(--star)] text-[var(--star)]' : 'text-[var(--text-dim)]'}`}
                    strokeWidth={1.75}
                  />
                ) : (
                  <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-dim)]" strokeWidth={2} />
                )}
              </button>
            );
          })}
        </section>

        {packId !== 'weak-spots' && (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="btn-press mx-auto flex min-h-11 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium text-[var(--text-muted)]"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.9} /> Reset {pack?.title ?? 'pack'} progress
          </button>
        )}
      </div>

      {confirmReset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-6" role="dialog" aria-modal="true" aria-label="Reset progress">
          <button type="button" aria-label="Cancel" className="animate-backdrop-in absolute inset-0 bg-black/55" onClick={() => setConfirmReset(false)} />
          <div ref={resetDialogRef} tabIndex={-1} className="animate-modal-pop surface-static relative w-full max-w-xs rounded-3xl p-5 text-center">
            <h2 className="text-base font-semibold">Reset {pack?.title}?</h2>
            <p className="mt-1.5 text-sm text-[var(--text-muted)]">
              This clears mastery and best scores for these {items.length} {game.nounPlural}. Other games are not touched.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button ref={cancelResetRef} type="button" onClick={() => setConfirmReset(false)} className="btn-press min-h-11 rounded-xl bg-[var(--surface-active)] py-2.5 text-sm font-semibold">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetPack(packId, items.map((i) => i.id));
                  setConfirmReset(false);
                }}
                className="btn-press min-h-11 rounded-xl bg-[var(--error)] py-2.5 text-sm font-semibold text-white"
              >
                Reset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
