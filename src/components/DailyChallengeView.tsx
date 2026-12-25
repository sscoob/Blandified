import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, Flame, RotateCcw, Sparkles, X } from 'lucide-react';
import { GAME_BY_ID } from '../games/registry';
import { DetailSheet, FactList, IconButton } from '../games/ui';
import { generateDaily, type DailyQuestion } from '../lib/daily';
import { currentStreak, localDateKey } from '../lib/dailyProgress';
import { playSound, haptic } from '../lib/sound';
import { feedbackDelay, useQuizTiming } from '../lib/useQuizTiming';
import { flagUrl } from '../data/countries';
import type { AppSettings, DailyProgress, PersistedData } from '../types';
import { Flag } from './Flag';
import { Feedback, QuizResult } from './QuizResult';
import { RoundPause } from './RoundPause';
import { ShareResultButton } from './ShareResultButton';

interface Props {
  progress: Pick<PersistedData, 'countries' | 'games'>;
  quizPace: AppSettings['quizPace'];
  daily?: DailyProgress;
  soundEnabled: boolean;
  onBack: () => void;
  onAnswer: (question: DailyQuestion, correct: boolean) => void;
  onComplete: (date: string, score: number) => void;
}

function MissedDetail({ item }: { item: DailyQuestion }) {
  if (item.gameId !== 'atlas') return GAME_BY_ID.get(item.gameId)?.renderDetail(item.target);
  const country = item.target;
  return (
    <div className="flex flex-col items-center gap-3">
      <Flag code={country.code} name={country.name} priority className="w-36" />
      <h3 className="text-xl font-semibold">{country.name}</h3>
      <FactList facts={[['Capital', country.capital], ['Continent', country.continent]]} />
    </div>
  );
}

export function DailyChallengeView(props: Props) {
  const [session, setSession] = useState<{ id: number; drill?: readonly DailyQuestion[] }>({ id: 0 });
  return (
    <DailyRound
      key={session.id}
      {...props}
      drill={session.drill}
      onReplay={() => setSession(s => ({ id: s.id + 1 }))}
      onPracticeMissed={(missed) => setSession(s => ({ id: s.id + 1, drill: missed }))}
    />
  );
}

function DailyRound({
  progress,
  quizPace,
  daily,
  soundEnabled,
  drill,
  onAnswer,
  onComplete,
  onBack,
  onReplay,
  onPracticeMissed,
}: Props & {
  drill?: readonly DailyQuestion[];
  onReplay: () => void;
  onPracticeMissed: (missed: readonly DailyQuestion[]) => void;
}) {
  // Freeze the starting date even if a paused round spans midnight.
  const [date] = useState(() => localDateKey());
  const [practice] = useState(() => Boolean(drill) || daily?.lastCompletedDate === date);
  const [questions] = useState<readonly DailyQuestion[]>(() => (drill?.length ? drill : generateDaily(date)));
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [missed, setMissed] = useState<DailyQuestion[]>([]);
  const [streak, setStreak] = useState(0);
  const [detail, setDetail] = useState<DailyQuestion | null>(null);
  const locked = useRef(false);
  const q = questions[index];
  const total = questions.length;
  const answered = index + Number(picked !== null);
  const score = answered - missed.length;
  const { feedback, pause, resume, onBreak } = useQuizTiming(false, Boolean(q), 0, false, () => {});

  useEffect(() => {
    const next = questions[index + 1];
    if (!next) return;
    const url = next.gameId === 'atlas'
      ? next.mode === 'four-countries' && flagUrl(next.target.code)
      : GAME_BY_ID.get(next.gameId)?.preloadUrl?.(next.target);
    if (!url) return;
    const image = new Image();
    image.src = url;
    void image.decode().catch(() => {});
  }, [questions, index]);

  function answer(id: string) {
    if (!q || locked.current || onBreak || document.hidden) return;
    locked.current = true;
    const correct = id === q.answerId;
    setPicked(id);
    if (!correct) {
      setMissed(prev => [...prev, q]);
      setStreak(0);
    } else {
      setStreak(prev => prev + 1);
    }
    onAnswer(q, correct);
    playSound(correct ? 'correct' : 'wrong', soundEnabled, streak);
    haptic(correct ? 'success' : 'error');
    const nextScore = score + Number(correct);
    // Persist on the final tap, even if the app closes during feedback.
    if (index + 1 === total && !practice) onComplete(date, nextScore);
    feedback.start(feedbackDelay(quizPace, correct, correct ? 550 : 1400), () => {
      if (index + 1 === total) playSound(nextScore === total ? 'star' : 'complete', soundEnabled);
      setIndex(index + 1);
      setPicked(null);
      locked.current = false;
    });
  }

  const keyStateRef = useRef({ answer, feedback, pause, picked, q });
  keyStateRef.current = { answer, feedback, pause, picked, q };

  useEffect(() => {
    if (!q || onBreak) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.target instanceof Element && event.target.closest('input, select, textarea, [contenteditable]')) return;
      const cur = keyStateRef.current;
      if ((event.key === 'p' || event.key === 'P' || event.key === 'Escape') && !document.querySelector('[role="dialog"], dialog[open]')) {
        event.preventDefault();
        cur.pause();
        return;
      }
      const choice = cur.q?.choices[Number(event.key) - 1];
      if (choice) cur.answer(choice.id);
      if (cur.picked && (event.key === 'Enter' || event.key === ' ')) {
        if (event.target instanceof Element && event.target.closest('header button')) return;
        event.preventDefault();
        cur.feedback.finish();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [q, onBreak]);

  if (!q) {
    const accuracy = Math.round(score * 100 / total);
    return (
      <main data-quiz-summary className="app-viewport safe-bottom mx-auto flex max-w-md flex-col gap-3 px-4">
        <header className="sticky-header -mx-4 flex items-center gap-3 px-4 pb-2">
          <IconButton label="Back to Blandified" onClick={onBack}><ArrowLeft className="size-5" /></IconButton>
          <h1 className="font-semibold">Daily Challenge</h1>
        </header>
        <QuizResult daily centered={!missed.length} hint={!missed.length ? 'Perfect round!' : undefined}
          title={practice ? 'Practice complete' : 'Daily complete'}
          subtitle={`${date} · ${currentStreak(daily, date)}-day streak`}
          score={`${score}/${total}`} accuracy={accuracy} best={daily?.bestStreak ?? 0} starred={accuracy === 100} />
        {missed.length > 0 && (
          <section className="flex min-h-0 flex-1 flex-col">
            <h3 className="mb-2 text-sm font-semibold">Missed ({missed.length})</h3>
            <div className="surface-static divide-y divide-[var(--border)] overflow-y-auto rounded-2xl">
              {missed.map(item => (
                <button type="button" key={item.gameId + item.answerId} onClick={() => setDetail(item)}
                  className="btn-press flex min-h-12 w-full items-center gap-3 px-3.5 py-2 text-left text-sm font-medium active:bg-[var(--surface-active)]">
                  <span className="w-11 shrink-0">
                    {item.gameId === 'atlas' ? <Flag code={item.target.code} name={item.target.name} />
                      : GAME_BY_ID.get(item.gameId)?.renderFace(item.target, item.prompt, 'thumb')}
                  </span>
                  {item.target.name}{item.gameId === 'atlas' && item.mode === 'capitals' && ` · ${item.target.capital}`}
                  <ChevronRight className="ml-auto size-4 shrink-0 text-[var(--text-muted)]" />
                </button>
              ))}
            </div>
          </section>
        )}
        <ShareResultButton title={`Daily ${date}`} score={score} total={total} accuracy={accuracy} />
        {missed.length > 0 && (
          <button
            type="button"
            onClick={() => onPracticeMissed(missed)}
            className="btn-press flex min-h-12 w-full shrink-0 items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] font-semibold text-white"
          >
            <Sparkles className="size-4" strokeWidth={2} /> Practice {missed.length} missed
          </button>
        )}
        <div className="grid shrink-0 grid-cols-2 gap-3">
          <button type="button" onClick={onReplay} className="surface-card flex min-h-12 items-center justify-center gap-2 rounded-2xl font-medium">
            <RotateCcw className="size-4" /> Replay
          </button>
          <button
            type="button"
            onClick={onBack}
            className={`btn-press min-h-12 rounded-2xl font-semibold ${
              missed.length > 0 ? 'surface-card text-[var(--text)]' : 'bg-[var(--accent)] text-white'
            }`}
          >
            Home
          </button>
        </div>
        {detail && <DetailSheet items={missed} selected={detail} onSelect={setDetail}
          progress={detail.gameId === 'atlas' ? progress.countries[detail.answerId] : progress.games[detail.gameId]?.items[detail.answerId]}
          title={detail.target.name} onClose={() => setDetail(null)}>
          <MissedDetail item={detail} />
        </DetailSheet>}
      </main>
    );
  }

  const correct = picked === q.answerId;
  const label = q.choices.find(c => c.id === q.answerId)?.label;
  const game = GAME_BY_ID.get(q.gameId);
  return (
    <div className="app-viewport safe-bottom mx-auto flex w-full max-w-xl flex-col px-4" data-daily-quiz={q.gameId}>
      <header className="sticky-header -mx-4 grid grid-cols-[1fr_auto_1fr] items-center px-4 pb-2">
        <IconButton label="Back to Blandified" onClick={onBack}><ArrowLeft className="size-5" /></IconButton>
        <RoundPause paused={onBreak} onPause={pause} onResume={resume} onLeave={onBack}
          details={`Daily Challenge · ${index + 1} of ${total} · ${score} correct`}>
          <span className="rounded-full bg-[var(--surface)] px-3 py-1.5 text-sm font-medium" data-quiz-counter>
            {practice ? 'Practice' : 'Daily'} · {index + 1}/{total}
          </span>
          {streak >= 2 && (
            <span
              key={streak}
              className="animate-streak-pop inline-flex items-center gap-0.5 rounded-full bg-[var(--star-soft)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[var(--star-text)]"
            >
              <Flame className="size-3 fill-current" strokeWidth={2} aria-hidden="true" />
              {streak}
            </span>
          )}
        </RoundPause>
        <span className="flex items-center justify-end gap-1 text-sm tabular-nums" aria-label={`${score} correct`}>
          <Check className="size-4 text-[var(--accent-strong)]" />{score}
        </span>
      </header>
      <div role="progressbar" aria-label="Questions answered" aria-valuenow={answered} aria-valuemax={total}
        className="h-1 shrink-0 overflow-hidden rounded-full bg-[var(--surface-active)]">
        <div className="h-full origin-left rounded-full bg-[var(--accent)] motion-safe:transition-transform"
          style={{ transform: `scaleX(${answered / total})` }} />
      </div>
      <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[2dvh] text-center">
        <div aria-live="polite" aria-atomic="true">
          <span className="sr-only">Question {index + 1} of {total}. </span>
          <span className="rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--accent-strong)]">
            {game?.title ?? 'Atlas'}
          </span>
          <h1 className="mt-4 text-lg font-semibold tracking-tight">{q.question}</h1>
        </div>
        <div key={index} className="question-enter flex min-h-0 w-full justify-center [&>*]:max-h-full">
          {q.gameId !== 'atlas' ? game?.renderFace(q.target, q.prompt, 'prompt')
            : q.mode === 'capitals' ? <span className="text-3xl font-semibold text-balance">{q.target.name}?</span>
            : <Flag code={q.target.code} name="Mystery country" priority className="w-4/5 max-w-xs" />}
        </div>
        <div role="status" className="grid min-h-12 shrink-0 place-items-center text-sm font-semibold">
          {picked && <button type="button" onClick={() => feedback.finish()}
            aria-label={`${correct ? 'Correct' : 'Incorrect'}. ${label}. Continue`}
            className="btn-press">
            <Feedback correct={correct} message={correct ? 'Correct' : `Answer · ${label}`} />
          </button>}
        </div>
      </main>
      <div className="grid shrink-0 grid-cols-2 auto-rows-fr gap-2.5 pb-1">
        {q.choices.map(({ id, label }, i) => {
          const right = picked && id === q.answerId;
          const wrong = picked === id && !right;
          return (
            <button type="button" key={`${index}-${id}`} disabled={picked !== null} onClick={() => answer(id)}
              data-choice={id} data-correct={id === q.answerId || undefined} aria-label={`Choice ${i + 1}: ${label}`}
              className={`btn-press answer-card-sheen flex min-h-[clamp(60px,9dvh,88px)] items-center justify-center gap-1 rounded-2xl border px-2 py-2 text-[15px] leading-tight font-semibold text-balance [overflow-wrap:anywhere] ${
                right ? 'border-[var(--success)] bg-[var(--success-soft)] text-[var(--success-text)]'
                  : wrong ? 'border-[var(--error)] bg-[var(--error-soft)] text-[var(--error-text)]'
                  : 'border-[var(--border-card)] bg-[var(--surface)]'
              }`}>
              {right ? <Check className="size-4 shrink-0" /> : wrong ? <X className="size-4 shrink-0" /> : null}
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
