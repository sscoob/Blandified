import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ChevronLeft, ChevronRight, Search, Shuffle, X } from 'lucide-react';

interface SearchProps {
  label: string;
  placeholder: string;
  onRandom?: () => void;
  value: string;
  onChange: (value: string) => void;
}

export function randomSelection<T>(items: readonly T[], select: (item: T) => void) {
  if (!items.length) return undefined;
  return () => {
    const item = items[Math.floor(Math.random() * items.length)];
    if (item !== undefined) select(item);
  };
}

function ScrollTopButton() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const update = () => setVisible(window.scrollY > 320);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);
  return (
    <button type="button" aria-label="Back to top" disabled={!visible} aria-hidden={!visible}
      onClick={() => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })}
      className={`fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+1rem)] z-20 grid size-11 place-items-center rounded-full bg-[var(--accent)] text-white shadow-lg transition-opacity ${visible ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
      <ArrowUp className="size-5" />
    </button>
  );
}

export function ReferenceSearch({ label, placeholder, value, onChange, onRandom }: SearchProps) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.defaultPrevented || event.repeat || event.altKey || event.metaKey || event.ctrlKey) return;
      if (document.querySelector('[role="dialog"], dialog[open]') ||
          (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]'))) return;
      event.preventDefault();
      input.current?.focus();
    };
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);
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
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          if (value) onChange('');
          else input.current?.blur();
        }}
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
      {onRandom && <button type="button" aria-label="Surprise me" onClick={onRandom}
        className="btn-press grid size-11 shrink-0 place-items-center rounded-xl text-[var(--accent-strong)]">
        <Shuffle className="size-5" />
      </button>}
      <ScrollTopButton />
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
    <div className="flex gap-1.5 overflow-x-auto pb-0.5 [&_button:focus-visible]:outline-offset-[-3px]" style={{ scrollbarWidth: 'none' }}>
      {FILTER_TABS.map(([id, label]) => {
        const count = counts?.[id];
        return (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            onClick={() => onChange(id)}
            className={`btn-press min-h-11 shrink-0 rounded-full px-3 py-1 text-xs font-medium tabular-nums ${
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
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (index < 0 || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]')) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const target = items[index + (event.key === 'ArrowLeft' ? -1 : 1)];
      if (target !== undefined) onSelect(target);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [items, index, onSelect]);
  if (index < 0) return null;
  const previous = items[index - 1];
  const next = items[index + 1];
  const buttonClass = 'btn-press flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm font-medium text-[var(--accent-strong)] disabled:opacity-35';
  return (
    <nav aria-label="Browse results" className="mt-3 grid shrink-0 grid-cols-[1fr_auto_1fr] items-center border-t border-[var(--border)] pt-2">
      <button type="button" disabled={!previous} className={buttonClass + ' justify-self-start'} onClick={() => previous && onSelect(previous)}>
        <ChevronLeft className="size-4" aria-hidden="true" /> Previous
      </button>
      <span className="text-xs tabular-nums text-[var(--text-muted)]" role="status">{index + 1} / {items.length}</span>
      <button type="button" disabled={!next} className={buttonClass + ' justify-self-end'} onClick={() => next && onSelect(next)}>
        Next <ChevronRight className="size-4" aria-hidden="true" />
      </button>
    </nav>
  );
}
