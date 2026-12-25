import { memo, useMemo, useState } from 'react';
import { BookOpen, Clock, Globe2, Grid2x2, Grid3x3, Image as ImageIcon, Layers } from 'lucide-react';
import rawCredits from '../../data/monument-credits.json';
import rawMonuments from '../../data/monuments.json';
import { isItemMastered, matchesSearch } from '../engine.ts';
import type { FaceRole, GameDef, GameItem, ReferenceProps } from '../types.ts';
import { randomSelection, ReferenceFilterBar, ReferenceSearch, type ReferenceFilter } from '../../components/ReferenceSearch';
import { DetailSheet, FactList } from '../ui.tsx';

export interface Monument {
  id: string;
  name: string;
  wiki: string;
  city: string;
  country: string;
  continent: string;
  built: string;
  level: number;
  fact: string;
}

export interface PhotoCredit {
  file: string;
  author: string;
  license: string;
  source: string;
}

const CREDITS = rawCredits as Record<string, PhotoCredit>;
// Only monuments with a downloaded, freely licensed photo are playable.
export const MONUMENTS: readonly Monument[] = (rawMonuments as Monument[]).filter((m) => CREDITS[m.id]);
const BY_ID = new Map(MONUMENTS.map((m) => [m.id, m]));

export function monumentPhotoUrl(id: string): string {
  return `${import.meta.env.BASE_URL}monuments/${id}.webp`;
}

function mon(item: GameItem): Monument {
  const m = BY_ID.get(item.id);
  if (!m) throw new Error(`Unknown monument ${item.id}`);
  return m;
}

function Photo({ m, role }: { m: Monument; role: FaceRole }) {
  const cls =
    role === 'prompt'
      ? 'aspect-[4/3] w-full max-w-sm max-h-[38dvh] rounded-2xl shadow-lg'
      : role === 'choice'
        ? 'aspect-[4/3] w-full rounded-xl'
        : role === 'card'
          ? 'aspect-[4/3] w-full rounded-2xl'
          : 'aspect-[4/3] w-full rounded-xl';
  const fit = role === 'thumb' || role === 'choice' ? 'object-cover object-[center_25%]' : 'object-contain';
  return (
    <img
      src={monumentPhotoUrl(m.id)}
      alt={role === 'choice' || role === 'thumb' ? m.name : 'Photo of a famous monument'}
      draggable={false}
      loading={role === 'thumb' ? 'lazy' : 'eager'}
      decoding="async"
      className={`bg-[var(--surface-active)] ${fit} ${cls}`}
      style={{ border: '1px solid var(--flag-border)' }}
    />
  );
}

function faceText(item: GameItem, face: string): string {
  const m = mon(item);
  if (face === 'country') return m.country;
  if (face === 'city') return m.city;
  if (face === 'continent') return m.continent;
  return m.name;
}

function renderFace(item: GameItem, face: string, role: FaceRole) {
  const m = mon(item);
  if (face === 'photo') return <Photo m={m} role={role} />;
  if (face === 'country') return <span>{m.country}</span>;
  return role === 'prompt' ? <span className="text-3xl font-semibold tracking-tight text-balance">{m.name}</span> : <span>{m.name}</span>;
}

function CreditLine({ id }: { id: string }) {
  const c = CREDITS[id];
  if (!c) return null;
  return (
    <p className="text-[11px] leading-snug text-[var(--text-dim)]">
      Photo: {c.author} · {c.license} ·{' '}
      <a href={c.source} target="_blank" rel="noreferrer" className="underline">
        Wikimedia Commons
      </a>
    </p>
  );
}

function renderDetail(item: GameItem) {
  const m = mon(item);
  return (
    <div className="flex flex-col gap-4">
      <Photo m={m} role="card" />
      <div>
        <h3 className="text-2xl font-semibold tracking-tight">{m.name}</h3>
        <p className="text-sm text-[var(--text-muted)]">
          {m.city}, {m.country}
        </p>
      </div>
      <p className="text-sm leading-relaxed">{m.fact}</p>
      <FactList
        facts={[
          ['Country', m.country],
          ['Location', m.city],
          ['Built', m.built],
          ['Continent', m.continent],
        ]}
      />
      <CreditLine id={m.id} />
    </div>
  );
}

function Reference({ items, progress }: ReferenceProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ReferenceFilter>('all');
  const [continent, setContinent] = useState('');
  const [open, setOpen] = useState<GameItem | null>(null);
  const continents = useMemo(
    () => [...new Set(items.map((i) => mon(i).continent))].sort((a, b) => a.localeCompare(b)),
    [items],
  );
  const continentItems = useMemo(
    () => (continent ? items.filter((i) => mon(i).continent === continent) : items),
    [items, continent],
  );
  const filterCounts = useMemo(() => {
    let mastered = 0;
    let weak = 0;
    let unseen = 0;
    for (const i of continentItems) {
      const p = progress[i.id];
      if (isItemMastered(p)) mastered++;
      if ((p?.weakWeight ?? 0) > 0) weak++;
      if (!p || p.correct + p.wrong === 0) unseen++;
    }
    return { mastered, weak, unseen };
  }, [continentItems, progress]);
  const shown = useMemo(
    () =>
      continentItems.filter((i) => {
        const p = progress[i.id];
        if (filter === 'mastered' && !isItemMastered(p)) return false;
        if (filter === 'weak' && (p?.weakWeight ?? 0) === 0) return false;
        if (filter === 'unseen' && p && p.correct + p.wrong > 0) return false;
        return matchesSearch(monumentsGame, i, query, ['country', 'city', 'continent']);
      }),
    [continentItems, progress, filter, query],
  );
  return (
    <div className="flex flex-col gap-3">
      <ReferenceSearch onRandom={randomSelection(shown, setOpen)} label="Search monuments" placeholder="Monument, city or country" value={query} onChange={setQuery} />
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
      <ReferenceFilterBar value={filter} onChange={setFilter} counts={filterCounts} />
      <p role="status" className="px-1 text-xs tabular-nums text-[var(--text-muted)]">
        {shown.length} of {items.length} monuments
      </p>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {shown.map((i) => {
          const m = mon(i);
          return (
            <button
              key={i.id}
              type="button"
              onClick={() => setOpen(i)}
              className="surface-card flex flex-col gap-2 rounded-2xl p-2 text-left"
              style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 180px' }}
            >
              <Photo m={m} role="thumb" />
              <div className="w-full px-1 pb-1">
                <div className="flex items-center gap-1 text-[13px] font-semibold leading-tight">
                  <span className="truncate">{m.name}</span>
                  {isItemMastered(progress[m.id]) && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--star)]" aria-label="Mastered" />}
                </div>
                <div className="truncate text-[11px] text-[var(--text-muted)]">{m.country}</div>
              </div>
            </button>
          );
        })}
      </div>
      {shown.length === 0 && (
        <div className="py-6 text-center text-sm text-[var(--text-muted)]">
          <p role="status">No matching monuments.</p>
          {(query || filter !== 'all' || continent) && (
            <button type="button" onClick={() => { setQuery(''); setFilter('all'); setContinent(''); }} className="mx-auto mt-1 block min-h-11 px-3 text-sm font-medium text-[var(--accent-strong)]">
              Reset filters
            </button>
          )}
        </div>
      )}
      <PhotoCredits />
      {open && (
        <DetailSheet title={open.name} onClose={() => setOpen(null)}
          progress={progress[open.id]}
          items={shown} selected={open} onSelect={setOpen}>
          {renderDetail(open)}
        </DetailSheet>
      )}
    </div>
  );
}

const PhotoCredits = memo(function PhotoCredits() {
  return (
    <details className="surface-static rounded-2xl px-3.5 py-2.5 text-[11px] text-[var(--text-muted)]">
      <summary className="cursor-pointer text-xs font-medium">Photo credits</summary>
      <ul className="mt-2 flex flex-col gap-1.5">
        {MONUMENTS.map((m) => (
          <li key={m.id}>
            <span className="font-medium text-[var(--text)]">{m.name}:</span> {CREDITS[m.id]?.author} ({CREDITS[m.id]?.license},{' '}
            <a className="underline" href={CREDITS[m.id]?.source} target="_blank" rel="noreferrer">
              source
            </a>
            )
          </li>
        ))}
      </ul>
    </details>
  );
});

function Cover() {
  const ids = ['eiffel-tower', 'taj-mahal', 'moai', 'colosseum'].filter((id) => BY_ID.has(id));
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {ids.map((id) => (
        <img key={id} src={monumentPhotoUrl(id)} alt="" decoding="async" draggable={false} className="aspect-square w-full rounded-lg object-cover object-[center_25%]" />
      ))}
    </div>
  );
}

export const monumentsGame: GameDef = {
  id: 'monuments',
  title: 'Famous Monuments',
  tagline: 'Landmarks and their origins',
  noun: 'monument',
  nounPlural: 'monuments',
  items: MONUMENTS,
  packs: [
    { id: 'level-1', title: 'Level 1', subtitle: 'World icons', filter: (i) => i.level === 1 },
    { id: 'level-2', title: 'Level 2', subtitle: 'Well-known wonders', filter: (i) => i.level === 2 },
    { id: 'level-3', title: 'Level 3', subtitle: 'For true travelers', filter: (i) => i.level === 3 },
    { id: 'all', title: 'All', subtitle: 'Every monument', filter: () => true },
  ],
  modes: [
    { kind: 'choice', id: 'names', title: '4 Names', subtitle: 'Photo → name', icon: Grid2x2, prompt: 'photo', answer: 'name', question: 'Which monument is this?', choices: 4 },
    { kind: 'choice', id: 'photos', title: '4 Photos', subtitle: 'Name → photo', icon: ImageIcon, prompt: 'name', answer: 'photo', question: 'Which photo shows', choices: 4, visualAnswers: true },
    { kind: 'choice', id: 'six', title: 'Six', subtitle: 'Harder: 6 choices', icon: Grid3x3, prompt: 'photo', answer: 'name', question: 'Which monument is this?', choices: 6 },
    { kind: 'choice', id: 'countries', title: 'Which Country?', subtitle: 'Photo → country', icon: Globe2, prompt: 'photo', answer: 'country', question: 'Which country is this in?', choices: 4 },
    { kind: 'choice', id: 'blitz', title: '1 Minute', subtitle: 'Race the clock', icon: Clock, prompt: 'photo', answer: 'name', question: 'Which monument is this?', choices: 4, blitz: true },
    { kind: 'flashcards', id: 'flashcards', title: 'Flashcards', subtitle: 'Flip and learn', icon: Layers, front: 'photo' },
    { kind: 'reference', id: 'reference', title: 'Gallery', subtitle: 'Browse with facts', icon: BookOpen },
  ],
  faceText,
  renderFace,
  renderDetail,
  distractorGroup: (item) => mon(item).continent,
  renderCover: () => <Cover />,
  Reference,
  preloadUrl: (item) => monumentPhotoUrl(item.id),
};
