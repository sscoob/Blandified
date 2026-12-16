import { useRef } from 'react';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';

interface SearchProps {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}

export function ReferenceSearch({ label, placeholder, value, onChange }: SearchProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      role="search"
      className="surface-static flex min-h-12 items-center gap-2 rounded-2xl pl-3.5 pr-1 focus-within:ring-2 focus-within:ring-[var(--accent)]"
      onSubmit={(event) => {
        event.preventDefault();
        input.current?.blur();
      }}
    >
      <Search className="size-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
      <input
        ref={input}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 min-w-0 flex-1 bg-transparent text-base text-[var(--text)] outline-none placeholder:text-[var(--text-dim)] [&::-webkit-search-cancel-button]:appearance-none"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          className="btn-press grid size-11 shrink-0 place-items-center rounded-xl text-[var(--text-muted)]"
          onClick={() => {
            onChange('');
            input.current?.focus();
          }}
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </form>
  );
}

export type ReferenceFilter = 'all' | 'mastered' | 'weak' | 'unseen';

const FILTER_TABS: readonly [ReferenceFilter, string][] = [
  ['all', 'All'],
  ['mastered', 'Mastered'],
  ['weak', 'Weak'],
  ['unseen', 'Unseen'],
];

export function ReferenceFilterBar({
  value,
  onChange,
  counts,
}: {
  value: ReferenceFilter;
  onChange: (next: ReferenceFilter) => void;
  counts?: Partial<Record<ReferenceFilter, number>>;
}) {
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-0.5" style={{ scrollbarWidth: 'none' }}>
      {FILTER_TABS.map(([id, label]) => {
        const count = counts?.[id];
        return (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            onClick={() => onChange(id)}
            className={`btn-press min-h-11 shrink-0 rounded-full px-3.5 py-1 text-xs font-medium tabular-nums ${
              value === id
                ? 'bg-[var(--accent)] text-white'
                : 'bg-[var(--surface)] text-[var(--text)]'
            }`}
            style={value === id ? undefined : { border: '1px solid var(--border-card)' }}
          >
            {label}
            {typeof count === 'number' && id !== 'all' && count > 0 ? ` (${count})` : ''}
          </button>
        );
      })}
    </div>
  );
}

export function ReferencePager<T>({ items, selected, onSelect }: {
  items: readonly T[];
  selected: T;
  onSelect: (item: T) => void;
}) {
  const index = items.indexOf(selected);
  if (items.length < 2 || index < 0) return null;
  const previous = items[index - 1];
  const next = items[index + 1];
  const buttonClass = 'btn-press flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm font-medium text-[var(--accent-strong)] disabled:opacity-35';
  return (
    <nav aria-label="Browse results" className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-1">
      <button type="button" disabled={!previous} className={buttonClass} onClick={() => previous && onSelect(previous)}>
        <ChevronLeft className="size-4" aria-hidden="true" /> Previous
      </button>
      <span className="text-xs tabular-nums text-[var(--text-muted)]" role="status">{index + 1} of {items.length}</span>
      <button type="button" disabled={!next} className={buttonClass} onClick={() => next && onSelect(next)}>
        Next <ChevronRight className="size-4" aria-hidden="true" />
      </button>
    </nav>
  );
}
