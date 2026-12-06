import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Search, Settings, X } from 'lucide-react';
import { isCountryMastered } from '../lib/packs';
import { normalizeSearch } from '../lib/quiz';
import type { Country, CountryProgress } from '../types';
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

type FilterTab = 'all' | 'mastered' | 'weak' | 'unseen';

export function AtlasView({
  packTitle,
  packCountries,
  allActiveCountries: _allActiveCountries,
  progressMap,
  onBack,
  onOpenSettings,
}: AtlasViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [selected, setSelected] = useState<Country | null>(null);

  useEffect(() => {
    if (!selected) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [selected]);

  const filtered = useMemo(() => {
    const q = normalizeSearch(query);
    return [...packCountries]
      .filter((c) => {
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
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [packCountries, progressMap, filter, query]);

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
      {/* Frosted Sticky Header */}
      <header className="sticky-header w-full">
        <div className="mx-auto flex w-full max-w-xl items-center justify-between px-4 pb-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="btn-press flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface)]"
              style={{ border: '1px solid var(--border-card)' }}
            >
              <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </button>
            <div>
              <h1 className="text-lg font-semibold leading-tight">{packTitle} Atlas</h1>
              <p className="tabular-nums text-xs text-[var(--text-muted)]">
                {filtered.length} of {packCountries.length} shown
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings"
            className="btn-press flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--text-muted)]"
            style={{ border: '1px solid var(--border-card)' }}
          >
            <Settings className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-xl flex-col gap-3.5 px-4 pt-3.5 safe-bottom pb-10">
        {/* Search Input: text-[16px] prevents iOS Safari auto-zoom on focus */}
        <div
          className="flex items-center gap-2.5 rounded-2xl bg-[var(--surface)] px-3.5 py-2.5"
          style={{ border: '1px solid var(--border-card)' }}
        >
          <Search className="h-4 w-4 shrink-0 text-[var(--text-dim)]" strokeWidth={1.9} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search country, capital, or continent..."
            className="w-full bg-transparent text-[16px] leading-snug text-[var(--text)] outline-none placeholder:text-[var(--text-dim)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="text-[var(--text-dim)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Filter Pills */}
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              ['all', 'All'],
              ['mastered', 'Mastered'],
              ['weak', 'Weak'],
              ['unseen', 'Unseen'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`btn-press shrink-0 rounded-full px-3 py-1 text-xs font-medium ${
                filter === id
                  ? 'bg-[var(--accent)] text-white'
                  : 'bg-[var(--surface)] text-[var(--text)]'
              }`}
              style={filter === id ? undefined : { border: '1px solid var(--border-card)' }}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Country List */}
        <div className="surface-static divide-y divide-[var(--border)] overflow-hidden rounded-2xl">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--text-muted)]">
              No matching countries.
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
                            ? 'text-[var(--success)]'
                            : acc >= 50
                              ? 'text-[var(--text-muted)]'
                              : 'text-[var(--error)]'
                        }`}
                      >
                        {acc}%
                      </span>
                    ) : (
                      // Unseen: use text-muted so it passes AA contrast in Light Mode
                      // (--text-dim is #71717a on --surface ≈ 2.6:1 — fails WCAG AA)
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
        <div
          className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setSelected(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="atlas-detail-title"
            className="surface-static animate-sheet-up flex max-h-[88dvh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-3xl p-5 safe-bottom sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <Flag
                  code={selected.code}
                  name={selected.name}
                  priority
                  className="w-16 shrink-0 rounded-lg"
                />
                <div>
                  <h2 id="atlas-detail-title" className="text-lg font-semibold leading-tight">
                    {selected.name}
                  </h2>
                  <p className="mt-0.5 text-sm text-[var(--text-muted)]">{selected.capital}</p>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {selected.continent} · Level {selected.difficulty}
                    {selected.isTerritory ? ' · Territory' : ''}
                    {selected.isMicrostate ? ' · Microstate' : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close details"
                className="btn-press flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-active)] text-[var(--text-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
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
        </div>
      )}
    </div>
  );
}
