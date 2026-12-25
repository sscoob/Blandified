import { lazy, startTransition, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BlandifiedHome } from './components/BlandifiedHome';
import { prefetchOnIdle } from './lib/prefetch';
import { restoreRating } from './lib/flashcardUndo';
import { completeDaily } from './lib/dailyProgress';
import { applyItemResult, emptyGameProgress, gameModeKey, getPackItems, mergeModeBest } from './games/engine';
import type { SessionStats } from './games/GameQuizView';
import { GAME_BY_ID } from './games/registry';
import type { GameId, GameProgress } from './games/types';
import { getActiveCountries } from './data/countries';
import { clearResume, readResume, saveResume, type ResumePoint } from './lib/resume';
import { primeSound, setHapticsEnabled } from './lib/sound';
import {
  getPackCountries,
  getPackStats,
  isCountryMastered,
  modeKey,
  PACK_BY_ID,
  PACK_MODES,
} from './lib/packs';
import { applyCountryResult, type AnswerTrack } from './lib/quiz';
import {
  createEmptyData,
  loadPersistedData,
  requestPersistentStorage,
  savePersistedData,
} from './lib/storage';
import type {
  AppSettings,
  GameModeId,
  PackId,
  PersistedData,
  ScoredModeId,
} from './types';

const routes = {
  AtlasView: () => import('./components/AtlasView').then(m => ({ default: m.AtlasView })),
  DailyChallengeView: () => import('./components/DailyChallengeView').then(m => ({ default: m.DailyChallengeView })),
  GameFlashcardsView: () => import('./games/GameFlashcardsView').then(m => ({ default: m.GameFlashcardsView })),
  GameHubView: () => import('./games/GameHubView').then(m => ({ default: m.GameHubView })),
  GameQuizView: () => import('./games/GameQuizView').then(m => ({ default: m.GameQuizView })),
  GameReferenceView: () => import('./games/GameReferenceView').then(m => ({ default: m.GameReferenceView })),
  FlashcardsView: () => import('./components/FlashcardsView').then(m => ({ default: m.FlashcardsView })),
  HomeView: () => import('./components/HomeView').then(m => ({ default: m.HomeView })),
  PackMenuView: () => import('./components/PackMenuView').then(m => ({ default: m.PackMenuView })),
  QuizView: () => import('./components/QuizView').then(m => ({ default: m.QuizView })),
  SettingsModal: () => import('./components/SettingsModal').then(m => ({ default: m.SettingsModal })),
};
const AtlasView = lazy(routes.AtlasView);
const DailyChallengeView = lazy(routes.DailyChallengeView);
const GameFlashcardsView = lazy(routes.GameFlashcardsView);
const GameHubView = lazy(routes.GameHubView);
const GameQuizView = lazy(routes.GameQuizView);
const GameReferenceView = lazy(routes.GameReferenceView);
const FlashcardsView = lazy(routes.FlashcardsView);
const HomeView = lazy(routes.HomeView);
const PackMenuView = lazy(routes.PackMenuView);
const QuizView = lazy(routes.QuizView);
const SettingsModal = lazy(routes.SettingsModal);

type Route =
  | { view: 'home' }
  | { view: 'daily' }
  | { view: 'atlas' }
  | { view: 'game'; gameId: GameId; packId: string | null }
  | { view: 'game-play'; gameId: GameId; packId: string; modeId: string }
  | { view: 'pack'; packId: PackId }
  | { view: 'track'; track: 'capitals' | 'geography' }
  | { view: 'play'; packId: PackId; modeId: GameModeId };

const VALID_MODES = new Set<string>([
  ...PACK_MODES.map((m) => m.id),
  'capitals-reverse',
]);

function parseHash(hash: string): Route {
  const clean = hash.replace(/^#\/?/, '').trim().replace(/\/+$/, '');
  if (!clean) return { view: 'home' };
  if (clean === 'daily') return { view: 'daily' };
  const parts = clean.split('/');
  if (parts[0] === 'atlas' && parts.length === 1) return { view: 'atlas' };
  if (parts[0] === 'g' && parts[1]) {
    const game = GAME_BY_ID.get(parts[1]);
    if (!game) return { view: 'home' };
    const validPack = (p: string | undefined) =>
      p !== undefined && (p === 'weak-spots' || game.packs.some((x) => x.id === p));
    if (parts.length === 4 && parts[2] && parts[3] && validPack(parts[2]) && game.modes.some((m) => m.id === parts[3])) {
      return { view: 'game-play', gameId: game.id, packId: parts[2], modeId: parts[3] };
    }
    return { view: 'game', gameId: game.id, packId: validPack(parts[2]) ? (parts[2] as string) : null };
  }
  if (parts[0] === 'pack' && parts.length === 2 && parts[1] && PACK_BY_ID.has(parts[1] as PackId)) {
    return { view: 'pack', packId: parts[1] as PackId };
  }
  if (parts[0] === 'track' && parts.length === 2 && (parts[1] === 'capitals' || parts[1] === 'geography')) {
    return { view: 'track', track: parts[1] };
  }
  if (
    parts[0] === 'play' &&
    parts.length === 3 &&
    parts[1] &&
    parts[2] &&
    PACK_BY_ID.has(parts[1] as PackId) &&
    VALID_MODES.has(parts[2])
  ) {
    return {
      view: 'play',
      packId: parts[1] as PackId,
      modeId: parts[2] as GameModeId,
    };
  }
  return { view: 'home' };
}

function navigateHash(path: string): void {
  const target = `#/${path.replace(/^\/+/, '')}`;
  if (window.location.hash !== target) {
    window.location.hash = target;
  }
}

const EMPTY_GAME: GameProgress = { items: {}, modes: {} };

export function App() {
  const [data, setData] = useState<PersistedData>(() => createEmptyData());
  const [hydrated, setHydrated] = useState(false);
  const [storagePersisted, setStoragePersisted] = useState(false);
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [resume, setResume] = useState<ResumePoint | null>(() => readResume());
  const latestDataRef = useRef<PersistedData>(data);
  latestDataRef.current = data;
  const submittedDataRef = useRef<PersistedData | null>(null);
  const lastHubHashRef = useRef<string | null>(null);
  const [progressRevision, setProgressRevision] = useState(0);

  // Hydrate persisted progress from IndexedDB and request iOS/WebKit persistent storage
  useEffect(() => {
    let active = true;
    void loadPersistedData()
      .catch(() => createEmptyData())
      .then((loaded) => {
        if (!active) return;
        submittedDataRef.current = loaded;
        setData(loaded);
        setHydrated(true);
      });
    void requestPersistentStorage().then((granted) => {
      if (active) setStoragePersisted(granted);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    switch (route.view) {
      case 'home':
        return prefetchOnIdle([routes.DailyChallengeView, routes.GameHubView, routes.SettingsModal, routes.HomeView]);
      case 'atlas':
        return prefetchOnIdle([routes.PackMenuView, routes.AtlasView]);
      case 'track':
      case 'pack':
        return prefetchOnIdle([routes.QuizView, routes.FlashcardsView, routes.AtlasView]);
      case 'game':
        return prefetchOnIdle([routes.GameQuizView, routes.GameFlashcardsView, routes.GameReferenceView]);
    }
  }, [hydrated, route.view]);

  const saveIfChanged = useCallback((next: PersistedData) => {
    if (submittedDataRef.current === next) return;
    submittedDataRef.current = next;
    void savePersistedData(next);
  }, []);

  useEffect(() => {
    if (hydrated) saveIfChanged(data);
  }, [data, hydrated, saveIfChanged]);

  // Flush persistence on app backgrounding / pagehide (critical for iOS standalone PWA)
  useEffect(() => {
    if (!hydrated) return;
    const flush = () => {
      saveIfChanged(latestDataRef.current);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [hydrated, saveIfChanged]);

  // Sync theme class and mobile status bar theme-color meta tag
  useEffect(() => {
    const isLight = data.settings.theme === 'light';
    const root = document.documentElement;
    root.classList.toggle('light', isLight);
    root.classList.toggle('dark', !isLight);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isLight ? '#F8F8FA' : '#09090B');
    }
  }, [data.settings.theme]);

  useEffect(() => {
    document.documentElement.dataset.headerPosition = data.settings.headerPosition;
  }, [data.settings.headerPosition]);

  // Mirror the Haptics preference once, then let answers call haptic() without prop-drilling.
  useEffect(() => {
    setHapticsEnabled(data.settings.hapticsEnabled);
  }, [data.settings.hapticsEnabled]);

  // Unlock Web Audio on the first gesture even while sound is still muted.
  useEffect(() => {
    primeSound();
  }, []);

  // Listen to hash changes (supports browser & iOS swipe-back seamlessly)
  useEffect(() => {
    const onHash = () => {
      setSettingsOpen(false);
      startTransition(() => setRoute(parseHash(window.location.hash)));
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Esc closes Settings sheet & locks background scroll while open
  useEffect(() => {
    if (!settingsOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [settingsOpen]);

  // Remember the last hub (pack or Capitals/Geography track) so Back from a quiz returns there
  useEffect(() => {
    if (route.view === 'track') {
      lastHubHashRef.current = `track/${route.track}`;
    } else if (route.view === 'pack') {
      lastHubHashRef.current = `pack/${route.packId}`;
    } else if (route.view !== 'play') {
      lastHubHashRef.current = null;
    }
  }, [route]);

  const activeCountries = useMemo(
    () => getActiveCountries(data.settings.includeTerritories),
    [data.settings.includeTerritories],
  );

  // Memoize packCountries cleanly so non-weak-spot packs keep a stable array reference across renders
  const currentPackId: PackId | null =
    route.view === 'pack' || route.view === 'play' ? route.packId : null;

  const packCountries = useMemo(() => {
    if (!currentPackId) return activeCountries;
    return getPackCountries(currentPackId, activeCountries, data.countries);
  }, [
    currentPackId,
    activeCountries,
    // Only recompute on country progress changes when viewing weak-spots
    currentPackId === 'weak-spots' ? data.countries : null,
  ]);

  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  const handleRecordAnswer = useCallback((code: string, correct: boolean, modeId?: ScoredModeId) => {
    const track: AnswerTrack =
      modeId === 'capitals' || modeId === 'capitals-reverse'
        ? 'capitals'
        : modeId === 'map-identify' || modeId === 'map-locate'
          ? 'map'
          : 'flags';
    setData((prev) => ({
      ...prev,
      countries: {
        ...prev.countries,
        [code]: applyCountryResult(prev.countries[code], correct, Date.now(), track),
      },
    }));
  }, []);

  const handleCompleteSession = useCallback(
    (
      packId: PackId,
      modeId: ScoredModeId,
      stats: {
        score: number;
        total: number;
        bestStreak: number;
        accuracy: number;
        starred: boolean;
      },
    ) => {
      const key = modeKey(packId, modeId);
      setData((prev) => ({
        ...prev,
        modes: { ...prev.modes, [key]: mergeModeBest(prev.modes[key], stats) },
      }));
    },
    [],
  );

  const handleResetPack = useCallback(
    (packId: PackId, countryCodes: readonly string[]) => {
      const codeSet = new Set(countryCodes);
      setData((prev) => {
        const nextCountries = { ...prev.countries };
        for (const code of codeSet) {
          delete nextCountries[code];
        }
        const nextModes = { ...prev.modes };
        for (const key of Object.keys(nextModes)) {
          if (key.startsWith(`${packId}:`)) {
            delete nextModes[key];
          }
        }
        return { ...prev, countries: nextCountries, modes: nextModes };
      });
    },
    [],
  );

  const handleResetAll = useCallback(() => {
    clearResume();
    setResume(null);
    setProgressRevision((revision) => revision + 1);
    setData((prev) => ({
      ...createEmptyData(),
      settings: prev.settings,
    }));
  }, []);

  const replaceData = useCallback((next: PersistedData) => {
    setData(next);
    setProgressRevision((revision) => revision + 1);
  }, []);

  const openPack = useCallback((packId: PackId) => navigateHash(`pack/${packId}`), []);
  const startMode = useCallback(
    (packId: PackId, modeId: GameModeId) => navigateHash(`play/${packId}/${modeId}`),
    [],
  );
  const goHome = useCallback(() => navigateHash('atlas'), []);
  const goBlandified = useCallback(() => navigateHash(''), []);
  const lastGamePackRef = useRef<Partial<Record<GameId, string>>>({});

  const updateGame = useCallback((gameId: GameId, fn: (g: GameProgress) => GameProgress) => {
    setData((prev) => ({
      ...prev,
      games: { ...prev.games, [gameId]: fn(prev.games[gameId] ?? emptyGameProgress()) },
    }));
  }, []);

  const recordGameAnswer = useCallback(
    (gameId: GameId, itemId: string, correct: boolean) =>
      updateGame(gameId, (g) => ({ ...g, items: { ...g.items, [itemId]: applyItemResult(g.items[itemId], correct) } })),
    [updateGame],
  );

  const completeGameSession = useCallback(
    (gameId: GameId, packId: string, modeId: string, stats: SessionStats) =>
      updateGame(gameId, (g) => {
        const key = gameModeKey(packId, modeId);
        return { ...g, modes: { ...g.modes, [key]: mergeModeBest(g.modes[key], stats) } };
      }),
    [updateGame],
  );

  const resetGamePack = useCallback(
    (gameId: GameId, packId: string, itemIds: readonly string[]) =>
      updateGame(gameId, (g) => {
        const items = { ...g.items };
        for (const id of itemIds) delete items[id];
        const modes = { ...g.modes };
        for (const key of Object.keys(modes)) if (key.startsWith(`${packId}:`)) delete modes[key];
        return { items, modes };
      }),
    [updateGame],
  );

  const { atlasMastered, atlasWeak, atlasStars, atlasTotalStars } = useMemo(() => {
    if (route.view !== 'home') return { atlasMastered: 0, atlasWeak: 0, atlasStars: 0, atlasTotalStars: 0 };
    let atlasMastered = 0;
    let atlasWeak = 0;
    for (const c of activeCountries) {
      const progress = data.countries[c.code];
      if (isCountryMastered(progress)) atlasMastered++;
      if (progress?.weakWeight) atlasWeak++;
    }
    const stats = getPackStats('all', activeCountries, data.countries, data.modes);
    return { atlasMastered, atlasWeak, atlasStars: stats.starsEarned, atlasTotalStars: stats.totalStars };
  }, [route.view, activeCountries, data.countries, data.modes]);

  // Games other than Atlas keep their own pack selection in memory between visits.
  const gameRoute = route.view === 'game' || route.view === 'game-play' ? route : null;
  const game = gameRoute ? GAME_BY_ID.get(gameRoute.gameId) : undefined;
  const gamePackId = gameRoute ? (gameRoute.packId ?? lastGamePackRef.current[gameRoute.gameId] ?? 'level-1') : 'level-1';
  const gameProgress = gameRoute ? (data.games[gameRoute.gameId] ?? EMPTY_GAME) : EMPTY_GAME;
  const gamePackItems = useMemo(
    () => (game ? getPackItems(game, gamePackId, gameProgress.items) : []),
    // The session freezes its own queue. Keep the source current for replay and restores.
    [game, gamePackId, gamePackId === 'weak-spots' ? gameProgress.items : null],
  );
  useEffect(() => {
    if (gameRoute) lastGamePackRef.current[gameRoute.gameId] = gamePackId;
  }, [gameRoute, gamePackId]);

  // Remember the latest playable session so both homes can offer a one-tap Continue.
  useEffect(() => {
    if (!hydrated) return;
    let point: { path: string; title: string; mode: string } | null = null;
    if (route.view === 'play' && route.modeId !== 'atlas' && packCountries.length > 0) {
      const meta = PACK_BY_ID.get(route.packId);
      const mode = PACK_MODES.find((m) => m.id === route.modeId);
      point = {
        path: `play/${route.packId}/${route.modeId}`,
        title: meta?.title ?? 'Atlas',
        mode: route.modeId === 'capitals-reverse' ? 'Capital → Country' : (mode?.title ?? route.modeId),
      };
    } else if (route.view === 'game-play' && game) {
      const mode = game.modes.find((m) => m.id === route.modeId);
      if (!mode || mode.kind === 'reference' || gamePackItems.length === 0) return;
      const packTitle =
        route.packId === 'weak-spots'
          ? 'Weak Spots'
          : (game.packs.find((p) => p.id === route.packId)?.title ?? 'All');
      point = {
        path: `g/${game.id}/${route.packId}/${route.modeId}`,
        title: `${game.title} · ${packTitle}`,
        mode: mode.title,
      };
    }
    if (!point) return;
    const saved = saveResume(point);
    if (saved) setResume(saved);
  }, [hydrated, route, game, packCountries.length > 0, gamePackItems.length > 0]);

  const openResume = useCallback((path: string) => navigateHash(path), []);
  const dismissResume = useCallback(() => {
    clearResume();
    setResume(null);
  }, []);

  const routeKey =
    route.view === 'home' || route.view === 'daily'
      ? route.view
      : route.view === 'atlas'
        ? 'atlas'
        : route.view === 'game'
          ? `game:${route.gameId}`
          : route.view === 'game-play'
            ? `game:${route.gameId}:${route.packId}:${route.modeId}`
            : route.view === 'track'
              ? `track:${route.track}`
              : route.view === 'pack'
                ? `pack:${route.packId}`
                : `play:${route.packId}:${route.modeId}`;

  // Every screen starts at the top; hash navigation otherwise inherited the previous scroll offset.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [routeKey]);

  // Keep the browser/PWA title in sync with the current screen.
  let pageTitle = 'Blandified';
  if (route.view === 'daily') pageTitle = 'Daily Challenge · Blandified';
  else if (route.view === 'atlas') pageTitle = 'Atlas · Blandified';
  else if (route.view === 'game' && game) pageTitle = `${game.title} · Blandified`;
  else if (route.view === 'game-play' && game) {
    const mode = game.modes.find((m) => m.id === route.modeId);
    pageTitle = `${mode?.title ?? 'Play'} · ${game.title} · Blandified`;
  } else if (route.view === 'track') {
    pageTitle = `${route.track === 'capitals' ? 'Capitals' : 'World Geography'} · Atlas · Blandified`;
  } else if (route.view === 'pack') {
    pageTitle = `${PACK_BY_ID.get(route.packId)?.title ?? 'Pack'} · Atlas · Blandified`;
  } else if (route.view === 'play') {
    const mode = PACK_MODES.find((m) => m.id === route.modeId);
    pageTitle = `${mode?.title ?? 'Play'} · ${PACK_BY_ID.get(route.packId)?.title ?? 'Atlas'} · Blandified`;
  }
  useEffect(() => {
    document.title = pageTitle;
  }, [pageTitle]);

  const resumeRoute = resume && (route.view === 'home' || route.view === 'atlas') ? parseHash(resume.path) : null;
  let playableResume = null;
  if (resumeRoute?.view === 'play' && resumeRoute.modeId !== 'atlas' &&
      getPackCountries(resumeRoute.packId, activeCountries, data.countries).length > 0) {
    playableResume = resume;
  } else if (resumeRoute?.view === 'game-play') {
    const resumeGame = GAME_BY_ID.get(resumeRoute.gameId);
    if (resumeGame?.modes.some((m) => m.id === resumeRoute.modeId && m.kind !== 'reference') &&
        getPackItems(resumeGame, resumeRoute.packId, data.games[resumeGame.id]?.items ?? {}).length > 0) {
      playableResume = resume;
    }
  }

  const openSettings = () => startTransition(() => setSettingsOpen(true));
  const loading = <main className="grid min-h-dvh place-items-center text-sm text-[var(--text-muted)]" aria-busy="true">Loading…</main>;
  if (!hydrated) return loading;

  let screen: React.ReactNode = null;

  if (route.view === 'home') {
    screen = (
      <BlandifiedHome
        daily={data.daily}
        onOpenDaily={() => navigateHash('daily')}
        atlasMastered={atlasMastered}
        atlasWeak={atlasWeak}
        atlasStars={atlasStars}
        atlasTotalStars={atlasTotalStars}
        onReview={id => navigateHash(id === 'atlas' ? 'pack/weak-spots' : 'g/' + id + '/weak-spots')}
        atlasTotal={activeCountries.length}
        games={data.games}
        resume={playableResume}
        onOpenResume={openResume}
        onDismissResume={dismissResume}
        onOpenAtlas={() => navigateHash('atlas')}
        onOpenGame={(id) => navigateHash(`g/${id}`)}
        onOpenSettings={openSettings}
      />
    );
  } else if (route.view === 'daily') {
    screen = (
      <DailyChallengeView
        progress={data}
        quizPace={data.settings.quizPace}
        daily={data.daily}
        soundEnabled={data.settings.soundEnabled}
        onBack={goBlandified}
        onAnswer={(q, correct) => q.gameId === 'atlas'
          ? handleRecordAnswer(q.answerId, correct, q.mode)
          : recordGameAnswer(q.gameId, q.answerId, correct)}
        onComplete={(date, score) => setData(prev => ({
          ...prev, daily: completeDaily(prev.daily, date, score),
        }))}
      />
    );
  } else if (route.view === 'game' || route.view === 'game-play') {
    if (!game) {
      screen = null;
    } else if (route.view === 'game') {
      screen = (
        <GameHubView
          game={game}
          items={gamePackItems}
          packId={gamePackId}
          progress={gameProgress}
          onBack={goBlandified}
          onSelectPack={(p) => {
            lastGamePackRef.current[game.id] = p;
            window.location.replace(`#/g/${game.id}/${p}`);
          }}
          onStartMode={(p, m) => navigateHash(`g/${game.id}/${p}/${m}`)}
          onResetPack={(p, ids) => resetGamePack(game.id, p, ids)}
          onOpenSettings={openSettings}
        />
      );
    } else {
      const mode = game.modes.find((m) => m.id === route.modeId);
      const packTitle =
        route.packId === 'weak-spots' ? 'Weak Spots' : (game.packs.find((p) => p.id === route.packId)?.title ?? '');
      const back = () => navigateHash(`g/${game.id}/${route.packId}`);
      const common = {
        game,
        packTitle,
        packItems: gamePackItems,
        progress: gameProgress.items,
        onBack: back,
        onOpenSettings: openSettings,
      };
      if (!mode) screen = null;
      else if (mode.kind === 'reference') screen = <GameReferenceView {...common} mode={mode} />;
      else if (mode.kind === 'flashcards')
        screen = (
          <GameFlashcardsView
            {...common}
            mode={mode}
            soundEnabled={data.settings.soundEnabled}
            paused={settingsOpen}
            onUndo={(id, previous) => updateGame(game.id, g => ({
              ...g, items: restoreRating(g.items, id, previous),
            }))}
            onRateCard={(id, known) => recordGameAnswer(game.id, id, known)}
          />
        );
      else
        screen = (
          <GameQuizView
            quizPace={data.settings.quizPace}
            {...common}
            mode={mode}
            soundEnabled={data.settings.soundEnabled}
            paused={settingsOpen}
            onRecordAnswer={(id, ok) => recordGameAnswer(game.id, id, ok)}
            onCompleteSession={(stats) => completeGameSession(game.id, route.packId, mode.id, stats)}
          />
        );
    }
  } else if (route.view === 'atlas') {
    screen = (
      <HomeView
        onBack={goBlandified}
        activeCountries={activeCountries}
        progressMap={data.countries}
        modesMap={data.modes}
        resume={playableResume?.path.startsWith('play/') ? playableResume : null}
        onOpenResume={openResume}
        onDismissResume={dismissResume}
        onOpenPack={openPack}
        onOpenCapitalsTrack={() => navigateHash('track/capitals')}
        onOpenGeoTrack={() => navigateHash('track/geography')}
        onOpenSettings={openSettings}
      />
    );
  } else if (route.view === 'track') {
    screen = (
      <PackMenuView
        packId="all"
        focusTrack={route.track}
        packCountries={activeCountries}
        progressMap={data.countries}
        modesMap={data.modes}
        onBack={goHome}
        onStartMode={startMode}
        onResetPack={handleResetPack}
        onOpenSettings={openSettings}
      />
    );
  } else if (route.view === 'pack') {
    screen = (
      <PackMenuView
        packId={route.packId}
        packCountries={packCountries}
        progressMap={data.countries}
        modesMap={data.modes}
        onBack={goHome}
        onStartMode={startMode}
        onResetPack={handleResetPack}
        onOpenSettings={openSettings}
      />
    );
  } else {
    const packTitle = PACK_BY_ID.get(route.packId)?.title ?? 'World';
    const backToPack = () => navigateHash(lastHubHashRef.current ?? `pack/${route.packId}`);

    if (route.modeId === 'flashcards') {
      screen = (
        <FlashcardsView
          packTitle={packTitle}
          packCountries={packCountries}
          allActiveCountries={activeCountries}
          progressMap={data.countries}
          soundEnabled={data.settings.soundEnabled}
          paused={settingsOpen}
          onBack={backToPack}
          onOpenSettings={openSettings}
          onUndo={(id, previous) => setData(prev => ({
            ...prev, countries: restoreRating(prev.countries, id, previous),
          }))}
          onRateCard={handleRecordAnswer}
        />
      );
    } else if (route.modeId === 'atlas') {
      screen = (
        <AtlasView
          packTitle={packTitle}
          packCountries={packCountries}
          allActiveCountries={activeCountries}
          progressMap={data.countries}
          onBack={backToPack}
          onOpenSettings={openSettings}
        />
      );
    } else {
      screen = (
        <QuizView
          packId={route.packId}
          modeId={route.modeId}
          packCountries={packCountries}
          allActiveCountries={activeCountries}
          progressMap={data.countries}
          settings={data.settings}
          paused={settingsOpen}
          onBack={backToPack}
          onOpenSettings={openSettings}
          onSwitchMode={(nextMode) => startMode(route.packId, nextMode)}
          onToggleMapFlag={() =>
            handleUpdateSettings({ showFlagInMapLocate: !data.settings.showFlagInMapLocate })
          }
          onRecordAnswer={handleRecordAnswer}
          onCompleteSession={handleCompleteSession}
        />
      );
    }
  }

  return (
    <Suspense fallback={loading}>
      <div key={`${routeKey}:${progressRevision}`} className="view-enter min-h-full" inert={settingsOpen}>
        {screen}
      </div>
      {settingsOpen && (
        <SettingsModal
          data={data}
          storagePersisted={storagePersisted}
          onClose={() => setSettingsOpen(false)}
          onUpdateSettings={handleUpdateSettings}
          onReplaceData={replaceData}
          onResetAll={handleResetAll}
        />
      )}
    </Suspense>
  );
}
