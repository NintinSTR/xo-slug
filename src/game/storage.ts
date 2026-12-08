import {
  DEFAULT_GAMEPAD_BINDINGS,
  DEFAULT_KEY_BINDINGS,
  Difficulty,
  GamepadBindings,
  KeyBindings,
  SaveData,
  TouchControlSize,
} from './types';

const STORAGE_KEY = 'xo_slug_rug_pull_rumble_save_v2';

const DEFAULT_SAVE: SaveData = {
  unlockedLevel: 1,
  completedLevels: [],
  bestScores: {},
  bestTotalScore: 0,
  bestChicks: 0,
  difficulty: 'NORMAL',
  masterVolume: 0.85,
  sfxVolume: 0.9,
  musicVolume: 0.7,
  musicMuted: false,
  sfxMuted: false,
  voiceEnabled: true,
  keyBindings: { ...DEFAULT_KEY_BINDINGS },
  gamepadBindings: { ...DEFAULT_GAMEPAD_BINDINGS },
  endlessUnlocked: false,
  endlessBestScore: 0,
  endlessBestWave: 0,
  touchControlSize: 'MEDIUM',
  touchControlOpacity: 0.4,
};

function sanitizeBindings(raw: unknown): KeyBindings {
  const result: KeyBindings = { ...DEFAULT_KEY_BINDINGS };
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    (Object.keys(DEFAULT_KEY_BINDINGS) as (keyof KeyBindings)[]).forEach((k) => {
      if (typeof obj[k] === 'string' && (obj[k] as string).length > 0) {
        result[k] = obj[k] as string;
      }
    });
  }
  return result;
}

function sanitizeGamepadBindings(raw: unknown): GamepadBindings {
  const result: GamepadBindings = { ...DEFAULT_GAMEPAD_BINDINGS };
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    (Object.keys(DEFAULT_GAMEPAD_BINDINGS) as (keyof GamepadBindings)[]).forEach((k) => {
      const val = obj[k];
      if (typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= 64) {
        result[k] = val;
      }
    });
  }
  return result;
}

export function loadSaveData(): SaveData {
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ||
      window.localStorage.getItem('xo_slug_rug_pull_rumble_save_v1');
    if (!raw) {
      return {
        ...DEFAULT_SAVE,
        keyBindings: { ...DEFAULT_KEY_BINDINGS },
        gamepadBindings: { ...DEFAULT_GAMEPAD_BINDINGS },
      };
    }
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const clamp01 = (v: unknown, fb: number) =>
      typeof v === 'number' && !Number.isNaN(v) ? Math.max(0, Math.min(1, v)) : fb;

    const completedLevels = Array.isArray(parsed.completedLevels) ? parsed.completedLevels : [];
    const endlessUnlocked = Boolean(parsed.endlessUnlocked) || completedLevels.includes(6);

    return {
      unlockedLevel: Math.max(1, Math.min(6, parsed.unlockedLevel ?? 1)),
      completedLevels,
      bestScores: parsed.bestScores && typeof parsed.bestScores === 'object' ? parsed.bestScores : {},
      bestTotalScore: typeof parsed.bestTotalScore === 'number' ? parsed.bestTotalScore : 0,
      bestChicks: typeof parsed.bestChicks === 'number' ? parsed.bestChicks : 0,
      difficulty: (['EASY', 'NORMAL', 'HARD'] as Difficulty[]).includes(parsed.difficulty as Difficulty)
        ? (parsed.difficulty as Difficulty)
        : 'NORMAL',
      masterVolume: clamp01(parsed.masterVolume, DEFAULT_SAVE.masterVolume),
      sfxVolume: clamp01(parsed.sfxVolume, DEFAULT_SAVE.sfxVolume),
      musicVolume: clamp01(parsed.musicVolume, DEFAULT_SAVE.musicVolume),
      musicMuted: Boolean(parsed.musicMuted),
      sfxMuted: Boolean(parsed.sfxMuted),
      voiceEnabled: parsed.voiceEnabled !== undefined ? Boolean(parsed.voiceEnabled) : true,
      keyBindings: sanitizeBindings(parsed.keyBindings),
      gamepadBindings: sanitizeGamepadBindings(parsed.gamepadBindings),
      endlessUnlocked,
      endlessBestScore: typeof parsed.endlessBestScore === 'number' && parsed.endlessBestScore >= 0 ? parsed.endlessBestScore : 0,
      endlessBestWave: typeof parsed.endlessBestWave === 'number' && parsed.endlessBestWave >= 0 ? parsed.endlessBestWave : 0,
      touchControlSize: (['SMALL', 'MEDIUM', 'LARGE'] as TouchControlSize[]).includes(
        parsed.touchControlSize as TouchControlSize
      )
        ? (parsed.touchControlSize as TouchControlSize)
        : DEFAULT_SAVE.touchControlSize,
      touchControlOpacity:
        typeof parsed.touchControlOpacity === 'number' && !Number.isNaN(parsed.touchControlOpacity)
          ? Math.max(0.15, Math.min(0.9, parsed.touchControlOpacity))
          : DEFAULT_SAVE.touchControlOpacity,
    };
  } catch {
    return {
      ...DEFAULT_SAVE,
      keyBindings: { ...DEFAULT_KEY_BINDINGS },
      gamepadBindings: { ...DEFAULT_GAMEPAD_BINDINGS },
    };
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordLevelCompletion(
  current: SaveData,
  levelId: number,
  score: number,
  totalChicks: number
): SaveData {
  const completedSet = new Set(current.completedLevels);
  completedSet.add(levelId);
  const nextUnlocked = Math.min(6, Math.max(current.unlockedLevel, levelId + 1));
  const prevBest = current.bestScores[levelId] ?? 0;
  const updated: SaveData = {
    ...current,
    unlockedLevel: nextUnlocked,
    completedLevels: Array.from(completedSet).sort((a, b) => a - b),
    bestScores: {
      ...current.bestScores,
      [levelId]: Math.max(prevBest, score),
    },
    bestTotalScore: Math.max(current.bestTotalScore, score),
    bestChicks: Math.max(current.bestChicks, totalChicks),
    endlessUnlocked: current.endlessUnlocked || levelId === 6,
  };
  persistSaveData(updated);
  return updated;
}

export function unlockEndlessRun(current: SaveData): SaveData {
  if (current.endlessUnlocked) return current;
  const updated: SaveData = {
    ...current,
    endlessUnlocked: true,
  };
  persistSaveData(updated);
  return updated;
}

export function recordEndlessResult(
  current: SaveData,
  score: number,
  wave: number
): { updated: SaveData; isNewBest: boolean } {
  const isNewBest = score > current.endlessBestScore || (score === current.endlessBestScore && wave > current.endlessBestWave);
  const updated: SaveData = {
    ...current,
    endlessBestScore: Math.max(current.endlessBestScore, score),
    endlessBestWave: Math.max(current.endlessBestWave, wave),
  };
  persistSaveData(updated);
  return { updated, isNewBest };
}
