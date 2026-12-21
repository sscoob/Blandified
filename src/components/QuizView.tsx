import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  Flame,
  Heart,
  RotateCcw,
  Settings,
  Sparkles,
  Star,
  Timer,
  X,
} from 'lucide-react';
import { COUNTRY_BY_CODE, flagUrl } from '../data/countries';
import { DetailSheet } from '../games/ui';
import type { MapRegion } from '../lib/mapData';
import { evaluateStarEarned, getStarRequirementHint, PACK_BY_ID, PACK_MODES } from '../lib/packs';
import { buildChoices, buildPrioritizedQueue } from '../lib/quiz';
import { haptic, playSound } from '../lib/sound';
import type {
  AppSettings,
  Country,
  CountryProgress,
  PackId,
  ScoredModeId,
} from '../types';
import { Flag } from './Flag';
import { MapView } from './MapView';
import { ReferencePager } from './ReferenceSearch';
import { ShareResultButton } from './ShareResultButton';

interface QuizViewProps {
  packId: PackId;
  modeId: ScoredModeId;
  packCountries: readonly Country[];
  allActiveCountries: readonly Country[];
  progressMap: Record<string, CountryProgress>;
  settings: AppSettings;
  paused?: boolean;
  onBack: () => void;
  onOpenSettings: () => void;
  onSwitchMode: (mode: ScoredModeId) => void;
  onToggleMapFlag: () => void;
  onRecordAnswer: (code: string, correct: boolean, modeId?: ScoredModeId) => void;
  onCompleteSession: (
    packId: PackId,
    modeId: ScoredModeId,
    stats: { score: number; total: number; bestStreak: number; accuracy: number; starred: boolean },
  ) => void;
}

import { BLITZ_SECONDS, feedbackDelay, useQuizTiming } from '../lib/useQuizTiming';
import { RoundPause } from './RoundPause';

const MAX_LIVES = 3;

function choicesForQuestion(
  pool: readonly Country[],
  index: number,
  mode: ScoredModeId,
  allCountries: readonly Country[],
): Country[] {
  const target = pool[index % pool.length];
  if (!target || mode === 'map-locate') return [];
  if (index >= pool.length && mode !== 'blitz-countries' && mode !== 'blitz-flags') return [];
  return buildChoices(
    target,
    mode === 'six-choices' ? 6 : 4,
    pool,
    allCountries,
    mode === 'capitals' ? 'capital' : 'name',
  );
}

function preloadFlag(code: string) {
  const image = new Image();
  image.src = flagUrl(code);
  const flag = { image, ready: false, decoded: image.decode() };
  // A failed asset must not block a question from rendering.
  flag.decoded = flag.decoded.catch(() => {}).then(() => { flag.ready = true; });
  return flag;
}

export function QuizView(props: QuizViewProps) {
  return <QuizSession key={`${props.packId}:${props.modeId}`} {...props} />;
}

function QuizSession({
  packId,
  modeId,
  packCountries,
  allActiveCountries,
  progressMap,
  settings,
  paused: settingsOpen = false,
  onBack,
  onOpenSettings,
  onSwitchMode,
  onToggleMapFlag,
  onRecordAnswer,
  onCompleteSession,
}: QuizViewProps) {
  const isBlitz = modeId === 'blitz-countries' || modeId === 'blitz-flags';
  const isMapIdentify = modeId === 'map-identify';
  const isMapLocate = modeId === 'map-locate';
  const isFlagChoices = modeId === 'four-flags' || modeId === 'blitz-flags';
  const isSixChoices = modeId === 'six-choices';
  const isCapitals = modeId === 'capitals' || modeId === 'capitals-reverse';

  const packMeta = PACK_BY_ID.get(packId);
  const baseMapRegion: MapRegion = packMeta?.continent ?? 'World';

  // Freeze initial queue for this session (or custom missed-countries drill)
  const [originalPool] = useState(packCountries);
  const [isPractice, setIsPractice] = useState(false);
  const [sessionPool, setSessionPool] = useState<Country[]>(() =>
    buildPrioritizedQueue(packCountries, progressMap),
  );
  const [sessionId, setSessionId] = useState(0);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [currentChoices, setCurrentChoices] = useState(() =>
    choicesForQuestion(sessionPool, 0, modeId, allActiveCountries),
  );
  const [upcomingChoices, setUpcomingChoices] = useState(() =>
    choicesForQuestion(sessionPool, 1, modeId, allActiveCountries),
  );
  const [lives, setLives] = useState(MAX_LIVES);
  const [score, setScore] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [missedCodes, setMissedCodes] = useState<string[]>([]);
  const [inspectedMissed, setInspectedMissed] = useState<Country | null>(null);
  const [finished, setFinished] = useState(false);

  // Per-question state
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [eliminatedCodes, setEliminatedCodes] = useState<string[]>([]);
  const [hintUsed, setHintUsed] = useState(false);
  const [mapRegionHint, setMapRegionHint] = useState(false);
  const [wrongMapLabel, setWrongMapLabel] = useState<string | null>(null);

  const answerLockedRef = useRef(false);
  const sessionRecordedRef = useRef(false);
  const { round, feedback, timeLeft, onBreak, pause, resume } = useQuizTiming(
    isBlitz,
    !finished && sessionPool.length > 0,
    sessionId,
    settingsOpen,
    () => {
      answerLockedRef.current = true;
      setFinished(true);
    },
  );
  const paused = settingsOpen || onBreak;
  const flagCacheRef = useRef(new Map<string, ReturnType<typeof preloadFlag>>());
  const [flagsReadyFor, setFlagsReadyFor] = useState<string | null>(null);
  const questionKey = `${sessionId}:${questionIndex}:${modeId}`;
  const currentTarget = sessionPool[questionIndex % sessionPool.length];
  const accuracy = answeredCount > 0 ? Math.round((score / answeredCount) * 100) : 0;
  const starred = finished && !isPractice && evaluateStarEarned({ isBlitz, score, answeredCount, poolLength: sessionPool.length, accuracy, lives });

  const stopQuestion = useCallback(() => {
    answerLockedRef.current = true;
    feedback.cancel();
  }, [feedback]);

  useLayoutEffect(() => {
    answerLockedRef.current = false;
    return stopQuestion;
  }, [questionKey, stopQuestion]);

  useLayoutEffect(() => {
    if (!currentTarget || finished) return;
    const cache = flagCacheRef.current;
    const getFlag = (code: string) => {
      const cached = cache.get(code);
      if (cached) return cached;
      const flag = preloadFlag(code);
      cache.set(code, flag);
      return flag;
    };
    const choices = currentChoices.map((country) => getFlag(country.code));
    const targetFlag = getFlag(currentTarget.code);
    const required = isFlagChoices ? choices : [targetFlag];
    for (const country of upcomingChoices) getFlag(country.code);
    for (let offset = 1; offset <= 3; offset++) {
      const index = questionIndex + offset;
      const country = sessionPool[isBlitz ? index % sessionPool.length : index];
      if (country) getFlag(country.code);
    }
    if (required.every((flag) => flag.ready)) {
      setFlagsReadyFor(questionKey);
      return;
    }
    let active = true;
    void Promise.all(required.map((flag) => flag.decoded)).then(() => {
      if (active) setFlagsReadyFor(questionKey);
    });
    return () => { active = false; };
  }, [currentTarget, currentChoices, upcomingChoices, finished, isBlitz, isFlagChoices,
    questionIndex, questionKey, sessionPool]);

  // Persist session summary once finished
  useEffect(() => {
    if (!finished || sessionRecordedRef.current) return;
    sessionRecordedRef.current = true;
    if (!isPractice) onCompleteSession(packId, modeId, {
      score,
      total: answeredCount,
      bestStreak,
      accuracy,
      starred,
    });
    playSound('complete', settings.soundEnabled);
    haptic('success');
  }, [
    finished,
    isPractice,
    answeredCount,
    score,
    accuracy,
    starred,
    onCompleteSession,
    packId,
    modeId,
    bestStreak,
    settings.soundEnabled,
  ]);

  const restartWithPool = useCallback((pool: readonly Country[], practice = false) => {
    setIsPractice(practice);
    stopQuestion();
    const queue = buildPrioritizedQueue(pool, progressMap);
    setSessionPool(queue);
    setSessionId((id) => id + 1);
    setQuestionIndex(0);
    setCurrentChoices(choicesForQuestion(queue, 0, modeId, allActiveCountries));
    setUpcomingChoices(choicesForQuestion(queue, 1, modeId, allActiveCountries));
    setLives(MAX_LIVES);
    setScore(0);
    setAnsweredCount(0);
    setStreak(0);
    setBestStreak(0);
    setMissedCodes([]);
    setInspectedMissed(null);
    setFinished(false);
    setSelectedCode(null);
    setEliminatedCodes([]);
    setHintUsed(false);
    setMapRegionHint(false);
    setWrongMapLabel(null);
    sessionRecordedRef.current = false;
  }, [allActiveCountries, modeId, progressMap, stopQuestion]);

  const leaveQuiz = () => {
    stopQuestion();
    onBack();
  };

  const handleAnswer = useCallback(
    (pickedCode: string) => {
      if (!currentTarget || answerLockedRef.current || finished || paused || document.hidden) return;
      if (isBlitz && round.expired) return;
      answerLockedRef.current = true;
      const isCorrect = pickedCode === currentTarget.code;
      setSelectedCode(pickedCode);
      setAnsweredCount((n) => n + 1);
      onRecordAnswer(currentTarget.code, isCorrect, modeId);

      if (isCorrect) {
        playSound('correct', settings.soundEnabled);
        haptic('success');
        setScore((s) => s + 1);
        setStreak(streak + 1);
        setBestStreak((best) => Math.max(best, streak + 1));
        setWrongMapLabel(null);
      } else {
        playSound('wrong', settings.soundEnabled);
        haptic('error');
        setStreak(0);
        setMissedCodes((prev) =>
          prev.includes(currentTarget.code) ? prev : [...prev, currentTarget.code],
        );
        if (isMapLocate) {
          const tapped = COUNTRY_BY_CODE.get(pickedCode);
          setWrongMapLabel(tapped ? tapped.name : 'Wrong country');
        }
        if (!isBlitz) {
          setLives((l) => Math.max(0, l - 1));
        }
      }

      const nextLives = !isCorrect && !isBlitz ? lives - 1 : lives;
      const reachedEnd = !isBlitz && questionIndex + 1 >= sessionPool.length;
      const willFinish = nextLives <= 0 || reachedEnd;

      const advance = () => {
        stopQuestion();
        if (willFinish) {
          setFinished(true);
          return;
        }
        setSelectedCode(null);
        setEliminatedCodes([]);
        setHintUsed(false);
        setMapRegionHint(false);
        setWrongMapLabel(null);
        setCurrentChoices(upcomingChoices);
        setUpcomingChoices(choicesForQuestion(sessionPool, questionIndex + 2, modeId, allActiveCountries));
        setQuestionIndex(questionIndex + 1);
      };
      feedback.start(feedbackDelay(settings.quizPace, isCorrect, isCorrect ? 450 : 1050), advance);
    },
    [
      currentTarget,
      finished,
      onRecordAnswer,
      settings.soundEnabled,
      settings.quizPace,
      isMapLocate,
      isBlitz,
      paused,
      lives,
      streak,
      questionIndex,
      sessionPool,
      upcomingChoices,
      modeId,
      allActiveCountries,
      stopQuestion,
      feedback,
      round,
    ],
  );

  // Desktop keyboard shortcuts (1..6) and Enter/Space to skip answer feedback
  useLayoutEffect(() => {
    if (finished || paused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const onControl =
        target &&
        Boolean(target.closest('button, a[href], input, select, textarea, [contenteditable]'));
      if (!onControl && (e.key === 'Enter' || e.key === ' ') && selectedCode !== null) {
        e.preventDefault();
        feedback.finish();
        return;
      }
      if (isMapLocate || selectedCode !== null) return;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const n = Number(e.key);
      if (n >= 1 && n <= currentChoices.length) {
        const picked = currentChoices[n - 1];
        if (picked && !eliminatedCodes.includes(picked.code)) {
          handleAnswer(picked.code);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finished, isMapLocate, selectedCode, paused, currentChoices, eliminatedCodes, handleAnswer, feedback]);

  const handleHint = () => {
    if (!currentTarget || hintUsed || answerLockedRef.current || isBlitz) return;
    playSound('tap', settings.soundEnabled);
    if (isMapLocate) {
      setMapRegionHint(true);
      setHintUsed(true);
      return;
    }
    const wrongChoices = currentChoices.filter((c) => c.code !== currentTarget.code);
    const eliminateCount = Math.floor(currentChoices.length / 2);
    setEliminatedCodes(wrongChoices.slice(0, eliminateCount).map((c) => c.code));
    setHintUsed(true);
  };

  if (!currentTarget) {
    return (
      <div className="app-viewport flex flex-col items-center justify-center bg-[var(--bg)] px-6 text-center">
        <p className="text-sm font-medium">No countries in this pack.</p>
        <button
          type="button"
          onClick={leaveQuiz}
          className="btn-press mt-4 rounded-xl bg-[var(--surface)] px-4 py-2 text-sm font-medium"
          style={{ border: '1px solid var(--border)' }}
        >
          Go Back
        </button>
      </div>
    );
  }

  // Round Summary Screen
  if (finished) {
    const missedCountries = missedCodes
      .map((code) => COUNTRY_BY_CODE.get(code))
      .filter((c): c is Country => Boolean(c));

    return (
      <div className="min-h-dvh w-full bg-[var(--bg)] text-[var(--text)]">
        <div className="mx-auto flex h-dvh w-full max-w-md flex-col gap-3 px-4 safe-bottom tabular-nums">
          <header className="sticky-header -mx-4 flex items-center justify-between px-4 pb-2">
            <button
              type="button"
              onClick={leaveQuiz}
              aria-label="Back to Pack"
              className="btn-press flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface)]"
              style={{ border: '1px solid var(--border)' }}
            >
              <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </button>
            <span className="text-xs font-medium text-[var(--text-muted)]">Session Summary</span>
            <div className="w-9" />
          </header>

          <div className="surface-static flex shrink-0 flex-col items-center rounded-2xl px-5 py-4 text-center">
            <div className="relative flex h-16 w-16 items-center justify-center">
              <svg viewBox="0 0 64 64" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
                <circle
                  cx="32"
                  cy="32"
                  r="28"
                  fill="none"
                  stroke="var(--surface-active)"
                  strokeWidth="4"
                />
                <circle
                  cx="32"
                  cy="32"
                  r="28"
                  fill="none"
                  stroke={starred ? 'var(--star)' : accuracy >= 80 ? 'var(--success)' : 'var(--accent)'}
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={175.93}
                  strokeDashoffset={175.93 * (1 - accuracy / 100)}
                  className="transition-[stroke-dashoffset] duration-700 ease-out"
                />
              </svg>
              <div
                className={`animate-star-pop flex h-11 w-11 items-center justify-center rounded-full ${
                  starred
                    ? 'bg-[var(--star-soft)] text-[color-mix(in_srgb,var(--star)_50%,var(--text))]'
                    : 'bg-[var(--accent-soft)] text-[var(--accent-strong)]'
                }`}
              >
                {starred ? (
                  <Star className="h-5 w-5 fill-current" strokeWidth={1.85} />
                ) : (
                  <Sparkles className="h-5 w-5" strokeWidth={1.85} />
                )}
              </div>
            </div>
            <h2 className="mt-3 text-xl font-semibold tracking-tight">
              {isPractice ? 'Practice complete' : starred ? 'Mode Starred!' : lives === 0 ? 'Out of Lives' : 'Round Complete'}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {isBlitz
                ? `${score} correct in 60 seconds`
                : `${score} of ${answeredCount} correct`}
            </p>
            {!starred && !isPractice && (
              <p className="mt-2 text-xs text-[var(--text-muted)]">
                {getStarRequirementHint({ isBlitz, poolLength: sessionPool.length })}
              </p>
            )}

            <div className="mt-5 grid w-full grid-cols-3 gap-2">
              <div className="rounded-xl bg-[var(--surface-subtle)] py-3">
                <div className="tabular-nums text-lg font-semibold">{score}</div>
                <div className="text-[11px] text-[var(--text-muted)]">Score</div>
              </div>
              <div className="rounded-xl bg-[var(--surface-subtle)] py-3">
                <div className="tabular-nums text-lg font-semibold">{accuracy}%</div>
                <div className="text-[11px] text-[var(--text-muted)]">Accuracy</div>
              </div>
              <div className="rounded-xl bg-[var(--surface-subtle)] py-3">
                <div className="tabular-nums text-lg font-semibold">{bestStreak}</div>
                <div className="text-[11px] text-[var(--text-muted)]">Best Streak</div>
              </div>
            </div>
          </div>

          {missedCountries.length > 0 && (
            <section className="flex min-h-0 flex-col gap-2">
              <div className="flex items-center justify-between px-0.5">
                <h3 className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                  Missed ({missedCountries.length})
                </h3>
                <span className="text-[11px] text-[var(--text-muted)]">Added to Weak Spots</span>
              </div>
              <div className="surface-static flex max-h-52 flex-col divide-y divide-[var(--border)] overflow-y-auto rounded-2xl">
                {missedCountries.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => setInspectedMissed(c)}
                    className="flex min-h-12 w-full shrink-0 items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-active)] active:bg-[var(--surface-active)]"
                  >
                    <Flag code={c.code} name={c.name} className="w-10 shrink-0 rounded-[4px]" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{c.name}</div>
                      <div className="truncate text-xs text-[var(--text-muted)]">{c.capital}</div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-dim)]" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </section>
          )}

          {inspectedMissed && (
            <DetailSheet title={inspectedMissed.name} onClose={() => setInspectedMissed(null)}>
              <div className="flex flex-col gap-4 pb-2">
                <div className="flex items-center gap-3.5">
                  <Flag code={inspectedMissed.code} name={inspectedMissed.name} priority className="w-16 shrink-0 rounded-lg" />
                  <div>
                    <h3 className="text-lg font-semibold leading-tight">{inspectedMissed.name}</h3>
                    <p className="mt-0.5 text-sm text-[var(--text-muted)]">{inspectedMissed.capital}</p>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      {inspectedMissed.continent} · Level {inspectedMissed.difficulty}
                    </p>
                  </div>
                </div>
                <MapView
                  region={inspectedMissed.continent}
                  mode="preview"
                  activeCountries={allActiveCountries}
                  highlightCode={inspectedMissed.code}
                  resetKey={inspectedMissed.code}
                  interactive
                  className="h-52 w-full shrink-0"
                />
              </div>
              <ReferencePager items={missedCountries} selected={inspectedMissed} onSelect={setInspectedMissed} />
            </DetailSheet>
          )}

          <div className="flex flex-col gap-2.5">
            {missedCountries.length > 0 && (
              <button
                type="button"
                onClick={() => restartWithPool(missedCountries, true)}
                className="btn-press flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] py-3.5 text-sm font-semibold text-white"
              >
                <Sparkles className="h-4 w-4" strokeWidth={2} />
                Practice Missed ({missedCountries.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => restartWithPool(originalPool)}
              className="btn-press flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--surface)] py-3.5 text-sm font-semibold text-[var(--text)]"
              style={{ border: '1px solid var(--border-strong)' }}
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.9} />
              Play Again
            </button>
            <button
              type="button"
              onClick={leaveQuiz}
              className="btn-press w-full rounded-2xl py-3 text-sm font-medium text-[var(--text-muted)]"
            >
              Back to Pack
            </button>
            <ShareResultButton
              title={`${PACK_MODES.find((m) => m.id === modeId)?.title ?? modeId} · ${PACK_BY_ID.get(packId)?.title ?? 'Atlas'}`}
              score={score}
              total={answeredCount}
              accuracy={accuracy}
              starred={starred}
            />
          </div>
        </div>
      </div>
    );
  }

  // Determine active map region
  const activeMapRegion: MapRegion = isMapIdentify
    ? currentTarget.continent
    : mapRegionHint && baseMapRegion === 'World'
      ? currentTarget.continent
      : baseMapRegion;

  const canUseHint =
    !isBlitz &&
    !hintUsed &&
    selectedCode === null &&
    (!isMapLocate || baseMapRegion === 'World');

  const mapHighlightCode = isMapIdentify
    ? currentTarget.code
    : selectedCode !== null
      ? currentTarget.code
      : null;

  const mapWrongCode =
    selectedCode !== null && selectedCode !== currentTarget.code ? selectedCode : null;
  const lostHeart = mapWrongCode !== null && !isBlitz;
  const flagVisibility = flagsReadyFor === questionKey ? '' : 'invisible';

  return (
    <div className="app-viewport flex w-full flex-col bg-[var(--bg)] text-[var(--text)]">
      <div
        className={`mx-auto flex h-full w-full flex-col px-4 safe-bottom ${
          isMapLocate || isMapIdentify ? 'max-w-4xl' : 'max-w-xl'
        }`}
      >
        {/* Top Quiz Header */}
        <header className="sticky-header -mx-4 grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 pb-2 tabular-nums" data-quiz-score={score}>
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={leaveQuiz}
              aria-label="Exit Quiz"
              className="btn-press flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--text)]"
              style={{ border: '1px solid var(--border)' }}
            >
              <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </button>

            {!isBlitz && (!isMapLocate || baseMapRegion === 'World') && (
              <button
                type="button"
                onClick={handleHint}
                disabled={!canUseHint}
                aria-label={isMapLocate ? 'Focus continent hint' : '50/50 hint'}
                className="btn-press flex h-9 items-center gap-1 rounded-xl bg-[var(--surface)] px-2.5 text-xs font-semibold text-[var(--text)] disabled:opacity-35"
                style={{ border: '1px solid var(--border)' }}
              >
                {isMapLocate ? (
                  <>
                    <Compass className="h-3.5 w-3.5 text-[var(--accent-strong)]" strokeWidth={1.9} />
                    <span>Region</span>
                  </>
                ) : (
                  <span className="tabular-nums">50/50</span>
                )}
              </button>
            )}
          </div>

          {/* Center Progress / Streak (vertically & horizontally dead-center) */}
          <RoundPause paused={onBreak && !settingsOpen} onPause={pause} onResume={resume} onLeave={leaveQuiz}
            details={isBlitz ? `${timeLeft} seconds left · ${score} correct` : `Question ${questionIndex + 1} of ${sessionPool.length} · ${score} correct`}>
            <span className="whitespace-nowrap text-xs font-medium text-[var(--text-muted)]">
              {isBlitz
                ? `${score} pts`
                : `${Math.min(questionIndex + 1, sessionPool.length)} / ${sessionPool.length}`}
            </span>
            {streak > 0 && (
              <span
                key={streak}
                className="animate-streak-pop inline-flex items-center justify-center gap-0.5 rounded-full bg-[var(--star-soft)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[color-mix(in_srgb,var(--star)_50%,var(--text))]"
              >
                <Flame className="h-3 w-3 fill-current" strokeWidth={2} />
                {streak}
              </span>
            )}
          </RoundPause>

          {/* Right: Lives or Blitz Timer + Settings */}
          <div className="flex min-w-0 items-center justify-self-end gap-2">
            {isBlitz ? (
              <div
                className={`flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold tabular-nums ${
                  timeLeft <= 10
                    ? 'bg-[var(--error-soft)] text-[var(--error-text)]'
                    : 'bg-[var(--surface)] text-[var(--text)]'
                }`}
                style={{ border: '1px solid var(--border)' }}
              >
                <Timer className="h-3.5 w-3.5" strokeWidth={2} />
                <span className="min-w-[3ch]" data-quiz-time={timeLeft}>{timeLeft}s</span>
              </div>
            ) : (
              <div className="flex items-center gap-1" role="img" aria-label={`${lives} lives left`}>
                {Array.from({ length: MAX_LIVES }).map((_, idx) => (
                  <span key={idx} className="relative h-4 w-4 shrink-0" aria-hidden="true">
                    <Heart
                      className={`h-full w-full ${idx < lives ? 'fill-current text-[var(--error)]' : 'fill-none text-[var(--text-dim)]'}`}
                      strokeWidth={1.8}
                    />
                    {lostHeart && idx === lives && (
                      <Heart
                        className="animate-heart-loss absolute inset-0 h-full w-full fill-current text-[var(--error)] opacity-0"
                        style={{ animationFillMode: 'backwards' }}
                        strokeWidth={1.8}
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
              className="btn-press flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--text-muted)]"
              style={{ border: '1px solid var(--border)' }}
            >
              <Settings className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </header>

        {/* Progress / Countdown Thin Bar (GPU-composited scaleX) */}
        <div className="mb-3 h-1 w-full shrink-0 overflow-hidden rounded-full bg-[var(--surface-active)]">
          <div
            className={`h-full w-full origin-left rounded-full transition-transform duration-300 ease-out ${
              isBlitz && timeLeft <= 10 ? 'bg-[var(--error)]' : 'bg-[var(--accent)]'
            }`}
            style={{
              transform: `scaleX(${
                isBlitz
                  ? timeLeft / BLITZ_SECONDS
                  : (questionIndex + (selectedCode ? 1 : 0)) / Math.max(1, sessionPool.length)
              })`,
            }}
          />
        </div>

        {/* CENTER STAGE (flex-1 min-h-0 guarantees zero-scroll fit on every iPhone size) */}
        <main className={`relative flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-hidden rounded-2xl flag-stage-vignette ${mapWrongCode ? 'animate-stage-error' : ''}`}>
          {lostHeart && (
            <div role="status" className="animate-pill-in pointer-events-none absolute bottom-2.5 left-2.5 z-10 flex items-center gap-1 whitespace-nowrap rounded-full border border-[var(--error)] bg-[var(--surface)]/95 px-2.5 py-1 text-xs font-semibold text-[var(--error-text)] tabular-nums backdrop-blur-md">
              <Heart className="h-3 w-3 fill-current text-[var(--error)]" aria-hidden="true" />
              Incorrect -1
            </div>
          )}
          {selectedCode !== null && (
            <button type="button" aria-label="Continue to next question" className="absolute inset-0 z-20"
              onClick={() => feedback.finish()}>
              <span className="absolute bottom-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--surface)] px-3 py-1 text-xs font-medium">
                Next <ChevronRight className="size-3.5" />
              </span>
            </button>
          )}
          {/* Mode: Locate on Map (Interactive Full-Stage Map) */}
          {isMapLocate && (
            <div className="flex h-full w-full flex-col gap-2.5">
              <div className="surface-static flex shrink-0 items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-3">
                  {settings.showFlagInMapLocate && (
                    <Flag
                      code={currentTarget.code}
                      name={currentTarget.name}
                      priority
                      className={`w-11 shrink-0 rounded-[5px] ${flagVisibility}`}
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-[var(--text-muted)]">
                      Tap on map{mapRegionHint ? ` · ${currentTarget.continent}` : ''}
                    </div>
                    <div className="truncate text-base font-semibold leading-tight">
                      {currentTarget.name}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleMapFlag}
                  aria-label="Toggle flag preview"
                  className="btn-press flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-active)] text-[var(--text-muted)]"
                >
                  {settings.showFlagInMapLocate ? (
                    <Eye className="h-4 w-4" strokeWidth={1.8} />
                  ) : (
                    <EyeOff className="h-4 w-4" strokeWidth={1.8} />
                  )}
                </button>
              </div>

              <div className="relative min-h-0 flex-1">
                <MapView
                  region={activeMapRegion}
                  resetKey={`${sessionId}:${questionIndex}`}
                  mode="locate"
                  activeCountries={originalPool}
                  highlightCode={mapHighlightCode}
                  highlightTone="success"
                  wrongCode={mapWrongCode}
                  targetIsMicrostate={currentTarget.isMicrostate}
                  interactive
                  onSelectCountry={handleAnswer}
                  className="h-full w-full"
                />
                {wrongMapLabel && (
                  <div className="animate-pill-in pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-[var(--error)] bg-[var(--surface)]/95 px-3 py-1 text-xs font-semibold text-[var(--error-text)] shadow-lg backdrop-blur-md">
                    That was {wrongMapLabel}
                  </div>
                )}
                {selectedCode === currentTarget.code && (
                  <div className="animate-pill-in pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-[var(--success)] bg-[var(--surface)]/95 px-3 py-1 text-xs font-semibold text-[var(--success-text)] shadow-lg backdrop-blur-md">
                    Correct · {currentTarget.name}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Mode: Map Identify */}
          {isMapIdentify && (
            <div className="flex h-full w-full flex-col gap-2">
              <div className="flex shrink-0 items-center justify-between px-0.5 text-xs text-[var(--text-muted)]">
                <span>Region: {currentTarget.continent}</span>
                {currentTarget.isMicrostate && (
                  <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-strong)]">
                    Microstate Pin
                  </span>
                )}
              </div>
              <MapView
                region={currentTarget.continent}
                resetKey={`${sessionId}:${questionIndex}`}
                mode="identify"
                activeCountries={originalPool}
                highlightCode={currentTarget.code}
                highlightTone={selectedCode === null ? 'accent' : 'success'}
                interactive
                className="min-h-0 flex-1 w-full"
              />
            </div>
          )}

          {/* Mode: Capitals (Country -> Capital OR Capital -> Country) */}
          {isCapitals && (
            <div key={questionKey} className="question-enter flex w-full flex-col items-center justify-center gap-3.5 px-2">
              <button
                type="button"
                onClick={() => {
                  stopQuestion();
                  onSwitchMode(modeId === 'capitals' ? 'capitals-reverse' : 'capitals');
                }}
                className="btn-press inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--surface)] px-3.5 py-1 text-xs font-medium text-[var(--text-muted)]"
                style={{ border: '1px solid var(--border)' }}
              >
                <ArrowLeftRight className="h-3 w-3" strokeWidth={2} />
                {modeId === 'capitals' ? 'Country → Capital' : 'Capital → Country'}
              </button>

              {modeId === 'capitals' ? (
                <>
                  <Flag
                    code={currentTarget.code}
                    name={currentTarget.name}
                    priority
                    className={`w-40 max-w-[52vw] rounded-xl shadow-md ${flagVisibility}`}
                  />
                  <div className="text-center">
                    <div className="text-xs text-[var(--text-muted)]">What is the capital of</div>
                    <h2 className="mt-0.5 text-2xl font-semibold tracking-tight text-balance">
                      {currentTarget.name}
                    </h2>
                  </div>
                </>
              ) : (
                <div className="surface-static flex w-full max-w-sm flex-col items-center rounded-2xl px-6 py-8 text-center">
                  <div className="text-xs font-medium text-[var(--text-muted)]">
                    Which country has the capital
                  </div>
                  <h2 className="mt-2 text-2xl font-semibold tracking-tight text-balance">
                    {currentTarget.capital}
                  </h2>
                </div>
              )}
            </div>
          )}

          {/* Mode: 4 Flags or 1 Min Flags (Prompt = Country Name) */}
          {isFlagChoices && (
            <div key={questionKey} className="question-enter flex w-full flex-col items-center justify-center px-2 text-center">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                Select the flag of
              </span>
              <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
                {currentTarget.name}
              </h2>
            </div>
          )}

          {/* Mode: 4 Countries, Six Choices, 1 Min Countries (Prompt = Large Crisp Flag) */}
          {!isMapLocate && !isMapIdentify && !isCapitals && !isFlagChoices && (
            <div key={questionKey} className="question-enter flex w-full items-center justify-center px-2">
              <Flag
                code={currentTarget.code}
                name="Mystery country"
                priority
                className={`w-64 max-w-[74vw] max-h-[34dvh] rounded-xl shadow-lg ${flagVisibility}`}
              />
            </div>
          )}
        </main>

        {/* BOTTOM ANSWER DOCK (Thumb Zone) */}
        {!isMapLocate && (
          <footer className={`mt-3 shrink-0 pt-1 ${isFlagChoices ? flagVisibility : ''}`}>
            <div className={`grid grid-cols-2 ${isSixChoices ? 'gap-2' : 'gap-2.5'}`}>
              {currentChoices.map((c) => {
                const isEliminated = eliminatedCodes.includes(c.code);
                const showCorrect = selectedCode !== null && c.code === currentTarget.code;
                const showWrong = selectedCode === c.code && !showCorrect;
                const isDimmed = isEliminated || (selectedCode !== null && !showCorrect && !showWrong);
                const choiceState = showCorrect ? 'correct' : showWrong ? 'wrong' : isDimmed ? 'dimmed' : 'idle';
                const label = modeId === 'capitals' ? c.capital : c.name;

                return (
                  <button
                    key={c.code}
                    type="button"
                    data-choice-code={c.code}
                    data-choice-state={choiceState}
                    disabled={isEliminated || selectedCode !== null}
                    onClick={() => handleAnswer(c.code)}
                    aria-label={isFlagChoices ? c.name : undefined}
                    className={`btn-press answer-card-sheen relative flex items-center justify-center rounded-2xl text-center font-medium leading-tight text-balance active:scale-[0.98] disabled:cursor-default
                      ${isSixChoices ? 'min-h-[54px] text-[13px]' : 'min-h-[64px] text-[14px]'}
                      ${isFlagChoices ? 'p-2.5' : 'px-7 py-2'}
                      ${isDimmed ? 'opacity-35' : ''}
                      ${showWrong ? 'animate-wrong-shake' : ''}`}
                    style={{
                      backgroundColor: showCorrect ? 'var(--success-soft)' : showWrong ? 'var(--error-soft)' : 'var(--surface)',
                      border: `1.5px solid ${showCorrect ? 'var(--success)' : showWrong ? 'var(--error)' : 'var(--border)'}`,
                      color: showCorrect ? 'var(--success-text)' : showWrong ? 'var(--error-text)' : 'var(--text)',
                    }}
                  >
                    {isFlagChoices ? <Flag code={c.code} name={c.name} priority className="w-full max-w-[144px]" /> : label}
                    {(showCorrect || showWrong) && (
                      <span aria-hidden="true" className={`animate-badge-pop absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-[var(--surface)] ${showCorrect ? 'bg-[var(--success-text)]' : 'bg-[var(--error-text)]'}`}>
                        {showCorrect ? <Check className="h-3.5 w-3.5" strokeWidth={2.8} /> : <X className="h-3.5 w-3.5" strokeWidth={2.8} />}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </footer>
        )}
      </div>
    </div>
  );
}
