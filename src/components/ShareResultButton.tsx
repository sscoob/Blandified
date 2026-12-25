import { useEffect, useRef, useState } from 'react';
import { Check, Share2 } from 'lucide-react';
import { shareResult, type ShareResultInput } from '../lib/share';

/**
 * Secondary summary action: native share sheet, clipboard fallback.
 * Reverts to its idle label after a moment so the button never lies.
 */
export function ShareResultButton(props: ShareResultInput) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timerRef = useRef<number | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const resetLater = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setState('idle');
      timerRef.current = null;
    }, 2200);
  };

  const onClick = async () => {
    if (pending.current) return;
    pending.current = true;
    try {
      const outcome = await shareResult(props);
      if (buttonRef.current && (outcome === 'copied' || outcome === 'failed')) {
        setState(outcome);
        resetLater();
      }
    } finally {
      pending.current = false;
    }
  };

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      aria-live="polite"
      className={`btn-press flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border py-3 text-sm font-medium ${
        state === 'copied'
          ? 'border-[var(--success)] bg-[var(--success-soft)] text-[var(--success-text)]'
          : state === 'failed'
            ? 'border-[var(--error)] bg-[var(--error-soft)] text-[var(--error-text)]'
            : 'border-[var(--border-card)] bg-[var(--surface)] text-[var(--text-muted)]'
      }`}
      data-share-result
    >
      {state === 'copied' ? (
        <>
          <Check className="h-4 w-4" strokeWidth={2.2} />
          Copied to clipboard
        </>
      ) : state === 'failed' ? (
        'Sharing not available here'
      ) : (
        <>
          <Share2 className="h-4 w-4" strokeWidth={1.9} />
          Share result
        </>
      )}
    </button>
  );
}
