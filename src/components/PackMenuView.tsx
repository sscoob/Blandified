import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Clock,
  Compass,
  Grid2x2,
  Grid3x3,
  Landmark,
  Layers,
  MapPin,
  RotateCcw,
  Settings,
  Star,
} from 'lucide-react';
import {
  getTrackStats,
  getPackStats,
  modeKey,
  PACK_BY_ID,
  PACK_MODES,
  REGION_PACKS,
} from '../lib/packs';
import { useFocusTrap } from '../lib/useFocusTrap';
import type { Country, CountryProgress, GameModeId, ModeBest, PackId } from '../types';

interface PackMenuViewProps {
  packId: PackId;
  focusTrack?: 'capitals' | 'geography' | null;
  packCountries: readonly Country[];
  progressMap: Record<string, CountryProgress>;
  modesMap: Record<string, ModeBest>;
  onBack: () => void;
  onStartMode: (packId: PackId, mode: GameModeId) => void;
  onResetPack: (packId: PackId, countryCodes: readonly string[]) => void;
  onOpenSettings: () => void;
}

function ModeIcon({ modeId }: { modeId: GameModeId }) {
  const cls = 'h-[18px] w-[18px]';
  switch (modeId) {
    case 'four-countries':
    case 'four-flags':
      return <Grid2x2 className={cls} strokeWidth={1.75} />;
    case 'six-choices':
      return <Grid3x3 className={cls} strokeWidth={1.75} />;
    case 'blitz-countries':
    case 'blitz-flags':
      return <Clock className={cls} strokeWidth={1.75} />;
    case 'map-identify':
      return <Compass className={cls} strokeWidth={1.75} />;
    case 'map-locate':
      return <MapPin className={cls} strokeWidth={1.75} />;
    case 'capitals':
    case 'capitals-reverse':
      return <Landmark className={cls} strokeWidth={1.75} />;
    case 'flashcards':
      return <Layers className={cls} strokeWidth={1.75} />;
    case 'atlas':
      return <BookOpen className={cls} strokeWidth={1.75} />;
  }
}

function ModeStar({
  packId,
  modeId,
  modesMap,
}: {
  packId: PackId;
  modeId: GameModeId;
  modesMap: Record<string, ModeBest>;
}) {
  const starred = modesMap[modeKey(packId, modeId)]?.starred;
  return (
    <Star
      aria-hidden="true"
      className={`h-4 w-4 ${
        starred
          ? 'fill-[var(--star)] text-[var(--star)]'
          : 'fill-none text-[var(--text-dim)]'
      }`}
      strokeWidth={1.75}
    />
  );
}

export function PackMenuView({
  packId,
  focusTrack = null,
  packCountries,
  progressMap,
  modesMap,
  onBack,
  onStartMode,
  onResetPack,
  onOpenSettings,
}: PackMenuViewProps) {
  const [confirmReset, setConfirmReset] = useState(false);
  const resetDialogRef = useRef<HTMLDivElement | null>(null);
  const cancelResetRef = useRef<HTMLButtonElement | null>(null);
  useFocusTrap(resetDialogRef, confirmReset, cancelResetRef);

  useEffect(() => {
    if (!confirmReset) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmReset(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [confirmReset]);
  const meta = PACK_BY_ID.get(packId);
  const stats = useMemo(() =>
    focusTrack === 'capitals' || focusTrack === 'geography'
      ? getTrackStats(focusTrack, packCountries, progressMap, modesMap)
      : getPackStats(packId, packCountries, progressMap, modesMap),
    [focusTrack, packId, packCountries, progressMap, modesMap]);

  const headerTitle =
    focusTrack === 'capitals'
      ? 'Capitals'
      : focusTrack === 'geography'
        ? 'World Geography'
        : (meta?.title ?? 'Pack');

  const isEmpty = packCountries.length === 0;
  const masteryUnit =
    focusTrack === 'capitals'
      ? 'capitals'
      : focusTrack === 'geography'
        ? 'locations'
        : '';
  const masteryLabel =
    focusTrack === 'capitals'
      ? 'Capitals Mastery'
      : focusTrack === 'geography'
        ? 'Geography Mastery'
        : 'Pack Mastery';

  return (
    <div className="min-h-dvh w-full bg-[var(--bg)] text-[var(--text)]">
      <header className="sticky-header w-full">
        <div className="mx-auto flex w-full max-w-xl items-center justify-between px-4 pb-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onBack}
              aria-label="Go Back"
              className="btn-press flex size-11 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--text)]"
              style={{ border: '1px solid var(--border-card)' }}
            >
              <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </button>
            <div>
              <h1 className="text-lg font-semibold leading-tight tracking-tight">{headerTitle}</h1>
              <p className="text-xs text-[var(--text-muted)] tabular-nums">
                {`${stats.mastered} / ${stats.total}${masteryUnit ? ` ${masteryUnit}` : ''} mastered · ${stats.percent}%`}
              </p>
            </div>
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

      <div className="mx-auto flex w-full max-w-xl flex-col gap-5 px-4 pt-4 safe-bottom pb-10">
        {/* Progress Bar Card */}
        <div className="surface-static flex flex-col gap-2 rounded-2xl p-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--text-muted)]">{masteryLabel}</span>
            <span
              className={`inline-flex items-center gap-1 tabular-nums font-medium ${
                stats.totalStars > 0 && stats.starsEarned === stats.totalStars
                  ? 'text-[var(--star-text)]'
                  : 'text-[var(--text)]'
              }`}
            >
              {stats.totalStars > 0 && stats.starsEarned === stats.totalStars && (
                <Star className="size-3.5 fill-[var(--star)] text-[var(--star)]" aria-hidden="true" />
              )}
              {stats.starsEarned} / {stats.totalStars} stars
            </span>
          </div>
          <div role="progressbar" aria-label="Mastery" aria-valuenow={stats.mastered} aria-valuemax={stats.total || 1}
            className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-card)]">
            <div
              className="h-full w-full origin-left rounded-full bg-[var(--accent)] transition-transform duration-500 ease-out"
              style={{ transform: `scaleX(${stats.total ? stats.mastered / stats.total : 0})` }}
            />
          </div>
        </div>

        {/* Focused Track Shortcuts (Capitals or World Geography) */}
        {focusTrack === 'capitals' && (
          <section className="flex flex-col gap-2.5">
            <h2 className="px-0.5 text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
              Capitals Modes
            </h2>
            <div className="grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => onStartMode('all', 'capitals')}
                className="surface-card flex items-center justify-between rounded-2xl px-4 py-3.5 text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-strong)]">
                    <Landmark className="h-[18px] w-[18px]" strokeWidth={1.8} />
                  </div>
                  <div>
                    <div className="text-sm font-semibold">Country → Capital</div>
                    <div className="text-xs text-[var(--text-muted)] tabular-nums">
                      Flag &amp; country shown · pick 1 of 4 capitals
                    </div>
                  </div>
                </div>
                <div className="ml-2 flex shrink-0 items-center gap-2">
                  <ModeStar packId="all" modeId="capitals" modesMap={modesMap} />
                  <ChevronRight className="h-4 w-4 text-[var(--text-dim)]" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => onStartMode('all', 'capitals-reverse')}
                className="surface-card flex items-center justify-between rounded-2xl px-4 py-3.5 text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface-active)] text-[var(--text)]">
                    <Landmark className="h-[18px] w-[18px]" strokeWidth={1.8} />
                  </div>
                  <div>
                    <div className="text-sm font-semibold">Capital → Country</div>
                    <div className="text-xs text-[var(--text-muted)] tabular-nums">
                      Capital city shown · pick 1 of 4 nations
                    </div>
                  </div>
                </div>
                <div className="ml-2 flex shrink-0 items-center gap-2">
                  <ModeStar packId="all" modeId="capitals-reverse" modesMap={modesMap} />
                  <ChevronRight className="h-4 w-4 text-[var(--text-dim)]" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => onStartMode('all', 'atlas')}
                className="surface-card flex items-center justify-between rounded-2xl px-4 py-3.5 text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface-active)] text-[var(--text)]">
                    <BookOpen className="h-[18px] w-[18px]" strokeWidth={1.8} />
                  </div>
                  <div>
                    <div className="text-sm font-semibold">Capitals Reference Atlas</div>
                    <div className="text-xs text-[var(--text-muted)]">
                      Search every country and capital offline
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-[var(--text-dim)]" />
              </button>
            </div>

            <h2 className="mt-2 px-0.5 text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
              By Region
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              {REGION_PACKS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onStartMode(r.id, 'capitals')}
                  className="surface-card flex items-center justify-between rounded-xl px-3.5 py-3 text-left"
                >
                  <span className="text-sm font-medium">{r.shortTitle}</span>
                  <span className="ml-2 flex shrink-0 items-center gap-2">
                    <ModeStar packId={r.id} modeId="capitals" modesMap={modesMap} />
                    <ChevronRight className="h-4 w-4 text-[var(--text-dim)]" />
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {focusTrack === 'geography' && (
          <section className="flex flex-col gap-2.5">
            <h2 className="px-0.5 text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
              World Map Modes
            </h2>
            <div className="grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => onStartMode('all', 'map-identify')}
                className="surface-card flex items-center justify-between rounded-2xl px-4 py-3.5 text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-strong)]">
                    <Compass className="h-[18px] w-[18px]" strokeWidth={1.8} />
                  </div>
                  <div>
                    <div className="text-sm font-semibold">World Map Identify</div>
                    <div className="text-xs text-[var(--text-muted)] tabular-nums">
                      Auto-zoomed regional map · pick 1 of 4 names
                    </div>
                  </div>
                </div>
                <div className="ml-2 flex shrink-0 items-center gap-2">
                  <ModeStar packId="all" modeId="map-identify" modesMap={modesMap} />
                  <ChevronRight className="h-4 w-4 text-[var(--text-dim)]" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => onStartMode('all', 'map-locate')}
                className="surface-card flex items-center justify-between rounded-2xl px-4 py-3.5 text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface-active)] text-[var(--text)]">
                    <MapPin className="h-[18px] w-[18px]" strokeWidth={1.8} />
                  </div>
                  <div>
                    <div className="text-sm font-semibold">World Locate on Map</div>
                    <div className="text-xs text-[var(--text-muted)]">
                      Pinch, zoom, and tap countries directly
                    </div>
                  </div>
                </div>
                <div className="ml-2 flex shrink-0 items-center gap-2">
                  <ModeStar packId="all" modeId="map-locate" modesMap={modesMap} />
                  <ChevronRight className="h-4 w-4 text-[var(--text-dim)]" />
                </div>
              </button>
            </div>

            <h2 className="mt-2 px-0.5 text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
              Regional Locate on Map
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              {REGION_PACKS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onStartMode(r.id, 'map-locate')}
                  className="surface-card flex items-center justify-between rounded-xl px-3.5 py-3 text-left"
                >
                  <div>
                    <div className="text-sm font-medium">{r.shortTitle}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">Locate &amp; zoom</div>
                  </div>
                  <span className="ml-2 flex shrink-0 items-center gap-2">
                    <ModeStar packId={r.id} modeId="map-locate" modesMap={modesMap} />
                    <ChevronRight className="h-4 w-4 text-[var(--text-dim)]" />
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Standard Pack Mode List (10 complete modes) */}
        {!focusTrack && (
          <>
            {isEmpty ? (
              <div className="surface-static rounded-2xl p-6 text-center">
                <p className="text-sm font-medium">No Weak Spots right now</p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Any country you miss in a quiz or mark “Still learning” in Flashcards will appear here.
                </p>
              </div>
            ) : (
              <section className="flex flex-col gap-2">
                {PACK_MODES.map((m, idx) => {
                  const record = modesMap[modeKey(packId, m.id)];
                  const revRecord =
                    m.id === 'capitals'
                      ? modesMap[modeKey(packId, 'capitals-reverse')]
                      : undefined;
                  const starred = Boolean(record?.starred || revRecord?.starred);
                  const isBlitz = m.category === 'blitz';

                  let statLine = m.description;
                  if (record && record.plays > 0) {
                    statLine = isBlitz
                      ? `Best: ${record.bestScore} in 60s · Streak ${record.bestStreak}`
                      : `Best: ${record.bestAccuracy}% · Streak ${record.bestStreak}`;
                  }

                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onStartMode(packId, m.id)}
                      className="surface-card stagger-item flex items-center justify-between rounded-2xl px-3.5 py-3 text-left"
                      style={{ ['--stagger-i' as string]: idx }}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-active)] text-[var(--text)]">
                          <ModeIcon modeId={m.id} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[15px] font-semibold tracking-tight tabular-nums">{m.title}</div>
                          <div className="text-xs text-[var(--text-muted)] tabular-nums">
                            {statLine}
                          </div>
                        </div>
                      </div>
                      <div className="ml-2 flex shrink-0 items-center gap-2">
                        {m.scorable && (
                          <Star
                            className={`h-4 w-4 ${
                              starred
                                ? 'fill-[var(--star)] text-[var(--star)]'
                                : 'text-[var(--text-dim)]'
                            }`}
                            strokeWidth={1.75}
                          />
                        )}
                        <ChevronRight className="h-4 w-4 text-[var(--text-dim)]" strokeWidth={2} />
                      </div>
                    </button>
                  );
                })}
              </section>
            )}

            {/* Safe Reset Pack Progress */}
            {packId !== 'weak-spots' && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="btn-press flex min-h-11 w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--error)]"
                  style={{ border: '1px solid var(--border)' }}
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.8} />
                  Reset Pack Progress
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Confirmation Modal */}
      {confirmReset && (
        <div
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-5 backdrop-blur-xs"
          onClick={() => setConfirmReset(false)}
        >
          <div
            ref={resetDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-pack-title"
            tabIndex={-1}
            className="surface-static animate-modal-pop w-full max-w-sm rounded-2xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="reset-pack-title" className="text-base font-semibold">
              Reset {headerTitle} progress?
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
              This clears saved mode stars, streaks, and mastery stats for the{' '}
              <span className="tabular-nums">{packCountries.length}</span> countries in this pack.
            </p>
            <div className="mt-4 flex gap-2.5">
              <button
                ref={cancelResetRef}
                type="button"
                onClick={() => setConfirmReset(false)}
                className="btn-press min-h-11 flex-1 rounded-xl bg-[var(--surface-active)] py-2.5 text-sm font-medium text-[var(--text)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetPack(
                    packId,
                    packCountries.map((c) => c.code),
                  );
                  setConfirmReset(false);
                }}
                className="btn-press min-h-11 flex-1 rounded-xl bg-[var(--error)] py-2.5 text-sm font-semibold text-white"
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
