import { useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Settings } from 'lucide-react';
import { DetailSheet } from '../games/ui';
import { isCountryMastered } from '../lib/packs';
import { normalizeSearch } from '../lib/quiz';
import type { Country, CountryProgress } from '../types';
import { randomSelection, ReferenceFilterBar, ReferenceSearch, type ReferenceFilter } from './ReferenceSearch';
import { Flag } from './Flag';
import { MapView } from './MapView';

interface AtlasViewProps {
  packTitle: string;
  packCountries: readonly Country[];
  allActiveCountries: readonly Country[];
  progressMap: Record<string, CountryProgress>;
  onBack: () => void;
  onOpenSettings: () => void;
}

export function AtlasView({
  packTitle,
  packCountries,
  allActiveCountries: _allActiveCountries,
  progressMap,
  onBack,
  onOpenSettings,
}: AtlasViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ReferenceFilter>('all');
  const [continent, setContinent] = useState('');
  const [selected, setSelected] = useState<Country | null>(null);

  const byName = useMemo(() => [...packCountries].sort((a, b) => a.name.localeCompare(b.name)), [packCountries]);
  const continents = useMemo(
    () => [...new Set(byName.map((c) => c.continent))].sort((a, b) => a.localeCompare(b)),
    [byName],
  );
  const continentPool = useMemo(
    () => (continent ? byName.filter((c) => c.continent === continent) : byName),
    [byName, continent],
  );
  const filterCounts = useMemo(() => {
    let mastered = 0;
    let weak = 0;
    let unseen = 0;
    for (const c of continentPool) {
      const p = progressMap[c.code];
      if (isCountryMastered(p)) mastered++;
      if ((p?.weakWeight ?? 0) > 0) weak++;
      if (!p || p.correct + p.wrong === 0) unseen++;
    }
    return { mastered, weak, unseen };
  }, [continentPool, progressMap]);

  const filtered = useMemo(() => {
    const q = normalizeSearch(query);
    return continentPool.filter((c) => {
      const p = progressMap[c.code];
      if (filter === 'mastered' && !isCountryMastered(p)) return false;
      if (filter === 'weak' && (p?.weakWeight ?? 0) === 0) return false;
      if (filter === 'unseen' && p && p.correct + p.wrong > 0) return false;
      if (!q) return true;
      if (normalizeSearch(c.name).includes(q)) return true;
      if (normalizeSearch(c.capital).includes(q)) return true;
      if (normalizeSearch(c.continent).includes(q)) return true;
      if (c.code === q) return true;
      if (c.aliases?.some((a) => normalizeSearch(a).includes(q))) return true;
      return false;
    });
  }, [continentPool, progressMap, filter, query]);

  const selectedProgress = selected ? progressMap[selected.code] : undefined;
  const selectedTotal = selectedProgress
    ? selectedProgress.correct + selectedProgress.wrong
    : 0;
  const selectedAccuracy =
    selectedTotal > 0 && selectedProgress
      ? Math.round((selectedProgress.correct / selectedTotal) * 100)
      : null;

  return (
    <div className="min-h-dvh w-full bg-[var(--bg)] text-[var(--text)]">
      <header className="sticky-header w-full">
        <div className="mx-auto flex w-full max-w-xl items-center justify-between px-4 pb-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="btn-press flex size-11 items-center justify-center rounded-xl bg-[var(--surface)]"
              style={{ border: '1px solid var(--border-card)' }}
            >
              <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </button>
            <div>
              <h1 className="text-lg font-semibold leading-tight">{packTitle} Atlas</h1>
              <p role="status" className="tabular-nums text-xs text-[var(--text-muted)]">
                {filtered.length} of {packCountries.length} shown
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

      <div className="mx-auto flex w-full max-w-xl flex-col gap-3.5 px-4 pt-3.5 safe-bottom pb-10">
        <ReferenceSearch onRandom={randomSelection(filtered, setSelected)}
          label="Search countries"
          placeholder="Country, capital, or continent"
          value={query}
          onChange={setQuery}
        />

        {continents.length > 1 && (
          <select
            aria-label="Filter by continent"
            value={continent}
            onChange={(e) => setContinent(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-[var(--border-card)] bg-[var(--surface)] px-3 text-base text-[var(--text)]"
          >
            <option value="">All continents</option>
            {continents.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        )}

        {/* Filter Pills */}
        <ReferenceFilterBar value={filter} onChange={setFilter} counts={filterCounts} />

        {/* Country List */}
        <div className="surface-static divide-y divide-[var(--border)] overflow-hidden rounded-2xl">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--text-muted)]">
              <p role="status">No matching countries.</p>
              {(query || filter !== 'all' || continent) && (
                <button type="button" onClick={() => { setQuery(''); setFilter('all'); setContinent(''); }} className="mx-auto block min-h-11 px-3 text-sm text-[var(--accent-strong)]">
                  Reset filters
                </button>
              )}
            </div>
          ) : (
            filtered.map((c) => {
              const p = progressMap[c.code];
              const total = p ? p.correct + p.wrong : 0;
              const acc = total > 0 && p ? Math.round((p.correct / total) * 100) : null;
              const mastered = isCountryMastered(p);
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => setSelected(c)}
                  className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-active)] active:bg-[var(--surface-active)]"
                  style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 60px' }}
                >
                  <Flag code={c.code} name={c.name} className="w-11 shrink-0 rounded-[5px]" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium">{c.name}</span>
                      {mastered && (
                        <CheckCircle2
                          className="h-3.5 w-3.5 shrink-0 text-[var(--success)]"
                          strokeWidth={2}
                        />
                      )}
                    </div>
                    <div className="truncate text-xs text-[var(--text-muted)]">
                      {c.capital} · {c.continent}
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    {acc !== null ? (
                      <span
                        className={`text-xs font-medium ${
                          acc >= 80
                            ? 'text-[var(--success-text)]'
                            : acc >= 50
                              ? 'text-[var(--text-muted)]'
                              : 'text-[var(--error-text)]'
                        }`}
                      >
                        {acc}%
                      </span>
                    ) : (
                      <span className="text-[11px] text-[var(--text-muted)]">—</span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Country Detail Bottom Sheet */}
      {selected && (
        <DetailSheet title={selected.name} onClose={() => setSelected(null)}
          progress={selectedProgress}
          items={filtered} selected={selected} onSelect={setSelected}>
          <div className="flex flex-col gap-4 pb-4">
            <div className="flex items-center gap-3.5">
              <Flag
                code={selected.code}
                name={selected.name}
                priority
                className="w-16 shrink-0 rounded-lg"
              />
              <div>
                <h2 className="text-lg font-semibold leading-tight">{selected.name}</h2>
                <p className="mt-0.5 text-sm text-[var(--text-muted)]">{selected.capital}</p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {selected.continent} · Level {selected.difficulty}
                  {selected.isTerritory ? ' · Territory' : ''}
                  {selected.isMicrostate ? ' · Microstate' : ''}
                </p>
              </div>
            </div>

            {/*
              resetKey={selected.code}: resets MapView pan/zoom whenever the user
              switches to a different country in the detail sheet.
              activeCountries={packCountries}: keeps regional pack context visible
              so the highlighted country sits in the right geographic neighbourhood.
            */}
            <MapView
              region={selected.continent}
              mode="preview"
              activeCountries={packCountries}
              highlightCode={selected.code}
              resetKey={selected.code}
              interactive
              className="h-56 w-full shrink-0"
            />

            <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
              <div className="rounded-xl bg-[var(--surface-subtle)] py-2.5">
                <div className="text-base font-semibold">
                  {selectedAccuracy !== null ? `${selectedAccuracy}%` : '—'}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">Accuracy</div>
              </div>
              <div className="rounded-xl bg-[var(--surface-subtle)] py-2.5">
                <div className="text-base font-semibold">{selectedProgress?.streak ?? 0}</div>
                <div className="text-[11px] text-[var(--text-muted)]">Streak</div>
              </div>
              <div className="rounded-xl bg-[var(--surface-subtle)] py-2.5">
                <div className="text-base font-semibold">{selectedTotal}</div>
                <div className="text-[11px] text-[var(--text-muted)]">Attempts</div>
              </div>
            </div>
          </div>
        </DetailSheet>
      )}
    </div>
  );
}
