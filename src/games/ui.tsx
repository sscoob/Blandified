import { useEffect, type ReactNode } from 'react';
import { ArrowLeft, Settings, X } from 'lucide-react';

export function FactList({ facts }: { facts: ReadonlyArray<readonly [string, string]> }) {
  return (
    <dl className="surface-static w-full divide-y divide-[var(--border)] rounded-2xl text-sm">
      {facts.map(([k, v]) => (
        <div key={k} className="flex items-baseline justify-between gap-4 px-3.5 py-2.5">
          <dt className="shrink-0 text-[var(--text-muted)]">{k}</dt>
          <dd className="text-right font-medium">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Bottom sheet with backdrop tap, close button, Escape and background scroll lock. */
export function DetailSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey, true);
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close details" className="animate-backdrop-in absolute inset-0 bg-black/55" onClick={onClose} />
      <div className="animate-sheet-up surface-static relative flex max-h-[88dvh] w-full max-w-md flex-col overflow-y-auto rounded-t-3xl px-4 pt-3 safe-bottom sm:rounded-3xl sm:pb-5">
        <div className="mb-2 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="btn-press flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface-active)] text-[var(--text-muted)]"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="btn-press flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--text)]"
      style={{ border: '1px solid var(--border-card)' }}
    >
      {children}
    </button>
  );
}

export function PageHeader({
  title,
  subtitle,
  onBack,
  onOpenSettings,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  onOpenSettings: () => void;
}) {
  return (
    <header className="sticky-header w-full">
      <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-3 px-4 pb-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {onBack && (
            <IconButton label="Go Back" onClick={onBack}>
              <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </IconButton>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold leading-tight tracking-tight">{title}</h1>
            {subtitle && <p className="truncate text-xs text-[var(--text-muted)] tabular-nums">{subtitle}</p>}
          </div>
        </div>
        <IconButton label="Open Settings" onClick={onOpenSettings}>
          <Settings className="h-[18px] w-[18px] text-[var(--text-muted)]" strokeWidth={1.75} />
        </IconButton>
      </div>
    </header>
  );
}
