import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Pause, Play } from 'lucide-react';

interface Props {
  paused: boolean;
  onPause: () => void;
  onResume: () => void;
  onLeave: () => void;
  details: string;
  children: ReactNode;
}

export function RoundPause({ paused, onPause, onResume, onLeave, details, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (!paused || !dialog.current) return;
    const panel = dialog.current;
    panel.showModal();
    return () => panel.close();
  }, [paused]);

  return <>
    <button type="button" onClick={onPause} aria-label="Pause round"
      className="btn-press relative flex min-h-9 items-center justify-center gap-1.5 rounded-xl px-1 tabular-nums after:absolute after:-inset-y-1">
      {children}
      <Pause aria-hidden="true" className="h-3 w-3 text-[var(--text-muted)]" />
    </button>
    {paused && createPortal(
      <dialog ref={dialog} aria-labelledby="round-paused-title"
        onCancel={(event) => { event.preventDefault(); onResume(); }}
        onClick={(event) => { if (event.target === dialog.current) onResume(); }}
        className="animate-modal-pop fixed inset-0 m-auto w-[min(20rem,90vw)] rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 text-center text-[var(--text)] backdrop:bg-black/70 backdrop:backdrop-blur-xs">
        <h2 id="round-paused-title" className="text-lg font-semibold">Round paused</h2>
        <p className="my-3 text-sm text-[var(--text-muted)]">{details}</p>
        <button type="button" autoFocus onClick={onResume}
          className="btn-press flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] font-semibold text-white">
          <Play aria-hidden="true" className="h-4 w-4" /> Resume round
        </button>
        <button type="button" onClick={onLeave}
          className="btn-press mt-1 min-h-11 w-full rounded-xl text-sm text-[var(--text-muted)]">Leave round</button>
      </dialog>, document.body)}
  </>;
}
