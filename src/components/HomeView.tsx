import { memo, useMemo } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Compass,
  Globe2,
  Landmark,
  Settings,
  Sparkles,
  Star,
} from 'lucide-react';
import { getContinentSilhouettePaths } from '../lib/mapData';
import {
  DIFFICULTY_PACKS,
  getPackCountries,
  getPackStats,
  getTrackStats,
  getWeakSpotCountries,
  REGION_PACKS,
} from '../lib/packs';
import type { Continent, Country, CountryProgress, ModeBest, PackId } from '../types';
import type { ResumePoint } from '../lib/resume';
import { Flag } from './Flag';
import { ResumeBanner } from './ResumeBanner';

interface HomeViewProps {
  onBack?: () => void;
  activeCountries: readonly Country[];
  progressMap: Record<string, CountryProgress>;
  modesMap: Record<string, ModeBest>;
  resume: ResumePoint | null;
  onOpenResume: (path: string) => void;
  onDismissResume: () => void;
  onOpenPack: (packId: PackId) => void;
  onOpenCapitalsTrack: () => void;
  onOpenGeoTrack: () => void;
  onOpenSettings: () => void;
}

const ContinentSilhouette = memo(function ContinentSilhouette({ continent }: { continent: Continent }) {
  const paths = useMemo(() => getContinentSilhouettePaths(continent), [continent]);
  return (
    <svg
      viewBox="0 0 120 78"
      className="h-10 w-16 text-[var(--text-muted)]"
      fill="currentColor"
      aria-hidden="true"
    >
      {paths.map((d, idx) => (
        <path key={idx} d={d} fillOpacity={0.78} />
      ))}
    </svg>
  );
});

export function HomeView({
  onBack,
  activeCountries,
  progressMap,
  modesMap,
  resume,
  onOpenResume,
  onDismissResume,
  onOpenPack,
  onOpenCapitalsTrack,
  onOpenGeoTrack,
  onOpenSettings,
}: HomeViewProps) {
  const weakSpots = useMemo(
    () => getWeakSpotCountries(activeCountries, progressMap),
    [activeCountries, progressMap],
  );

  const worldStats = useMemo(
    () => getPackStats('all', activeCountries, progressMap, modesMap),
    [activeCountries, progressMap, modesMap],
  );

  const capitalsStats = useMemo(
    () => getTrackStats('capitals', activeCountries, progressMap, modesMap),
    [activeCountries, progressMap, modesMap],
  );

  const geoStats = useMemo(
    () => getTrackStats('geography', activeCountries, progressMap, modesMap),
    [activeCountries, progressMap, modesMap],
  );

  const difficultyCards = useMemo(
    () =>
      DIFFICULTY_PACKS.map((pack) => {
        const packCountries = getPackCountries(pack.id, activeCountries, progressMap);
        return { pack, stats: getPackStats(pack.id, packCountries, progressMap, modesMap) };
      }),
    [activeCountries, progressMap, modesMap],
  );

  const regionCards = useMemo(
    () =>
      REGION_PACKS.map((pack) => {
        const packCountries = getPackCountries(pack.id, activeCountries, progressMap);
        return { pack, stats: getPackStats(pack.id, packCountries, progressMap, modesMap) };
      }),
    [activeCountries, progressMap, modesMap],
  );

  return (
    <div className="min-h-dvh w-full bg-[var(--bg)] text-[var(--text)]">
      <header className="sticky-header w-full">
        <div className="mx-auto flex w-full max-w-xl items-center justify-between px-4 pb-3">
          <div className="flex items-center gap-2.5">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back to Blandified"
                className="btn-press flex size-11 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--text)]"
                style={{ border: '1px solid var(--border-card)' }}
              >
                <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.9} />
              </button>
            )}
            <h1 className="text-[22px] font-semibold tracking-tight">Atlas</h1>
            <span
              className="tabular-nums inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-muted)]"
              style={{ border: '1px solid var(--border-card)' }}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
              {worldStats.mastered} / {activeCountries.length} Mastered
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            className="btn-press flex size-11 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
            style={{ border: '1px solid var(--border-card)' }}
          >
            <Settings className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-xl flex-col gap-5 px-4 pt-4 safe-bottom pb-10">
        {resume && <ResumeBanner resume={resume} onOpen={onOpenResume} onDismiss={onDismissResume} />}

        {/* Practice Weak Spots */}
        {weakSpots.length > 0 && (
          <button
            type="button"
            onClick={() => onOpenPack('weak-spots')}
            className="weak-spots-banner stagger-item flex w-full items-center justify-between rounded-2xl px-4 py-3.5 text-left"
            style={{ ['--stagger-i' as string]: 0 }}
          >
            <div className="flex items-center gap-3">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-card)] bg-[var(--accent)]/20 text-[var(--accent-strong)]"
              >
                <Sparkles className="h-4 w-4" strokeWidth={1.9} />
              </div>
              <div>
                <div className="text-sm font-semibold text-[var(--text)] tabular-nums">
                  Practice Weak Spots ({weakSpots.length})
                </div>
                <div className="text-xs text-[var(--text-muted)]">
                  Drill missed countries first
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--accent-strong)]" strokeWidth={2} />
          </button>
        )}

        {/* Difficulty Packs (3-column compact grid) */}
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
              Difficulty Packs
            </h2>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            {difficultyCards.map(({ pack, stats }, idx) => (
                <button
                  key={pack.id}
                  type="button"
                  onClick={() => onOpenPack(pack.id)}
                  className="surface-card stagger-item flex flex-col justify-between gap-3 rounded-2xl p-3 text-left"
                  style={{ ['--stagger-i' as string]: idx + 1 }}
                >
                  <div className="grid grid-cols-2 gap-1">
                    {pack.previewCodes.slice(0, 4).map((code) => (
                      <Flag key={code} code={code} name={code.toUpperCase()} className="rounded-[4px]" />
                    ))}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <div className="text-[13px] font-semibold leading-tight">{pack.shortTitle}</div>
                    <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                      <span>{stats.percent}%</span>
                      <span className="inline-flex items-center gap-0.5">
                        <Star
                          className={`h-3 w-3 ${stats.starsEarned > 0 ? 'fill-[var(--star)] text-[var(--star)]' : 'text-[var(--text-dim)]'}`}
                          strokeWidth={1.8}
                        />
                        {stats.starsEarned}/{stats.totalStars}
                      </span>
                    </div>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--surface-active)]">
                      <div
                        className="h-full w-full origin-left rounded-full bg-[var(--accent)] transition-transform duration-500 ease-out"
                        style={{ transform: `scaleX(${stats.percent / 100})` }}
                      />
                    </div>
                  </div>
                </button>
              ))}
          </div>
        </section>

        {/* Regions (2-col mobile / 3-col sm with crisp real-GeoJSON silhouettes) */}
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
              Regions
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {regionCards.map(({ pack, stats }, idx) => (
                <button
                  key={pack.id}
                  type="button"
                  onClick={() => onOpenPack(pack.id)}
                  className="surface-card stagger-item flex flex-col justify-between gap-2.5 rounded-2xl p-3 text-left"
                  style={{ ['--stagger-i' as string]: idx + 4 }}
                >
                  {pack.continent && <ContinentSilhouette continent={pack.continent} />}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="truncate text-[13px] font-semibold">{pack.shortTitle}</span>
                      <span className="tabular-nums text-[11px] text-[var(--text-muted)]">
                        {stats.mastered}/{stats.total}
                      </span>
                    </div>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--surface-active)]">
                      <div
                        className="h-full w-full origin-left rounded-full bg-[var(--accent)] transition-transform duration-500 ease-out"
                        style={{ transform: `scaleX(${stats.percent / 100})` }}
                      />
                    </div>
                  </div>
                </button>
              ))}
          </div>
        </section>

        {/* Global Tracks */}
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
              Global Tracks
            </h2>
          </div>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => onOpenPack('all')}
              className="surface-card stagger-item flex items-center justify-between rounded-2xl px-4 py-3.5 text-left"
              style={{ ['--stagger-i' as string]: 10 }}
            >
              <div className="flex items-center gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-active)] text-[var(--text)]">
                  <Globe2 className="h-5 w-5" strokeWidth={1.75} />
                </div>
                <div>
                  <div className="text-[15px] font-semibold">All Flags</div>
                  <div className="text-xs text-[var(--text-muted)] tabular-nums">
                    {activeCountries.length} nations · {worldStats.starsEarned}/{worldStats.totalStars} modes starred
                  </div>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-[var(--text-dim)]" strokeWidth={2} />
            </button>

            <button
              type="button"
              onClick={onOpenCapitalsTrack}
              className="surface-card stagger-item flex items-center justify-between rounded-2xl px-4 py-3.5 text-left"
              style={{ ['--stagger-i' as string]: 11 }}
            >
              <div className="flex items-center gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-active)] text-[var(--text)]">
                  <Landmark className="h-5 w-5" strokeWidth={1.75} />
                </div>
                <div>
                  <div className="text-[15px] font-semibold">Capitals</div>
                  <div className="text-xs text-[var(--text-muted)] tabular-nums">
                    {capitalsStats.mastered}/{capitalsStats.total} mastered · {capitalsStats.starsEarned}/{capitalsStats.totalStars} stars
                  </div>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-[var(--text-dim)]" strokeWidth={2} />
            </button>

            <button
              type="button"
              onClick={onOpenGeoTrack}
              className="surface-card stagger-item flex items-center justify-between rounded-2xl px-4 py-3.5 text-left"
              style={{ ['--stagger-i' as string]: 12 }}
            >
              <div className="flex items-center gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-active)] text-[var(--text)]">
                  <Compass className="h-5 w-5" strokeWidth={1.75} />
                </div>
                <div>
                  <div className="text-[15px] font-semibold">World Geography</div>
                  <div className="text-xs text-[var(--text-muted)] tabular-nums">
                    {geoStats.mastered}/{geoStats.total} mastered · {geoStats.starsEarned}/{geoStats.totalStars} stars
                  </div>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-[var(--text-dim)]" strokeWidth={2} />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
