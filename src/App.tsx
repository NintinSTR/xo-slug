import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ControlsScreen,
  CREATOR_X_URL,
  EndlessGameOverScreen,
  GameOverScreen,
  HowToPlayScreen,
  LevelClearScreen,
  LevelIntroScreen,
  LevelSelectScreen,
  PauseOverlay,
  TitleScreen,
} from './components/ArcadeScreens';
import { GameHUD } from './components/GameHUD';
import { LeaderboardScreen } from './components/LeaderboardScreen';
import { NameModal } from './components/NameModal';
import { TouchControls, TouchInputPatch } from './components/TouchControls';
import { VictoryCardScreen } from './components/VictoryCardScreen';
import { flushPendingRuns, syncPlayerNameToLeaderboard } from './game/leaderboard';
import {
  getOrCreatePlayerId,
  getOrCreatePlayerName,
  persistPlayerName,
} from './game/playerProfile';
import { registerAssetServiceWorker } from './game/assetCache';
import {
  ASSET_URLS,
  ensureLevelAssetsLoaded,
  isAllLevelsReady,
  isLevelAssetsReady,
  LoadedAssets,
  loadStartAssets,
  preloadLevelInBackground,
  startBackgroundPreload,
} from './game/assets';
import { soundEngine } from './game/audio';
import { GameEngine } from './game/engine';
import { GamepadDebugSnapshot, GamepadFrameState, GamepadPoller } from './game/gamepad';
import { LEVELS } from './game/levels';
import { renderGameFrame } from './game/renderer';
import {
  loadSaveData,
  persistSaveData,
  recordEndlessResult,
  recordLevelCompletion,
  unlockEndlessRun,
} from './game/storage';
import {
  ControlAction,
  Difficulty,
  formatKeyCode,
  GamepadBindings,
  HudSnapshot,
  INTERNAL_HEIGHT,
  INTERNAL_WIDTH,
  InputState,
  KeyBindings,
  SaveData,
  ScreenMode,
  SECONDARY_KEY_BINDINGS,
  TouchControlSize,
  VictoryRunStats,
} from './game/types';

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const noHover = window.matchMedia?.('(hover: none)').matches ?? false;
  const hasTouchPoints = (navigator.maxTouchPoints ?? 0) > 0;
  return coarse || (noHover && hasTouchPoints);
}

function tryLockLandscape(): void {
  try {
    const orient = screen.orientation as (ScreenOrientation & { lock?: (o: string) => Promise<void> }) | undefined;
    if (orient && typeof orient.lock === 'function') {
      void orient.lock('landscape').catch(() => {});
    }
  } catch {
    // Orientation lock not supported by browser
  }
}

function createEmptyInput(): InputState {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    shoot: false,
    jump: false,
    grenade: false,
    slide: false,
    jumpPressed: false,
    grenadePressed: false,
    shootPressed: false,
    slidePressed: false,
  };
}

function matchesAction(code: string, action: ControlAction, primary: KeyBindings): boolean {
  return primary[action] === code || SECONDARY_KEY_BINDINGS[action].includes(code);
}

export default function App() {
  const [assets, setAssets] = useState<LoadedAssets | null>(null);
  const [loadPct, setLoadPct] = useState(0);
  const [loadingLevelMsg, setLoadingLevelMsg] = useState<string | null>(null);
  const [roosterIconUrl, setRoosterIconUrl] = useState('');
  const [save, setSave] = useState<SaveData>(() => loadSaveData());
  const [playerId] = useState<string>(() => getOrCreatePlayerId());
  const [playerName, setPlayerName] = useState<string>(() => getOrCreatePlayerName());
  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [screen, setScreen] = useState<ScreenMode>('TITLE');
  const [controlsReturnScreen, setControlsReturnScreen] = useState<'TITLE' | 'PAUSED'>('TITLE');
  const [selectedLevelId, setSelectedLevelId] = useState(1);
  const [preserveRun, setPreserveRun] = useState(false);
  const [isPracticeRun, setIsPracticeRun] = useState(false);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [levelClearStats, setLevelClearStats] = useState<HudSnapshot['levelClearStats']>(null);
  const [victoryStats, setVictoryStats] = useState<VictoryRunStats | null>(null);
  const [gameOverInfo, setGameOverInfo] = useState<{ score: number; levelId: number }>({ score: 0, levelId: 1 });
  const [endlessGameOverInfo, setEndlessGameOverInfo] = useState<{
    wave: number;
    score: number;
    isNewBest: boolean;
  }>({ wave: 1, score: 0, isNewBest: false });
  const [endlessShareSeq, setEndlessShareSeq] = useState(0);
  const [continueCount, setContinueCount] = useState(10);
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() => detectTouchDevice());
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [isMobilePhone, setIsMobilePhone] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
    const scale = Math.min(vw / 16, vh / 9);
    return {
      width: Math.max(320, Math.floor(scale * 16)),
      height: Math.max(180, Math.floor(scale * 9)),
    };
  });

  // Universal Gamepad UI state (updated only when values actually change)
  const [gamepadName, setGamepadName] = useState<string | null>(null);
  const [gamepadDebug, setGamepadDebug] = useState<GamepadDebugSnapshot>({
    connected: false,
    padName: '',
    mapping: '',
    pressedButtons: [],
    activeAxes: [],
  });
  const [padCapturedEvent, setPadCapturedEvent] = useState<{ button: number; seq: number } | null>(null);
  const [padFocusIndex, setPadFocusIndex] = useState(0);
  const [padFocusedLevel, setPadFocusedLevel] = useState(1);
  const [pauseConfirmRestart, setPauseConfirmRestart] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const screenRef = useRef<ScreenMode>('TITLE');
  const bindingsRef = useRef<KeyBindings>(save.keyBindings);
  const gamepadBindingsRef = useRef<GamepadBindings>(save.gamepadBindings);
  const gamepadPollerRef = useRef<GamepadPoller>(new GamepadPoller());
  const padListeningRef = useRef(false);
  const padCaptureSeqRef = useRef(0);
  const lastPadNameRef = useRef<string | null>(null);
  const lastDebugSigRef = useRef('');
  const handlePadMenuRef = useRef<(pad: GamepadFrameState) => void>(() => {});
  const isTouchDeviceRef = useRef<boolean>(isTouchDevice);
  const firstTapFsTriedRef = useRef(false);
  const nameModalOpenRef = useRef(false);

  useEffect(() => {
    nameModalOpenRef.current = nameModalOpen;
  }, [nameModalOpen]);

  // Automatically flush any offline-queued leaderboard runs on startup and whenever network returns
  useEffect(() => {
    void flushPendingRuns();
    const onOnline = () => {
      void flushPendingRuns();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  useEffect(() => {
    isTouchDeviceRef.current = isTouchDevice;
  }, [isTouchDevice]);

  const keyInputRef = useRef<TouchInputPatch>({
    left: false,
    right: false,
    up: false,
    down: false,
    shoot: false,
    jump: false,
    grenade: false,
    slide: false,
  });
  const touchInputRef = useRef<TouchInputPatch>({
    left: false,
    right: false,
    up: false,
    down: false,
    shoot: false,
    jump: false,
    grenade: false,
    slide: false,
  });
  const edgeQueueRef = useRef<{ jump: boolean; grenade: boolean; shoot: boolean; slide: boolean }>({
    jump: false,
    grenade: false,
    shoot: false,
    slide: false,
  });

  useEffect(() => {
    screenRef.current = screen;
    setPadFocusIndex(0);
    if (screen === 'PAUSED') {
      setPauseConfirmRestart(false);
    }
    if (screen === 'LEVEL_SELECT') {
      setPadFocusedLevel((prev) => Math.max(1, Math.min(save.unlockedLevel, prev)));
    }
    if (screen === 'CONTROLS') {
      lastDebugSigRef.current = '';
    }
    if (screen !== 'PLAYING') {
      soundEngine.setVehicleEngineActive(false);
    }
    if (
      screen === 'TITLE' ||
      screen === 'LEADERBOARD' ||
      screen === 'HOW_TO_PLAY' ||
      screen === 'LEVEL_SELECT' ||
      screen === 'LEVEL_INTRO' ||
      (screen === 'CONTROLS' && controlsReturnScreen === 'TITLE')
    ) {
      soundEngine.playBgm('TITLE');
    }
    if (screen !== 'TITLE') {
      setNameModalOpen(false);
    }
    if (screen === 'LEVEL_INTRO') {
      preloadLevelInBackground(selectedLevelId);
    }
  }, [screen, save.unlockedLevel, controlsReturnScreen, selectedLevelId]);

  // Unlock Web Audio on first user interaction; on mobile touch devices also go fullscreen + lock landscape on first tap
  useEffect(() => {
    const requestMobileFullscreenAndLandscape = () => {
      if (firstTapFsTriedRef.current) return;
      firstTapFsTriedRef.current = true;
      try {
        const doc = document as Document & { webkitFullscreenElement?: Element | null };
        const el = document.documentElement as HTMLElement & {
          webkitRequestFullscreen?: () => Promise<void> | void;
        };
        const fsEl = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
        if (!fsEl) {
          if (typeof el.requestFullscreen === 'function') {
            void el
              .requestFullscreen()
              .then(() => tryLockLandscape())
              .catch(() => tryLockLandscape());
          } else if (typeof el.webkitRequestFullscreen === 'function') {
            void el.webkitRequestFullscreen();
            tryLockLandscape();
          } else {
            tryLockLandscape();
          }
        } else {
          tryLockLandscape();
        }
      } catch {
        tryLockLandscape();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      soundEngine.unlock();
      if (e.pointerType === 'touch') {
        if (!isTouchDeviceRef.current) {
          isTouchDeviceRef.current = true;
          setIsTouchDevice(true);
        }
        requestMobileFullscreenAndLandscape();
      }
    };

    const onTouchStart = () => {
      soundEngine.unlock();
      if (!isTouchDeviceRef.current) {
        isTouchDeviceRef.current = true;
        setIsTouchDevice(true);
      }
      requestMobileFullscreenAndLandscape();
    };

    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('touchstart', onTouchStart);
    };
  }, []);

  // Stop page scrolling, pinch zoom, double-tap zoom, text selection & long-press menu on mobile
  useEffect(() => {
    const preventContext = (e: MouseEvent) => {
      if (isTouchDeviceRef.current || screenRef.current === 'PLAYING') {
        e.preventDefault();
      }
    };
    const preventGesture = (e: Event) => {
      e.preventDefault();
    };
    const preventPinch = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        const target = e.target as Element | null;
        // Let TouchControls handle its own multi-touch; block pinch-zoom elsewhere
        if (!target || !target.closest('[data-touch-controls]')) {
          e.preventDefault();
        }
      }
    };
    let lastTouchEnd = 0;
    const preventDoubleTapZoom = (e: TouchEvent) => {
      const target = e.target as Element | null;
      if (target && target.closest('button, a, input, [data-touch-controls]')) {
        lastTouchEnd = 0;
        return;
      }
      const now = Date.now();
      if (now - lastTouchEnd <= 320) {
        e.preventDefault();
      }
      lastTouchEnd = now;
    };

    document.addEventListener('contextmenu', preventContext);
    document.addEventListener('gesturestart', preventGesture);
    document.addEventListener('gesturechange', preventGesture);
    document.addEventListener('gestureend', preventGesture);
    document.addEventListener('touchstart', preventPinch, { passive: false });
    document.addEventListener('touchend', preventDoubleTapZoom, { passive: false });

    return () => {
      document.removeEventListener('contextmenu', preventContext);
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
      document.removeEventListener('gestureend', preventGesture);
      document.removeEventListener('touchstart', preventPinch);
      document.removeEventListener('touchend', preventDoubleTapZoom);
    };
  }, []);

  // Clear stuck virtual touch inputs whenever leaving gameplay or when a gamepad connects
  useEffect(() => {
    if (screen !== 'PLAYING' || Boolean(gamepadName) || !isTouchDevice) {
      touchInputRef.current = {
        left: false,
        right: false,
        up: false,
        down: false,
        shoot: false,
        jump: false,
        grenade: false,
        slide: false,
      };
    }
  }, [screen, gamepadName, isTouchDevice]);

  useEffect(() => {
    bindingsRef.current = save.keyBindings;
  }, [save.keyBindings]);

  useEffect(() => {
    gamepadBindingsRef.current = save.gamepadBindings;
  }, [save.gamepadBindings]);

  // Sync full audio mixer settings (Master / SFX / Music + mutes) on boot and save changes
  useEffect(() => {
    soundEngine.setMixer({
      masterVolume: save.masterVolume,
      sfxVolume: save.sfxVolume,
      musicVolume: save.musicVolume,
      musicMuted: save.musicMuted,
      sfxMuted: save.sfxMuted,
      voiceEnabled: save.voiceEnabled,
    });
  }, [save.masterVolume, save.sfxVolume, save.musicVolume, save.musicMuted, save.sfxMuted, save.voiceEnabled]);

  const toggleFullscreen = useCallback(() => {
    try {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        webkitExitFullscreen?: () => Promise<void> | void;
      };
      const el = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      const fsEl = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
      if (!fsEl) {
        if (typeof el.requestFullscreen === 'function') {
          void el
            .requestFullscreen()
            .then(() => {
              if (isTouchDeviceRef.current) tryLockLandscape();
            })
            .catch(() => {});
        } else if (typeof el.webkitRequestFullscreen === 'function') {
          void el.webkitRequestFullscreen();
          if (isTouchDeviceRef.current) tryLockLandscape();
        }
      } else {
        if (typeof doc.exitFullscreen === 'function') {
          void doc.exitFullscreen().catch(() => {});
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          void doc.webkitExitFullscreen();
        }
      }
    } catch {
      // Fullscreen API unavailable or blocked by iframe policy
    }
  }, []);

  useEffect(() => {
    const coarseMq = window.matchMedia?.('(pointer: coarse)');
    const updateViewport = () => {
      const vv = window.visualViewport;
      const vw = Math.round(vv ? vv.width : window.innerWidth);
      const vh = Math.round(vv ? vv.height : window.innerHeight);
      const touchNow = isTouchDeviceRef.current || detectTouchDevice();
      const shortEdge = Math.min(vw, vh);
      const phone = touchNow && shortEdge <= 620;
      const narrow = vw < 900;
      const portrait = vh > vw;

      setIsMobilePhone(phone);
      setIsPortraitMobile((phone || narrow) && portrait);

      // In phone landscape, fill the entire screen edge-to-edge with no black bars
      if (phone && !portrait) {
        setViewportSize({
          width: Math.max(320, vw),
          height: Math.max(180, vh),
        });
      } else {
        const scale = Math.min(vw / 16, vh / 9);
        setViewportSize({
          width: Math.max(320, Math.floor(scale * 16)),
          height: Math.max(180, Math.floor(scale * 9)),
        });
      }
    };
    const onFullscreenChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement ?? doc.webkitFullscreenElement));
      updateViewport();
    };
    const onPointerMqChange = () => {
      const detected = detectTouchDevice();
      isTouchDeviceRef.current = detected;
      setIsTouchDevice(detected);
      updateViewport();
    };

    updateViewport();
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    window.visualViewport?.addEventListener('resize', updateViewport);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    coarseMq?.addEventListener?.('change', onPointerMqChange);
    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
      window.visualViewport?.removeEventListener('resize', updateViewport);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
      coarseMq?.removeEventListener?.('change', onPointerMqChange);
    };
  }, [isTouchDevice]);

  useEffect(() => {
    registerAssetServiceWorker();
    let mounted = true;
    let imgLoaded = 0;
    let imgTotal = 1;
    let audioLoaded = 0;
    let audioTotal = 1;
    const updateCombinedPct = () => {
      if (!mounted) return;
      // Progress bar counts ONLY the start files (title art, title music metadata, SFX, player, Level 1)
      const total = imgTotal + audioTotal;
      const done = imgLoaded + audioLoaded;
      setLoadPct(Math.min(100, Math.round((done / Math.max(1, total)) * 100)));
    };

    const spritesPromise = loadStartAssets((loaded, total) => {
      imgLoaded = loaded;
      imgTotal = total;
      updateCombinedPct();
    });
    const audioPromise = soundEngine.preloadCoreAudio((loaded, total) => {
      audioLoaded = loaded;
      audioTotal = total;
      updateCombinedPct();
    });

    Promise.all([spritesPromise, audioPromise]).then(([loaded]) => {
      if (!mounted) return;
      setLoadPct(100);
      setAssets(loaded);
      setRoosterIconUrl(loaded.roosterLifeIcon.toDataURL());
      soundEngine.playBgm('TITLE');
      // Quietly load Levels 2-6 images & warm music tracks one by one in the background
      startBackgroundPreload();
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const vibrateMobile = (pattern: number | number[]) => {
      if (!isTouchDeviceRef.current) return;
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(pattern);
        }
      } catch {
        // Vibration API unsupported or blocked
      }
    };

    const engine = new GameEngine({
      onHudUpdate: (snap) => setHud(snap),
      onLevelClear: (stats) => {
        setLevelClearStats(stats);
        setSave((prev) => recordLevelCompletion(prev, stats.levelId, stats.score, stats.chicks));
        setScreen('LEVEL_CLEAR');
      },
      onGameOver: (score, levelId) => {
        setGameOverInfo({ score, levelId });
        setContinueCount(10);
        setScreen('GAME_OVER');
      },
      onEndlessGameOver: ({ wave, score }) => {
        setSave((prev) => {
          const { updated, isNewBest } = recordEndlessResult(prev, score, wave);
          setEndlessGameOverInfo({ wave, score, isNewBest });
          return updated;
        });
        setScreen('ENDLESS_GAME_OVER');
      },
      onFinalVictory: (stats) => {
        setVictoryStats(stats);
        setSave((prev) => recordLevelCompletion(prev, 6, stats.score, stats.chicks));
        setScreen('VICTORY');
      },
      onPlayerBomb: () => vibrateMobile(28),
      onPlayerDamage: () => vibrateMobile([45, 25, 45]),
    });
    engineRef.current = engine;
  }, []);

  const deployLevel = useCallback(
    async (levelId: number, keepRun: boolean, practiceFlag: boolean) => {
      soundEngine.unlock();
      soundEngine.playSfx('MENU_CLICK');
      setSelectedLevelId(levelId);

      if (!isLevelAssetsReady(levelId)) {
        setLoadingLevelMsg(`LOADING LEVEL ${levelId}...`);
        await ensureLevelAssetsLoaded(levelId);
        setLoadingLevelMsg(null);
      }

      if (engineRef.current) {
        engineRef.current.startLevel(levelId, save.difficulty, keepRun, practiceFlag);
      }
      setScreen('PLAYING');

      // Always preload the next level quietly while the current level is being played
      if (levelId < 6) {
        preloadLevelInBackground(levelId + 1);
      }
    },
    [save.difficulty]
  );

  const startEndlessRun = useCallback(async () => {
    soundEngine.unlock();
    soundEngine.playSfx('MENU_CLICK');

    if (!isAllLevelsReady()) {
      setLoadingLevelMsg('LOADING...');
      await Promise.all([1, 2, 3, 4, 5, 6].map((id) => ensureLevelAssetsLoaded(id)));
      setLoadingLevelMsg(null);
    }

    if (engineRef.current) {
      engineRef.current.startEndlessRun();
    }
    setScreen('PLAYING');
  }, []);

  // Dynamic Keyboard Controls (Custom Primary + Secondary WASD/JKL)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const curScreen = screenRef.current;
      // Let ControlsScreen and NameModal capture keyboard input without game shortcuts interfering
      if (curScreen === 'CONTROLS' || nameModalOpenRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const code = e.code;
      const b = bindingsRef.current;
      if (code === 'F11') {
        e.preventDefault();
        toggleFullscreen();
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      soundEngine.unlock();

      // Hidden debug key: press 0 on the title screen to unlock Endless Run for testing
      if (curScreen === 'TITLE' && !e.repeat && (code === 'Digit0' || code === 'Numpad0' || e.key === '0')) {
        setSave((prev) => unlockEndlessRun(prev));
        soundEngine.playSfx('WEAPON_PICKUP');
        return;
      }

      if (
        code === 'KeyH' &&
        !e.repeat &&
        (curScreen === 'PLAYING' || curScreen === 'PAUSED') &&
        engineRef.current
      ) {
        engineRef.current.debugHitboxes = !engineRef.current.debugHitboxes;
        return;
      }

      if (matchesAction(code, 'pause', b)) {
        if (curScreen === 'PLAYING') {
          setScreen('PAUSED');
          soundEngine.playSfx('PAUSE');
          return;
        }
        if (curScreen === 'PAUSED') {
          setScreen('PLAYING');
          soundEngine.playSfx('PAUSE');
          return;
        }
        if (curScreen === 'TITLE' && code === 'Enter') {
          setSelectedLevelId(1);
          setPreserveRun(false);
          setIsPracticeRun(false);
          setScreen('LEVEL_INTRO');
          soundEngine.playSfx('MENU_CLICK');
          return;
        }
        if (curScreen === 'LEVEL_INTRO' && code === 'Enter') {
          deployLevel(selectedLevelId, preserveRun, isPracticeRun);
          return;
        }
      }

      const k = keyInputRef.current;
      if (matchesAction(code, 'left', b)) k.left = true;
      if (matchesAction(code, 'right', b)) k.right = true;
      if (matchesAction(code, 'up', b)) k.up = true;
      if (matchesAction(code, 'down', b)) k.down = true;

      if (matchesAction(code, 'shoot', b)) {
        if (!k.shoot) edgeQueueRef.current.shoot = true;
        k.shoot = true;
      }
      if (matchesAction(code, 'jump', b)) {
        if (!k.jump) {
          edgeQueueRef.current.jump = true;
          // Non-blocking Jump also skips/advances dialogue!
          if (curScreen === 'PLAYING' && engineRef.current?.activeDialogue) {
            engineRef.current.skipDialogue();
          }
        }
        k.jump = true;
      }
      if (matchesAction(code, 'grenade', b)) {
        if (!k.grenade) edgeQueueRef.current.grenade = true;
        k.grenade = true;
      }
      if (code === 'ShiftLeft' || code === 'ShiftRight') {
        if (!k.slide) edgeQueueRef.current.slide = true;
        k.slide = true;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      const b = bindingsRef.current;
      const k = keyInputRef.current;
      if (matchesAction(code, 'left', b)) k.left = false;
      if (matchesAction(code, 'right', b)) k.right = false;
      if (matchesAction(code, 'up', b)) k.up = false;
      if (matchesAction(code, 'down', b)) k.down = false;
      if (matchesAction(code, 'shoot', b)) k.shoot = false;
      if (matchesAction(code, 'jump', b)) k.jump = false;
      if (matchesAction(code, 'grenade', b)) k.grenade = false;
      if (code === 'ShiftLeft' || code === 'ShiftRight') k.slide = false;
    };

    const onBlur = () => {
      keyInputRef.current = {
        left: false,
        right: false,
        up: false,
        down: false,
        shoot: false,
        jump: false,
        grenade: false,
        slide: false,
      };
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [deployLevel, isPracticeRun, preserveRun, selectedLevelId, toggleFullscreen]);

  // 60 FPS Main Game Loop + Unconditional Every-Frame Universal Gamepad Polling
  useEffect(() => {
    if (!assets) return;
    let rafId = 0;
    let cancelled = false;
    let lastTime = performance.now();

    const frame = (now: number) => {
      if (cancelled) return;
      try {
        const rawDelta = (now - lastTime) / 1000;
        const dt = Number.isFinite(rawDelta) && rawDelta > 0 ? Math.min(0.05, rawDelta) : 0.016;
        lastTime = now;

        const engine = engineRef.current;
        const canvas = canvasRef.current;
        const curScreen = screenRef.current;

        // Always poll navigator.getGamepads() every frame (first non-null pad, standard or non-standard)
        let pad: GamepadFrameState | null = null;
        try {
          pad = gamepadPollerRef.current.poll(gamepadBindingsRef.current);
        } catch (err) {
          console.error('[XO SLUG] Gamepad poll error:', err);
        }

        if (pad) {
          if (pad.newlyPressedButtons.length > 0) {
            soundEngine.unlock();
          }

          // Gamepad Select button (BTN 8) toggles fullscreen from any screen (unless capturing a rebind)
          if (pad.selectEdge && !padListeningRef.current) {
            toggleFullscreen();
          }

          // Sync connected pad name to UI only when connection or name changes
          const nextPadName = pad.connected ? pad.padName : null;
          if (nextPadName !== lastPadNameRef.current) {
            lastPadNameRef.current = nextPadName;
            setGamepadName(nextPadName);
          }

          // On Controls screen: update live button/axis debug line + deliver button capture for rebinding
          if (curScreen === 'CONTROLS') {
            const sig = pad.connected
              ? `${pad.padName}|${pad.mapping}|${pad.pressedButtons.join(',')}|${pad.activeAxes
                  .map((a) => `${a.index}:${a.value.toFixed(2)}`)
                  .join(',')}`
              : 'DISCONNECTED';
            if (sig !== lastDebugSigRef.current) {
              lastDebugSigRef.current = sig;
              setGamepadDebug({
                connected: pad.connected,
                padName: pad.padName,
                mapping: pad.mapping,
                pressedButtons: pad.pressedButtons,
                activeAxes: pad.activeAxes,
              });
            }

            if (padListeningRef.current && pad.newlyPressedButtons.length > 0) {
              padCaptureSeqRef.current += 1;
              setPadCapturedEvent({
                button: pad.newlyPressedButtons[0],
                seq: padCaptureSeqRef.current,
              });
            } else if (!padListeningRef.current) {
              handlePadMenuRef.current(pad);
            }
          } else if (curScreen !== 'PLAYING') {
            handlePadMenuRef.current(pad);
          } else {
            // Active gameplay rising-edge triggers
            if (pad.jumpEdge && engine?.activeDialogue) {
              engine.skipDialogue();
            }
            if (pad.pauseEdge) {
              setScreen('PAUSED');
              soundEngine.playSfx('PAUSE');
            }
          }
        }

        if (
          engine &&
          canvas &&
          (curScreen === 'PLAYING' ||
            curScreen === 'PAUSED' ||
            curScreen === 'GAME_OVER' ||
            curScreen === 'ENDLESS_GAME_OVER' ||
            (curScreen === 'CONTROLS' && controlsReturnScreen === 'PAUSED'))
        ) {
          if (curScreen === 'PLAYING') {
            const k = keyInputRef.current;
            const t = touchInputRef.current;
            const eq = edgeQueueRef.current;
            // Keyboard, Touch, and Gamepad all work simultaneously!
            const merged: InputState = {
              ...createEmptyInput(),
              left: k.left || t.left || Boolean(pad?.left),
              right: k.right || t.right || Boolean(pad?.right),
              up: k.up || t.up || Boolean(pad?.up),
              down: k.down || t.down || Boolean(pad?.down),
              shoot: k.shoot || t.shoot || Boolean(pad?.shoot),
              jump: k.jump || t.jump || Boolean(pad?.jump),
              grenade: k.grenade || t.grenade || Boolean(pad?.grenade),
              slide: k.slide || t.slide,
              jumpPressed: eq.jump || Boolean(pad?.jumpEdge),
              grenadePressed: eq.grenade || Boolean(pad?.grenadeEdge),
              shootPressed: eq.shoot || Boolean(pad?.shootEdge),
              slidePressed: eq.slide,
            };
            eq.jump = false;
            eq.grenade = false;
            eq.shoot = false;
            eq.slide = false;

            try {
              engine.update(dt, merged);
            } catch (err) {
              console.error('[XO SLUG] Engine update error recovered:', err);
            }
          }

          const ctx = canvas.getContext('2d');
          if (ctx) {
            try {
              renderGameFrame(ctx, engine, assets);
            } catch (err) {
              console.error('[XO SLUG] Render frame error recovered:', err);
              try {
                ctx.restore();
              } catch {
                // ignore unbalanced context stack
              }
            }
          }
        }
      } catch (err) {
        console.error('[XO SLUG] Main loop error recovered:', err);
      } finally {
        if (!cancelled) {
          rafId = requestAnimationFrame(frame);
        }
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [assets, controlsReturnScreen, toggleFullscreen]);

  // 10..0 Continue Countdown on Game Over
  useEffect(() => {
    if (screen !== 'GAME_OVER') return;
    if (continueCount <= 0) {
      soundEngine.stopBgm();
      soundEngine.setAmbience('NONE');
      setScreen('LEVEL_SELECT');
      return;
    }
    const timer = window.setTimeout(() => {
      setContinueCount((c) => c - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [screen, continueCount]);

  // Save/Settings Handlers
  const handleDifficultyChange = (difficulty: Difficulty) => {
    soundEngine.unlock();
    soundEngine.playSfx('MENU_CLICK');
    setSave((prev) => {
      const next = { ...prev, difficulty };
      persistSaveData(next);
      return next;
    });
  };

  const handleUpdateBindings = (keyBindings: KeyBindings) => {
    setSave((prev) => {
      const next = { ...prev, keyBindings };
      persistSaveData(next);
      return next;
    });
  };

  const handleUpdateGamepadBindings = (gamepadBindings: GamepadBindings) => {
    setSave((prev) => {
      const next = { ...prev, gamepadBindings };
      persistSaveData(next);
      return next;
    });
  };

  const handlePadListeningChange = useCallback((listening: boolean) => {
    padListeningRef.current = listening;
  }, []);

  const handleChangeVolume = (key: 'masterVolume' | 'sfxVolume' | 'musicVolume', val: number) => {
    soundEngine.unlock();
    setSave((prev) => {
      const next = { ...prev, [key]: Math.max(0, Math.min(1, val)) };
      persistSaveData(next);
      return next;
    });
  };

  const handleToggleAllMute = () => {
    soundEngine.unlock();
    setSave((prev) => {
      const nextMute = !(prev.musicMuted && prev.sfxMuted);
      const next = { ...prev, musicMuted: nextMute, sfxMuted: nextMute };
      persistSaveData(next);
      return next;
    });
  };

  const handleToggleMusic = () => {
    soundEngine.unlock();
    soundEngine.playSfx('MENU_CLICK');
    setSave((prev) => {
      const next = { ...prev, musicMuted: !prev.musicMuted };
      persistSaveData(next);
      return next;
    });
  };

  const handleToggleSfx = () => {
    soundEngine.unlock();
    setSave((prev) => {
      const nextSfxMuted = !prev.sfxMuted;
      const next = { ...prev, sfxMuted: nextSfxMuted };
      persistSaveData(next);
      if (!nextSfxMuted) {
        // Confirm SFX works right when re-enabled!
        window.setTimeout(() => soundEngine.playSfx('MENU_CLICK'), 30);
      }
      return next;
    });
  };

  const handleChangeTouchSize = (touchControlSize: TouchControlSize) => {
    soundEngine.unlock();
    setSave((prev) => {
      const next = { ...prev, touchControlSize };
      persistSaveData(next);
      return next;
    });
  };

  const handleChangeTouchOpacity = (val: number) => {
    soundEngine.unlock();
    const touchControlOpacity = Math.max(0.15, Math.min(0.9, val));
    setSave((prev) => {
      const next = { ...prev, touchControlOpacity };
      persistSaveData(next);
      return next;
    });
  };

  const handleTouchChange = useCallback((patch: Partial<TouchInputPatch>) => {
    Object.assign(touchInputRef.current, patch);
  }, []);

  const handleTouchEdge = useCallback((action: 'jump' | 'grenade' | 'slide' | 'shoot') => {
    soundEngine.unlock();
    edgeQueueRef.current[action] = true;
    if (action === 'jump' && engineRef.current?.activeDialogue) {
      engineRef.current.skipDialogue();
    }
  }, []);

  // Up-to-date controller menu handler (A confirms, B goes back, D-pad/stick navigates, single-press edges)
  handlePadMenuRef.current = (pad: GamepadFrameState) => {
    if (!pad.connected) return;
    const anyNav =
      pad.confirmEdge ||
      pad.backEdge ||
      pad.pauseEdge ||
      pad.navLeftEdge ||
      pad.navRightEdge ||
      pad.navUpEdge ||
      pad.navDownEdge;
    if (!anyNav) return;

    switch (screen) {
      case 'TITLE': {
        if (nameModalOpen) {
          if (pad.backEdge) setNameModalOpen(false);
          break;
        }
        if (pad.navLeftEdge || pad.navUpEdge) {
          soundEngine.playSfx('MENU_MOVE');
          setPadFocusIndex((i) => (i + 6) % 7);
        } else if (pad.navRightEdge || pad.navDownEdge) {
          soundEngine.playSfx('MENU_MOVE');
          setPadFocusIndex((i) => (i + 1) % 7);
        } else if (pad.confirmEdge || pad.pauseEdge) {
          if (padFocusIndex === 0) {
            soundEngine.playSfx('MENU_CLICK');
            setSelectedLevelId(1);
            setPreserveRun(false);
            setIsPracticeRun(false);
            setScreen('LEVEL_INTRO');
          } else if (padFocusIndex === 1) {
            soundEngine.playSfx('MENU_CLICK');
            setScreen('LEVEL_SELECT');
          } else if (padFocusIndex === 2) {
            soundEngine.playSfx('MENU_CLICK');
            setScreen('LEADERBOARD');
          } else if (padFocusIndex === 3) {
            if (save.endlessUnlocked) {
              startEndlessRun();
            } else {
              soundEngine.playSfx('MENU_MOVE');
            }
          } else if (padFocusIndex === 4) {
            soundEngine.playSfx('MENU_CLICK');
            setControlsReturnScreen('TITLE');
            setScreen('CONTROLS');
          } else if (padFocusIndex === 5) {
            soundEngine.playSfx('MENU_CLICK');
            setScreen('HOW_TO_PLAY');
          } else {
            soundEngine.playSfx('MENU_CLICK');
            setNameModalOpen(true);
          }
        }
        break;
      }
      case 'LEADERBOARD': {
        if (pad.backEdge) {
          soundEngine.playSfx('MENU_CLICK');
          setScreen('TITLE');
        }
        break;
      }
      case 'HOW_TO_PLAY': {
        if (pad.backEdge || pad.confirmEdge) {
          soundEngine.playSfx('MENU_CLICK');
          setScreen('TITLE');
        }
        break;
      }
      case 'CONTROLS': {
        if (pad.backEdge) {
          soundEngine.playSfx('MENU_CLICK');
          setScreen(controlsReturnScreen);
        }
        break;
      }
      case 'LEVEL_SELECT': {
        const maxLvl = Math.max(1, save.unlockedLevel);
        if (pad.navLeftEdge || pad.navUpEdge) {
          soundEngine.playSfx('MENU_MOVE');
          setPadFocusedLevel((l) => (l <= 1 ? maxLvl : l - 1));
        } else if (pad.navRightEdge || pad.navDownEdge) {
          soundEngine.playSfx('MENU_MOVE');
          setPadFocusedLevel((l) => (l >= maxLvl ? 1 : l + 1));
        } else if (pad.confirmEdge || pad.pauseEdge) {
          soundEngine.playSfx('MENU_CLICK');
          const target = Math.max(1, Math.min(maxLvl, padFocusedLevel));
          setSelectedLevelId(target);
          setPreserveRun(false);
          setIsPracticeRun(true);
          setScreen('LEVEL_INTRO');
        } else if (pad.backEdge) {
          soundEngine.playSfx('MENU_CLICK');
          setScreen('TITLE');
        }
        break;
      }
      case 'LEVEL_INTRO': {
        if (pad.confirmEdge || pad.pauseEdge) {
          deployLevel(selectedLevelId, preserveRun, isPracticeRun);
        } else if (pad.backEdge) {
          soundEngine.playSfx('MENU_CLICK');
          setScreen('LEVEL_SELECT');
        }
        break;
      }
      case 'PAUSED': {
        if (pauseConfirmRestart) {
          if (pad.navLeftEdge || pad.navRightEdge || pad.navUpEdge || pad.navDownEdge) {
            soundEngine.playSfx('MENU_MOVE');
            setPadFocusIndex((i) => (i === 0 ? 1 : 0));
          } else if (pad.confirmEdge) {
            if (padFocusIndex === 0) {
              soundEngine.playSfx('MENU_CLICK');
              setPauseConfirmRestart(false);
              engineRef.current?.restartCurrentLevel();
              setScreen('PLAYING');
            } else {
              soundEngine.playSfx('MENU_CLICK');
              setPauseConfirmRestart(false);
              setPadFocusIndex(0);
            }
          } else if (pad.backEdge || pad.pauseEdge) {
            soundEngine.playSfx('MENU_CLICK');
            setPauseConfirmRestart(false);
            setPadFocusIndex(0);
          }
        } else {
          if (pad.navUpEdge || pad.navLeftEdge) {
            soundEngine.playSfx('MENU_MOVE');
            setPadFocusIndex((i) => (i + 5) % 6);
          } else if (pad.navDownEdge || pad.navRightEdge) {
            soundEngine.playSfx('MENU_MOVE');
            setPadFocusIndex((i) => (i + 1) % 6);
          } else if (pad.backEdge || pad.pauseEdge) {
            soundEngine.playSfx('PAUSE');
            setScreen('PLAYING');
          } else if (pad.confirmEdge) {
            if (padFocusIndex === 0) {
              soundEngine.playSfx('PAUSE');
              setScreen('PLAYING');
            } else if (padFocusIndex === 1) {
              soundEngine.playSfx('MENU_CLICK');
              setPauseConfirmRestart(true);
              setPadFocusIndex(0);
            } else if (padFocusIndex === 2) {
              soundEngine.playSfx('MENU_CLICK');
              setControlsReturnScreen('PAUSED');
              setScreen('CONTROLS');
            } else if (padFocusIndex === 3) {
              handleToggleMusic();
            } else if (padFocusIndex === 4) {
              handleToggleSfx();
            } else {
              soundEngine.stopBgm();
              soundEngine.setAmbience('NONE');
              setScreen('LEVEL_SELECT');
            }
          }
        }
        break;
      }
      case 'LEVEL_CLEAR': {
        if (pad.navLeftEdge || pad.navRightEdge || pad.navUpEdge || pad.navDownEdge) {
          soundEngine.playSfx('MENU_MOVE');
          setPadFocusIndex((i) => (i === 0 ? 1 : 0));
        } else if (pad.confirmEdge || pad.pauseEdge) {
          soundEngine.playSfx('MENU_CLICK');
          if (padFocusIndex === 0 && levelClearStats) {
            const nextId = Math.min(6, levelClearStats.levelId + 1);
            setSelectedLevelId(nextId);
            setPreserveRun(true);
            setScreen('LEVEL_INTRO');
          } else {
            soundEngine.stopBgm();
            soundEngine.setAmbience('NONE');
            setScreen('LEVEL_SELECT');
          }
        } else if (pad.backEdge) {
          soundEngine.stopBgm();
          soundEngine.setAmbience('NONE');
          setScreen('LEVEL_SELECT');
        }
        break;
      }
      case 'GAME_OVER': {
        if (pad.navLeftEdge || pad.navRightEdge || pad.navUpEdge || pad.navDownEdge) {
          soundEngine.playSfx('MENU_MOVE');
          setPadFocusIndex((i) => (i === 0 ? 1 : 0));
        } else if (pad.confirmEdge || pad.pauseEdge) {
          soundEngine.playSfx('MENU_CLICK');
          if (padFocusIndex === 0) {
            engineRef.current?.continueFromGameOver();
            setScreen('PLAYING');
          } else {
            soundEngine.stopBgm();
            soundEngine.setAmbience('NONE');
            setScreen('LEVEL_SELECT');
          }
        } else if (pad.backEdge) {
          soundEngine.stopBgm();
          soundEngine.setAmbience('NONE');
          setScreen('LEVEL_SELECT');
        }
        break;
      }
      case 'ENDLESS_GAME_OVER': {
        if (pad.navLeftEdge || pad.navUpEdge) {
          soundEngine.playSfx('MENU_MOVE');
          setPadFocusIndex((i) => (i + 2) % 3);
        } else if (pad.navRightEdge || pad.navDownEdge) {
          soundEngine.playSfx('MENU_MOVE');
          setPadFocusIndex((i) => (i + 1) % 3);
        } else if (pad.confirmEdge || pad.pauseEdge) {
          if (padFocusIndex === 0) {
            startEndlessRun();
          } else if (padFocusIndex === 1) {
            soundEngine.playSfx('MENU_CLICK');
            soundEngine.stopBgm();
            soundEngine.setAmbience('NONE');
            setScreen('TITLE');
          } else {
            setEndlessShareSeq((s) => s + 1);
          }
        } else if (pad.backEdge) {
          soundEngine.playSfx('MENU_CLICK');
          soundEngine.stopBgm();
          soundEngine.setAmbience('NONE');
          setScreen('TITLE');
        }
        break;
      }
      case 'VICTORY': {
        if (pad.navLeftEdge || pad.navUpEdge) {
          soundEngine.playSfx('MENU_MOVE');
          setPadFocusIndex((i) => (i + 2) % 3);
        } else if (pad.navRightEdge || pad.navDownEdge) {
          soundEngine.playSfx('MENU_MOVE');
          setPadFocusIndex((i) => (i + 1) % 3);
        } else if (pad.confirmEdge || pad.pauseEdge) {
          if (padFocusIndex === 2) {
            startEndlessRun();
          }
        } else if (pad.backEdge) {
          soundEngine.stopBgm();
          soundEngine.setAmbience('NONE');
          setScreen('TITLE');
        }
        break;
      }
    }
  };

  if (!assets) {
    return (
      <div className="w-screen h-screen bg-[#090A10] flex flex-col items-center justify-center p-6">
        <div className="font-pixel text-lg sm:text-2xl text-[#D0FA49] mb-4">XO SLUG</div>
        <div className="w-72 h-4 bg-[#181B2C] border-2 border-[#FF87A6] p-0.5">
          <div
            className="h-full bg-[#D0FA49] transition-[width] duration-100"
            style={{ width: `${loadPct}%` }}
          />
        </div>
        <div className="mt-3 font-pixel text-[10px] text-[#94A3B8] tabular-nums">
          LOADING ASSETS &amp; AUDIO {loadPct}%
        </div>
      </div>
    );
  }

  const showCanvas =
    screen === 'PLAYING' ||
    screen === 'PAUSED' ||
    screen === 'GAME_OVER' ||
    screen === 'ENDLESS_GAME_OVER' ||
    (screen === 'CONTROLS' && controlsReturnScreen === 'PAUSED');

  // Choose the active level background for the dark blurred outer letterbox backdrop
  const backdropLevelId =
    screen === 'VICTORY'
      ? 6
      : screen === 'PLAYING' ||
          screen === 'PAUSED' ||
          screen === 'GAME_OVER' ||
          screen === 'ENDLESS_GAME_OVER' ||
          screen === 'LEVEL_CLEAR'
        ? (hud?.levelId ?? selectedLevelId)
        : screen === 'LEVEL_INTRO'
          ? selectedLevelId
          : screen === 'CONTROLS' && controlsReturnScreen === 'PAUSED'
            ? (hud?.levelId ?? selectedLevelId)
            : 1;
  const backdropBgKey = (LEVELS[backdropLevelId - 1]?.bgKey ?? 'bg1') as keyof typeof ASSET_URLS;
  const backdropBgUrl = ASSET_URLS[backdropBgKey] ?? ASSET_URLS.bg1;

  const showTouchControls = screen === 'PLAYING' && isTouchDevice && !gamepadName;
  const isMobileFullBleed = isMobilePhone && !isPortraitMobile;

  return (
    <main className="relative w-screen h-[100dvh] bg-[#07080D] flex items-center justify-center overflow-hidden">
      {/* Dark blurred copy of current level background filling any letterbox sidebars (desktop/tablet) */}
      {!isMobileFullBleed && (
        <>
          <img
            src={backdropBgUrl}
            alt=""
            aria-hidden="true"
            className="pointer-events-none select-none fixed inset-0 w-full h-full object-cover scale-110 blur-xl brightness-[0.26] saturate-125"
            referrerPolicy="no-referrer"
          />
          <div className="pointer-events-none fixed inset-0 bg-[#05060B]/45" />
        </>
      )}

      {isPortraitMobile && (
        <div
          className="fixed inset-0 z-[100] bg-[#090A10]/98 flex flex-col items-center justify-center p-6 text-center select-none"
          style={{
            paddingTop: 'max(24px, env(safe-area-inset-top))',
            paddingBottom: 'max(24px, env(safe-area-inset-bottom))',
            paddingLeft: 'max(24px, env(safe-area-inset-left))',
            paddingRight: 'max(24px, env(safe-area-inset-right))',
          }}
        >
          <div className="mb-5 flex items-center justify-center">
            <svg
              width="76"
              height="76"
              viewBox="0 0 76 76"
              fill="none"
              className="animate-phone-rotate text-[#D0FA49]"
              aria-hidden="true"
            >
              <rect
                x="22"
                y="10"
                width="32"
                height="56"
                rx="5"
                stroke="currentColor"
                strokeWidth="3"
                fill="rgba(208, 250, 73, 0.08)"
              />
              <line x1="34" y1="59" x2="42" y2="59" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              <path
                d="M14 34C14 23 20 15 28 11"
                stroke="#18DAEB"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray="3 3"
              />
              <path d="M10 30L14 36L19 31" stroke="#18DAEB" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div className="font-pixel text-sm text-[#D0FA49] leading-relaxed tracking-wide">
            Rotate your phone to play
          </div>
        </div>
      )}

      {/* Full-Viewport Crisp Pixel Cabinet (16:9 on desktop, edge-to-edge full screen on mobile phones in landscape) */}
      <div
        className={`relative z-10 bg-[#0D0E16] overflow-hidden ${
          isMobileFullBleed ? 'w-full h-full' : 'shadow-[0_0_50px_rgba(0,0,0,0.92)]'
        }`}
        style={
          isMobileFullBleed
            ? { width: '100vw', height: '100dvh' }
            : {
                width: `${viewportSize.width}px`,
                height: `${viewportSize.height}px`,
              }
        }
      >
        <canvas
          ref={canvasRef}
          width={INTERNAL_WIDTH}
          height={INTERNAL_HEIGHT}
          className={`w-full h-full block pixelated ${showCanvas ? 'block' : 'hidden'}`}
        />

        {/* Short per-level loading overlay (only shown if player enters a level before background load finishes) */}
        {loadingLevelMsg && (
          <div className="absolute inset-0 z-[70] bg-[#090A10]/90 flex flex-col items-center justify-center p-4 select-none">
            <div className="font-pixel text-sm sm:text-base text-[#D0FA49] animate-pulse tracking-wider">
              {loadingLevelMsg}
            </div>
          </div>
        )}

        {/* ACTIVE GAME HUD + MOBILE TOUCH CONTROLS */}
        {(screen === 'PLAYING' || screen === 'PAUSED' || screen === 'GAME_OVER') && hud && (
          <>
            <GameHUD
              hud={hud}
              assets={assets}
              roosterIconUrl={roosterIconUrl}
              jumpKeyLabel={formatKeyCode(save.keyBindings.jump)}
              muted={save.musicMuted && save.sfxMuted}
              isFullscreen={isFullscreen}
              isMobileLayout={isMobilePhone}
              onToggleMute={handleToggleAllMute}
              onToggleFullscreen={toggleFullscreen}
              onPause={() => {
                soundEngine.playSfx('PAUSE');
                setScreen(screen === 'PAUSED' ? 'PLAYING' : 'PAUSED');
              }}
              onSkipDialogue={() => {
                engineRef.current?.skipDialogue();
              }}
            />
            {showTouchControls && (
              <div data-touch-controls="true" className="contents">
                <TouchControls
                  size={save.touchControlSize}
                  opacity={save.touchControlOpacity}
                  onChange={handleTouchChange}
                  onEdgeTrigger={handleTouchEdge}
                />
              </div>
            )}
          </>
        )}

        {/* Small faded bottom-left creator credit during gameplay (hidden under left D-pad on touch devices) */}
        {screen === 'PLAYING' && !showTouchControls && (
          <a
            href={CREATOR_X_URL}
            target="_blank"
            rel="noopener noreferrer"
            tabIndex={-1}
            onClick={() => {
              setScreen('PAUSED');
              soundEngine.playSfx('PAUSE');
            }}
            className="absolute bottom-1.5 left-2 z-20 font-silk text-[9px] sm:text-[10px] text-[#E2E8F0] opacity-45 hover:opacity-95 hover:text-[#FF7AB8] drop-shadow-[0_1px_0_#090A10] transition-opacity cursor-pointer"
          >
            Made by @NitinkashyapSTR
          </a>
        )}

        {/* TITLE SCREEN */}
        {screen === 'TITLE' && (
          <>
            <TitleScreen
              assets={assets}
              save={save}
              playerName={playerName}
              gamepadName={gamepadName}
              padFocusIndex={padFocusIndex}
              onSelectDifficulty={handleDifficultyChange}
              onStartMission={() => {
                soundEngine.unlock();
                soundEngine.playSfx('MENU_CLICK');
                setSelectedLevelId(1);
                setPreserveRun(false);
                setIsPracticeRun(false);
                setScreen('LEVEL_INTRO');
              }}
              onOpenMap={() => {
                soundEngine.unlock();
                soundEngine.playSfx('MENU_CLICK');
                setScreen('LEVEL_SELECT');
              }}
              onOpenLeaderboard={() => {
                soundEngine.unlock();
                soundEngine.playSfx('MENU_CLICK');
                setScreen('LEADERBOARD');
              }}
              onStartEndless={startEndlessRun}
              onOpenControls={() => {
                soundEngine.unlock();
                soundEngine.playSfx('MENU_CLICK');
                setControlsReturnScreen('TITLE');
                setScreen('CONTROLS');
              }}
              onOpenHowToPlay={() => {
                soundEngine.unlock();
                soundEngine.playSfx('MENU_CLICK');
                setScreen('HOW_TO_PLAY');
              }}
              onOpenNameModal={() => {
                soundEngine.unlock();
                soundEngine.playSfx('MENU_CLICK');
                setNameModalOpen(true);
              }}
            />
            {nameModalOpen && (
              <NameModal
                currentName={playerName}
                onSave={(newName) => {
                  setPlayerName(newName);
                  persistPlayerName(newName);
                  void syncPlayerNameToLeaderboard(playerId, newName);
                  setNameModalOpen(false);
                }}
                onClose={() => {
                  soundEngine.playSfx('MENU_CLICK');
                  setNameModalOpen(false);
                }}
              />
            )}
          </>
        )}

        {/* WORLD LEADERBOARD */}
        {screen === 'LEADERBOARD' && (
          <LeaderboardScreen
            initialMode={save.difficulty}
            playerId={playerId}
            playerName={playerName}
            onBack={() => {
              soundEngine.playSfx('MENU_CLICK');
              setScreen('TITLE');
            }}
          />
        )}

        {/* CONTROLS REMAP SCREEN (KEYBOARD + CONTROLLER TABS + LIVE DEBUG) */}
        {screen === 'CONTROLS' && (
          <div className="absolute inset-0 z-40">
            <ControlsScreen
              bindings={save.keyBindings}
              gamepadBindings={save.gamepadBindings}
              gamepadDebug={gamepadDebug}
              padCapturedEvent={padCapturedEvent}
              onUpdateBindings={handleUpdateBindings}
              onUpdateGamepadBindings={handleUpdateGamepadBindings}
              onPadListeningChange={handlePadListeningChange}
              onBack={() => {
                soundEngine.playSfx('MENU_CLICK');
                setScreen(controlsReturnScreen);
              }}
            />
          </div>
        )}

        {/* HOW TO PLAY */}
        {screen === 'HOW_TO_PLAY' && (
          <HowToPlayScreen
            bindings={save.keyBindings}
            onBack={() => {
              soundEngine.playSfx('MENU_CLICK');
              setScreen('TITLE');
            }}
          />
        )}

        {/* LEVEL SELECT CAMPAIGN MAP */}
        {screen === 'LEVEL_SELECT' && (
          <LevelSelectScreen
            save={save}
            gamepadConnected={Boolean(gamepadName)}
            padFocusedLevel={padFocusedLevel}
            onSelectLevel={(id) => {
              soundEngine.unlock();
              soundEngine.playSfx('MENU_CLICK');
              setSelectedLevelId(id);
              setPreserveRun(false);
              setIsPracticeRun(true);
              setScreen('LEVEL_INTRO');
            }}
            onBack={() => {
              soundEngine.playSfx('MENU_CLICK');
              setScreen('TITLE');
            }}
          />
        )}

        {/* LEVEL INTRO CARD (WITH 1..6 SKULLS) */}
        {screen === 'LEVEL_INTRO' && (
          <LevelIntroScreen
            levelId={selectedLevelId}
            difficulty={save.difficulty}
            onDeploy={() => deployLevel(selectedLevelId, preserveRun, isPracticeRun)}
          />
        )}

        {/* LEVEL CLEAR SCREEN */}
        {screen === 'LEVEL_CLEAR' && levelClearStats && (
          <LevelClearScreen
            assets={assets}
            stats={levelClearStats}
            gamepadConnected={Boolean(gamepadName)}
            padFocusIndex={padFocusIndex}
            onNextLevel={() => {
              const nextId = Math.min(6, levelClearStats.levelId + 1);
              setSelectedLevelId(nextId);
              setPreserveRun(true);
              setScreen('LEVEL_INTRO');
            }}
            onMap={() => {
              soundEngine.stopBgm();
              soundEngine.setAmbience('NONE');
              setScreen('LEVEL_SELECT');
            }}
          />
        )}

        {/* PAUSE MENU */}
        {screen === 'PAUSED' && (
          <PauseOverlay
            save={save}
            gamepadConnected={Boolean(gamepadName)}
            padFocusIndex={padFocusIndex}
            confirmRestart={pauseConfirmRestart}
            onSetConfirmRestart={(v) => {
              setPauseConfirmRestart(v);
              setPadFocusIndex(0);
            }}
            onResume={() => {
              soundEngine.playSfx('PAUSE');
              setScreen('PLAYING');
            }}
            onRestart={() => {
              soundEngine.playSfx('MENU_CLICK');
              engineRef.current?.restartCurrentLevel();
              setScreen('PLAYING');
            }}
            onOpenControls={() => {
              soundEngine.playSfx('MENU_CLICK');
              setControlsReturnScreen('PAUSED');
              setScreen('CONTROLS');
            }}
            onChangeVolume={handleChangeVolume}
            onToggleMusic={handleToggleMusic}
            onToggleSfx={handleToggleSfx}
            onChangeTouchSize={handleChangeTouchSize}
            onChangeTouchOpacity={handleChangeTouchOpacity}
            onQuitToMap={() => {
              soundEngine.stopBgm();
              soundEngine.setAmbience('NONE');
              setScreen('LEVEL_SELECT');
            }}
          />
        )}

        {/* GAME OVER WITH 10..0 CONTINUE COUNTDOWN (RESTARTS CURRENT LEVEL FROM START) */}
        {screen === 'GAME_OVER' && (
          <GameOverScreen
            countdown={continueCount}
            score={gameOverInfo.score}
            levelId={gameOverInfo.levelId}
            gamepadConnected={Boolean(gamepadName)}
            padFocusIndex={padFocusIndex}
            onContinue={() => {
              soundEngine.unlock();
              soundEngine.playSfx('MENU_CLICK');
              engineRef.current?.continueFromGameOver();
              setScreen('PLAYING');
            }}
            onGiveUp={() => {
              soundEngine.stopBgm();
              soundEngine.setAmbience('NONE');
              setScreen('LEVEL_SELECT');
            }}
          />
        )}

        {/* ENDLESS RUN GAME OVER SCREEN */}
        {screen === 'ENDLESS_GAME_OVER' && (
          <EndlessGameOverScreen
            wave={endlessGameOverInfo.wave}
            score={endlessGameOverInfo.score}
            bestScore={save.endlessBestScore}
            bestWave={save.endlessBestWave}
            isNewBest={endlessGameOverInfo.isNewBest}
            gamepadConnected={Boolean(gamepadName)}
            padFocusIndex={padFocusIndex}
            shareSeq={endlessShareSeq}
            onRetry={startEndlessRun}
            onMainMenu={() => {
              soundEngine.playSfx('MENU_CLICK');
              soundEngine.stopBgm();
              soundEngine.setAmbience('NONE');
              setScreen('TITLE');
            }}
          />
        )}

        {/* FINAL VICTORY CARD (AFTER RUG LORD DIES, BEFORE ENDLESS RUN) */}
        {screen === 'VICTORY' && victoryStats && (
          <VictoryCardScreen
            assets={assets}
            stats={victoryStats}
            playerId={playerId}
            playerName={playerName}
            isMobile={isMobilePhone || isTouchDevice}
            gamepadConnected={Boolean(gamepadName)}
            padFocusIndex={padFocusIndex}
            onContinueToEndless={startEndlessRun}
          />
        )}
        {/* Persistent Trade on XO button (centered out of thumb corners during mobile touch play) */}
        <a
          href="https://app.xo.market/?r=nitinkashyapstr"
          target="_blank"
          rel="noopener noreferrer"
          tabIndex={-1}
          onClick={() => {
            if (screenRef.current === 'PLAYING') {
              setScreen('PAUSED');
              soundEngine.playSfx('PAUSE');
            }
          }}
          style={
            showTouchControls
              ? { bottom: 'max(4px, env(safe-area-inset-bottom))' }
              : isMobileFullBleed
                ? {
                    bottom: 'max(6px, env(safe-area-inset-bottom))',
                    right: 'max(8px, env(safe-area-inset-right))',
                  }
                : undefined
          }
          className={`absolute z-50 flex items-center gap-1.5 bg-[#FF7AB8] text-[#090A10] border-2 border-[#090A10] font-pixel leading-none tracking-tight animate-xo-pulse hover:brightness-110 active:translate-y-[2px] transition-transform cursor-pointer select-none whitespace-nowrap ${
            showTouchControls
              ? 'left-1/2 -translate-x-1/2 px-1.5 py-0.5 text-[7px] opacity-80'
              : 'bottom-1.5 right-2 px-2 py-1 sm:px-2.5 sm:py-1 text-[8px] sm:text-[9px]'
          }`}
          aria-label="Trade on XO"
        >
          <span className="bg-white border border-[#090A10] px-1 py-0.5 flex items-center justify-center shrink-0">
            <img
              src={ASSET_URLS.logo}
              alt=""
              className={`${showTouchControls ? 'h-2' : 'h-2.5 sm:h-3'} w-auto pixelated block`}
              referrerPolicy="no-referrer"
            />
          </span>
          <span>Trade on XO</span>
        </a>
      </div>
    </main>
  );
}
