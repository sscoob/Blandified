import { useMemo, useState } from 'react';
import {
  Atom,
  BookOpen,
  Clock,
  Grid2x2,
  Grid3x3,
  Hash,
  Layers,
  ListOrdered,
  MapPin,
  Type,
} from 'lucide-react';
import { randomSelection, ReferenceFilterBar, ReferenceSearch, type ReferenceFilter } from '../../components/ReferenceSearch';
import { normalizeSearch } from '../../lib/quiz';
import { isItemMastered } from '../engine.ts';
import type { GameDef, GameItem, LocatorProps, ReferenceProps } from '../types.ts';
import { DetailSheet, FactList } from '../ui.tsx';
import { CATEGORY_LABEL, ELEMENT_BY_ID, ELEMENTS, tableCell, type ChemElement, type ElementCategory } from './data.ts';

// Muted category hues, mixed into the surface so both themes stay calm and readable.
export const CATEGORY_HUE: Record<ElementCategory, string> = {
  'alkali-metal': '#ef4444',
  'alkaline-earth-metal': '#f97316',
  'transition-metal': '#eab308',
  'post-transition-metal': '#22c55e',
  metalloid: '#14b8a6',
  'reactive-nonmetal': '#3b82f6',
  'noble-gas': '#8b5cf6',
  lanthanide: '#ec4899',
  actinide: '#d946ef',
  unknown: '#71717a',
};

function el(item: GameItem): ChemElement {
  const e = ELEMENT_BY_ID.get(item.id);
  if (!e) throw new Error(`Unknown element ${item.id}`);
  return e;
}

function tileStyle(e: ChemElement) {
  const hue = CATEGORY_HUE[e.category];
  return {
    background: `color-mix(in srgb, ${hue} 20%, var(--surface))`,
    border: `1px solid color-mix(in srgb, ${hue} 45%, var(--border-card))`,
  };
}

function ElementTile({ e, size, showNumber }: { e: ChemElement; size: 'lg' | 'md' | 'sm'; showNumber: boolean }) {
  const dims = size === 'lg' ? 'h-40 w-40 rounded-3xl' : size === 'md' ? 'h-24 w-24 rounded-2xl' : 'h-11 w-11 rounded-xl';
  const sym = size === 'lg' ? 'text-6xl' : size === 'md' ? 'text-4xl' : 'text-lg';
  return (
    <div
      className={`relative flex shrink-0 items-center justify-center font-semibold tracking-tight shadow-sm ${dims}`}
      style={tileStyle(e)}
      aria-label={showNumber ? `${e.symbol}, atomic number ${e.number}` : e.symbol}
    >
      {showNumber && size !== 'sm' && (
        <span className={`absolute left-2.5 top-2 tabular-nums font-medium text-[var(--text-muted)] ${size === 'lg' ? 'text-base' : 'text-xs'}`}>
          {e.number}
        </span>
      )}
      <span className={sym}>{e.symbol}</span>
    </div>
  );
}

function faceText(item: GameItem, face: string): string {
  const e = el(item);
  switch (face) {
    case 'symbol':
      return e.symbol;
    case 'number':
      return String(e.number);
    case 'tile':
    case 'tile-plain':
      return e.symbol;
    default:
      return e.name;
  }
}

function renderFace(item: GameItem, face: string, role: 'prompt' | 'choice' | 'card' | 'thumb') {
  const e = el(item);
  if (face === 'tile' || face === 'tile-plain') {
    return <ElementTile e={e} size={role === 'thumb' ? 'sm' : role === 'card' ? 'lg' : 'lg'} showNumber={face === 'tile'} />;
  }
  if (face === 'number') {
    if (role === 'prompt') {
      return (
        <div className="flex flex-col items-center">
          <span className="text-xs font-medium text-[var(--text-muted)]">Atomic number</span>
          <span className="tabular-nums text-7xl font-semibold tracking-tight">{e.number}</span>
        </div>
      );
    }
    return <span className="tabular-nums">{e.number}</span>;
  }
  if (face === 'symbol') {
    return role === 'prompt' ? <span className="text-6xl font-semibold">{e.symbol}</span> : <span className="text-xl font-semibold">{e.symbol}</span>;
  }
  return role === 'prompt' ? <span className="text-3xl font-semibold tracking-tight">{e.name}</span> : <span>{e.name}</span>;
}

function renderDetail(item: GameItem) {
  const e = el(item);
  return (
    <div className="flex flex-col items-center gap-4">
      <ElementTile e={e} size="md" showNumber />
      <div className="text-center">
        <h3 className="text-2xl font-semibold tracking-tight">{e.name}</h3>
        <p className="text-sm text-[var(--text-muted)]">{CATEGORY_LABEL[e.category]}</p>
      </div>
      <FactList
        facts={[
          ['Symbol', e.symbol],
          ['Atomic number', String(e.number)],
          ['Atomic mass', e.mass.startsWith('[') ? `${e.mass} (most stable isotope)` : `${e.mass} u`],
          ['Period', String(e.period)],
          ['Group', e.group === null ? (e.period === 6 ? 'Lanthanide series' : 'Actinide series') : String(e.group)],
          ['State at room temp.', e.phase],
        ]}
      />
    </div>
  );
}

const GRID_STYLE = {
  gridTemplateColumns: 'repeat(18, minmax(0, 1fr))',
  // Rows size from their cells (each cell keeps a fixed aspect), with a small gap row before the f-block.
  gridTemplateRows: 'repeat(7, auto) 6px repeat(2, auto)',
} as const;

interface TableProps {
  pickable?: ReadonlySet<string>;
  render: (e: ChemElement) => { style: React.CSSProperties; label: React.ReactNode; className?: string };
  onPick?: (e: ChemElement) => void;
  ariaLabel: string;
}

export function PeriodicTable({ pickable, render, onPick, ariaLabel }: TableProps) {
  return (
    <div className="grid w-full gap-[2px]" style={GRID_STYLE} role="group" aria-label={ariaLabel} data-periodic-table>
      {ELEMENTS.map((e) => {
        const { row, col } = tableCell(e);
        const { style, label, className } = render(e);
        const enabled = Boolean(onPick) && (!pickable || pickable.has(e.id));
        return (
          <button
            key={e.id}
            type="button"
            disabled={!enabled}
            data-el={e.id}
            aria-label={`${e.name}`}
            onClick={() => onPick?.(e)}
            className={`flex aspect-[1/1.12] min-w-0 items-center justify-center overflow-hidden rounded-[3px] text-[min(2.6vw,13px)] font-semibold leading-none disabled:cursor-default ${className ?? ''}`}
            style={{ gridRow: row + (row >= 9 ? 1 : 0), gridColumn: col, ...style }}
          >
            {label}
          </button>
        );
      })}
      {/* f-block markers in group 3 */}
      {[6, 7].map((p) => (
        <div
          key={p}
          aria-hidden="true"
          className="flex aspect-[1/1.12] min-w-0 items-center justify-center overflow-hidden rounded-[3px] text-center text-[min(1.7vw,8px)] leading-tight text-[var(--text-dim)]"
          style={{ gridRow: p, gridColumn: 3, border: '1px dashed var(--border-strong)' }}
        >
          {p === 6 ? '57–71' : '89–103'}
        </div>
      ))}
    </div>
  );
}

function Locator({ items, targetId, picked, answered, onPick }: LocatorProps) {
  const pickable = useMemo(() => new Set(items.map((i) => i.id)), [items]);
  return (
    <PeriodicTable
      ariaLabel="Periodic table: tap where the element belongs"
      pickable={pickable}
      onPick={(e) => onPick(e.id)}
      render={(e) => {
        const isTarget = answered && e.id === targetId;
        const isWrong = answered && picked === e.id && picked !== targetId;
        const inPack = pickable.has(e.id);
        const style: React.CSSProperties = isTarget
          ? { background: 'var(--success)', color: '#fff' }
          : isWrong
            ? { background: 'var(--error)', color: '#fff' }
            : inPack
              ? { background: 'var(--surface-active)', border: '1px solid var(--border-strong)' }
              : { background: 'var(--surface)', border: '1px solid var(--border-strong)', opacity: 0.4 };
        return { style, label: isTarget || isWrong ? e.symbol : '', className: isTarget ? 'animate-badge-pop' : '' };
      }}
    />
  );
}

function Reference({ items, progress }: ReferenceProps) {
  const [open, setOpen] = useState<ChemElement | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ReferenceFilter>('all');
  const [category, setCategory] = useState('');
  const [view, setView] = useState<'table' | 'list'>('table');
  const inPack = useMemo(() => new Set(items.map((i) => i.id)), [items]);
  const search = normalizeSearch(query);
  const categoryElements = useMemo(
    () => (category ? ELEMENTS.filter((e) => e.category === category) : ELEMENTS),
    [category],
  );
  const filterCounts = useMemo(() => {
    let mastered = 0;
    let weak = 0;
    let unseen = 0;
    for (const e of categoryElements) {
      const p = progress[e.id];
      if (isItemMastered(p)) mastered++;
      if ((p?.weakWeight ?? 0) > 0) weak++;
      if (!p || p.correct + p.wrong === 0) unseen++;
    }
    return { mastered, weak, unseen };
  }, [categoryElements, progress]);
  const matches = useMemo(() => {
    const passesFilter = (element: ChemElement) => {
      if (category && element.category !== category) return false;
      const p = progress[element.id];
      if (filter === 'mastered') return isItemMastered(p);
      if (filter === 'weak') return (p?.weakWeight ?? 0) > 0;
      if (filter === 'unseen') return !p || p.correct + p.wrong === 0;
      return true;
    };
    if (!search) return ELEMENTS.filter(passesFilter);
    const exact = ELEMENT_BY_ID.get(search);
    const result = ELEMENTS.filter((element) => {
      if (element === exact || !passesFilter(element)) return false;
      return normalizeSearch(element.name).includes(search) ||
        String(element.number) === search ||
        element.aliases?.some((alias) => normalizeSearch(alias).includes(search));
    });
    return exact && passesFilter(exact) ? [exact, ...result] : result;
  }, [search, filter, progress, category]);
  const showList = Boolean(search || category) || filter !== 'all' || view === 'list';
  return (
    <div className="flex flex-col gap-4">
      <ReferenceSearch onRandom={randomSelection(matches, setOpen)} label="Find an element" placeholder="Name, symbol, or atomic number" value={query} onChange={setQuery} />
      <div className="flex items-center gap-2">
        <select aria-label="Element category" value={category} onChange={event => setCategory(event.target.value)}
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--border-card)] bg-[var(--surface)] px-2 text-base">
          <option value="">All categories</option>
          {Object.entries(CATEGORY_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        {!search && !category && filter === 'all' && (
          <div className="surface-static grid w-[42%] grid-cols-2 rounded-xl p-0.5" role="group" aria-label="Element view">
            {(['table', 'list'] as const).map((choice) => (
              <button
                type="button"
                key={choice}
                aria-pressed={view === choice}
                onClick={() => setView(choice)}
                className={`min-h-11 rounded-lg text-sm font-medium ${choice === view ? 'bg-[var(--surface-active)] text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
              >
                {choice === 'table' ? 'Table' : 'List'}
              </button>
            ))}
          </div>
        )}
      </div>
      {showList && <ReferenceFilterBar value={filter} onChange={setFilter} counts={filterCounts} />}
      {showList ? (
        matches.length ? (
          <>
            <p role="status" className="px-1 text-xs tabular-nums text-[var(--text-muted)]">
              {matches.length} of {categoryElements.length} elements
            </p>
            <ul className="surface-static divide-y divide-[var(--border)] overflow-hidden rounded-2xl">
              {matches.map((e) => (
                <li key={e.id} style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 48px' }}>
                  <button type="button" onClick={() => setOpen(e)} className="btn-press flex min-h-12 w-full items-center gap-3 px-3 text-left hover:bg-[var(--surface-active)]">
                    <span className="w-8 shrink-0 tabular-nums text-[var(--text-muted)]">{e.number}</span>
                    <span className="flex min-w-0 flex-1 items-center gap-1.5 font-medium">
                      <span className="truncate">{e.name}</span>
                      {isItemMastered(progress[e.id]) && (
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--star)]" aria-label="Mastered" />
                      )}
                    </span>
                    <span className="rounded-md px-2 py-0.5 text-sm" style={tileStyle(e)}>{e.symbol}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="py-6 text-center text-sm text-[var(--text-muted)]">
            <p role="status">No matching elements.</p>
            {(query || category || filter !== 'all') && (
              <button type="button" onClick={() => { setQuery(''); setFilter('all'); setCategory(''); setView('table'); }} className="mx-auto mt-1 block min-h-11 px-3 text-sm font-medium text-[var(--accent-strong)]">
                Reset filters
              </button>
            )}
          </div>
        )
      ) : (
        <>
          <PeriodicTable
            ariaLabel="Periodic table"
            onPick={setOpen}
            render={(e) => ({
              style: { ...tileStyle(e), opacity: inPack.has(e.id) ? 1 : 0.4 },
              label: (
                <span className="relative">
                  {e.symbol}
                  {isItemMastered(progress[e.id]) && (
                    <span className="absolute -right-1 -top-1 h-1 w-1 rounded-full bg-[var(--star)]" aria-hidden="true" />
                  )}
                </span>
              ),
            })}
          />
          <div className="flex flex-wrap gap-1.5 px-0.5" role="group" aria-label="Filter by element category">
            {(Object.keys(CATEGORY_LABEL) as ElementCategory[]).map((c) => (
              <button
                key={c}
                type="button"
                data-legend-category={c}
                onClick={() => setCategory(c)}
                className="btn-press inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: `color-mix(in srgb, ${CATEGORY_HUE[c]} 65%, var(--surface))` }} />
                {CATEGORY_LABEL[c]}
              </button>
            ))}
          </div>
          <p className="px-0.5 text-[11px] text-[var(--text-dim)]">Tap any element for details, or tap a category to filter. Amber dot = mastered.</p>
        </>
      )}
      {open && (
        <DetailSheet title={open.name} onClose={() => setOpen(null)}
          progress={progress[open.id]}
          items={matches} selected={open} onSelect={setOpen}>
          {renderDetail(open)}
        </DetailSheet>
      )}
    </div>
  );
}

function Cover() {
  const picks = ['na', 'fe', 'au', 'ne'] as const;
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {picks.map((id) => {
        const e = ELEMENT_BY_ID.get(id);
        return e ? (
          <div key={id} className="flex aspect-square items-center justify-center rounded-lg text-lg font-semibold" style={tileStyle(e)}>
            {e.symbol}
          </div>
        ) : null;
      })}
    </div>
  );
}

export const elementsGame: GameDef = {
  id: 'elements',
  title: 'Chemical Elements',
  tagline: 'Symbols and atomic numbers',
  noun: 'element',
  nounPlural: 'elements',
  items: ELEMENTS,
  packs: [
    { id: 'level-1', title: 'Basic', subtitle: 'Elements 1–36 and famous metals', filter: (i) => i.level === 1 },
    { id: 'level-2', title: 'Intermediate', subtitle: 'The rest of periods 5 and 6', filter: (i) => i.level === 2 },
    { id: 'level-3', title: 'Expert', subtitle: 'Lanthanides, actinides and superheavies', filter: (i) => i.level === 3 },
    { id: 'all', title: 'All 118', subtitle: 'Every element', filter: () => true },
  ],
  modes: [
    { kind: 'choice', id: 'names', title: '4 Names', subtitle: 'Symbol → name', icon: Grid2x2, prompt: 'tile', answer: 'name', question: 'Which element is this?', choices: 4 },
    { kind: 'choice', id: 'symbols', title: '4 Symbols', subtitle: 'Name → symbol', icon: Type, prompt: 'name', answer: 'symbol', question: 'What is the symbol for', choices: 4 },
    { kind: 'choice', id: 'six', title: 'Six', subtitle: 'Harder: 6 choices', icon: Grid3x3, prompt: 'tile', answer: 'name', question: 'Which element is this?', choices: 6 },
    { kind: 'choice', id: 'blitz-names', title: '1 Minute: Names', subtitle: 'Race the clock', icon: Clock, prompt: 'tile', answer: 'name', question: 'Which element is this?', choices: 4, blitz: true },
    { kind: 'choice', id: 'blitz-symbols', title: '1 Minute: Symbols', subtitle: 'Race the clock', icon: Clock, prompt: 'name', answer: 'symbol', question: 'What is the symbol for', choices: 4, blitz: true },
    { kind: 'choice', id: 'atomic-numbers', title: 'Atomic Numbers', subtitle: 'Element → number', icon: Hash, prompt: 'tile-plain', answer: 'number', question: 'What is its atomic number?', choices: 4 },
    { kind: 'choice', id: 'from-numbers', title: 'Numbers to Elements', subtitle: 'Number → element', icon: ListOrdered, prompt: 'number', answer: 'name', question: 'Which element has this atomic number?', choices: 4 },
    { kind: 'locate', id: 'locate', title: 'Locate on Table', subtitle: 'Tap its spot', icon: MapPin, prompt: 'name', question: 'Find it on the periodic table' },
    { kind: 'flashcards', id: 'flashcards', title: 'Flashcards', subtitle: 'Flip and learn', icon: Layers, front: 'tile-plain' },
    { kind: 'reference', id: 'reference', title: 'Periodic Table', subtitle: 'Explore every element', icon: BookOpen },
  ],
  faceText,
  renderFace,
  renderDetail,
  distractorGroup: (item) => el(item).category,
  renderCover: () => <Cover />,
  Locator,
  Reference,
};

export const ELEMENTS_ICON = Atom;
