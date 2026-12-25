import { useMemo, useState } from 'react';
import { BookOpen, Clock, Globe2, Grid2x2, Grid3x3, Layers, Shapes } from 'lucide-react';
import { isItemMastered, matchesSearch } from '../engine.ts';
import type { FaceRole, GameDef, GameItem, ReferenceProps } from '../types.ts';
import { randomSelection, ReferenceFilterBar, ReferenceSearch, type ReferenceFilter } from '../../components/ReferenceSearch';
import { DetailSheet, FactList } from '../ui.tsx';
import { CAR_BRANDS, CAR_BY_ID, type CarBrand } from './data.ts';

function car(item: GameItem): CarBrand {
  const c = CAR_BY_ID.get(item.id);
  if (!c) throw new Error(`Unknown brand ${item.id}`);
  return c;
}

function logoUrl(item: GameItem) {
  return `${import.meta.env.BASE_URL}logos/${item.id}.svg`;
}

export function Logo({ c, role }: { c: CarBrand; role: FaceRole }) {
  const box = role === 'prompt' ? 'size-44 rounded-3xl shadow-lg'
    : role === 'card' ? 'size-40 rounded-3xl'
      : role === 'choice' ? 'size-24 sm:size-28 rounded-2xl'
        : 'size-11 rounded-xl';
  return (
    <img className={`aspect-square shrink-0 border border-[var(--flag-border)] ${box}`}
      src={logoUrl(c)} loading={role === 'thumb' ? 'lazy' : 'eager'} decoding="async" draggable={false}
      alt={role === 'choice' || role === 'thumb' ? `${c.name} logo` : 'Brand logo'} />
  );
}

function faceText(item: GameItem, face: string): string {
  const c = car(item);
  if (face === 'country') return c.country;
  if (face === 'kind') return c.kind;
  return c.name;
}

function renderFace(item: GameItem, face: string, role: FaceRole) {
  const c = car(item);
  if (face === 'logo') return <Logo c={c} role={role} />;
  if (face === 'country') return <span>{c.country}</span>;
  return role === 'prompt' ? <span className="text-3xl font-semibold tracking-tight">{c.name}</span> : <span>{c.name}</span>;
}

function renderDetail(item: GameItem) {
  const c = car(item);
  const facts: Array<[string, string]> = [
    ['Country of origin', c.country],
    ['Founded', c.founded],
    ['Makes', c.kind === 'Car' ? 'Cars' : c.kind === 'Truck' ? 'Trucks and buses' : 'Motorcycles and scooters'],
  ];
  if (c.parent) facts.push(['Owned by', c.parent]);
  return (
    <div className="flex flex-col items-center gap-4">
      <Logo c={c} role="card" />
      <h3 className="text-2xl font-semibold tracking-tight">{c.name}</h3>
      <FactList facts={facts} />
    </div>
  );
}

function Reference({ items, progress }: ReferenceProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ReferenceFilter>('all');
  const [kind, setKind] = useState('');
  const [open, setOpen] = useState<GameItem | null>(null);
  const kinds = useMemo(
    () => [...new Set(items.map((i) => car(i).kind))],
    [items],
  );
  const kindItems = useMemo(
    () => (kind ? items.filter((i) => car(i).kind === kind) : items),
    [items, kind],
  );
  const filterCounts = useMemo(() => {
    let mastered = 0;
    let weak = 0;
    let unseen = 0;
    for (const i of kindItems) {
      const p = progress[i.id];
      if (isItemMastered(p)) mastered++;
      if ((p?.weakWeight ?? 0) > 0) weak++;
      if (!p || p.correct + p.wrong === 0) unseen++;
    }
    return { mastered, weak, unseen };
  }, [kindItems, progress]);
  const shown = useMemo(
    () =>
      kindItems.filter((i) => {
        const p = progress[i.id];
        if (filter === 'mastered' && !isItemMastered(p)) return false;
        if (filter === 'weak' && (p?.weakWeight ?? 0) === 0) return false;
        if (filter === 'unseen' && p && p.correct + p.wrong > 0) return false;
        return matchesSearch(carsGame, i, query, ['country', 'kind']);
      }),
    [kindItems, progress, filter, query],
  );
  return (
    <div className="flex flex-col gap-3">
      <ReferenceSearch onRandom={randomSelection(shown, setOpen)} label="Search brands" placeholder="Brand, country, or vehicle type" value={query} onChange={setQuery} />
      {kinds.length > 1 && (
        <select
          aria-label="Filter by vehicle type"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          className="min-h-11 w-full rounded-xl border border-[var(--border-card)] bg-[var(--surface)] px-3 text-base text-[var(--text)]"
        >
          <option value="">All vehicle types</option>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {k === 'Car' ? 'Cars' : k === 'Truck' ? 'Trucks & buses' : 'Motorcycles & scooters'}
            </option>
          ))}
        </select>
      )}
      <ReferenceFilterBar value={filter} onChange={setFilter} counts={filterCounts} />
      <p role="status" className="px-1 text-xs tabular-nums text-[var(--text-muted)]">
        {shown.length} of {items.length} brands
      </p>
      <div className="surface-static flex flex-col divide-y divide-[var(--border)] rounded-2xl">
        {shown.map((i) => {
          const c = car(i);
          return (
            <button key={i.id} type="button" onClick={() => setOpen(i)} className="btn-press flex items-center gap-3 px-3 py-2.5 text-left active:bg-[var(--surface-active)]" style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 64px' }}>
              <Logo c={c} role="thumb" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{c.name}</div>
                <div className="truncate text-xs text-[var(--text-muted)]">
                  {c.country} · {c.founded}
                </div>
              </div>
              {isItemMastered(progress[c.id]) && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--star)]" aria-label="Mastered" />}
            </button>
          );
        })}
        {shown.length === 0 && (
          <div className="py-6 text-center text-sm text-[var(--text-muted)]">
            <p role="status">No matching brands.</p>
            {(query || filter !== 'all' || kind) && (
              <button type="button" onClick={() => { setQuery(''); setFilter('all'); setKind(''); }} className="mx-auto mt-1 block min-h-11 px-3 text-sm font-medium text-[var(--accent-strong)]">
                Reset filters
              </button>
            )}
          </div>
        )}
      </div>
      <p className="px-0.5 text-[11px] text-[var(--text-dim)]">
        Logos from Simple Icons (CC0). Trademarks belong to their owners and are shown only to identify each brand.
      </p>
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

function Cover() {
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {['bmw', 'ferrari', 'toyota', 'volkswagen'].map((id) => {
        const c = CAR_BY_ID.get(id);
        return c ? (
          <img key={id} src={logoUrl(c)} alt="" decoding="async" draggable={false}
            className="aspect-square w-full rounded-lg border border-[var(--flag-border)]" />
        ) : null;
      })}
    </div>
  );
}

export const carsGame: GameDef = {
  id: 'cars',
  title: 'Car Logos',
  tagline: 'Vehicle brands and origins',
  noun: 'brand',
  nounPlural: 'brands',
  items: CAR_BRANDS,
  packs: [
    { id: 'level-1', title: 'Level 1', subtitle: 'Everyday brands', filter: (i) => i.level === 1 },
    { id: 'level-2', title: 'Level 2', subtitle: 'Luxury and global', filter: (i) => i.level === 2 },
    { id: 'level-3', title: 'Level 3', subtitle: 'Rare and regional', filter: (i) => i.level === 3 },
    { id: 'trucks-bikes', title: 'Trucks & Bikes', subtitle: 'Big rigs and two wheels', filter: (i) => i.level === 4 },
    { id: 'all', title: 'All', subtitle: 'Every brand', filter: () => true },
  ],
  modes: [
    { kind: 'choice', id: 'names', title: '4 Brands', subtitle: 'Logo → brand', icon: Grid2x2, prompt: 'logo', answer: 'name', question: 'Which brand is this?', choices: 4 },
    { kind: 'choice', id: 'logos', title: '4 Logos', subtitle: 'Brand → logo', icon: Shapes, prompt: 'name', answer: 'logo', question: 'Which logo belongs to', choices: 4, visualAnswers: true },
    { kind: 'choice', id: 'six', title: 'Six', subtitle: 'Harder: 6 choices', icon: Grid3x3, prompt: 'logo', answer: 'name', question: 'Which brand is this?', choices: 6 },
    { kind: 'choice', id: 'countries', title: 'Country of Origin', subtitle: 'Logo → country', icon: Globe2, prompt: 'logo', answer: 'country', question: 'Which country is this brand from?', choices: 4 },
    { kind: 'choice', id: 'blitz', title: '1 Minute', subtitle: 'Race the clock', icon: Clock, prompt: 'logo', answer: 'name', question: 'Which brand is this?', choices: 4, blitz: true },
    { kind: 'flashcards', id: 'flashcards', title: 'Flashcards', subtitle: 'Flip and learn', icon: Layers, front: 'logo' },
    { kind: 'reference', id: 'reference', title: 'All Brands', subtitle: 'Browse with facts', icon: BookOpen },
  ],
  preloadUrl: logoUrl,
  faceText,
  renderFace,
  renderDetail,
  distractorGroup: (item) => car(item).country,
  renderCover: () => <Cover />,
  Reference,
};
