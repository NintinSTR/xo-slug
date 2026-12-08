export const INTERNAL_WIDTH = 480;
export const INTERNAL_HEIGHT = 270;
export const GROUND_Y = 236;
export const GRAVITY = 880;

export type Difficulty = 'EASY' | 'NORMAL' | 'HARD';

export type ScreenMode =
  | 'TITLE'
  | 'LEADERBOARD'
  | 'HOW_TO_PLAY'
  | 'CONTROLS'
  | 'LEVEL_SELECT'
  | 'LEVEL_INTRO'
  | 'PLAYING'
  | 'PAUSED'
  | 'LEVEL_CLEAR'
  | 'GAME_OVER'
  | 'ENDLESS_GAME_OVER'
  | 'VICTORY';

export interface VictoryRunStats {
  score: number;
  chicks: number;
  elapsedSec: number;
  totalTimeMs: number;
  levelTimesMs: number[];
  enemiesDestroyed: number;
  bossesDestroyed: number;
  ammoFired: number;
  bombsUsed: number;
  livesLost: number;
  mode: Difficulty;
  isPractice: boolean;
  date: string;
}

export type LevelSection =
  | 'TRAVEL_A'
  | 'MINI_BOSS_INTRO'
  | 'MINI_BOSS'
  | 'TRAVEL_B'
  | 'BIG_BOSS_INTRO'
  | 'BIG_BOSS'
  | 'BOSS_DEFEAT'
  | 'LEVEL_CLEAR';

export type WeaponType = 'PISTOL' | 'H' | 'F' | 'R' | 'S';

export type EnemyKind =
  | 'BEAR_SOLDIER'
  | 'SHIELD_BEAR'
  | 'BAZOOKA_BEAR'
  | 'JETPACK_BEAR'
  | 'RUG_DRONE'
  | 'MINI_TANK';

export type PickupKind =
  | 'CRATE_H'
  | 'CRATE_F'
  | 'CRATE_R'
  | 'CRATE_S'
  | 'GRENADES'
  | 'GOLD_COIN'
  | 'XO_TOKEN'
  | 'HEALTH_EGG'
  | 'EXTRA_LIFE';

export type ControlAction =
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'jump'
  | 'shoot'
  | 'grenade'
  | 'pause';

export type KeyBindings = Record<ControlAction, string>;

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  up: 'ArrowUp',
  down: 'ArrowDown',
  jump: 'KeyZ',
  shoot: 'KeyX',
  grenade: 'KeyC',
  pause: 'Escape',
};

// Always-available secondary WASD + J/K/L set (plus Space/Enter convenience)
export const SECONDARY_KEY_BINDINGS: Record<ControlAction, string[]> = {
  left: ['KeyA'],
  right: ['KeyD'],
  up: ['KeyW'],
  down: ['KeyS'],
  jump: ['KeyK', 'Space'],
  shoot: ['KeyJ'],
  grenade: ['KeyL'],
  pause: ['Enter'],
};

export type GamepadAction =
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'jump'
  | 'shoot'
  | 'shootAlt'
  | 'grenade'
  | 'pause';

export type GamepadBindings = Record<GamepadAction, number>;

export const DEFAULT_GAMEPAD_BINDINGS: GamepadBindings = {
  left: 14,     // D-Pad Left
  right: 15,    // D-Pad Right
  up: 12,       // D-Pad Up
  down: 13,     // D-Pad Down
  jump: 0,      // A / Button 0 (also Menu Confirm)
  shoot: 2,     // X / Button 2 (hold to keep firing)
  shootAlt: 7,  // RT / Button 7 (also Shoot)
  grenade: 1,   // B / Button 1 (also Menu Back)
  pause: 9,     // Start / Button 9
};

export function formatGamepadButton(index: number): string {
  const stdNames: Record<number, string> = {
    0: 'A (BTN 0)',
    1: 'B (BTN 1)',
    2: 'X (BTN 2)',
    3: 'Y (BTN 3)',
    4: 'LB (BTN 4)',
    5: 'RB (BTN 5)',
    6: 'LT (BTN 6)',
    7: 'RT (BTN 7)',
    8: 'SELECT (BTN 8)',
    9: 'START (BTN 9)',
    10: 'L3 (BTN 10)',
    11: 'R3 (BTN 11)',
    12: 'D-UP (BTN 12)',
    13: 'D-DOWN (BTN 13)',
    14: 'D-LEFT (BTN 14)',
    15: 'D-RIGHT (BTN 15)',
  };
  return stdNames[index] ?? `BTN ${index}`;
}

export interface SpriteRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DifficultyConfig {
  label: string;
  enemyHpMult: number;
  bossHpMult: number;
  bulletSpeedMult: number;
  spawnRateMult: number;
  startLives: number;
}

export const DIFFICULTY_CONFIGS: Record<Difficulty, DifficultyConfig> = {
  EASY: {
    label: 'EASY',
    enemyHpMult: 0.8,
    bossHpMult: 0.78,
    bulletSpeedMult: 0.82,
    spawnRateMult: 0.8,
    startLives: 5,
  },
  NORMAL: {
    label: 'NORMAL',
    enemyHpMult: 1.0,
    bossHpMult: 1.0,
    bulletSpeedMult: 1.0,
    spawnRateMult: 1.0,
    startLives: 3,
  },
  HARD: {
    label: 'HARD',
    enemyHpMult: 1.35,
    bossHpMult: 1.3,
    bulletSpeedMult: 1.24,
    spawnRateMult: 1.25,
    startLives: 3,
  },
};

export interface LevelDefinition {
  id: number;
  name: string;
  subtitle: string;
  difficultySkulls: number;
  bgKey: string;
  miniBossName: string;
  miniBossHp: number;
  bossName: string;
  bossKey: string;
  bossHp: number;
  bossPhases: number;
  weakPointHint: string;
  hasTankInTravelB: boolean;
  travelALength: number;
  travelBLength: number;
  enemyPoolA: EnemyKind[];
  enemyPoolB: EnemyKind[];
  envEffect: 'CITY_FIRE' | 'RAIN' | 'DESERT_HEAT' | 'ICE_BLIZZARD' | 'SKY_WIND' | 'VOLCANO';
  accentColor: string;
  mapX: number;
  mapY: number;
}

export type TouchControlSize = 'SMALL' | 'MEDIUM' | 'LARGE';

export interface SaveData {
  unlockedLevel: number;
  completedLevels: number[];
  bestScores: Record<number, number>;
  bestTotalScore: number;
  bestChicks: number;
  difficulty: Difficulty;
  masterVolume: number; // 0..1
  sfxVolume: number; // 0..1
  musicVolume: number; // 0..1
  musicMuted: boolean;
  sfxMuted: boolean;
  voiceEnabled: boolean;
  keyBindings: KeyBindings;
  gamepadBindings: GamepadBindings;
  endlessUnlocked: boolean;
  endlessBestScore: number;
  endlessBestWave: number;
  touchControlSize: TouchControlSize;
  touchControlOpacity: number; // 0.15..0.90 (default 0.40)
}

export interface InputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  shoot: boolean;
  jump: boolean;
  grenade: boolean;
  slide: boolean;
  jumpPressed: boolean;
  grenadePressed: boolean;
  shootPressed: boolean;
  slidePressed: boolean;
}

export type DialogueSpeaker =
  | 'COMMAND'
  | 'DEEK'
  | 'FUD_CRAB'
  | 'LIQUIDATOR_WHALE'
  | 'CAPTAIN_BEAR'
  | 'GAS_GUZZLER'
  | 'ICE_BEAR'
  | 'ZEPPELIN'
  | 'RUG_LORD';

export interface ActiveDialogue {
  speaker: DialogueSpeaker;
  speakerName: string;
  fullText: string;
  visibleChars: number;
  charTimer: number;
  autoAdvanceTimer: number;
  doneTyping: boolean;
}

export interface HudSnapshot {
  levelId: number;
  levelName: string;
  section: LevelSection;
  lives: number;
  eggs: number;
  weapon: WeaponType;
  ammo: number;
  grenades: number;
  score: number;
  cpPoints: number;
  chicksRescued: number;
  totalChicksInRun: number;
  elapsedSec: number;
  inTank: boolean;
  tankArmor: number;
  tankMaxArmor: number;
  frozen: boolean;
  freezeMashNeeded: number;
  warningText: string | null;
  checkpointBanner: boolean;
  missionCompleteSlam: boolean;
  goArrow: boolean;
  dialogue: ActiveDialogue | null;
  bossBar: {
    name: string;
    hp: number;
    maxHp: number;
    phase: number;
    maxPhases: number;
    weakHint: string;
    isFinalBoss: boolean;
    rage: boolean;
  } | null;
  levelClearStats: {
    levelId: number;
    levelName: string;
    score: number;
    chicks: number;
    clearBonus: number;
    timeSec: number;
  } | null;
  isEndless: boolean;
  endlessWave: number;
  waveBannerText: string | null;
  waveBannerSubtext: string | null;
  comboMultiplier: number;
  comboTimerRatio: number;
}

export interface AnnouncerPopup {
  text: string;
  color: string;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  scale: number;
}

export function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map: Record<string, string> = {
    ArrowLeft: 'LEFT',
    ArrowRight: 'RIGHT',
    ArrowUp: 'UP',
    ArrowDown: 'DOWN',
    Space: 'SPACE',
    Escape: 'ESC',
    Enter: 'ENTER',
    ShiftLeft: 'L-SHIFT',
    ShiftRight: 'R-SHIFT',
    ControlLeft: 'L-CTRL',
    ControlRight: 'R-CTRL',
    Tab: 'TAB',
  };
  return map[code] ?? code.toUpperCase();
}
