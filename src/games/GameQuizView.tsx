import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, Flame, Heart, RotateCcw, Settings, Sparkles, Timer, X } from 'lucide-react';
import type { AppSettings } from '../types';
import { Feedback, QuizResult } from '../components/QuizResult';
import { evaluateStarEarned, getStarRequirementHint } from '../lib/packs.ts';
import { haptic, playSound } from '../lib/sound.ts';
import { ShareResultButton } from '../components/ShareResultButton.tsx';
import { buildItemChoices, buildItemQueue } from './engine.ts';
import type { ChoiceModeDef, GameDef, GameItem, ItemProgress, LocateModeDef } from './types.ts';
import { DetailSheet } from './ui.tsx';

import { BLITZ_SECONDS, feedbackDelay, useQuizTiming } from '../lib/useQuizTiming';
import { RoundPause } from '../components/RoundPause';

const MAX_LIVES = 3;

export interface SessionStats {
  score: number;
  total: number;
  bestStreak: number;
  accuracy: number;
  starred: boolean;
}

interface Props {
  quizPace: AppSettings['quizPace'];
  game: GameDef;
  mode: ChoiceModeDef | LocateModeDef;
  packTitle: string;
  packItems: readonly GameItem[];
  progress: Record<string, ItemProgress>;
  soundEnabled: boolean;
  paused: boolean;
  onBack: () => void;
  onOpenSettings: () => void;
  onRecordAnswer: (itemId: string, correct: boolean) => void;
  onCompleteSession: (stats: SessionStats) => void;
}

export function GameQuizView(props: Props) {
  return <QuizSession key={`${props.game.id}:${props.mode.id}`} {...props} />;
}

function makeChoices(game: GameDef, mode: ChoiceModeDef | LocateModeDef, pool: readonly GameItem[], index: number): GameItem[] {
  if (mode.kind !== 'choice' || !pool.length) return [];
  if (!mode.blitz && index >= pool.length) return [];
  const target = pool[index % pool.length];
  if (!target) return [];
  return buildItemChoices(target, mode.choices, pool, game.items, (i) => game.faceText(i, mode.answer), game.distractorGroup);
}

function QuizSession({
  game,
  mode,
  packTitle,
  packItems,
  progress,
  soundEnabled,
  quizPace,
  paused: settingsOpen,
  onBack,
  onOpenSettings,
  onRecordAnswer,
  onCompleteSession,
}: Props) {
  const isBlitz = mode.kind === 'choice' && Boolean(mode.blitz);
  const isLocate = mode.kind === 'locate';
  const visual = mode.kind === 'choice' && Boolean(mode.visualAnswers);

  const [originalPool] = useState(packItems);
  const [isPractice, setIsPractice] = useState(false);
  const [pool, setPool] = useState<GameItem[]>(() => buildItemQueue(packItems, progress));
  const [sessionId, setSessionId] = useState(0);
  const [index, setIndex] = useState(0);
  const [choices, setChoices] = useState<GameItem[]>(() => makeChoices(game, mode, pool, 0));
  const [lives, setLives] = useState(MAX_LIVES);
  const [score, setScore] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [missed, setMissed] = useState<GameItem[]>([]);
  const [inspectedMissed, setInspectedMissed] = useState<GameItem | null>(null);
  const [finished, setFinished] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  const lockedRef = useRef(false);
  const recordedRef = useRef(false);
  const { round, feedback, timeLeft, onBreak, pause, resume } = useQuizTiming(
    isBlitz,
    !finished && pool.length > 0,
    sessionId,
    settingsOpen,
    () => {
      lockedRef.current = true;
      setFinished(true);
    },
  );
  const paused = settingsOpen || onBreak;

  const target = pool.length ? pool[index % pool.length] : undefined;
  const accuracy = answered ? Math.round((score / answered) * 100) : 0;
  const starred =
    finished && !isPractice && evaluateStarEarned({ isBlitz, score, answeredCount: answered, poolLength: pool.length, accuracy, lives });
  const questionKey = `${sessionId}:${index}`;

  const clearPending = useCallback(() => {
    feedback.cancel();
  }, [feedback]);

  useLayoutEffect(() => {
    lockedRef.current = false;
    return clearPending;
  }, [questionKey, clearPending]);

  // Warm up the next few images so questions never flash empty.
  useEffect(() => {
    if (!game.preloadUrl || finished) return;
    // Blitz laps the pool, so look ahead with wrap-around instead of slicing past the end.
    const upcoming = [1, 2, 3].map((o) => pool[isBlitz ? (index + o) % pool.length : index + o]);
    const ahead = new Set([target, ...(visual ? choices : []), ...upcoming]);
    for (const item of ahead) {
      if (!item) continue;
      const url = game.preloadUrl(item);
      if (url) {
        const img = new Image();
        img.src = url;
        void img.decode().catch(() => {});
      }
    }
  }, [game, target, visual, choices, pool, index, finished, isBlitz]);

  useEffect(() => {
    if (!finished || recordedRef.current) return;
    recordedRef.current = true;
    if (!isPractice) onCompleteSession({ score, total: answered, bestStreak, accuracy, starred });
    playSound(starred ? 'star' : 'complete', soundEnabled);
    haptic('success');
  }, [finished, isPractice, score, answered, bestStreak, accuracy, starred, onCompleteSession, soundEnabled]);

  const handleAnswer = useCallback(
    (id: string) => {
      if (!target || lockedRef.current || finished || paused || document.hidden) return;
      if (isBlitz && round.expired) return;
      lockedRef.current = true;
      const correct = id === target.id;
      setPicked(id);
      setAnswered((n) => n + 1);
      onRecordAnswer(target.id, correct);
      if (correct) {
        playSound('correct', soundEnabled, streak);
        haptic('success');
        setScore((s) => s + 1);
        setStreak(streak + 1);
        setBestStreak((b) => Math.max(b, streak + 1));
      } else {
        playSound('wrong', soundEnabled);
        haptic('error');
        setStreak(0);
        setMissed((m) => (m.some((x) => x.id === target.id) ? m : [...m, target]));
        if (!isBlitz) setLives((l) => Math.max(0, l - 1));
      }
      const nextLives = !correct && !isBlitz ? lives - 1 : lives;
      const willFinish = nextLives <= 0 || (!isBlitz && index + 1 >= pool.length);
      const run = () => {
        clearPending();
        if (willFinish) {
          setFinished(true);
          return;
        }
        setPicked(null);
        setChoices(makeChoices(game, mode, pool, index + 1));
        setIndex(index + 1);
      };
      feedback.start(feedbackDelay(quizPace, correct, correct ? 500 : isLocate ? 1500 : 1200), run);
    },
    [target, finished, paused, isBlitz, isLocate, onRecordAnswer, soundEnabled, quizPace, streak, lives, index, pool, game, mode, clearPending, feedback, round],
  );

  // Keyboard: 1-6 picks a choice; Enter/Space skips the feedback pause.
  useEffect(() => {
    if (finished) return;
    const onKey = (e: KeyboardEvent) => {
      if (paused || e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (
        (e.key === 'p' || e.key === 'P' || e.key === 'Escape') &&
        !document.querySelector('[role="dialog"], dialog[open]') &&
        !(e.target instanceof Element && e.target.closest('input, select, textarea, [contenteditable]'))
      ) {
        e.preventDefault();
        pause();
        return;
      }
      const onControl = e.target instanceof Element && e.target.closest('button, a[href], input, select, textarea, [contenteditable]');
      if (!onControl && (e.key === 'Enter' || e.key === ' ') && picked !== null) {
        e.preventDefault();
        feedback.finish();
        return;
      }
      if (e.target instanceof Element && e.target.closest('input, select, textarea, [contenteditable="true"]')) return;
      const n = Number(e.key);
      const c = Number.isInteger(n) && n >= 1 ? choices[n - 1] : undefined;
      if (c) handleAnswer(c.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finished, paused, choices, handleAnswer, feedback, picked, pause]);

  const restart = (items: readonly GameItem[], practice = false) => {
    setIsPractice(practice);
    clearPending();
    const q = buildItemQueue(items, progress);
    setPool(q);
    setSessionId((s) => s + 1);
    setIndex(0);
    setChoices(makeChoices(game, mode, q, 0));
    setLives(MAX_LIVES);
    setScore(0);
    setAnswered(0);
    setStreak(0);
    setBestStreak(0);
    setMissed([]);
    setInspectedMissed(null);
    setFinished(false);
    setPicked(null);
    recordedRef.current = false;
  };

  if (!pool.length) {
    return (
      <div className="app-viewport flex flex-col items-center justify-center gap-4 bg-[var(--bg)] px-6 text-center">
        <p className="text-sm font-medium">No {game.nounPlural} in this pack yet.</p>
        <button type="button" onClick={onBack} className="btn-press rounded-xl bg-[var(--surface)] px-4 py-2 text-sm font-medium">
          Go Back
        </button>
      </div>
    );
  }

  if (finished) {
    return (
      <div className="min-h-dvh w-full bg-[var(--bg)] text-[var(--text)]" data-quiz-summary>
        <div className="mx-auto flex h-dvh w-full max-w-md flex-col gap-3 px-4 safe-bottom tabular-nums">
          <header className="sticky-header -mx-4 flex items-center justify-between px-4 pb-2">
            <button
              type="button"
              onClick={onBack}
              aria-label="Go Back"
              className="btn-press flex size-11 items-center justify-center rounded-xl bg-[var(--surface)]"
              style={{ border: '1px solid var(--border-card)' }}
            >
              <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </button>
            <span className="text-base font-semibold tracking-tight">Session Summary</span>
            <div className="w-11" />
          </header>
          <QuizResult
            centered={missed.length === 0}
            title={isPractice ? 'Practice complete' : starred ? 'Star earned!' : lives <= 0 ? 'Out of lives' : 'Round complete'}
            subtitle={`${mode.title} · ${packTitle}`}
            score={score} accuracy={accuracy} best={bestStreak} starred={starred}
            hint={starred || isPractice ? undefined : getStarRequirementHint({ isBlitz, poolLength: pool.length })}
          />
          {missed.length > 0 && (
            <section className="flex min-h-0 flex-1 flex-col gap-2">
              <div className="flex items-center justify-between px-0.5">
                <h3 className="text-sm font-semibold">Missed ({missed.length})</h3>
                <span className="text-[11px] text-[var(--text-muted)]">Added to Weak Spots</span>
              </div>
              <div className="surface-static flex flex-col divide-y divide-[var(--border)] overflow-y-auto rounded-2xl">
                {missed.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setInspectedMissed(m)}
                    className="flex min-h-12 w-full shrink-0 items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-active)] active:bg-[var(--surface-active)]"
                  >
                    <div className="w-12 shrink-0">{game.renderFace(m, mode.kind === 'choice' && mode.prompt === 'photo' ? 'photo' : thumbFace(game), 'thumb')}</div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{m.name}</div>
                      {mode.kind === 'choice' && mode.answer !== 'name' && mode.answer !== 'photo' && mode.answer !== 'logo' && (
                        <div className="truncate text-xs text-[var(--text-muted)]">{game.faceText(m, mode.answer)}</div>
                      )}
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-dim)]" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </section>
          )}
          {inspectedMissed && (
            <DetailSheet title={inspectedMissed.name} onClose={() => setInspectedMissed(null)}
              progress={progress[inspectedMissed.id]}
              items={missed} selected={inspectedMissed} onSelect={setInspectedMissed}>
              {game.renderDetail(inspectedMissed)}
            </DetailSheet>
          )}
          <div className="flex flex-col gap-2.5">
            {missed.length > 0 && (
              <button
                type="button"
                onClick={() => restart(missed, true)}
                className="btn-press flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] py-3.5 text-sm font-semibold text-white"
              >
                <Sparkles className="h-4 w-4" strokeWidth={2} />
                Practice {missed.length} missed
              </button>
            )}
            <button
              type="button"
              onClick={() => restart(originalPool)}
              className="btn-press flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--surface)] py-3.5 text-sm font-semibold disabled:opacity-40"
              style={{ border: '1px solid var(--border-card)' }}
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.9} />
              Play again
            </button>
            <button type="button" onClick={onBack} className="btn-press w-full rounded-2xl py-3 text-sm font-medium text-[var(--text-muted)]">
              Back to modes
            </button>
            <ShareResultButton
              title={`${mode.title} · ${game.title} · ${packTitle}`}
              score={score}
              total={answered}
              accuracy={accuracy}
              starred={starred}
            />
          </div>
        </div>
      </div>
    );
  }

  if (!target) return null;
  const isAnswered = picked !== null;
  const wasWrong = isAnswered && picked !== target.id;
  const lostHeart = wasWrong && !isBlitz;
  const progressFrac = isBlitz
    ? timeLeft / BLITZ_SECONDS
    : Math.min(1, (index + (picked ? 1 : 0)) / pool.length);
  const promptFace = mode.prompt;

  return (
    <div className="app-viewport flex w-full flex-col bg-[var(--bg)] text-[var(--text)]" data-game-quiz={`${game.id}:${mode.id}`}>
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-4 safe-bottom">
        <header className="sticky-header -mx-4 grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 pb-2 tabular-nums" data-quiz-score={score}>
          <div className="flex min-w-0 items-center">
            <button
              type="button"
              onClick={() => {
                clearPending();
                onBack();
              }}
              aria-label="Go Back"
              className="btn-press flex size-11 items-center justify-center rounded-xl bg-[var(--surface)]"
              style={{ border: '1px solid var(--border-card)' }}
            >
              <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </button>
          </div>
          <RoundPause
            paused={onBreak && !settingsOpen}
            onPause={pause}
            onResume={resume}
            onLeave={() => {
              clearPending();
              onBack();
            }}
            details={isBlitz ? `${timeLeft} seconds left · ${score} correct` : `Question ${index + 1} of ${pool.length} · ${score} correct`}
          >
            <span className="whitespace-nowrap text-xs font-medium text-[var(--text-muted)]" data-quiz-counter>
              {isBlitz ? `Score ${score}` : `${Math.min(index + 1, pool.length)} / ${pool.length}`}
            </span>
            {streak >= 3 && (
              <span
                key={streak}
                className="animate-streak-pop inline-flex items-center gap-0.5 rounded-full bg-[var(--star-soft)] px-1.5 py-0.5 text-[11px] font-semibold leading-none"
              >
                <Flame className="h-3 w-3 fill-current text-[var(--star)]" strokeWidth={2} />
                {streak}
              </span>
            )}
          </RoundPause>
          <div className="flex min-w-0 items-center justify-self-end gap-2">
            {isBlitz ? (
              <div
                className={`flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold ${
                  timeLeft <= 10 ? 'animate-blitz-urgent bg-[var(--error-soft)] text-[var(--error-text)]' : 'bg-[var(--surface)] text-[var(--text)]'
                }`}
              >
                <Timer className="h-3.5 w-3.5" strokeWidth={2} />
                <span className="min-w-[3ch]" data-quiz-time={timeLeft}>
                  {timeLeft}s
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1" role="img" aria-label={`${lives} lives left`}>
                {Array.from({ length: MAX_LIVES }, (_, i) => (
                  <span key={i} className="relative h-4 w-4 shrink-0" aria-hidden="true">
                    <Heart
                      className={`h-full w-full ${i < lives ? 'fill-current text-[var(--error)]' : 'fill-none text-[var(--text-dim)]'}`}
                      strokeWidth={1.9}
                    />
                    {lostHeart && i === lives && (
                      <Heart
                        className="animate-heart-loss absolute inset-0 h-full w-full fill-current text-[var(--error)] opacity-0"
                        style={{ animationFillMode: 'backwards' }}
                        strokeWidth={1.9}
                      />
                    )}
                  </span>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open Settings"
              className="btn-press flex size-11 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--text-muted)]"
              style={{ border: '1px solid var(--border-card)' }}
            >
              <Settings className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </header>

        <div className="mb-3 h-1 w-full shrink-0 overflow-hidden rounded-full bg-[var(--surface-active)]">
          <div
            className={`h-full w-full origin-left rounded-full transition-transform duration-300 ease-out ${
              isBlitz && timeLeft <= 10 ? 'bg-[var(--error)]' : 'bg-[var(--accent)]'
            }`}
            style={{ transform: `scaleX(${progressFrac})` }}
          />
        </div>

        <main
          className={`relative flex min-h-0 flex-col items-center justify-center gap-3 overflow-hidden rounded-2xl flag-stage-vignette ${
            isLocate ? 'shrink-0 py-4' : 'flex-1'
          } ${wasWrong ? 'animate-stage-error' : ''}`}
        >
          {isAnswered && (
            <button
              type="button"
              aria-label="Continue to next question"
              className="absolute inset-0 z-20"
              onClick={() => feedback.finish()}
            />
          )}
          <div key={questionKey} className="question-enter flex w-full flex-col items-center gap-3 px-2 text-center">
            <span className="text-xs font-medium text-[var(--text-muted)]">{mode.question}</span>
            {game.renderFace(target, promptFace, 'prompt')}
            <div role="status" className="grid min-h-11 place-items-center">
              {isAnswered && <Feedback correct={!wasWrong} message={wasWrong ? `It's ${answerLabel(game, mode, target)}` : 'Correct'} />}
            </div>
          </div>
        </main>

        <footer className={`mt-3 pt-1 ${isLocate ? 'flex min-h-0 flex-1 flex-col justify-center pb-2' : 'shrink-0 pb-1'}`}>
          {isLocate && game.Locator ? (
            <div className="flex min-h-0 flex-1 items-center">
              <game.Locator items={originalPool} targetId={target.id} picked={picked} answered={isAnswered} onPick={handleAnswer} />
            </div>
          ) : (
            <div className={`grid grid-cols-2 ${visual ? 'w-full gap-3' : mode.kind === 'choice' && mode.choices === 6 ? 'gap-2' : 'gap-2.5'}`}>
              {choices.map((c, i) => {
                const isTarget = c.id === target.id;
                const isPicked = c.id === picked;
                const showCorrect = isAnswered && isTarget;
                const showWrong = isAnswered && isPicked && !isTarget;
                return (
                  <button
                    key={`${questionKey}:${c.id}`}
                    type="button"
                    disabled={isAnswered}
                    onClick={() => handleAnswer(c.id)}
                    aria-label={`Choice ${i + 1}: ${game.faceText(c, mode.kind === 'choice' ? mode.answer : 'name')}`}
                    data-choice={c.id}
                    data-correct={isTarget ? 'true' : undefined}
                    className={`btn-press answer-card-sheen relative flex items-center justify-center rounded-2xl text-center font-semibold leading-tight text-balance [overflow-wrap:anywhere] disabled:cursor-default ${
                      visual
                        ? game.id === 'cars'
                          ? 'aspect-square p-4'
                          : 'p-1.5'
                        : mode.kind === 'choice' && mode.choices === 6
                          ? 'min-h-[54px] px-6 py-2 text-sm'
                          : 'min-h-[68px] px-6 py-2.5 text-[15px]'
                    } ${
                      showCorrect
                        ? 'bg-[var(--success-soft)] text-[var(--success-text)]'
                        : showWrong
                          ? 'animate-wrong-shake bg-[var(--error-soft)] text-[var(--error-text)]'
                          : isAnswered
                            ? 'bg-[var(--surface)] opacity-55'
                            : 'bg-[var(--surface)]'
                    }`}
                    style={{
                      border: `1px solid ${showCorrect ? 'var(--success)' : showWrong ? 'var(--error)' : 'var(--border-card)'}`,
                    }}
                  >
                    {mode.kind === 'choice' && game.renderFace(c, mode.answer, 'choice')}
                    {(showCorrect || showWrong) && (
                      <span
                        aria-hidden="true"
                        className={`animate-badge-pop absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full text-[var(--surface)] ${
                          showCorrect ? 'bg-[var(--success-text)]' : 'bg-[var(--error-text)]'
                        }`}
                      >
                        {showCorrect ? <Check className="h-3.5 w-3.5" strokeWidth={2.8} /> : <X className="h-3.5 w-3.5" strokeWidth={2.8} />}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </footer>
      </div>
    </div>
  );
}

function thumbFace(game: GameDef): string {
  return game.id === 'elements' ? 'tile' : game.id === 'cars' ? 'logo' : 'photo';
}

function answerLabel(game: GameDef, mode: ChoiceModeDef | LocateModeDef, target: GameItem): string {
  if (mode.kind === 'choice' && (mode.answer === 'symbol' || mode.answer === 'number' || mode.answer === 'country')) {
    return `${game.faceText(target, mode.answer)} (${target.name})`;
  }
  if (game.id === 'elements') return `${target.name} (${game.faceText(target, 'symbol')})`;
  return target.name;
}
