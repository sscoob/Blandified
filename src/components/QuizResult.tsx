import { Check, ChevronRight, Star, X } from 'lucide-react';

interface ResultProps {
  title: string;
  subtitle: string;
  score: string | number;
  accuracy: number;
  best: number;
  starred: boolean;
  hint?: string;
  daily?: boolean;
  centered?: boolean;
}

const SPARKS = [
  { x: -46, y: -22, c: 'var(--star)' },
  { x: -34, y: -40, c: 'var(--accent-strong)' },
  { x: 0, y: -48, c: 'var(--success)' },
  { x: 34, y: -40, c: 'var(--star)' },
  { x: 46, y: -22, c: 'var(--accent-strong)' },
  { x: 48, y: 12, c: 'var(--success)' },
  { x: 32, y: 38, c: 'var(--star)' },
  { x: -32, y: 38, c: 'var(--accent-strong)' },
  { x: -48, y: 12, c: 'var(--success)' },
] as const;

export function QuizResult({ title, subtitle, score, accuracy, best, starred, hint, daily, centered }: ResultProps) {
  const celebrate = starred || accuracy === 100;
  return (
    <div data-quiz-result data-celebrate={celebrate || undefined} className={`surface-static shrink-0 rounded-[20px] p-4 tabular-nums ${centered ? 'my-auto' : ''}`}>
      <div className={`flex items-center gap-4 ${centered ? 'flex-col pt-4 text-center' : ''}`}>
        <div className={`relative grid shrink-0 place-items-center ${centered ? 'size-28' : 'size-20'}`}>
          {celebrate && (
            <span aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center">
              {SPARKS.map((s, i) => (
                <span
                  key={i}
                  className="celebrate-spark"
                  style={{
                    ['--sx' as string]: `${s.x}px`,
                    ['--sy' as string]: `${s.y}px`,
                    ['--sc' as string]: s.c,
                    animationDelay: `${i * 22}ms`,
                  }}
                />
              ))}
            </span>
          )}
          <svg viewBox="0 0 80 80" className="absolute inset-0 size-full -rotate-90" fill="none" strokeWidth="6" aria-hidden>
            <circle cx="40" cy="40" r="35" stroke="var(--border-card)" />
            {accuracy > 0 && <circle cx="40" cy="40" r="35" pathLength="100" className="accuracy-ring"
              stroke={starred ? 'var(--star)' : 'var(--accent)'} strokeLinecap="round"
              strokeDasharray="100" strokeDashoffset={100 - accuracy} />}
          </svg>
          <span className="text-lg font-semibold tracking-tight">{accuracy}%<span className="sr-only"> accuracy</span></span>
        </div>
        <div>
          <h2 className="text-xl leading-tight font-semibold tracking-tight">{title}</h2>
          <p className="mt-1 text-[13px] text-[var(--text-muted)]">{subtitle}</p>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 text-[13px]">
        <div className="flex items-center justify-between rounded-xl bg-[var(--surface-active)] px-3 py-2">
          <span className="text-[var(--text-muted)]">Score</span><strong className="text-base font-semibold">{score}</strong>
        </div>
        <div className={`flex items-center justify-between gap-1 rounded-xl px-3 py-2 ${starred ? 'bg-[var(--star-soft)] text-[var(--star-text)]' : 'bg-[var(--surface-active)]'}`}>
          {starred && <Star aria-hidden className="animate-star-pop size-4 fill-current" />}
          <span className={starred ? '' : 'text-[var(--text-muted)]'}>Best streak</span>
          <strong className="text-base font-semibold">{best}{daily && 'd'}</strong>
        </div>
      </div>
      {hint && <p className={`mt-3 text-[var(--text-muted)] ${daily ? 'text-center text-sm' : 'text-xs'}`}>{hint}</p>}
    </div>
  );
}

export function Feedback({ correct, message }: { correct: boolean; message: string }) {
  const Icon = correct ? Check : X;
  return (
    <span data-feedback className={`animate-pill-in inline-flex min-h-11 items-center gap-2 rounded-2xl border bg-[var(--surface)] px-3 py-1.5 text-[13px] font-semibold ${
      correct ? 'border-[var(--success)] text-[var(--success-text)]' : 'border-[var(--error)] text-[var(--error-text)]'
    }`}>
      <Icon aria-hidden className="size-4 shrink-0" />
      {message}
      <span className="flex shrink-0 items-center gap-1 border-l border-[var(--border-strong)] pl-2 text-[var(--text)]">
        Next <ChevronRight className="size-4" />
      </span>
    </span>
  );
}
