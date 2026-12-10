import { Play, X } from 'lucide-react';
import type { ResumePoint } from '../lib/resume';

interface ResumeBannerProps {
  resume: ResumePoint;
  onOpen: (path: string) => void;
  onDismiss: () => void;
}

/**
 * Compact "pick up where you left off" row shared by the Blandified and Atlas homes.
 * The primary action is a full-width button and the dismiss is a sibling (never nested).
 */
export function ResumeBanner({ resume, onOpen, onDismiss }: ResumeBannerProps) {
  return (
    <div
      className="surface-card stagger-item flex items-stretch overflow-hidden rounded-2xl"
      style={{ ['--stagger-i' as string]: 0 }}
      data-resume-banner
    >
      <button
        type="button"
        onClick={() => onOpen(resume.path)}
        className="btn-press flex min-w-0 flex-1 items-center gap-3 px-3.5 py-3 text-left"
        aria-label={`Continue ${resume.title}, ${resume.mode}. Starts a new round.`}
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-strong)]">
          <Play className="h-4 w-4 fill-current" strokeWidth={1.9} />
        </span>
        <span className="min-w-0">
          <span className="block text-[11px] font-medium tracking-wide text-[var(--text-muted)] uppercase">
            Continue · New round
          </span>
          <span className="block break-words text-sm font-semibold leading-snug" data-resume-title>
            {resume.title} · {resume.mode}
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss continue shortcut"
        className="btn-press flex w-11 shrink-0 items-center justify-center text-[var(--text-dim)] hover:text-[var(--text)]"
        style={{ borderLeft: '1px solid var(--border)' }}
      >
        <X className="h-4 w-4" strokeWidth={2} />
      </button>
    </div>
  );
}
