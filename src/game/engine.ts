import { AssetKey, BOSS_PART_RECTS, getLoadedAssets, preloadLevelInBackground } from './assets';
import { AmbienceKind, SfxKind, soundEngine } from './audio';
import {
  BossUpdateContext,
  createBigBoss,
  createMiniBoss,
  findPart,
  getPartWorldRect,
  updateBigBoss,
  updateMiniBoss,
} from './bosses';
import {
  findBossPartAreaImpact,
  findBossPartSweptImpact,
  findSpritePlacementAreaImpact,
  findSpritePlacementSweptImpact,
  getEnemySpritePlacement,
  getMiniBossTwinPlacement,
  HitPoint,
} from './hitbox';
import { DialogueEntry, LEVEL_DIALOGUES } from './dialogue';
import {
  ArenaPlatform,
  BigBossEntity,
  BrokenPartDebris,
  CrashingCraft,
  EnemyEntity,
  FallingDroneBear,
  GrenadeEntity,
  HostageEntity,
  LaserHazard,
  MiniBossEntity,
  PickupEntity,
  PlayerState,
  ProjectileEntity,
  RedCandleHazard,
  ScorchMark,
  ScreamingBody,
  TankEntity,
  TelegraphMarker,
  VfxSpriteEntity,
} from './entities';
import { ParticlePool } from './particles';
import { getLevelById } from './levels';
import {
  ActiveDialogue,
  AnnouncerPopup,
  DIFFICULTY_CONFIGS,
  Difficulty,
  DifficultyConfig,
  EnemyKind,
  GRAVITY,
  GROUND_Y,
  HudSnapshot,
  INTERNAL_HEIGHT,
  INTERNAL_WIDTH,
  InputState,
  LevelDefinition,
  LevelSection,
  PickupKind,
  VictoryRunStats,
} from './types';
import { getTodayUtcDateString } from './playerProfile';

const SCREAM_WORDS = ['AAAH!', 'NOOO!', 'RUGGED!', 'MY CALLS!', 'LIQUIDATED!', 'REKT!'];

function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onLevelClear: (stats: NonNullable<HudSnapshot['levelClearStats']>) => void;
  onGameOver: (score: number, levelId: number) => void;
  onEndlessGameOver: (stats: { wave: number; score: number }) => void;
  onFinalVictory: (stats: VictoryRunStats) => void;
  onPlayerBomb?: () => void;
  onPlayerDamage?: () => void;
}

export class GameEngine {
  public level: LevelDefinition = getLevelById(1);
  public difficulty: Difficulty = 'NORMAL';
  public section: LevelSection = 'TRAVEL_A';
  public cameraX = 0;
  public minCameraX = 0;
  public maxCameraX = 2100;
  public sectionEndX = 2100;
  public checkpointReached = false;
  public checkpointTimer = 0;
  public introTimer = 0;
  public slowMoTimer = 0;
  public hitStopTimer = 0;
  public whiteFlashAlpha = 0;
  public cameraZoom = 1;
  public targetCameraZoom = 1;
  public cameraZoomFocusX = INTERNAL_WIDTH / 2;
  public cameraZoomFocusY = INTERNAL_HEIGHT / 2;
  public missionCompleteSlam = false;
  public shakeAmount = 0;
  public elapsedSec = 0;
  public levelElapsedSec = 0;
  public score = 0;
  public cpPoints = 0;
  public levelStartScore = 0;
  public levelStartCpPoints = 0;
  public levelStartChicks = 0;
  public chicksRescuedLevel = 0;
  public totalChicksInRun = 0;
  public worldTime = 0;
  public rugPullOffset = 0;
  public xoSmokeAlpha = 0;

  public player: PlayerState;
  public tank: TankEntity | null = null;
  public enemies: EnemyEntity[] = [];
  public projectiles: ProjectileEntity[] = [];
  public grenades: GrenadeEntity[] = [];
  public pickups: PickupEntity[] = [];
  public hostages: HostageEntity[] = [];
  public platforms: ArenaPlatform[] = [];
  public vfxList: VfxSpriteEntity[] = [];
  public brokenParts: BrokenPartDebris[] = [];
  public telegraphs: TelegraphMarker[] = [];
  public particlePool: ParticlePool = new ParticlePool(400);
  public screamingBodies: ScreamingBody[] = [];
  public crashingCrafts: CrashingCraft[] = [];
  public fallingDroneBears: FallingDroneBear[] = [];
  public scorchMarks: ScorchMark[] = [];
  public lasers: LaserHazard[] = [];
  public candles: RedCandleHazard[] = [];
  public popups: AnnouncerPopup[] = [];
  public damageNumbers: Array<{
    x: number;
    y: number;
    vy: number;
    text: string;
    color: string;
    life: number;
    maxLife: number;
  }> = [];
  public debugHitboxes = false;
  public miniBoss: MiniBossEntity | null = null;
  public bigBoss: BigBossEntity | null = null;

  public activeDialogue: ActiveDialogue | null = null;
  private dialogueQueue: DialogueEntry[] = [];
  private bossCrateSpawnTimer = 12;
  private chainExplodeTimer = 0;
  private nextId = 1;
  private spawnTimer = 0;
  private nextWaveX = 260;
  private hudThrottle = 0;
  private callbacks: EngineCallbacks;
  private finishedEmitted = false;
  private gameOverEmitted = false;
  private prevAnyMash = false;
  private bossRoarDelayTimer = 0;
  private snowStepTimer = 0;

  // Endless Run state
  public isEndless = false;
  public endlessWave = 1;
  public endlessBossKills = 0;
  public endlessEnemiesKilled = 0;
  public endlessCombo = 1;
  public endlessComboTimer = 0;
  public endlessWaveBannerTimer = 0;
  public prevBgKey: AssetKey | null = null;
  public bgFadeAlpha = 0;
  private endlessLastExtraLifeWave = -4;
  private endlessBgQueue: number[] = [];
  private endlessLastMiniBossId = 0;
  private endlessLastBigBossId = 0;
  private endlessWavePendingTimer = 0;

  // Full campaign run stats (for Victory Card & World Leaderboard)
  private runIsFullCampaign = false;
  private runNextExpectedLevel = 1;
  private runLevelTimesMs: number[] = [0, 0, 0, 0, 0, 0];
  private runLevelAccumSec = 0;
  private runEnemiesDestroyed = 0;
  private runBossesDestroyed = 0;
  private runAmmoFired = 0;
  private runBombsUsed = 0;
  private runLivesLost = 0;

  constructor(callbacks: EngineCallbacks) {
    this.callbacks = callbacks;
    this.player = this.createFreshPlayer('NORMAL');
  }

  private createFreshPlayer(diff: Difficulty): PlayerState {
    const cfg = DIFFICULTY_CONFIGS[diff];
    return {
      x: 72,
      y: GROUND_Y - 46,
      vx: 0,
      vy: 0,
      w: 28,
      h: 46,
      facing: 1,
      aimX: 1,
      aimY: 0,
      onGround: true,
      wasOnGround: true,
      coyoteTimer: 0.1,
      jumpBufferTimer: 0,
      crouching: false,
      sliding: false,
      slideTimer: 0,
      slideCooldown: 0,
      shootAnimTimer: 0,
      fireCooldown: 0,
      throwTimer: 0,
      meleeTimer: 0,
      hurtTimer: 0,
      invulnTimer: 1.5,
      frozenTimer: 0,
      freezeMashCount: 0,
      animTime: 0,
      lives: cfg.startLives,
      eggs: 0,
      weapon: 'PISTOL',
      ammo: -1,
      grenades: 10,
      inTank: false,
      victoryPose: false,
      dead: false,
      respawnTimer: 0,
      recoilTimer: 0,
      runDustTimer: 0,
    };
  }

  private getLevelAmbience(levelId: number): AmbienceKind {
    switch (levelId) {
      case 2:
        return 'RAIN';
      case 3:
      case 4:
        return 'WIND';
      case 5:
        return 'ENGINE';
      case 6:
        return 'ALARM';
      default:
        return 'NONE';
    }
  }

  public startLevel(
    levelId: number,
    difficulty: Difficulty,
    preserveRunState: boolean,
    isPractice = false,
    isRestart = false
  ): void {
    this.isEndless = false;
    this.endlessWave = 1;
    this.endlessBossKills = 0;
    this.endlessEnemiesKilled = 0;
    this.endlessCombo = 1;
    this.endlessComboTimer = 0;
    this.endlessWaveBannerTimer = 0;
    this.endlessWavePendingTimer = 0;
    this.prevBgKey = null;
    this.bgFadeAlpha = 0;

    this.level = getLevelById(levelId);
    this.difficulty = difficulty;
    this.section = 'TRAVEL_A';
    this.cameraX = 0;
    this.minCameraX = 0;
    this.sectionEndX = this.level.travelALength;
    this.maxCameraX = this.sectionEndX;
    this.checkpointReached = false;
    this.checkpointTimer = 0;
    this.introTimer = 0;
    this.slowMoTimer = 0;
    this.hitStopTimer = 0;
    this.whiteFlashAlpha = 0;
    this.cameraZoom = 1;
    this.targetCameraZoom = 1;
    this.cameraZoomFocusX = INTERNAL_WIDTH / 2;
    this.cameraZoomFocusY = INTERNAL_HEIGHT / 2;
    this.missionCompleteSlam = false;
    this.shakeAmount = 0;
    this.levelElapsedSec = 0;
    this.chicksRescuedLevel = 0;
    this.rugPullOffset = 0;
    this.xoSmokeAlpha = 0;
    this.finishedEmitted = false;
    this.gameOverEmitted = false;
    this.bossRoarDelayTimer = 0;
    this.snowStepTimer = 0;
    this.activeDialogue = null;
    this.dialogueQueue = [];
    soundEngine.setDialogueDucking(false);
    soundEngine.setVehicleEngineActive(false);

    if (!preserveRunState) {
      this.score = 0;
      this.cpPoints = 0;
      this.totalChicksInRun = 0;
      this.elapsedSec = 0;
      this.player = this.createFreshPlayer(difficulty);
      // Only a fresh Level 1 campaign start (not from Level Select) qualifies for the World Leaderboard
      this.runIsFullCampaign = !isPractice && levelId === 1;
      this.runNextExpectedLevel = this.runIsFullCampaign ? 1 : 0;
      this.runLevelTimesMs = [0, 0, 0, 0, 0, 0];
      this.runLevelAccumSec = 0;
      this.runEnemiesDestroyed = 0;
      this.runBossesDestroyed = 0;
      this.runAmmoFired = 0;
      this.runBombsUsed = 0;
      this.runLivesLost = 0;
    } else {
      if (!isRestart) {
        this.runLevelAccumSec = 0;
        if (isPractice || !this.runIsFullCampaign || levelId !== this.runNextExpectedLevel) {
          this.runIsFullCampaign = false;
        }
      }
      const cfg = DIFFICULTY_CONFIGS[difficulty];
      this.player.x = 72;
      this.player.y = GROUND_Y - 46;
      this.player.w = 28;
      this.player.h = 46;
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.facing = 1;
      this.player.inTank = false;
      this.player.victoryPose = false;
      this.player.dead = false;
      this.player.frozenTimer = 0;
      this.player.invulnTimer = 1.5;
      this.player.onGround = true;
      this.player.wasOnGround = true;
      this.player.coyoteTimer = 0.1;
      this.player.jumpBufferTimer = 0;
      this.player.grenades = Math.max(this.player.grenades, 10);
      this.player.lives = Math.max(this.player.lives, cfg.startLives);
    }

    // Snapshot score, CP & chicks at the start of this level so restarts reset cleanly!
    this.levelStartScore = this.score;
    this.levelStartCpPoints = this.cpPoints;
    this.levelStartChicks = this.totalChicksInRun;

    this.clearWorldArrays();
    this.tank = null;
    this.miniBoss = null;
    this.bigBoss = null;
    this.nextWaveX = 280;
    this.spawnTimer = 0.6;

    this.populateSectionObjects('TRAVEL_A');
    soundEngine.playBgm('STAGE', levelId);
    soundEngine.setAmbience(this.getLevelAmbience(levelId));
    if (levelId < 6) {
      preloadLevelInBackground(levelId + 1);
    }
    this.addPopup(`MISSION ${levelId}: ${this.level.name.toUpperCase()}`, '#D0FA49', 240, 88);

    const script = LEVEL_DIALOGUES[levelId];
    if (script) {
      this.enqueueDialogue(script.briefing);
    }

    this.emitHud();
  }

  private popNextEndlessBgId(excludeId: number): number {
    if (this.endlessBgQueue.length === 0) {
      const ids = [1, 2, 3, 4, 5, 6];
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = ids[i];
        ids[i] = ids[j];
        ids[j] = tmp;
      }
      if (ids[0] === excludeId && ids.length > 1) {
        const swap = ids[0];
        ids[0] = ids[1];
        ids[1] = swap;
      }
      this.endlessBgQueue = ids;
    }
    return this.endlessBgQueue.shift() ?? 1;
  }

  private getEndlessScaling() {
    const w = Math.max(1, this.endlessWave);
    const step = w - 1;
    const speedStep = Math.min(29, step); // Cap speed increases at wave 30
    const cooldownTiers = Math.floor(Math.min(30, w) / 5); // Shorten boss cooldowns every 5 waves (capped at wave 30)
    const enemyPool: EnemyKind[] = ['BEAR_SOLDIER', 'RUG_DRONE'];
    if (w >= 5) enemyPool.push('SHIELD_BEAR');
    if (w >= 10) enemyPool.push('BAZOOKA_BEAR');
    if (w >= 15) enemyPool.push('JETPACK_BEAR');
    if (w >= 20) enemyPool.push('MINI_TANK');

    return {
      enemyCountMult: 1 + 0.1 * step,
      enemySpeedMult: 1 + 0.05 * speedStep,
      bulletSpeedMult: 1 + 0.05 * speedStep,
      bossHpMult: 1 + 0.12 * step,
      bossCooldownMult: Math.max(0.58, 1 - cooldownTiers * 0.07),
      enemyPool,
    };
  }

  private getActiveDifficultyConfig(): DifficultyConfig {
    if (!this.isEndless) {
      return DIFFICULTY_CONFIGS[this.difficulty];
    }
    const sc = this.getEndlessScaling();
    return {
      label: 'ENDLESS',
      enemyHpMult: 1.0,
      bossHpMult: sc.bossHpMult,
      bulletSpeedMult: sc.bulletSpeedMult,
      spawnRateMult: sc.enemyCountMult,
      startLives: 3,
    };
  }

  public startEndlessRun(): void {
    this.isEndless = true;
    this.difficulty = 'NORMAL';
    this.endlessWave = 1;
    this.endlessBossKills = 0;
    this.endlessEnemiesKilled = 0;
    this.endlessCombo = 1;
    this.endlessComboTimer = 0;
    this.endlessLastExtraLifeWave = -4;
    this.endlessBgQueue = [];
    this.endlessLastMiniBossId = 0;
    this.endlessLastBigBossId = 0;
    this.endlessWavePendingTimer = 0;
    this.prevBgKey = null;
    this.bgFadeAlpha = 0;

    const firstBgId = this.popNextEndlessBgId(0);
    this.level = getLevelById(firstBgId);
    this.section = 'TRAVEL_A';
    this.cameraX = 0;
    this.minCameraX = 0;
    this.sectionEndX = 760;
    this.maxCameraX = this.sectionEndX;
    this.checkpointReached = false;
    this.checkpointTimer = 0;
    this.introTimer = 0;
    this.slowMoTimer = 0;
    this.hitStopTimer = 0;
    this.whiteFlashAlpha = 0;
    this.cameraZoom = 1;
    this.targetCameraZoom = 1;
    this.cameraZoomFocusX = INTERNAL_WIDTH / 2;
    this.cameraZoomFocusY = INTERNAL_HEIGHT / 2;
    this.missionCompleteSlam = false;
    this.shakeAmount = 0;
    this.elapsedSec = 0;
    this.levelElapsedSec = 0;
    this.chicksRescuedLevel = 0;
    this.totalChicksInRun = 0;
    this.cpPoints = 0;
    this.score = 500; // Wave 1 reached x 500
    this.levelStartScore = 500;
    this.levelStartCpPoints = 0;
    this.levelStartChicks = 0;
    this.rugPullOffset = 0;
    this.xoSmokeAlpha = 0;
    this.finishedEmitted = false;
    this.gameOverEmitted = false;
    this.bossRoarDelayTimer = 0;
    this.snowStepTimer = 0;
    this.activeDialogue = null;
    this.dialogueQueue = [];
    soundEngine.setDialogueDucking(false);
    soundEngine.setVehicleEngineActive(false);

    this.player = this.createFreshPlayer('NORMAL');
    this.player.lives = 3;
    this.player.weapon = 'PISTOL';
    this.player.ammo = -1;
    this.player.grenades = 10;

    this.clearWorldArrays();
    this.tank = null;
    this.miniBoss = null;
    this.bigBoss = null;
    this.nextWaveX = 240;
    this.spawnTimer = 0.5;
    this.endlessWaveBannerTimer = 2.3;

    soundEngine.playBgm('STAGE', firstBgId);
    soundEngine.setAmbience(this.getLevelAmbience(firstBgId));
    this.emitHud();
  }

  private startNextEndlessWave(): void {
    this.endlessWave++;
    this.score += 500; // Wave reached x 500
    this.endlessWavePendingTimer = 0;
    this.missionCompleteSlam = false;
    this.finishedEmitted = false;
    this.player.victoryPose = false;
    this.miniBoss = null;
    this.bigBoss = null;
    this.lasers = [];
    this.candles = [];
    this.telegraphs = [];
    this.platforms = [];
    this.rugPullOffset = 0;
    this.xoSmokeAlpha = 0;
    this.targetCameraZoom = 1.0;

    // Smooth background crossfade into next random level backdrop (no loading screen!)
    this.prevBgKey = this.level.bgKey as AssetKey;
    this.bgFadeAlpha = 1.0;
    const nextBgId = this.popNextEndlessBgId(this.level.id);
    this.level = getLevelById(nextBgId);

    this.section = 'TRAVEL_A';
    this.sectionEndX = this.cameraX + 760;
    this.maxCameraX = this.sectionEndX;
    this.nextWaveX = this.cameraX + INTERNAL_WIDTH + 40;
    this.spawnTimer = 0.65;
    this.endlessWaveBannerTimer = 2.3;

    soundEngine.playBgm('STAGE', nextBgId);
    soundEngine.setAmbience(this.getLevelAmbience(nextBgId));

    if (this.endlessWave % 5 === 0) {
      const unlockNames: Record<number, string> = {
        5: 'SHIELD BEARS JOIN!',
        10: 'BAZOOKA BEARS JOIN!',
        15: 'JETPACK BEARS JOIN!',
        20: 'MINI TANKS JOIN!',
      };
      const extraMsg = unlockNames[this.endlessWave] ?? 'BOSSES FASTER!';
      this.addPopup(extraMsg, '#FF9500', 240, 82);
    }
    this.emitHud();
  }

  private spawnEndlessBossDrop(worldX: number, worldY: number): void {
    const canDropExtraLife = this.endlessWave - this.endlessLastExtraLifeWave >= 5;
    const pool: PickupKind[] = ['CRATE_H', 'CRATE_S', 'GRENADES'];
    if (canDropExtraLife) {
      pool.push('EXTRA_LIFE');
    }
    const kind = pool[Math.floor(Math.random() * pool.length)];
    if (kind === 'EXTRA_LIFE') {
      this.endlessLastExtraLifeWave = this.endlessWave;
    }
    const clampedX = Math.max(this.cameraX + 86, Math.min(this.cameraX + INTERNAL_WIDTH - 86, worldX));
    this.pickups.push({
      id: this.nextId++,
      kind,
      x: clampedX,
      y: Math.min(GROUND_Y - 40, Math.max(70, worldY)),
      vy: -175,
      w: 22,
      h: 22,
      bobPhase: 0,
      collected: false,
    });
  }

  private bumpEndlessCombo(): number {
    if (this.endlessComboTimer > 0) {
      this.endlessCombo = Math.min(5, this.endlessCombo + 1);
    } else {
      this.endlessCombo = 1;
    }
    this.endlessComboTimer = 2.0;
    return this.endlessCombo;
  }

  private recordEndlessEnemyKill(worldX: number, worldY: number): void {
    this.endlessEnemiesKilled++;
    const mult = this.bumpEndlessCombo();
    const pts = 100 * mult;
    this.score += pts;
    if (mult > 1) {
      this.addPopup(`+${pts} x${mult}`, '#D0FA49', worldX - this.cameraX, worldY - 12);
    }
  }

  private recordEndlessBossKill(worldX: number, worldY: number): void {
    this.endlessBossKills++;
    const mult = this.bumpEndlessCombo();
    const pts = 1000 * mult;
    this.score += pts;
    this.addPopup(
      mult > 1 ? `BOSS KILL! +${pts} (x${mult})` : `BOSS KILL! +${pts}`,
      '#D0FA49',
      worldX - this.cameraX,
      Math.min(115, worldY - 14)
    );
  }

  // Always restart the SAME level from its very beginning with full lives and score reset to level start!
  public restartCurrentLevel(): void {
    if (this.isEndless) {
      this.startEndlessRun();
      return;
    }
    const levelId = this.level.id;
    const savedStartScore = this.levelStartScore;
    const savedStartCp = this.levelStartCpPoints;
    const savedStartChicks = this.levelStartChicks;
    // Keep accumulated time on this level so retries cannot reset the run clock
    this.runLevelAccumSec += this.levelElapsedSec;
    this.player = this.createFreshPlayer(this.difficulty);
    this.score = savedStartScore;
    this.cpPoints = savedStartCp;
    this.totalChicksInRun = savedStartChicks;
    this.startLevel(levelId, this.difficulty, true, !this.runIsFullCampaign, true);
    this.score = savedStartScore;
    this.levelStartScore = savedStartScore;
    this.cpPoints = savedStartCp;
    this.levelStartCpPoints = savedStartCp;
    this.totalChicksInRun = savedStartChicks;
    this.levelStartChicks = savedStartChicks;
    this.addPopup(`RESTARTING MISSION ${levelId}!`, '#D0FA49', 240, 86);
    this.emitHud();
  }

  public continueFromGameOver(): void {
    // Game Over Continue restarts the SAME level from its very beginning with full lives & score reset to level start!
    this.restartCurrentLevel();
  }

  public enqueueDialogue(entry: DialogueEntry): void {
    this.dialogueQueue.push(entry);
    if (!this.activeDialogue) {
      this.advanceDialogueQueue();
    }
  }

  public skipDialogue(): boolean {
    if (!this.activeDialogue) return false;
    if (!this.activeDialogue.doneTyping) {
      this.activeDialogue.visibleChars = this.activeDialogue.fullText.length;
      this.activeDialogue.doneTyping = true;
      this.activeDialogue.autoAdvanceTimer = 2.5;
      soundEngine.playSfx('MENU_MOVE');
      this.emitHud();
      return true;
    }
    this.advanceDialogueQueue();
    soundEngine.playSfx('MENU_MOVE');
    this.emitHud();
    return true;
  }

  private advanceDialogueQueue(): void {
    const next = this.dialogueQueue.shift();
    if (!next) {
      this.activeDialogue = null;
      soundEngine.setDialogueDucking(false);
      return;
    }
    this.activeDialogue = {
      speaker: next.speaker,
      speakerName: next.speakerName,
      fullText: next.text,
      visibleChars: 0,
      charTimer: 0,
      autoAdvanceTimer: 2.5,
      doneTyping: false,
    };
    soundEngine.setDialogueDucking(true);
  }

  private updateDialogue(rawDt: number): void {
    const d = this.activeDialogue;
    if (!d) return;
    if (!d.doneTyping) {
      d.charTimer += rawDt * 34; // crisp arcade typewriter speed
      const nextChars = Math.min(d.fullText.length, Math.floor(d.charTimer));
      if (nextChars > d.visibleChars) {
        const ch = d.fullText[nextChars - 1];
        if (ch && ch !== ' ' && nextChars % 2 === 0) {
          soundEngine.playSfx('DIALOGUE_BLIP');
        }
        d.visibleChars = nextChars;
      }
      if (d.visibleChars >= d.fullText.length) {
        d.doneTyping = true;
        d.autoAdvanceTimer = 2.5;
      }
    } else {
      d.autoAdvanceTimer -= rawDt;
      if (d.autoAdvanceTimer <= 0) {
        this.advanceDialogueQueue();
      }
    }
  }

  private clearWorldArrays(): void {
    this.enemies = [];
    this.projectiles = [];
    this.grenades = [];
    this.pickups = [];
    this.hostages = [];
    this.platforms = [];
    this.vfxList = [];
    this.brokenParts = [];
    this.telegraphs = [];
    this.particlePool.clear();
    this.screamingBodies = [];
    this.crashingCrafts = [];
    this.fallingDroneBears = [];
    this.scorchMarks = [];
    this.lasers = [];
    this.candles = [];
    this.popups = [];
    this.damageNumbers = [];
  }

  private populateSectionObjects(sec: 'TRAVEL_A' | 'TRAVEL_B'): void {
    const startX = sec === 'TRAVEL_A' ? 240 : this.cameraX + 260;
    const endX = sec === 'TRAVEL_A' ? this.level.travelALength : this.sectionEndX;
    const span = endX - startX;

    const crateOrder: PickupKind[] =
      sec === 'TRAVEL_A'
        ? ['CRATE_H', 'GRENADES', 'CRATE_F', 'HEALTH_EGG', 'CRATE_R']
        : ['CRATE_H', 'CRATE_R', 'GRENADES', 'CRATE_F', 'HEALTH_EGG'];

    crateOrder.forEach((kind, idx) => {
      const px = startX + ((idx + 0.5) / crateOrder.length) * (span - 240);
      this.pickups.push({
        id: this.nextId++,
        kind,
        x: px,
        y: GROUND_Y - 24,
        vy: 0,
        w: 22,
        h: 22,
        bobPhase: idx * 1.1,
        collected: false,
      });
    });

    for (let i = 0; i < 4; i++) {
      const base = startX + 180 + i * (span / 4.2);
      for (let c = 0; c < 3; c++) {
        this.pickups.push({
          id: this.nextId++,
          kind: 'GOLD_COIN',
          x: base + c * 22,
          y: GROUND_Y - 38 - (c === 1 ? 16 : 0),
          vy: 0,
          w: 14,
          h: 15,
          bobPhase: c * 0.7,
          collected: false,
        });
      }
    }

    for (let i = 0; i < 2; i++) {
      const hx = startX + span * (0.32 + i * 0.44);
      this.pickups.push({
        id: this.nextId++,
        kind: 'XO_TOKEN',
        x: hx,
        y: GROUND_Y - 94,
        vy: 0,
        w: 16,
        h: 17,
        bobPhase: i * 1.7,
        collected: false,
        hiddenSpot: true,
      });
    }

    for (let i = 0; i < 3; i++) {
      const cx = startX + span * (0.22 + i * 0.28);
      this.hostages.push({
        id: this.nextId++,
        x: cx,
        y: GROUND_Y - 24,
        w: 18,
        h: 24,
        freed: false,
        saluteTimer: 0,
        fleeing: false,
        vx: 0,
        droppedReward: false,
      });
    }

    if (sec === 'TRAVEL_B' && this.level.hasTankInTravelB) {
      this.tank = {
        active: true,
        x: startX + 110,
        y: GROUND_Y - 46,
        vx: 0,
        vy: 0,
        w: 68,
        h: 46,
        facing: 1,
        armor: 3,
        maxArmor: 3,
        cannonCooldown: 0,
        vulcanCooldown: 0,
        hitFlash: 0,
        wheelPhase: 0,
        dying: false,
        dyingTimer: 0,
        occupied: false,
      };
      this.addPopup('XO SLUG TANK AHEAD!', '#FF87A6', 240, 82);
    }
  }

  private setupBossArena(): void {
    this.platforms = [];
    this.bossCrateSpawnTimer = 14;
    const left = this.cameraX;

    // Elevated tactical steel platforms for dodging low sweeps & targeting high boss parts!
    this.platforms.push({
      id: this.nextId++,
      x: left + 36,
      y: GROUND_Y - 58,
      w: 76,
      h: 10,
      kind: 'STEEL',
      hp: 0,
      maxHp: 0,
      hitFlash: 0,
    });
    this.platforms.push({
      id: this.nextId++,
      x: left + 148,
      y: GROUND_Y - 92,
      w: 78,
      h: 10,
      kind: 'STEEL',
      hp: 0,
      maxHp: 0,
      hitFlash: 0,
    });

    // Destructible cover crates (block bullets & can be jumped on!)
    this.spawnCoverCrate(left + 114);
    this.spawnCoverCrate(left + 216);
  }

  private spawnCoverCrate(worldX: number): void {
    this.platforms.push({
      id: this.nextId++,
      x: worldX,
      y: GROUND_Y - 26,
      w: 28,
      h: 26,
      kind: 'CRATE',
      hp: 9,
      maxHp: 9,
      hitFlash: 0,
      blocksBullets: true,
    });
  }

  public update(rawDt: number, input: InputState): void {
    const safeRawDt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(0.05, rawDt) : 0.016;

    // Non-blocking dialogue typewriter ticks independently of slow-mo / hit-stop
    this.updateDialogue(safeRawDt);

    // Smooth camera zoom interpolation
    this.cameraZoom += (this.targetCameraZoom - this.cameraZoom) * Math.min(1, safeRawDt * 4.5);
    if (this.whiteFlashAlpha > 0) {
      this.whiteFlashAlpha = Math.max(0, this.whiteFlashAlpha - safeRawDt * 2.2);
    }

    // 50ms crisp arcade hit-stop freeze on big hits & part breaks!
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - safeRawDt);
      this.emitHudThrottled(safeRawDt);
      return;
    }

    let dt = safeRawDt;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - safeRawDt);
      dt *= 0.25;
    }

    this.worldTime += dt;
    if (this.section !== 'LEVEL_CLEAR') {
      this.elapsedSec += safeRawDt;
      this.levelElapsedSec += safeRawDt;
    }
    if (this.shakeAmount > 0) {
      this.shakeAmount = Math.max(0, this.shakeAmount - safeRawDt * 24);
    }
    if (this.checkpointTimer > 0) {
      this.checkpointTimer = Math.max(0, this.checkpointTimer - safeRawDt);
    }

    // Smooth background crossfade & Endless timers (wave banner, 2s combo window, post-boss pickup grace)
    if (this.bgFadeAlpha > 0) {
      this.bgFadeAlpha = Math.max(0, this.bgFadeAlpha - safeRawDt * 0.9);
      if (this.bgFadeAlpha <= 0) {
        this.prevBgKey = null;
      }
    }
    if (this.endlessWaveBannerTimer > 0) {
      this.endlessWaveBannerTimer = Math.max(0, this.endlessWaveBannerTimer - safeRawDt);
    }
    if (this.isEndless && this.endlessComboTimer > 0) {
      this.endlessComboTimer = Math.max(0, this.endlessComboTimer - safeRawDt);
      if (this.endlessComboTimer <= 0) {
        this.endlessCombo = 1;
      }
    }
    if (this.isEndless && this.endlessWavePendingTimer > 0 && !this.player.dead) {
      this.endlessWavePendingTimer -= safeRawDt;
      if (this.endlessWavePendingTimer <= 0) {
        this.startNextEndlessWave();
      }
    }

    this.updatePopups(safeRawDt);
    this.updateVfx(dt);
    this.updateBrokenParts(dt);
    this.updateTelegraphs(dt);
    this.particlePool.update(dt);
    this.updateScreamingBodies(dt);
    this.updateCrashingCrafts(dt);
    this.updateFallingDroneBears(dt);
    this.updateScorchMarks(dt);

    // Delayed boss roar right after boss warning alarm!
    if (this.bossRoarDelayTimer > 0) {
      this.bossRoarDelayTimer -= safeRawDt;
      if (this.bossRoarDelayTimer <= 0) {
        soundEngine.playSfx('BOSS_ROAR');
      }
    }

    // Big Boss Intro (slight zoom-out, boss entrance & intro dialogue)
    if (this.section === 'BIG_BOSS_INTRO') {
      this.introTimer -= safeRawDt;
      if (this.bigBoss && this.bigBoss.levelId === 6) {
        this.bigBoss.wallSmashProgress = Math.min(1, 1 - this.introTimer / 2.6);
        this.shakeAmount = Math.max(this.shakeAmount, 6);
      }
      if (this.introTimer <= 0) {
        this.section = 'BIG_BOSS';
        this.targetCameraZoom = 1.0;
        soundEngine.playBgm('BOSS', this.bigBoss?.levelId ?? this.level.id);
      }
      this.emitHudThrottled(safeRawDt);
      return;
    }

    if (this.section === 'MINI_BOSS_INTRO') {
      this.introTimer -= safeRawDt;
      if (this.introTimer <= 0) {
        this.section = 'MINI_BOSS';
      }
      this.emitHudThrottled(safeRawDt);
      return;
    }

    if (this.section === 'BOSS_DEFEAT') {
      this.updateBossDefeatSequence(safeRawDt);
      this.emitHudThrottled(safeRawDt);
      return;
    }

    if (this.section === 'LEVEL_CLEAR') {
      this.emitHudThrottled(safeRawDt);
      return;
    }

    this.updatePlatforms(dt);
    this.updatePlayer(dt, safeRawDt, input);
    this.updateTank(dt);
    this.updateCamera(dt);
    this.updateWaveSpawner(dt);
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateGrenades(dt);
    this.updateLasers(dt);
    this.updateCandles(dt);
    this.updatePickups(dt);
    this.updateHostages(dt);
    this.updateBosses(dt);

    // Loop vehicle_engine whenever player rides XO Slug Tank or a Mini-Tank is active on screen
    const hasActiveVehicle =
      (!this.player.dead && this.player.inTank && Boolean(this.tank?.active && !this.tank.dying)) ||
      this.enemies.some(
        (e) => e.kind === 'MINI_TANK' && e.x + e.w > this.cameraX - 40 && e.x < this.cameraX + INTERNAL_WIDTH + 60
      );
    soundEngine.setVehicleEngineActive(hasActiveVehicle);

    this.emitHudThrottled(safeRawDt);
  }

  private updatePlatforms(dt: number): void {
    for (let i = this.platforms.length - 1; i >= 0; i--) {
      const pl = this.platforms[i];
      if (pl.hitFlash > 0) pl.hitFlash = Math.max(0, pl.hitFlash - dt);
      if (pl.life !== undefined) {
        pl.life -= dt;
        if (pl.life <= 0) {
          this.spawnVfx({
            kind: 'SMOKE',
            x: pl.x + pl.w / 2,
            y: pl.y,
            w: 24,
            h: 24,
            vx: 0,
            vy: -14,
            gravity: 0,
            age: 0,
            duration: 0.4,
          });
          this.platforms.splice(i, 1);
        }
      }
    }

    // Periodic destructible cover crate air-drop during long boss fights!
    if (this.section === 'BIG_BOSS' && this.bigBoss && !this.bigBoss.defeated) {
      const crateCount = this.platforms.filter((p) => p.kind === 'CRATE').length;
      if (crateCount < 2) {
        this.bossCrateSpawnTimer -= dt;
        if (this.bossCrateSpawnTimer <= 0) {
          this.bossCrateSpawnTimer = 14;
          const xSpot = this.cameraX + 95 + Math.random() * 130;
          this.spawnCoverCrate(xSpot);
          this.spawnVfx({
            kind: 'SMOKE',
            x: xSpot + 14,
            y: GROUND_Y - 12,
            w: 28,
            h: 28,
            vx: 0,
            vy: -20,
            gravity: 0,
            age: 0,
            duration: 0.45,
          });
          soundEngine.playSfx('LAND');
          this.addPopup('COVER CRATE DROPPED!', '#18DAEB', xSpot - this.cameraX + 14, GROUND_Y - 46);
        }
      }
    }
  }

  private updatePlayer(dt: number, rawDt: number, input: InputState): void {
    const p = this.player;
    if (p.dead) {
      p.respawnTimer -= rawDt;
      if (p.respawnTimer <= 0) {
        if (p.lives <= 0) {
          if (!this.gameOverEmitted) {
            this.gameOverEmitted = true;
            soundEngine.setVehicleEngineActive(false);
            soundEngine.stopBgm(0.15);
            soundEngine.setAmbience('NONE');
            soundEngine.playSfx('GAME_OVER');
            if (this.isEndless) {
              this.callbacks.onEndlessGameOver({ wave: this.endlessWave, score: this.score });
            } else {
              this.callbacks.onGameOver(this.score, this.level.id);
            }
          }
          return;
        }
        p.dead = false;
        p.x = Math.max(this.cameraX + 58, Math.min(this.cameraX + INTERNAL_WIDTH - 74, p.x));
        p.y = 66;
        p.vx = 0;
        p.vy = 0;
        p.invulnTimer = 2.0; // Classic 2s blinking invincibility!
        p.frozenTimer = 0;
      }
      return;
    }

    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - rawDt);
    if (p.fireCooldown > 0) p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    if (p.shootAnimTimer > 0) p.shootAnimTimer = Math.max(0, p.shootAnimTimer - dt);
    if (p.throwTimer > 0) p.throwTimer = Math.max(0, p.throwTimer - dt);
    if (p.meleeTimer > 0) p.meleeTimer = Math.max(0, p.meleeTimer - dt);
    if (p.hurtTimer > 0) p.hurtTimer = Math.max(0, p.hurtTimer - dt);
    if (p.slideCooldown > 0) p.slideCooldown = Math.max(0, p.slideCooldown - dt);
    if (p.recoilTimer > 0) p.recoilTimer = Math.max(0, p.recoilTimer - dt);

    // Coyote time (0.1s) and Jump input buffer (0.12s) for crisp responsive jumping!
    if (p.onGround) {
      p.coyoteTimer = 0.1;
    } else {
      p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
    }
    if (input.jumpPressed && !input.down) {
      p.jumpBufferTimer = 0.12;
    } else {
      p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);
    }

    // Frozen state (L4 Freeze Ray): mash buttons to break out!
    if (p.frozenTimer > 0) {
      p.frozenTimer = Math.max(0, p.frozenTimer - rawDt);
      const mashEdge = input.jumpPressed || input.shootPressed || input.grenadePressed;
      const moveHeld = input.left || input.right;
      if (mashEdge || (moveHeld && !this.prevAnyMash)) {
        p.freezeMashCount++;
        this.spawnHitSparks(p.x + p.w / 2, p.y + p.h / 2, '#18DAEB', 5);
        soundEngine.playSfx('HIT_METAL');
        if (p.freezeMashCount >= 4) {
          p.frozenTimer = 0;
          this.addPopup('BROKE FREE!', '#18DAEB', p.x - this.cameraX, p.y - 16);
        }
      }
      this.prevAnyMash = moveHeld;
      return;
    }
    this.prevAnyMash = false;

    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (moveDir !== 0 && !p.sliding) {
      p.facing = moveDir > 0 ? 1 : -1;
    }

    // 8-direction aiming working cleanly in EVERY state (standing, running, crouching, sliding, jumping, tank)!
    const onElevatedPlatform = p.onGround && p.y + p.h < GROUND_Y - 4;
    let aimX = moveDir !== 0 ? moveDir : p.facing;
    let aimY = 0;
    if (input.up) {
      aimY = -1;
      if (moveDir === 0) aimX = 0; // straight up in ANY state!
    } else if (input.down && (!p.onGround || onElevatedPlatform || p.inTank)) {
      aimY = 1;
      if (moveDir === 0) aimX = 0; // straight down in air, on platform, or in tank!
    }
    const aimLen = Math.hypot(aimX, aimY) || 1;
    p.aimX = aimX / aimLen;
    p.aimY = aimY / aimLen;

    // Inside XO Slug Tank
    if (p.inTank && this.tank && this.tank.active) {
      const t = this.tank;
      const speed = 134;
      t.vx = moveDir * speed;
      if (input.jumpPressed && p.onGround) {
        if (input.down) {
          this.ejectFromTank(false);
          return;
        }
        t.vy = -275;
        p.onGround = false;
        soundEngine.playSfx('JUMP');
      }
      if (input.shoot && t.vulcanCooldown <= 0) {
        this.fireTankVulcan(t, p.aimX, p.aimY);
        this.runAmmoFired++;
        t.vulcanCooldown = 0.095;
      }
      if (input.grenadePressed && t.cannonCooldown <= 0) {
        this.fireTankCannon(t);
        this.runBombsUsed++;
        t.cannonCooldown = 0.65;
        this.callbacks.onPlayerBomb?.();
      }
      p.x = t.x + 22;
      p.y = t.y + 4;
      p.facing = t.facing;
      return;
    }

    // Crouch & Slide under bullets! (Also Down+Jump on an elevated platform drops down cleanly!)
    p.crouching = input.down && p.onGround && !p.sliding;
    if (input.down && input.jumpPressed && onElevatedPlatform) {
      // Drop through elevated steel/harpoon platform!
      p.y += 6;
      p.onGround = false;
      p.coyoteTimer = 0;
      p.jumpBufferTimer = 0;
    } else if (
      (input.slidePressed || (input.down && input.jumpPressed)) &&
      p.onGround &&
      !p.sliding &&
      p.slideCooldown <= 0
    ) {
      p.sliding = true;
      p.slideTimer = 0.34;
      p.slideCooldown = 0.55;
      p.vx = p.facing * 245;
      p.crouching = true;
      p.jumpBufferTimer = 0;
      soundEngine.playSfx('SLIDE');
      this.spawnDust(p.x + p.w / 2, p.y + p.h, 5);
    }

    if (p.sliding) {
      p.slideTimer -= dt;
      if (p.slideTimer <= 0) p.sliding = false;
    } else {
      const maxSpeed = p.crouching ? 58 : 142;
      const isIce = this.level.envEffect === 'ICE_BLIZZARD' || (this.bigBoss?.frozenFloorTimer ?? 0) > 0;
      const windPush = this.level.envEffect === 'SKY_WIND' ? -30 : 0;
      const conveyorPush = this.level.envEffect === 'VOLCANO' && this.section === 'TRAVEL_B' ? -24 : 0;
      const rugPullPush = this.bigBoss?.rugPullActive ? -92 : 0;

      if (rugPullPush !== 0) {
        this.rugPullOffset += rugPullPush * dt;
      }

      const targetVx = moveDir * maxSpeed + windPush + conveyorPush + rugPullPush;
      if (isIce && p.onGround) {
        const friction = (this.bigBoss?.frozenFloorTimer ?? 0) > 0 ? 2.4 : 4.2;
        p.vx += (targetVx - p.vx) * Math.min(1, dt * friction);
      } else {
        p.vx = targetVx;
      }

      // Responsive Jump using Coyote Time + Jump Buffer!
      if (p.jumpBufferTimer > 0 && p.coyoteTimer > 0 && !input.down) {
        p.vy = -355;
        p.onGround = false;
        p.coyoteTimer = 0;
        p.jumpBufferTimer = 0;
        soundEngine.playSfx('JUMP');
        this.spawnDust(p.x + p.w / 2, p.y + p.h, 4);
      }
    }

    const prevBottom = p.y + p.h;
    p.wasOnGround = p.onGround;

    p.vy += GRAVITY * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // Crouch / Slide height adjustment
    const desiredH = p.crouching || p.sliding ? 28 : 46;
    if (desiredH !== p.h) {
      const bottom = p.y + p.h;
      p.h = desiredH;
      p.y = bottom - p.h;
    }

    p.onGround = false;

    // Platform one-way landing collision (Steel platforms, Cover Crates, Stuck L2 Harpoons!)
    if (p.vy >= 0) {
      const curBottom = p.y + p.h;
      for (const pl of this.platforms) {
        const withinX = p.x + p.w - 5 > pl.x && p.x + 5 < pl.x + pl.w;
        if (withinX && prevBottom <= pl.y + 6 && curBottom >= pl.y) {
          p.y = pl.y - p.h;
          p.vy = 0;
          p.onGround = true;
          break;
        }
      }
    }

    // Main ground collision
    if (p.y + p.h >= GROUND_Y) {
      p.y = GROUND_Y - p.h;
      p.vy = 0;
      p.onGround = true;
    }

    // Crisp landing SFX & foot dust puffs!
    if (p.onGround && !p.wasOnGround) {
      soundEngine.playSfx('LAND');
      this.spawnDust(p.x + p.w / 2, p.y + p.h, 5);
    }

    // Small running footstep dust puffs + Level 4 snow footsteps when sprinting on the ground!
    if (p.onGround && Math.abs(p.vx) > 35 && !p.sliding) {
      p.runDustTimer -= dt;
      if (p.runDustTimer <= 0) {
        p.runDustTimer = 0.16;
        this.particlePool.spawnDustPuff(p.x + p.w * 0.5 - p.facing * 7, p.y + p.h, 2, -p.facing);
      }
      if (this.level.id === 4) {
        this.snowStepTimer -= dt;
        if (this.snowStepTimer <= 0) {
          this.snowStepTimer = 0.25;
          soundEngine.playSfx('FOOTSTEP_SNOW');
        }
      }
    } else {
      p.runDustTimer = Math.min(p.runDustTimer, 0.05);
      this.snowStepTimer = Math.min(this.snowStepTimer, 0.06);
    }

    // Level 6 Rug Lord Arena: Left-edge lava pit hazard!
    if (
      this.bigBoss &&
      this.bigBoss.levelId === 6 &&
      !this.bigBoss.defeated &&
      this.section === 'BIG_BOSS' &&
      p.onGround &&
      p.y + p.h >= GROUND_Y - 2 &&
      p.x + p.w * 0.5 < this.bigBoss.lavaPitLeftX
    ) {
      this.hitPlayer();
    }

    // Clamp to current camera arena
    const minX = this.cameraX + 6;
    const maxX = this.cameraX + INTERNAL_WIDTH - p.w - 6;
    if (p.x < minX) p.x = minX;
    if (p.x > maxX) p.x = maxX;

    // Board XO Slug Tank
    if (this.tank && this.tank.active && !this.tank.occupied && !this.tank.dying) {
      if (rectsOverlap(p.x, p.y, p.w, p.h, this.tank.x, this.tank.y, this.tank.w, this.tank.h)) {
        p.inTank = true;
        this.tank.occupied = true;
        soundEngine.playSfx('WEAPON_PICKUP');
        this.addPopup('XO SLUG TANK!', '#FF87A6', this.tank.x - this.cameraX + 34, this.tank.y - 14);
        soundEngine.announce('XO SLUG!');
      }
    }

    // Shoot or automatic close-range Melee Peck
    if (input.shoot && p.fireCooldown <= 0) {
      const meleeHit = this.tryMeleePeck();
      if (!meleeHit) {
        this.firePlayerWeapon();
      }
    }

    // Throw Grenade
    if (input.grenadePressed && p.grenades > 0 && p.throwTimer <= 0) {
      p.grenades--;
      this.runBombsUsed++;
      p.throwTimer = 0.25;
      soundEngine.playSfx('GRENADE_THROW');
      this.callbacks.onPlayerBomb?.();
      this.grenades.push({
        fromPlayer: true,
        x: p.x + (p.facing > 0 ? p.w : 0),
        y: p.y + 12,
        vx: p.facing * 190 + p.vx * 0.25,
        vy: -230,
        bounces: 0,
        fuse: 1.5,
        rot: 0,
      });
    }

    p.animTime += dt * (Math.abs(p.vx) > 15 ? 1.5 : 1);
  }

  private tryMeleePeck(): boolean {
    const p = this.player;
    const reachX = p.facing > 0 ? p.x + p.w - 4 : p.x - 26;
    const reachY = p.y + 4;
    const reachW = 30;
    const reachH = p.h - 4;

    for (const h of this.hostages) {
      if (!h.freed && rectsOverlap(reachX, reachY, reachW, reachH, h.x, h.y, h.w, h.h)) {
        this.freeHostage(h);
        p.meleeTimer = 0.22;
        p.fireCooldown = 0.2;
        soundEngine.playSfx('MELEE');
        return true;
      }
    }

    let hitAny = false;
    for (const e of this.enemies) {
      if (e.state === 'DEAD') continue;
      if (rectsOverlap(reachX, reachY, reachW, reachH, e.x, e.y, e.w, e.h)) {
        this.damageEnemy(e, 4, true);
        hitAny = true;
      }
    }
    if (hitAny) {
      p.meleeTimer = 0.24;
      p.fireCooldown = 0.22;
      soundEngine.playSfx('MELEE');
      this.spawnVfx({
        kind: 'HIT_SPARK',
        x: reachX + reachW / 2,
        y: reachY + 14,
        w: 22,
        h: 22,
        vx: 0,
        vy: 0,
        gravity: 0,
        age: 0,
        duration: 0.16,
      });
      return true;
    }
    return false;
  }

  private firePlayerWeapon(): void {
    const p = this.player;
    this.runAmmoFired++;
    const muzzleX = p.x + p.w / 2 + p.aimX * 18;
    const muzzleY = p.y + (p.crouching ? 12 : 20) + p.aimY * 16;
    p.shootAnimTimer = 0.16;
    p.recoilTimer = p.weapon === 'R' ? 0.14 : p.weapon === 'H' ? 0.065 : 0.085;

    if (p.weapon === 'PISTOL' || p.weapon === 'H' || p.weapon === 'S') {
      this.particlePool.spawnShellCasing(p.x + p.w / 2, p.y + 16, p.facing);
    } else if (p.weapon === 'R') {
      // Backblast smoke puff when firing rocket launcher!
      this.particlePool.spawnSmokeCloud(p.x + p.w / 2 - p.aimX * 12, muzzleY, 3, { dark: false, spread: 6, scale: 0.65 });
    }

    // Crisp VFX sheet muzzle flash!
    this.spawnVfx({
      kind: 'MUZZLE_FLASH',
      x: muzzleX,
      y: muzzleY,
      w: p.weapon === 'H' ? 24 : 20,
      h: 16,
      vx: 0,
      vy: 0,
      gravity: 0,
      age: 0,
      duration: 0.08,
      flipX: p.aimX < 0,
      rot: Math.atan2(p.aimY, Math.abs(p.aimX) > 0.05 ? Math.abs(p.aimX) : 0.01) * (p.aimX < 0 ? -1 : 1),
    });

    switch (p.weapon) {
      case 'PISTOL': {
        p.fireCooldown = 0.16;
        soundEngine.playSfx('PISTOL');
        this.projectiles.push({
          fromPlayer: true,
          kind: 'PISTOL',
          x: muzzleX - 4,
          y: muzzleY - 3,
          vx: p.aimX * 370,
          vy: p.aimY * 370,
          w: 8,
          h: 5,
          damage: 1.6,
          life: 1.4,
          color: '#D0FA49',
        });
        break;
      }
      case 'H': {
        p.fireCooldown = 0.068;
        soundEngine.playSfx('HMG_BURST');
        const spread = (Math.random() - 0.5) * 0.11;
        const ang = Math.atan2(p.aimY, p.aimX) + spread;
        this.projectiles.push({
          fromPlayer: true,
          kind: 'HMG',
          x: muzzleX - 5,
          y: muzzleY - 3,
          vx: Math.cos(ang) * 420,
          vy: Math.sin(ang) * 420,
          w: 11,
          h: 5,
          damage: 1.7,
          life: 1.25,
          color: '#FFF7AE',
        });
        this.consumeAmmo();
        break;
      }
      case 'S': {
        p.fireCooldown = 0.22;
        soundEngine.playSfx('SHOTGUN');
        const baseAng = Math.atan2(p.aimY, p.aimX);
        const offsets = [-0.22, 0, 0.22];
        for (const off of offsets) {
          const ang = baseAng + off;
          this.projectiles.push({
            fromPlayer: true,
            kind: 'SPREAD',
            x: muzzleX - 4,
            y: muzzleY - 4,
            vx: Math.cos(ang) * 390,
            vy: Math.sin(ang) * 390,
            w: 8,
            h: 8,
            damage: 2.3,
            life: 0.95,
            color: '#38BDF8',
          });
        }
        this.consumeAmmo();
        break;
      }
      case 'F': {
        p.fireCooldown = 0.11;
        soundEngine.playSfx('FLAME');
        for (let i = 0; i < 2; i++) {
          const spread = (Math.random() - 0.5) * 0.22;
          const ang = Math.atan2(p.aimY, p.aimX) + spread;
          this.projectiles.push({
            fromPlayer: true,
            kind: 'FLAME',
            x: muzzleX - 8,
            y: muzzleY - 8,
            vx: Math.cos(ang) * (180 + i * 35),
            vy: Math.sin(ang) * (180 + i * 35),
            w: 18,
            h: 16,
            damage: 2.3,
            life: 0.44,
            pierceShield: true,
            color: '#FF9500',
          });
        }
        this.consumeAmmo();
        break;
      }
      case 'R': {
        p.fireCooldown = 0.3;
        soundEngine.playSfx('ROCKET');
        this.projectiles.push({
          fromPlayer: true,
          kind: 'ROCKET',
          x: muzzleX - 8,
          y: muzzleY - 4,
          // Starts slow for a split second, then accelerates like a Metal Slug rocket!
          vx: p.aimX * 105,
          vy: p.aimY * 105,
          w: 16,
          h: 8,
          damage: 8.0,
          life: 2.4,
          homing: true,
          pierceShield: true,
          color: '#6B8E23',
          age: 0,
          accel: 680,
          maxSpeed: 350,
          smokeTimer: 0,
        });
        this.consumeAmmo();
        break;
      }
    }
  }

  private consumeAmmo(): void {
    const p = this.player;
    if (p.ammo > 0) {
      p.ammo--;
      if (p.ammo <= 0) {
        p.weapon = 'PISTOL';
        p.ammo = -1;
      }
    }
  }

  private fireTankVulcan(t: TankEntity, aimX: number, aimY: number): void {
    soundEngine.playSfx('HMG');
    const mx = t.x + (t.facing > 0 ? t.w - 10 : 10);
    const my = t.y + 10;
    this.projectiles.push({
      fromPlayer: true,
      kind: 'HMG',
      x: mx,
      y: my,
      vx: aimX * 425,
      vy: aimY * 425,
      w: 11,
      h: 5,
      damage: 2.3,
      life: 1.2,
      color: '#D0FA49',
    });
  }

  private fireTankCannon(t: TankEntity): void {
    soundEngine.playSfx('TANK_CANNON');
    this.shakeAmount = Math.max(this.shakeAmount, 5);
    const mx = t.x + (t.facing > 0 ? t.w : -8);
    const my = t.y + 13;
    this.projectiles.push({
      fromPlayer: true,
      kind: 'TANK_SHELL',
      x: mx,
      y: my,
      vx: t.facing * 320,
      vy: -25,
      w: 16,
      h: 10,
      damage: 14,
      life: 2.0,
      pierceShield: true,
      gravity: 110,
      color: '#FF87A6',
    });
  }

  private updateTank(dt: number): void {
    const t = this.tank;
    if (!t || !t.active) return;
    if (t.hitFlash > 0) t.hitFlash = Math.max(0, t.hitFlash - dt);
    if (t.cannonCooldown > 0) t.cannonCooldown = Math.max(0, t.cannonCooldown - dt);
    if (t.vulcanCooldown > 0) t.vulcanCooldown = Math.max(0, t.vulcanCooldown - dt);

    if (t.dying) {
      t.dyingTimer -= dt;
      if (Math.random() < 0.35) {
        this.spawnExplosion(t.x + Math.random() * t.w, t.y + Math.random() * t.h, false);
      }
      if (t.dyingTimer <= 0) {
        this.spawnExplosion(t.x + t.w / 2, t.y + t.h / 2, true);
        soundEngine.playSfx('BIG_EXPLOSION');
        this.shakeAmount = Math.max(this.shakeAmount, 9);
        t.active = false;
      }
      return;
    }

    if (t.occupied) {
      t.vy += GRAVITY * dt;
      t.x += t.vx * dt;
      t.y += t.vy * dt;
      if (Math.abs(t.vx) > 5) {
        t.facing = t.vx > 0 ? 1 : -1;
        t.wheelPhase += dt * 12;
      }
      if (t.y + t.h >= GROUND_Y) {
        t.y = GROUND_Y - t.h;
        t.vy = 0;
        this.player.onGround = true;
      }
      t.x = Math.max(this.cameraX + 6, Math.min(this.cameraX + INTERNAL_WIDTH - t.w - 6, t.x));
    }
  }

  private ejectFromTank(tankExploding: boolean): void {
    const p = this.player;
    const t = this.tank;
    p.inTank = false;
    p.vy = -340;
    p.vx = -p.facing * 60;
    p.onGround = false;
    p.invulnTimer = 2.0;
    soundEngine.playSfx('JUMP');
    if (t) {
      t.occupied = false;
      t.vx = 0;
      if (tankExploding) {
        t.dying = true;
        t.dyingTimer = 0.85;
        this.addPopup('TANK EJECT!', '#FF9500', t.x - this.cameraX + 34, t.y - 16);
      }
    }
  }

  private updateCamera(dt: number): void {
    if (this.section === 'MINI_BOSS' || this.section === 'BIG_BOSS') {
      return;
    }

    const leadX = this.player.inTank && this.tank ? this.tank.x : this.player.x;
    const desiredCam = leadX - INTERNAL_WIDTH * 0.36;
    if (desiredCam > this.cameraX) {
      this.cameraX = Math.min(this.maxCameraX, this.cameraX + (desiredCam - this.cameraX) * Math.min(1, dt * 8));
      this.minCameraX = this.cameraX;
    }

    if (this.section === 'TRAVEL_A' && this.cameraX >= this.sectionEndX - 6) {
      this.section = 'MINI_BOSS_INTRO';
      this.introTimer = 1.25;
      if (this.isEndless) {
        const candidates = [1, 2, 3, 4, 5, 6].filter((id) => id !== this.endlessLastMiniBossId);
        const miniId = candidates[Math.floor(Math.random() * candidates.length)] ?? 1;
        this.endlessLastMiniBossId = miniId;
        const mbLvl = getLevelById(miniId);
        this.miniBoss = createMiniBoss(miniId, this.cameraX, mbLvl.miniBossHp, this.getActiveDifficultyConfig());
        this.addPopup(`MINI-BOSS: ${mbLvl.miniBossName}!`, '#FF9500', 240, 80);
      } else {
        this.miniBoss = createMiniBoss(
          this.level.id,
          this.cameraX,
          this.level.miniBossHp,
          DIFFICULTY_CONFIGS[this.difficulty]
        );
        this.addPopup(`MINI-BOSS: ${this.level.miniBossName}!`, '#FF9500', 240, 80);
      }
      soundEngine.playSfx('WARNING');
    }

    if (this.section === 'TRAVEL_B' && this.cameraX >= this.sectionEndX - 6) {
      this.section = 'BIG_BOSS_INTRO';
      if (this.isEndless) {
        const maxBossId = this.endlessWave >= 9 ? 6 : 5;
        const poolIds: number[] = [];
        for (let id = 1; id <= maxBossId; id++) {
          if (id !== this.endlessLastBigBossId) poolIds.push(id);
        }
        const bossId = poolIds[Math.floor(Math.random() * poolIds.length)] ?? 1;
        this.endlessLastBigBossId = bossId;
        const bossLvl = getLevelById(bossId);
        this.introTimer = bossId === 6 ? 2.6 : 2.1;
        this.bigBoss = createBigBoss(
          bossId,
          bossLvl.bossName,
          bossLvl.bossHp,
          bossLvl.bossPhases,
          this.cameraX,
          this.getActiveDifficultyConfig()
        );
        this.setupBossArena();
        this.targetCameraZoom = 0.94;
        this.cameraZoomFocusX = INTERNAL_WIDTH * 0.56;
        this.cameraZoomFocusY = INTERNAL_HEIGHT * 0.52;
        soundEngine.playBgm('BOSS', bossId);
        soundEngine.playSfx('BOSS_WARNING');
        this.bossRoarDelayTimer = 0.72;
        soundEngine.announce('WARNING!');
        this.shakeAmount = 8;
      } else {
        this.introTimer = this.level.id === 6 ? 2.6 : 2.1;
        this.bigBoss = createBigBoss(
          this.level.id,
          this.level.bossName,
          this.level.bossHp,
          this.level.bossPhases,
          this.cameraX,
          DIFFICULTY_CONFIGS[this.difficulty]
        );
        this.setupBossArena();
        // Slight dramatic camera zoom-out for big boss reveal!
        this.targetCameraZoom = 0.94;
        this.cameraZoomFocusX = INTERNAL_WIDTH * 0.56;
        this.cameraZoomFocusY = INTERNAL_HEIGHT * 0.52;
        // Smooth 1s crossfade from level music into boss_battle.mp3 right as the warning starts!
        soundEngine.playBgm('BOSS', this.level.id);
        soundEngine.playSfx('BOSS_WARNING');
        this.bossRoarDelayTimer = 0.72;
        soundEngine.announce('WARNING!');
        this.shakeAmount = 8;
        const script = LEVEL_DIALOGUES[this.level.id];
        if (script) {
          this.enqueueDialogue(script.bossIntro);
        }
      }
    }
  }

  private updateWaveSpawner(dt: number): void {
    if (this.section !== 'TRAVEL_A' && this.section !== 'TRAVEL_B') return;
    if (this.isEndless && this.section === 'TRAVEL_B') return; // Post-boss breather / big boss walk-in

    const cfg = this.getActiveDifficultyConfig();
    let maxOnScreen: number;
    let pool: EnemyKind[];
    let batchBase: number;
    let spawnCooldownBase: number;
    let waveStepDist: number;

    if (this.isEndless) {
      const sc = this.getEndlessScaling();
      pool = sc.enemyPool;
      // Enemy count scales +10% every wave uncapped!
      maxOnScreen = Math.min(24, Math.round(4.5 * sc.enemyCountMult));
      batchBase = Math.max(2, Math.round(2 * sc.enemyCountMult));
      spawnCooldownBase = Math.max(0.55, 2.3 / sc.enemyCountMult);
      waveStepDist = Math.max(95, Math.round(180 / Math.sqrt(sc.enemyCountMult)));
    } else {
      const levelScale = 1 + (this.level.id - 1) * 0.16;
      maxOnScreen = Math.min(9, Math.round((4 + this.level.id * 0.7) * cfg.spawnRateMult));
      pool = this.section === 'TRAVEL_A' ? this.level.enemyPoolA : this.level.enemyPoolB;
      batchBase = this.section === 'TRAVEL_B' ? 3 : 2;
      spawnCooldownBase = Math.max(1.25, 2.7 / (cfg.spawnRateMult * levelScale));
      waveStepDist = 190;
    }

    this.spawnTimer -= dt;
    const triggerByProgress = this.cameraX + INTERNAL_WIDTH >= this.nextWaveX;

    if ((triggerByProgress || this.spawnTimer <= 0) && this.enemies.length < maxOnScreen) {
      const count = Math.min(maxOnScreen - this.enemies.length, batchBase);
      for (let i = 0; i < count; i++) {
        const kind = pool[Math.floor(Math.random() * pool.length)];
        const fromLeft = kind === 'BEAR_SOLDIER' && Math.random() < 0.15;
        const sx = fromLeft
          ? this.cameraX - 24
          : this.cameraX + INTERNAL_WIDTH + 22 + i * 38;
        const sy =
          kind === 'JETPACK_BEAR'
            ? 24 + Math.random() * 44
            : kind === 'RUG_DRONE'
              ? 48 + Math.random() * 52
              : GROUND_Y - 40;
        this.spawnEnemy(kind, sx, sy);
      }
      this.nextWaveX = Math.max(this.nextWaveX + waveStepDist, this.cameraX + INTERNAL_WIDTH + 120);
      this.spawnTimer = spawnCooldownBase;
    }
  }

  public spawnEnemy(kind: EnemyKind, x: number, y: number): void {
    const cfg = DIFFICULTY_CONFIGS[this.difficulty];
    const levelHpBonus = 1 + (this.level.id - 1) * 0.1;
    const baseHpMap: Record<EnemyKind, number> = {
      BEAR_SOLDIER: 1,
      SHIELD_BEAR: 4,
      BAZOOKA_BEAR: 2,
      JETPACK_BEAR: 2,
      RUG_DRONE: 1,
      MINI_TANK: 15,
    };
    const sizeMap: Record<EnemyKind, { w: number; h: number }> = {
      BEAR_SOLDIER: { w: 26, h: 36 },
      SHIELD_BEAR: { w: 30, h: 38 },
      BAZOOKA_BEAR: { w: 36, h: 34 },
      JETPACK_BEAR: { w: 24, h: 42 },
      RUG_DRONE: { w: 38, h: 20 },
      MINI_TANK: { w: 54, h: 44 },
    };

    const rawHp = baseHpMap[kind];
    const hp = rawHp === 1 ? 1 : Math.max(1, Math.round(rawHp * cfg.enemyHpMult * levelHpBonus));
    const { w, h } = sizeMap[kind];
    const grounded = kind !== 'JETPACK_BEAR' && kind !== 'RUG_DRONE';

    this.enemies.push({
      id: this.nextId++,
      kind,
      x,
      y: grounded ? GROUND_Y - h : y,
      vx: 0,
      vy: 0,
      w,
      h,
      facing: x > this.player.x ? -1 : 1,
      hp,
      maxHp: hp,
      state: 'PATROL',
      stateTimer: 0.7 + Math.random() * 0.9,
      fireCooldown: 0.8 + Math.random() * 1.1,
      animTime: Math.random() * 4,
      hitFlash: 0,
      baseY: y,
      swoopPhase: Math.random() * Math.PI * 2,
    });
  }

  private updateEnemies(dt: number): void {
    const px = this.player.x + this.player.w / 2;
    const py = this.player.y + this.player.h / 2;
    const endlessSc = this.isEndless ? this.getEndlessScaling() : null;
    const moveSpd = endlessSc ? endlessSc.enemySpeedMult : 1;
    const spd = endlessSc
      ? endlessSc.bulletSpeedMult
      : DIFFICULTY_CONFIGS[this.difficulty].bulletSpeedMult * (1 + (this.level.id - 1) * 0.06);
    const tierLvl = this.isEndless ? Math.min(6, 1 + Math.floor((this.endlessWave - 1) / 3)) : this.level.id;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.animTime += dt;
      e.fireCooldown -= dt;

      if (e.x < this.cameraX - 110 || e.x > this.cameraX + INTERNAL_WIDTH + 220) {
        if (e.state === 'PANIC' || e.x < this.cameraX - 90) {
          this.enemies.splice(i, 1);
          continue;
        }
      }

      const dx = px - (e.x + e.w / 2);
      const dist = Math.abs(dx);

      switch (e.kind) {
        case 'BEAR_SOLDIER': {
          if (e.state !== 'PANIC' && (dist < 64 || (this.player.inTank && dist < 130)) && Math.random() < dt * 1.4) {
            e.state = 'PANIC';
            e.facing = dx > 0 ? -1 : 1;
            e.vx = e.facing * 120 * moveSpd;
            soundEngine.playSfx('ENEMY_SCREAM');
          }

          if (e.state === 'PANIC') {
            e.x += e.vx * dt;
          } else {
            e.facing = dx >= 0 ? 1 : -1;
            if (dist > 150) {
              e.vx = e.facing * 52 * moveSpd;
              e.state = 'PATROL';
            } else {
              e.vx = 0;
              e.state = 'SHOOT';
            }
            e.x += e.vx * dt;

            if (e.fireCooldown <= 0 && dist < 290 && e.x < this.cameraX + INTERNAL_WIDTH - 12) {
              e.fireCooldown = Math.max(0.85, 1.85 - tierLvl * 0.12);
              soundEngine.playSfx('PISTOL');
              this.projectiles.push({
                fromPlayer: false,
                kind: 'ENEMY_BULLET',
                x: e.x + (e.facing > 0 ? e.w : -4),
                y: e.y + 14,
                vx: e.facing * 155 * spd,
                vy: 0,
                w: 6,
                h: 5,
                damage: 1,
                life: 3,
                color: '#FF9500',
              });
            }
          }
          e.y = GROUND_Y - e.h;
          break;
        }

        case 'SHIELD_BEAR': {
          e.facing = dx >= 0 ? 1 : -1;
          e.vx = dist > 95 ? e.facing * 36 * moveSpd : 0;
          e.x += e.vx * dt;
          e.y = GROUND_Y - e.h;
          if (e.fireCooldown <= 0 && dist < 240 && e.x < this.cameraX + INTERNAL_WIDTH - 12) {
            e.fireCooldown = Math.max(1.0, 2.0 - tierLvl * 0.1);
            soundEngine.playSfx('PISTOL');
            this.projectiles.push({
              fromPlayer: false,
              kind: 'ENEMY_BULLET',
              x: e.x + (e.facing > 0 ? e.w : -4),
              y: e.y + 15,
              vx: e.facing * 150 * spd,
              vy: 0,
              w: 6,
              h: 5,
              damage: 1,
              life: 3,
              color: '#FF87A6',
            });
          }
          break;
        }

        case 'BAZOOKA_BEAR': {
          e.facing = dx >= 0 ? 1 : -1;
          e.vx = dist > 210 ? e.facing * 40 * moveSpd : 0;
          e.x += e.vx * dt;
          e.y = GROUND_Y - e.h;
          if (e.fireCooldown <= 0 && dist < 340 && e.x < this.cameraX + INTERNAL_WIDTH - 14) {
            e.fireCooldown = Math.max(1.3, 2.5 - tierLvl * 0.12);
            soundEngine.playSfx('ROCKET');
            this.projectiles.push({
              fromPlayer: false,
              kind: 'ENEMY_ROCKET',
              x: e.x + (e.facing > 0 ? e.w : -10),
              y: e.y + 11,
              vx: e.facing * 105 * spd,
              vy: 0,
              w: 15,
              h: 8,
              damage: 1,
              life: 4.5,
              shootable: true,
              hp: 1,
            });
          }
          break;
        }

        case 'JETPACK_BEAR': {
          e.facing = dx >= 0 ? 1 : -1;
          e.vx = (-62 - tierLvl * 5) * moveSpd;
          e.x += e.vx * dt;
          e.y = e.baseY + Math.sin(e.animTime * 3.5 + e.swoopPhase) * 20;
          if (e.fireCooldown <= 0 && e.x < this.cameraX + INTERNAL_WIDTH - 20 && e.x > this.cameraX + 20) {
            e.fireCooldown = Math.max(1.0, 1.9 - tierLvl * 0.1);
            soundEngine.playSfx('GRENADE_THROW');
            this.projectiles.push({
              fromPlayer: false,
              kind: 'BOMB',
              x: e.x + e.w / 2,
              y: e.y + e.h - 4,
              vx: e.vx * 0.2,
              vy: 35,
              w: 9,
              h: 12,
              damage: 1,
              life: 3,
              gravity: 270,
              shootable: true,
              hp: 1,
            });
          }
          break;
        }

        case 'RUG_DRONE': {
          e.facing = -1;
          e.vx = (-96 - tierLvl * 8) * moveSpd;
          e.x += e.vx * dt;
          const swoopY = e.baseY + Math.sin(e.animTime * 3.8 + e.swoopPhase) * 48;
          const aimPull = dist < 160 ? (py - e.y) * dt * 2.2 : 0;
          e.y = Math.max(24, Math.min(GROUND_Y - 26, swoopY + aimPull));
          break;
        }

        case 'MINI_TANK': {
          e.facing = -1;
          e.vx = dist > 155 ? -44 * moveSpd : 0;
          e.x += e.vx * dt;
          e.y = GROUND_Y - e.h;
          if (e.fireCooldown <= 0 && dist < 330 && e.x < this.cameraX + INTERNAL_WIDTH - 20) {
            e.fireCooldown = Math.max(1.2, 2.3 - tierLvl * 0.1);
            soundEngine.playSfx('TANK_CANNON');
            this.projectiles.push({
              fromPlayer: false,
              kind: 'ENEMY_ROCKET',
              x: e.x - 8,
              y: e.y + 14,
              vx: -165 * spd,
              vy: -20,
              w: 13,
              h: 8,
              damage: 1,
              life: 3.5,
              gravity: 75,
            });
          }
          break;
        }
      }

      if (e.state !== 'PANIC') {
        const pBox = this.getPlayerHitbox();
        if (rectsOverlap(pBox.x, pBox.y, pBox.w, pBox.h, e.x + 3, e.y + 3, e.w - 6, e.h - 6)) {
          if (this.player.inTank) {
            if (e.kind !== 'MINI_TANK') {
              this.damageEnemy(e, 99, true, this.tank?.vx ?? 100, e.x + e.w * 0.5, e.y + e.h * 0.5, true);
            } else {
              this.hitPlayer();
            }
          } else if (e.kind === 'RUG_DRONE' || e.kind === 'MINI_TANK' || e.kind === 'SHIELD_BEAR') {
            this.hitPlayer();
          }
        }
      }
    }
  }

  private damageEnemy(
    e: EnemyEntity,
    dmg: number,
    pierceShield: boolean,
    bulletVx = 0,
    hitX?: number,
    hitY?: number,
    isExplosive = false
  ): void {
    const ix = hitX ?? e.x + e.w * 0.5;
    const iy = hitY ?? e.y + e.h * 0.5;
    const sparkDir = bulletVx !== 0 ? -Math.sign(bulletVx) : 0;

    if (e.kind === 'SHIELD_BEAR' && !pierceShield) {
      const hitFromFront = (e.facing < 0 && bulletVx > 0) || (e.facing > 0 && bulletVx < 0);
      if (hitFromFront) {
        soundEngine.playSfx('HIT_METAL');
        this.particlePool.spawnHitSparks(ix, iy, '#FFF7AE', 7, sparkDir);
        this.spawnVfx({
          kind: 'HIT_SPARK',
          x: ix,
          y: iy,
          w: 18,
          h: 18,
          vx: 0,
          vy: 0,
          gravity: 0,
          age: 0,
          duration: 0.14,
        });
        return;
      }
    }

    e.hp -= dmg;
    e.hitFlash = 0.08;
    soundEngine.playSfx(e.kind === 'MINI_TANK' || e.kind === 'RUG_DRONE' ? 'HIT_METAL' : 'HIT_FLESH');
    // Fast yellow impact sparks at exact pixel contact point (no screen shake for normal bullets!)
    this.particlePool.spawnHitSparks(ix, iy, '#FFD43B', 6, sparkDir);
    this.spawnVfx({
      kind: 'HIT_SPARK',
      x: ix,
      y: iy,
      w: 14,
      h: 14,
      vx: 0,
      vy: 0,
      gravity: 0,
      age: 0,
      duration: 0.12,
    });
    this.spawnDamageNumber(dmg, ix, iy, '#FFF7AE');

    if (e.hp <= 0) {
      const idx = this.enemies.indexOf(e);
      if (idx !== -1) this.enemies.splice(idx, 1);

      const cx = e.x + e.w / 2;
      const cy = e.y + e.h / 2;
      if (this.isEndless) {
        this.recordEndlessEnemyKill(cx, cy);
      } else {
        this.runEnemiesDestroyed++;
        const scoreMap: Record<EnemyKind, number> = {
          BEAR_SOLDIER: 100,
          SHIELD_BEAR: 250,
          BAZOOKA_BEAR: 250,
          JETPACK_BEAR: 300,
          RUG_DRONE: 150,
          MINI_TANK: 800,
        };
        this.score += scoreMap[e.kind];
      }

      if (e.kind === 'MINI_TANK') {
        this.spawnExplosion(cx, cy, true, true);
        soundEngine.playSfx('EXPLOSION_SMALL');
        this.shakeAmount = Math.max(this.shakeAmount, 7);
        this.spawnScorchMark(cx, GROUND_Y, 54, 16, 'TANK_WRECK');
        this.spawnEnemy('BEAR_SOLDIER', e.x + 16, e.y - 12);
        const driver = this.enemies[this.enemies.length - 1];
        if (driver) {
          driver.state = 'PANIC';
          driver.vx = 115;
        }
      } else if (e.kind === 'RUG_DRONE' || e.kind === 'JETPACK_BEAR') {
        const pl = getEnemySpritePlacement(e);
        const dir = e.vx <= 0 ? -1 : 1;

        if (e.kind === 'RUG_DRONE') {
          // 1. Throw the bear rider off the drone first with flailing flip & falling bear scream!
          const bearDir: 1 | -1 = bulletVx !== 0 ? (bulletVx > 0 ? 1 : -1) : 1;
          const riderScreams = ['NOOO!', 'AAAH!', 'NOOO!', 'AAAH!', 'RUGGED!'];
          soundEngine.playSfx('BEAR_SCREAM_FALL');
          this.fallingDroneBears.push({
            x: cx,
            y: e.y - 4,
            vx: e.vx * 0.3 + bearDir * (48 + Math.random() * 28),
            vy: -135 - Math.random() * 45,
            rot: 0,
            vrot: bearDir * (10.5 + Math.random() * 3),
            targetRot: bearDir * (Math.PI * 0.48),
            animTime: 0,
            state: 'FALLING',
            life: 2.5,
            maxLife: 2.5,
            hitFlash: 0,
            screamText: riderScreams[Math.floor(Math.random() * riderScreams.length)],
            pointsAwarded: false,
            facing: -1,
          });
        } else {
          soundEngine.playSfx('ENEMY_DEATH');
        }

        // 2. Empty drone (or jetpack bear) tilts/spins down with smoke trail and crashes on the ground!
        this.crashingCrafts.push({
          sheet: pl.sheet,
          rect: pl.rect,
          x: pl.x + pl.w * 0.5,
          y: pl.y + pl.h * 0.5,
          w: pl.w,
          h: pl.h,
          vx: e.vx * 0.78,
          vy: 20,
          rot: dir * 0.22,
          vrot: e.kind === 'RUG_DRONE' ? dir * 4.4 : dir * 1.85,
          flipX: pl.flipX,
          hitFlash: 0.08,
          smokeTimer: 0.04,
          kind: e.kind,
        });
      } else {
        // Ground bear soldiers: exact original screaming & spinning fly-off death animation!
        soundEngine.playSfx('ENEMY_DEATH');
        this.screamingBodies.push({
          x: cx,
          y: cy,
          vx: (Math.random() - 0.5) * 140 + (bulletVx !== 0 ? Math.sign(bulletVx) * 60 : 0),
          vy: -200 - Math.random() * 80,
          rot: 0,
          vrot: (Math.random() > 0.5 ? 1 : -1) * 10,
          life: 1.2,
          screamText: SCREAM_WORDS[Math.floor(Math.random() * SCREAM_WORDS.length)],
        });
      }

      if (!this.isEndless && Math.random() < 0.22) {
        this.pickups.push({
          id: this.nextId++,
          kind: Math.random() < 0.7 ? 'GOLD_COIN' : 'GRENADES',
          x: e.x + 6,
          y: e.y,
          vy: -130,
          w: 14,
          h: 15,
          bobPhase: 0,
          collected: false,
        });
      }
    }
  }

  private updateProjectiles(dt: number): void {
    const pBox = this.getPlayerHitbox();

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.age = (pr.age ?? 0) + dt;
      if (pr.gravity) pr.vy += pr.gravity * dt;
      if (pr.curveAccelY) pr.vy += pr.curveAccelY * dt;

      // Rocket booster ignition: starts slow for a split second, then accelerates rapidly!
      if (pr.accel && pr.maxSpeed && pr.age > 0.06) {
        const curSpd = Math.hypot(pr.vx, pr.vy) || 1;
        if (curSpd < pr.maxSpeed) {
          const nextSpd = Math.min(pr.maxSpeed, curSpd + pr.accel * dt);
          const scale = nextSpd / curSpd;
          pr.vx *= scale;
          pr.vy *= scale;
        }
      }

      // Homing logic for Player Rockets & Boss Homing Missiles / Fighter Planes
      if (pr.homing) {
        let tx = 0;
        let ty = 0;
        let found = false;
        if (pr.fromPlayer) {
          let bestDist = 360;
          for (const e of this.enemies) {
            const d = Math.hypot(e.x - pr.x, e.y - pr.y);
            if (d < bestDist) {
              bestDist = d;
              tx = e.x + e.w / 2;
              ty = e.y + e.h / 2;
              found = true;
            }
          }
          if (this.miniBoss && !this.miniBoss.burrowed) {
            tx = this.miniBoss.x + this.miniBoss.w / 2;
            ty = this.miniBoss.y + this.miniBoss.h / 2;
            found = true;
          }
          if (this.bigBoss && !this.bigBoss.defeated && !this.bigBoss.submerged) {
            // Aim for an open core or alive destructible part first!
            const targetPart =
              this.bigBoss.parts.find((pt) => pt.visible && pt.isCore && pt.coreOpen) ??
              this.bigBoss.parts.find((pt) => pt.visible && pt.destructible && !pt.destroyed) ??
              this.bigBoss.parts.find((pt) => pt.visible && pt.hittable);
            if (targetPart) {
              const wr = getPartWorldRect(this.bigBoss, targetPart);
              tx = wr.x + wr.w / 2;
              ty = wr.y + wr.h / 2;
            } else {
              tx = this.bigBoss.x + this.bigBoss.w / 2;
              ty = this.bigBoss.y + this.bigBoss.h / 2;
            }
            found = true;
          }
        } else {
          tx = this.player.x + this.player.w / 2;
          ty = this.player.y + this.player.h / 2;
          found = true;
        }
        if (found && Number.isFinite(tx) && Number.isFinite(ty) && Number.isFinite(pr.x) && Number.isFinite(pr.y)) {
          const desiredAng = Math.atan2(ty - pr.y, tx - pr.x);
          const curSpeed = Math.hypot(pr.vx, pr.vy) || 180;
          const curAng = Math.atan2(pr.vy, pr.vx);
          const diffAng = Math.atan2(Math.sin(desiredAng - curAng), Math.cos(desiredAng - curAng));
          if (Number.isFinite(diffAng)) {
            const nextAng = curAng + Math.max(-dt * 4.2, Math.min(dt * 4.2, diffAng));
            pr.vx = Math.cos(nextAng) * curSpeed;
            pr.vy = Math.sin(nextAng) * curSpeed;
          }
        }
      }

      const prevX = pr.x;
      const prevY = pr.y;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      // L2 Liquidator Whale Harpoons stick into the left arena wall as temporary platforms!
      if (!pr.fromPlayer && pr.stickWallAsPlatform && pr.x <= this.cameraX + 10) {
        const clampedY = Math.max(GROUND_Y - 128, Math.min(GROUND_Y - 34, pr.y));
        this.platforms.push({
          id: this.nextId++,
          x: this.cameraX + 2,
          y: clampedY,
          w: 44,
          h: 10,
          kind: 'HARPOON',
          hp: 0,
          maxHp: 0,
          life: 9.0,
          hitFlash: 0.08,
        });
        soundEngine.playSfx('HIT_METAL');
        this.particlePool.spawnHitSparks(this.cameraX + 8, clampedY + 4, '#FFD43B', 6, 1);
        this.spawnVfx({
          kind: 'HIT_SPARK',
          x: this.cameraX + 8,
          y: clampedY + 4,
          w: 22,
          h: 22,
          vx: 0,
          vy: 0,
          gravity: 0,
          age: 0,
          duration: 0.2,
        });
        this.projectiles.splice(i, 1);
        continue;
      }

      // Metal Slug rocket/missile lingering grey smoke puff trail!
      if (
        pr.kind === 'ROCKET' ||
        pr.kind === 'ENEMY_ROCKET' ||
        pr.kind === 'TANK_SHELL' ||
        pr.kind === 'TORPEDO'
      ) {
        pr.smokeTimer = (pr.smokeTimer ?? 0) - dt;
        if (pr.smokeTimer <= 0) {
          pr.smokeTimer = pr.kind === 'ROCKET' ? 0.028 : 0.055;
          const spdLen = Math.hypot(pr.vx, pr.vy) || 1;
          const tailX = pr.x + pr.w * 0.5 - (pr.vx / spdLen) * (pr.w * 0.55);
          const tailY = pr.y + pr.h * 0.5 - (pr.vy / spdLen) * (pr.w * 0.55);
          this.particlePool.spawn({
            kind: 'SMOKE',
            x: tailX + (Math.random() - 0.5) * 2,
            y: tailY + (Math.random() - 0.5) * 2,
            vx: -pr.vx * 0.04 + (Math.random() - 0.5) * 10,
            vy: -10 - Math.random() * 10,
            gravity: -6,
            drag: 0.94,
            size: pr.kind === 'ROCKET' ? 4 : 3.5,
            endSize: pr.kind === 'ROCKET' ? 10 : 8,
            color: '#CBD5E1',
            color2: '#64748B',
            life: pr.kind === 'ROCKET' ? 0.65 + Math.random() * 0.3 : 0.45 + Math.random() * 0.2,
          });
        }
      }

      // Ground impact
      if (pr.y + pr.h >= GROUND_Y && pr.kind !== 'WAVE') {
        if (
          pr.kind === 'BOMB' ||
          pr.kind === 'ROCK' ||
          pr.kind === 'CONTAINER' ||
          pr.kind === 'FIRE_RAIN' ||
          pr.kind === 'TANK_SHELL' ||
          pr.kind === 'ROCKET' ||
          pr.kind === 'ENEMY_ROCKET'
        ) {
          const isBigBlast = pr.kind === 'ROCKET' || pr.kind === 'TANK_SHELL' || pr.kind === 'BOMB';
          this.spawnExplosion(pr.x + pr.w / 2, GROUND_Y - 6, isBigBlast);
          if (isBigBlast) {
            this.shakeAmount = Math.max(this.shakeAmount, 4.5);
            this.spawnScorchMark(pr.x + pr.w / 2, GROUND_Y, 26, 7, 'SCORCH');
          }
          if (pr.kind === 'ROCKET' || pr.kind === 'ENEMY_ROCKET' || pr.kind === 'TANK_SHELL') {
            soundEngine.playSfx('ROCKET_EXPLOSION');
          } else if (pr.kind === 'BOMB') {
            soundEngine.playSfx('BOMB_BLAST_BIG');
          } else {
            soundEngine.playSfx('EXPLOSION_SMALL');
          }
        }
        this.projectiles.splice(i, 1);
        continue;
      }

      if (pr.life <= 0 || pr.x < this.cameraX - 70 || pr.x > this.cameraX + INTERNAL_WIDTH + 90 || pr.y < -60) {
        this.projectiles.splice(i, 1);
        continue;
      }

      const assets = getLoadedAssets();

      if (pr.fromPlayer) {
        let consumed = false;

        // Shoot down shootable enemy projectiles (torpedoes, curved ice missiles, bombs, fighter planes!)
        for (let j = this.projectiles.length - 1; j >= 0; j--) {
          const other = this.projectiles[j];
          if (other.fromPlayer || !other.shootable) continue;
          if (rectsOverlap(pr.x, pr.y, pr.w, pr.h, other.x, other.y, other.w, other.h)) {
            other.hp = (other.hp ?? 1) - pr.damage;
            if (other.hp <= 0) {
              if (other.kind === 'FIGHTER_PLANE') {
                // Small sky ship tilts, falls out of the sky, crashes on ground and explodes!
                const fx = other.x + other.w * 0.5;
                const fy = other.y + other.h * 0.5;
                soundEngine.playSfx('HIT_METAL');
                this.particlePool.spawnHitSparks(fx, fy, '#FFD43B', 6, -Math.sign(pr.vx || 1));
                this.crashingCrafts.push({
                  sheet: 'bossParts5',
                  rect: BOSS_PART_RECTS.L5.fighterPlane,
                  x: fx,
                  y: fy,
                  w: other.w + 12,
                  h: other.h + 8,
                  vx: other.vx * 0.78,
                  vy: Math.max(25, other.vy + 25),
                  rot: -0.25,
                  vrot: -1.9,
                  flipX: false,
                  hitFlash: 0.08,
                  smokeTimer: 0.04,
                  kind: 'FIGHTER_PLANE',
                });
              } else {
                const isBigBlast = pr.kind === 'ROCKET' || pr.kind === 'TANK_SHELL';
                this.spawnExplosion(other.x + other.w / 2, other.y + other.h / 2, isBigBlast);
                if (isBigBlast) this.shakeAmount = Math.max(this.shakeAmount, 5);
                soundEngine.playSfx('EXPLOSION');
              }
              if (!this.isEndless) {
                this.score += 50;
              }
              this.projectiles.splice(j, 1);
              if (j < i) i--;
            }
            consumed = pr.kind !== 'FLAME';
            break;
          }
        }
        if (consumed) {
          this.projectiles.splice(i, 1);
          continue;
        }

        // Free hostages
        for (const h of this.hostages) {
          if (!h.freed && rectsOverlap(pr.x, pr.y, pr.w, pr.h, h.x, h.y, h.w, h.h)) {
            this.freeHostage(h);
          }
        }

        // Hit normal enemies (pixel-accurate sprite check!)
        const isExplosiveShot = pr.kind === 'ROCKET' || pr.kind === 'TANK_SHELL';
        for (const e of this.enemies) {
          const pl = getEnemySpritePlacement(e);
          const impact = findSpritePlacementSweptImpact(pl, assets, prevX, prevY, pr.x, pr.y, pr.w, pr.h);
          if (impact) {
            this.damageEnemy(e, pr.damage, Boolean(pr.pierceShield), pr.vx, impact.x, impact.y, isExplosiveShot);
            if (isExplosiveShot) {
              this.spawnExplosion(impact.x, impact.y, true);
              soundEngine.playSfx('ROCKET_EXPLOSION');
              this.shakeAmount = Math.max(this.shakeAmount, 5.5);
            }
            if (pr.kind !== 'FLAME') {
              consumed = true;
              break;
            }
          }
        }
        if (consumed) {
          this.projectiles.splice(i, 1);
          continue;
        }

        // Shoot falling drone bear riders mid-air for bonus points!
        for (const fb of this.fallingDroneBears) {
          if (fb.state !== 'FALLING' && fb.state !== 'BOUNCING') continue;
          if (rectsOverlap(pr.x, pr.y, pr.w, pr.h, fb.x - 11, fb.y - 12, 22, 24)) {
            this.hitFallingDroneBear(fb, pr.vx, fb.x, fb.y);
            if (isExplosiveShot) {
              this.spawnExplosion(fb.x, fb.y, true);
              soundEngine.playSfx('ROCKET_EXPLOSION');
              this.shakeAmount = Math.max(this.shakeAmount, 5.5);
            }
            if (pr.kind !== 'FLAME') {
              consumed = true;
              break;
            }
          }
        }
        if (consumed) {
          this.projectiles.splice(i, 1);
          continue;
        }

        // Hit Mini Boss (pixel-accurate articulated part check!)
        if (this.miniBoss && this.section === 'MINI_BOSS') {
          const mbImpact = this.hitMiniBossWithSweptBullet(prevX, prevY, pr.x, pr.y, pr.w, pr.h, pr.damage, pr.vx);
          if (mbImpact) {
            if (isExplosiveShot) {
              this.spawnExplosion(mbImpact.x, mbImpact.y, true);
              soundEngine.playSfx('ROCKET_EXPLOSION');
              this.shakeAmount = Math.max(this.shakeAmount, 5.5);
            }
            if (pr.kind !== 'FLAME') {
              this.projectiles.splice(i, 1);
              continue;
            }
          }
        }

        // Hit Big Boss (pixel-accurate articulated part check!)
        if (this.bigBoss && this.section === 'BIG_BOSS' && !this.bigBoss.defeated) {
          const bossImpact = this.hitBigBossWithSweptBullet(prevX, prevY, pr.x, pr.y, pr.w, pr.h, pr.damage, pr.vx);
          if (bossImpact) {
            if (isExplosiveShot) {
              this.spawnExplosion(bossImpact.x, bossImpact.y, true);
              soundEngine.playSfx('ROCKET_EXPLOSION');
              this.shakeAmount = Math.max(this.shakeAmount, 5.5);
            }
            if (pr.kind !== 'FLAME') {
              this.projectiles.splice(i, 1);
              continue;
            }
          }
        }
      } else {
        // Only destructible cover crates block incoming enemy bullets when visually touched!
        let blockedByCrate = false;
        for (let k = this.platforms.length - 1; k >= 0; k--) {
          const pl = this.platforms[k];
          if (pl.kind !== 'CRATE' || !pl.blocksBullets || pl.hp <= 0) continue;
          if (rectsOverlap(pr.x, pr.y, pr.w, pr.h, pl.x, pl.y, pl.w, pl.h)) {
            pl.hp -= 1;
            pl.hitFlash = 0.08;
            soundEngine.playSfx('HIT_METAL');
            const hitX = Math.max(pl.x, Math.min(pl.x + pl.w, pr.x + pr.w * 0.5));
            const hitY = Math.max(pl.y, Math.min(pl.y + pl.h, pr.y + pr.h * 0.5));
            this.particlePool.spawnHitSparks(hitX, hitY, '#FFD43B', 5, -Math.sign(pr.vx || -1));
            this.particlePool.spawnDebris(hitX, hitY, 2, 'WOOD', 0.6);
            this.spawnVfx({
              kind: 'HIT_SPARK',
              x: hitX,
              y: hitY,
              w: 16,
              h: 16,
              vx: 0,
              vy: 0,
              gravity: 0,
              age: 0,
              duration: 0.14,
            });
            if (pl.hp <= 0) {
              // Crates break into spinning wood pieces + dust puff!
              const cx = pl.x + pl.w / 2;
              const cy = pl.y + pl.h / 2;
              this.particlePool.spawnDebris(cx, cy, 11, 'WOOD', 1.05);
              this.particlePool.spawnDustPuff(cx, pl.y + pl.h, 7, 0);
              this.spawnScorchMark(cx, GROUND_Y, 24, 6, 'CRATE_SCORCH');
              soundEngine.playSfx('PART_BREAK');
              this.platforms.splice(k, 1);
            }
            blockedByCrate = true;
            break;
          }
        }
        if (blockedByCrate) {
          this.projectiles.splice(i, 1);
          continue;
        }

        // Hit player
        if (rectsOverlap(pr.x, pr.y, pr.w, pr.h, pBox.x, pBox.y, pBox.w, pBox.h)) {
          this.hitPlayer();
          this.spawnExplosion(pr.x + pr.w / 2, pr.y + pr.h / 2, false);
          this.projectiles.splice(i, 1);
        }
      }
    }
  }

  private updateGrenades(dt: number): void {
    const pBox = this.getPlayerHitbox();
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuse -= dt;
      g.vy += GRAVITY * 0.8 * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.rot += dt * 10;

      if (g.y + 10 >= GROUND_Y) {
        g.y = GROUND_Y - 10;
        if (g.bounces < 1) {
          g.bounces++;
          g.vy = -160;
          g.vx *= 0.65;
          soundEngine.playSfx('GRENADE_BOUNCE');
        } else {
          this.detonateGrenade(g);
          this.grenades.splice(i, 1);
          continue;
        }
      }

      let directHit = false;
      const assets = getLoadedAssets();
      if (g.fromPlayer) {
        for (const e of this.enemies) {
          if (findSpritePlacementAreaImpact(getEnemySpritePlacement(e), assets, g.x - 6, g.y - 6, 12, 12)) {
            directHit = true;
            break;
          }
        }
        if (!directHit && this.miniBoss && !this.miniBoss.burrowed) {
          if (this.miniBoss.hp > 0) {
            for (const part of this.miniBoss.parts) {
              if (!part.visible || part.destroyed || (!part.hittable && !part.destructible)) continue;
              if (findBossPartAreaImpact(this.miniBoss, part, assets, g.x - 6, g.y - 6, 12, 12)) {
                directHit = true;
                break;
              }
            }
          }
          if (!directHit) {
            const tp = getMiniBossTwinPlacement(this.miniBoss);
            if (tp && findSpritePlacementAreaImpact(tp, assets, g.x - 6, g.y - 6, 12, 12)) {
              directHit = true;
            }
          }
        }
        if (!directHit && this.bigBoss && !this.bigBoss.defeated && !this.bigBoss.submerged) {
          for (const part of this.bigBoss.parts) {
            if (!part.visible || part.destroyed || (!part.hittable && !part.destructible && !part.isCore)) continue;
            if (findBossPartAreaImpact(this.bigBoss, part, assets, g.x - 6, g.y - 6, 12, 12)) {
              directHit = true;
              break;
            }
          }
        }
      } else if (rectsOverlap(g.x - 6, g.y - 6, 12, 12, pBox.x, pBox.y, pBox.w, pBox.h)) {
        directHit = true;
      }

      if (directHit || g.fuse <= 0) {
        this.detonateGrenade(g);
        this.grenades.splice(i, 1);
      }
    }
  }

  private detonateGrenade(g: GrenadeEntity): void {
    this.spawnExplosion(g.x, g.y, true);
    if (g.y >= GROUND_Y - 26) {
      this.spawnScorchMark(g.x, GROUND_Y, 30, 8, 'SCORCH');
    }
    soundEngine.playSfx('BOMB_BLAST_BIG');
    this.shakeAmount = Math.max(this.shakeAmount, 7);
    const rx = g.x - 42;
    const ry = g.y - 42;
    const rw = 84;
    const rh = 84;
    const assets = getLoadedAssets();

    if (g.fromPlayer) {
      for (const e of [...this.enemies]) {
        const hit = findSpritePlacementAreaImpact(getEnemySpritePlacement(e), assets, rx, ry, rw, rh);
        if (hit) {
          this.damageEnemy(e, 10, true, hit.x - g.x, hit.x, hit.y, true);
        }
      }
      for (const fb of this.fallingDroneBears) {
        if (fb.state !== 'FALLING' && fb.state !== 'BOUNCING') continue;
        if (rectsOverlap(rx, ry, rw, rh, fb.x - 11, fb.y - 12, 22, 24)) {
          this.hitFallingDroneBear(fb, fb.x - g.x, fb.x, fb.y);
        }
      }
      if (this.miniBoss && this.section === 'MINI_BOSS') {
        this.hitMiniBossWithRect(rx, ry, rw, rh, 12);
      }
      if (this.bigBoss && this.section === 'BIG_BOSS' && !this.bigBoss.defeated) {
        this.hitBigBossWithRect(rx, ry, rw, rh, 14);
      }
    } else {
      const pBox = this.getPlayerHitbox();
      if (rectsOverlap(rx + 12, ry + 12, rw - 24, rh - 24, pBox.x, pBox.y, pBox.w, pBox.h)) {
        this.hitPlayer();
      }
    }
  }

  private updateLasers(dt: number): void {
    const pBox = this.getPlayerHitbox();
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      if (l.chargeTimer > 0) {
        l.chargeTimer -= dt;
      } else {
        l.activeTimer -= dt;
        // Support smooth sweeping laser beams (L4 Freeze Ray, L6 Core Laser Sweep!)
        if (l.sweepTargetYEnd !== undefined && l.sweepTotalTime && l.sweepTotalTime > 0) {
          const stepRate = (l.sweepTargetYEnd - l.targetY) * Math.min(1, dt * 2.2);
          l.targetY += stepRate;
        }
        const px = pBox.x + pBox.w / 2;
        const py = pBox.y + pBox.h / 2;
        const dist = pointToSegmentDist(px, py, l.x, l.y, l.targetX, l.targetY);
        if (dist < l.width * 0.55 + 8) {
          if (l.isFreeze && !this.player.inTank && this.player.invulnTimer <= 0 && this.player.frozenTimer <= 0) {
            this.player.frozenTimer = 1.4;
            this.player.freezeMashCount = 0;
            if (this.bigBoss) this.bigBoss.attackHitPlayer = true;
            soundEngine.playSfx('FREEZE');
            this.addPopup('FROZEN! MASH TO BREAK!', '#18DAEB', px - this.cameraX, py - 24);
          } else if (!l.isFreeze) {
            this.hitPlayer();
          }
        }
        if (l.activeTimer <= 0) {
          this.lasers.splice(i, 1);
        }
      }
    }
  }

  private updateCandles(dt: number): void {
    const pBox = this.getPlayerHitbox();
    for (let i = this.candles.length - 1; i >= 0; i--) {
      const c = this.candles[i];
      if (c.warnTimer > 0) {
        c.warnTimer -= dt;
      } else {
        c.activeTimer -= dt;
        c.height = Math.min(c.maxHeight, c.height + dt * 520);
        if (rectsOverlap(c.x, GROUND_Y - c.height, c.width, c.height, pBox.x, pBox.y, pBox.w, pBox.h)) {
          this.hitPlayer();
        }
        if (c.activeTimer <= 0) {
          this.candles.splice(i, 1);
        }
      }
    }
  }

  private updatePickups(dt: number): void {
    const pBox = this.getPlayerHitbox();
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.bobPhase += dt * 4.5;
      if (!pk.hiddenSpot && pk.y + pk.h < GROUND_Y && pk.kind !== 'GOLD_COIN') {
        pk.vy += GRAVITY * 0.7 * dt;
        pk.y += pk.vy * dt;
        if (pk.y + pk.h >= GROUND_Y) {
          pk.y = GROUND_Y - pk.h;
          pk.vy = 0;
        }
      }
      if (rectsOverlap(pBox.x, pBox.y, pBox.w, pBox.h, pk.x - 4, pk.y - 4, pk.w + 8, pk.h + 8)) {
        this.collectPickup(pk);
        this.pickups.splice(i, 1);
      }
    }
  }

  private collectPickup(pk: PickupEntity): void {
    const p = this.player;
    const sx = pk.x - this.cameraX;
    const sy = pk.y - 12;

    switch (pk.kind) {
      case 'CRATE_H':
        p.weapon = 'H';
        p.ammo = 200;
        if (!this.isEndless) this.score += 300;
        soundEngine.playSfx('WEAPON_PICKUP');
        soundEngine.announce('HEAVY MACHINE GUN!');
        this.addPopup('HEAVY MACHINE GUN!', '#D0FA49', sx, sy);
        break;
      case 'CRATE_S':
        p.weapon = 'S';
        p.ammo = 45;
        if (!this.isEndless) this.score += 300;
        soundEngine.playSfx('WEAPON_PICKUP');
        soundEngine.announce('SPREAD SHOT!');
        this.addPopup('SPREAD SHOT!', '#38BDF8', sx, sy);
        break;
      case 'CRATE_F':
        p.weapon = 'F';
        p.ammo = 30;
        if (!this.isEndless) this.score += 300;
        soundEngine.playSfx('WEAPON_PICKUP');
        soundEngine.announce('FLAME SHOT!');
        this.addPopup('FLAME SHOT!', '#FF9500', sx, sy);
        break;
      case 'CRATE_R':
        p.weapon = 'R';
        p.ammo = 20;
        if (!this.isEndless) this.score += 300;
        soundEngine.playSfx('WEAPON_PICKUP');
        soundEngine.announce('ROCKET LAUNCHER!');
        this.addPopup('ROCKET LAUNCHER!', '#FF87A6', sx, sy);
        break;
      case 'GRENADES':
        p.grenades = Math.min(30, p.grenades + 5);
        if (!this.isEndless) this.score += 200;
        soundEngine.playSfx('PICKUP');
        this.addPopup('+5 BOMBS!', '#D0FA49', sx, sy);
        break;
      case 'EXTRA_LIFE':
        p.lives = Math.min(9, p.lives + 1);
        soundEngine.playSfx('HEALTH_PICKUP');
        soundEngine.announce('1 UP!');
        this.addPopup('1-UP! EXTRA LIFE!', '#D0FA49', sx, sy);
        break;
      case 'GOLD_COIN':
        this.score += 100;
        soundEngine.playSfx('COIN');
        this.addPopup('+100', '#FFD43B', sx, sy);
        break;
      case 'XO_TOKEN': {
        this.cpPoints += 1;
        this.score += 1000;
        soundEngine.playSfx('CP_PICKUP');
        const cx = pk.x + pk.w * 0.5;
        const cy = pk.y + pk.h * 0.5;
        // Bright mint-green & white sparkle burst when CP coin is collected!
        this.particlePool.spawnHitSparks(cx, cy, '#4ADE80', 10);
        this.particlePool.spawnHitSparks(cx, cy, '#ECFDF5', 6);
        this.spawnVfx({
          kind: 'HIT_SPARK',
          x: cx,
          y: cy,
          w: 22,
          h: 22,
          vx: 0,
          vy: 0,
          gravity: 0,
          age: 0,
          duration: 0.22,
        });
        this.addPopup('+CP', '#4ADE80', sx + pk.w * 0.5, sy);
        break;
      }
      case 'HEALTH_EGG':
        p.eggs++;
        this.score += 250;
        if (p.eggs >= 3) {
          p.eggs = 0;
          p.lives = Math.min(9, p.lives + 1);
          soundEngine.playSfx('HEALTH_PICKUP');
          soundEngine.announce('1 UP!');
          this.addPopup('1-UP! EXTRA LIFE!', '#D0FA49', sx, sy);
        } else {
          soundEngine.playSfx('HEALTH_PICKUP');
          this.addPopup(`EGG ${p.eggs}/3!`, '#FF9500', sx, sy);
        }
        break;
    }
  }

  private updateHostages(dt: number): void {
    const pBox = this.getPlayerHitbox();
    for (let i = this.hostages.length - 1; i >= 0; i--) {
      const h = this.hostages[i];
      if (!h.freed) {
        if (rectsOverlap(pBox.x, pBox.y, pBox.w, pBox.h, h.x - 4, h.y, h.w + 8, h.h)) {
          this.freeHostage(h);
        }
      } else if (!h.fleeing) {
        h.saluteTimer -= dt;
        if (h.saluteTimer <= 0) {
          h.fleeing = true;
          h.vx = -135;
        }
      } else {
        h.x += h.vx * dt;
        if (h.x < this.cameraX - 40) {
          this.hostages.splice(i, 1);
        }
      }
    }
  }

  private freeHostage(h: HostageEntity): void {
    if (h.freed) return;
    h.freed = true;
    h.saluteTimer = 0.85;
    this.chicksRescuedLevel++;
    this.totalChicksInRun++;
    this.score += 500;
    soundEngine.playSfx('HOSTAGE');
    soundEngine.announce('THANK YOU!');
    this.addPopup('THANK YOU! +500', '#D0FA49', h.x - this.cameraX, h.y - 16);

    const rewards: PickupKind[] = ['CRATE_H', 'CRATE_F', 'CRATE_R', 'GRENADES', 'XO_TOKEN', 'HEALTH_EGG'];
    const reward = rewards[Math.floor(Math.random() * rewards.length)];
    this.pickups.push({
      id: this.nextId++,
      kind: reward,
      x: h.x + 12,
      y: h.y - 6,
      vy: -155,
      w: 20,
      h: 20,
      bobPhase: 0,
      collected: false,
    });
  }

  private updateBosses(dt: number): void {
    const bossCtx: BossUpdateContext = {
      dt,
      cameraX: this.cameraX,
      playerX: this.player.x + this.player.w / 2,
      playerY: this.player.y + this.player.h / 2,
      diff: this.getActiveDifficultyConfig(),
      bossCooldownMult: this.isEndless ? this.getEndlessScaling().bossCooldownMult : 1,
      spawnProjectile: (p: ProjectileEntity) => this.projectiles.push(p),
      spawnGrenade: (g: GrenadeEntity) => this.grenades.push(g),
      spawnEnemy: (kind: EnemyKind, x: number, y: number) => this.spawnEnemy(kind, x, y),
      spawnLaser: (l: LaserHazard) => this.lasers.push(l),
      spawnCandle: (c: RedCandleHazard) => this.candles.push(c),
      spawnVfx: (v: VfxSpriteEntity) => this.spawnVfx(v),
      spawnBrokenPart: (b: BrokenPartDebris) => this.brokenParts.push(b),
      spawnTelegraph: (t: TelegraphMarker) => this.telegraphs.push(t),
      spawnPickup: (kind: PickupKind, x: number, y: number) => {
        this.pickups.push({
          id: this.nextId++,
          kind,
          x,
          y,
          vy: -150,
          w: 20,
          h: 20,
          bobPhase: 0,
          collected: false,
        });
      },
      spawnBubble: (x: number, y: number) => {
        this.particlePool.spawn({
          kind: 'BUBBLE',
          x,
          y,
          vx: (Math.random() - 0.5) * 18,
          vy: -38 - Math.random() * 24,
          size: 4 + Math.random() * 3,
          color: '#18DAEB',
          life: 0.45,
          gravity: -12,
        });
      },
      spawnSmoke: (x: number, y: number, count = 4, dark = false, spread = 10, scale = 0.85) => {
        this.particlePool.spawnSmokeCloud(x, y, count, { dark, spread, scale });
      },
      spawnFire: (x: number, y: number, count = 4, spread = 8) => {
        this.particlePool.spawnFireCluster(x, y, count, spread);
      },
      spawnSparks: (x: number, y: number, count = 5, color = '#FFD43B') => {
        this.particlePool.spawnHitSparks(x, y, color, count);
      },
      spawnDebris: (x: number, y: number, count = 6, material: 'METAL' | 'ROCK' | 'WOOD' = 'METAL') => {
        this.particlePool.spawnDebris(x, y, count, material);
      },
      spawnStepPuff: (x: number, y: number, snow = false) => {
        const count = snow ? 6 : 5;
        for (let i = 0; i < count; i++) {
          this.particlePool.spawn({
            kind: 'DUST',
            x: x + (Math.random() - 0.5) * 16,
            y: y - 2,
            vx: (Math.random() - 0.5) * 44,
            vy: -16 - Math.random() * 26,
            gravity: snow ? 28 : -4,
            drag: 0.93,
            size: 3.5 + Math.random() * 2.5,
            endSize: 7.5 + Math.random() * 3,
            color: snow ? '#F0F9FF' : '#D6D3D1',
            color2: snow ? '#BAE6FD' : '#A8A29E',
            life: 0.34 + Math.random() * 0.18,
          });
        }
      },
      spawnSmallBossBlast: (x: number, y: number) => {
        this.spawnVfx({
          kind: 'EXPLOSION',
          x,
          y,
          w: 32,
          h: 30,
          vx: 0,
          vy: 0,
          gravity: 0,
          age: 0,
          duration: 0.3,
        });
        this.particlePool.spawnExplosionBurst(x, y, 'SMALL', true);
      },
      triggerShake: (amt: number) => {
        this.shakeAmount = Math.max(this.shakeAmount, amt);
      },
      triggerHitStop: (sec: number) => {
        this.hitStopTimer = Math.max(this.hitStopTimer, sec);
      },
      triggerPhaseDialogue: (levelId: number, phase: number) => {
        if (this.isEndless) return;
        const script = LEVEL_DIALOGUES[levelId];
        if (!script) return;
        if (phase === 2) this.enqueueDialogue(script.phase2);
        else if (phase === 3) this.enqueueDialogue(script.phase3);
      },
      addPopup: (text: string, color: string, x?: number, y?: number) => this.addPopup(text, color, x, y),
      playSfx: (k: SfxKind) => soundEngine.playSfx(k),
      enemies: this.enemies,
    };

    if (this.miniBoss && this.section === 'MINI_BOSS') {
      updateMiniBoss(this.miniBoss, bossCtx);
      const mb = this.miniBoss;
      if (mb.twinPartner) {
        const jDecay = Math.exp(-18 * dt);
        if (mb.twinPartner.hitJoltX) {
          mb.twinPartner.hitJoltX = Math.abs(mb.twinPartner.hitJoltX) < 0.05 ? 0 : mb.twinPartner.hitJoltX * jDecay;
        }
        if (mb.twinPartner.hitJoltY) {
          mb.twinPartner.hitJoltY = Math.abs(mb.twinPartner.hitJoltY) < 0.05 ? 0 : mb.twinPartner.hitJoltY * jDecay;
        }
      }
      const pBox = this.getPlayerHitbox();
      if (!mb.burrowed && mb.hp > 0 && rectsOverlap(pBox.x, pBox.y, pBox.w, pBox.h, mb.x + 8, mb.y + 8, mb.w - 16, mb.h - 12)) {
        this.hitPlayer();
      }
      if (mb.levelId === 2) {
        const pivotX = mb.x + 14;
        const pivotY = mb.y + 18;
        const ballX = pivotX + Math.sin(mb.swingAngle) * 76 - 14;
        const ballY = pivotY + Math.cos(mb.swingAngle) * 76 + 8;
        if (rectsOverlap(pBox.x, pBox.y, pBox.w, pBox.h, ballX, ballY, 26, 26)) {
          this.hitPlayer();
        }
      }
    }

    if (this.bigBoss && this.section === 'BIG_BOSS') {
      updateBigBoss(this.bigBoss, bossCtx);
      const b = this.bigBoss;
      if (!b.submerged && !b.defeated) {
        const pBox = this.getPlayerHitbox();
        // Check contact with main boss chassis or lunging melee arms (buzzsaw, drill, claws)
        if (rectsOverlap(pBox.x, pBox.y, pBox.w, pBox.h, b.x + 16, b.y + 26, b.w - 28, b.h - 28)) {
          this.hitPlayer();
        } else if (b.aiState === 'ATTACK') {
          for (const part of b.parts) {
            if (!part.visible || part.destroyed) continue;
            if (part.id === 'buzzsawClaw' || part.id === 'drill' || part.id === 'drillArm' || part.id === 'fistArm') {
              const wr = getPartWorldRect(b, part);
              if (rectsOverlap(pBox.x, pBox.y, pBox.w, pBox.h, wr.x + 6, wr.y + 6, wr.w - 12, wr.h - 12)) {
                this.hitPlayer();
                break;
              }
            }
          }
        }
      }
    }
  }

  private applyMiniBossPartHit(
    mb: MiniBossEntity,
    dmg: number,
    hitDir: number,
    testPart: (part: MiniBossEntity['parts'][number]) => HitPoint | null
  ): HitPoint | null {
    if (mb.burrowed || mb.hp <= 0) return null;
    const frontToBack = [...mb.parts].sort((a, b) => b.zIndex - a.zIndex);
    const dir = hitDir === 0 ? 1 : Math.sign(hitDir);

    // 1. Destructible mini-boss parts (crane claw arm, yeti cannons, bomber bomb rack)
    for (const part of frontToBack) {
      if (!part.visible || part.destroyed || !part.destructible) continue;
      const impact = testPart(part);
      if (!impact) continue;

      part.hitFlash = 0.08;
      part.hpBarTimer = 1.5;
      part.hitJoltX = dir * 4.5;
      part.hitJoltY = -1.4;
      part.hitJoltAngle = dir * 0.09;
      part.hp = Math.max(0, part.hp - dmg);
      mb.hp = Math.max(0, mb.hp - dmg * 0.85);
      mb.hitFlash = 0.06;

      if (part.hp <= 0) {
        const wr = getPartWorldRect(mb, part);
        part.hitFlash = 0;
        part.hpBarTimer = 0;
        part.telegraphFlash = 0;
        part.destroyed = true;
        part.visible = false;
        this.hitStopTimer = 0.045;
        this.shakeAmount = Math.max(this.shakeAmount, 7.5);
        soundEngine.playSfx('PART_BREAK');
        if (!this.isEndless) {
          this.score += 400;
          this.addPopup(`${part.label.toUpperCase()} BROKEN! +400`, '#FF9500', wr.x - this.cameraX + wr.w / 2, wr.y);
        } else {
          this.addPopup(`${part.label.toUpperCase()} BROKEN!`, '#FF9500', wr.x - this.cameraX + wr.w / 2, wr.y);
        }

        const cx = wr.x + wr.w / 2;
        const cy = wr.y + wr.h / 2;
        this.brokenParts.push({
          sheet: mb.sheet,
          rect: part.rect,
          x: cx,
          y: cy,
          w: part.drawW,
          h: part.drawH,
          vx: -65 - Math.random() * 55,
          vy: -165 - Math.random() * 45,
          rot: part.angle,
          vrot: (Math.random() > 0.5 ? 1 : -1) * 7,
          life: 1.75,
          flipX: part.flipX,
          bounced: false,
          smokeTimer: 0,
        });
        this.spawnExplosion(cx, cy, true, true);
        this.particlePool.spawnDebris(cx, cy, 8, 'METAL', 1.1);
        this.particlePool.spawnSmokeCloud(mb.x + part.anchorX, mb.y + part.anchorY, 5, { dark: true, spread: 8, scale: 0.85 });
      }
      return impact;
    }

    // 2. Main hittable mini-boss parts
    for (const part of frontToBack) {
      if (!part.visible || part.destroyed || !part.hittable) continue;
      const impact = testPart(part);
      if (!impact) continue;

      part.hitFlash = 0.08;
      part.hitJoltX = dir * 4.2;
      part.hitJoltY = -1.2;
      part.hitJoltAngle = dir * 0.075;
      mb.hp = Math.max(0, mb.hp - dmg);
      mb.hitFlash = 0.08;
      return impact;
    }
    return null;
  }

  private hitMiniBossWithSweptBullet(
    prevX: number,
    prevY: number,
    curX: number,
    curY: number,
    bw: number,
    bh: number,
    dmg: number,
    bulletVx = 1
  ): HitPoint | null {
    const mb = this.miniBoss;
    if (!mb) return null;
    const assets = getLoadedAssets();
    const hitDir = Math.sign(bulletVx || 1);

    let hitPoint: HitPoint | null = this.applyMiniBossPartHit(mb, dmg, hitDir, (part) =>
      findBossPartSweptImpact(mb, part, assets, prevX, prevY, curX, curY, bw, bh)
    );

    if (!hitPoint) {
      const twinPl = getMiniBossTwinPlacement(mb);
      if (twinPl && mb.twinPartner) {
        const imp = findSpritePlacementSweptImpact(twinPl, assets, prevX, prevY, curX, curY, bw, bh);
        if (imp) {
          mb.twinPartner.hp = Math.max(0, mb.twinPartner.hp - dmg);
          mb.twinPartner.hitFlash = 0.08;
          mb.twinPartner.hitJoltX = hitDir * 4.5;
          mb.twinPartner.hitJoltY = -1.4;
          hitPoint = imp;
          if (mb.twinPartner.hp <= 0) {
            mb.twinPartner.alive = false;
            mb.twinPartner.hitFlash = 0;
            this.spawnExplosion(mb.twinPartner.x + 34, mb.twinPartner.y + 28, true);
            soundEngine.playSfx('BIG_EXPLOSION');
          }
        }
      }
    }

    if (hitPoint) {
      this.onMiniBossDamaged(mb, hitPoint.x, hitPoint.y, dmg);
    }
    return hitPoint;
  }

  private hitMiniBossWithRect(rx: number, ry: number, rw: number, rh: number, dmg: number): boolean {
    const mb = this.miniBoss;
    if (!mb) return false;
    const assets = getLoadedAssets();

    let hitPoint: HitPoint | null = this.applyMiniBossPartHit(mb, dmg, 1, (part) =>
      findBossPartAreaImpact(mb, part, assets, rx, ry, rw, rh)
    );

    if (!hitPoint) {
      const twinPl = getMiniBossTwinPlacement(mb);
      if (twinPl && mb.twinPartner) {
        const imp = findSpritePlacementAreaImpact(twinPl, assets, rx, ry, rw, rh);
        if (imp) {
          mb.twinPartner.hp = Math.max(0, mb.twinPartner.hp - dmg);
          mb.twinPartner.hitFlash = 0.08;
          mb.twinPartner.hitJoltX = 4.5;
          mb.twinPartner.hitJoltY = -1.4;
          hitPoint = imp;
          if (mb.twinPartner.hp <= 0) {
            mb.twinPartner.alive = false;
            mb.twinPartner.hitFlash = 0;
            this.spawnExplosion(mb.twinPartner.x + 34, mb.twinPartner.y + 28, true);
            soundEngine.playSfx('BIG_EXPLOSION');
          }
        }
      }
    }

    if (hitPoint) {
      this.onMiniBossDamaged(mb, hitPoint.x, hitPoint.y, dmg);
      return true;
    }
    return false;
  }

  private onMiniBossDamaged(mb: MiniBossEntity, hitX: number, hitY: number, dmg: number): void {
    soundEngine.playSfx('HIT_METAL');
    this.shakeAmount = Math.max(this.shakeAmount, 1.8);
    this.particlePool.spawnHitSparks(hitX, hitY, '#FFD43B', 7);
    this.spawnVfx({
      kind: 'HIT_SPARK',
      x: hitX,
      y: hitY,
      w: 18,
      h: 18,
      vx: 0,
      vy: 0,
      gravity: 0,
      age: 0,
      duration: 0.14,
    });
    this.spawnDamageNumber(dmg, hitX, hitY, '#FFF7AE');

    const totalHp = mb.hp + (mb.twinPartner ? mb.twinPartner.hp : 0);
    if (totalHp <= 0) {
      const cx = mb.x + mb.w / 2;
      const cy = mb.y + mb.h / 2;
      // Dramatic multi-burst explosion + smoke cloud + debris + scorch mark for defeated mini-boss!
      this.spawnExplosion(cx, cy, true, true);
      this.spawnExplosion(cx - 20, cy - 10, false, true);
      this.spawnExplosion(cx + 22, cy + 8, false, true);
      this.particlePool.spawnDebris(cx, cy, 12, 'METAL', 1.25);
      this.spawnScorchMark(cx, GROUND_Y, 64, 16, 'TANK_WRECK');
      soundEngine.playSfx('BIG_EXPLOSION');
      this.hitStopTimer = 0.05;
      this.shakeAmount = 10;
      this.miniBoss = null;
      this.lasers = [];
      this.telegraphs = [];
      if (this.isEndless) {
        this.recordEndlessBossKill(cx, cy);
        this.spawnEndlessBossDrop(cx, cy);
        this.section = 'TRAVEL_B';
        if (this.endlessWave % 3 === 0) {
          // Every 3rd wave: short walk into a random Big Boss!
          this.sectionEndX = this.cameraX + 200;
          this.maxCameraX = this.sectionEndX;
          this.addPopup('BOSS APPROACHING ->', '#FF9500', 240, 82);
        } else {
          // Brief grace window to collect post-boss pickup before fading to next wave!
          this.sectionEndX = this.cameraX + 99999;
          this.maxCameraX = this.cameraX + 180;
          this.endlessWavePendingTimer = 2.0;
        }
      } else {
        this.runBossesDestroyed++;
        this.score += 2000 * this.level.id;
        this.section = 'TRAVEL_B';
        this.checkpointReached = true;
        this.checkpointTimer = 2.6;
        this.sectionEndX = this.cameraX + this.level.travelBLength;
        this.maxCameraX = this.sectionEndX;
        this.nextWaveX = this.cameraX + INTERNAL_WIDTH + 90;
        this.populateSectionObjects('TRAVEL_B');
        this.addPopup('CHECKPOINT! GO ->', '#D0FA49', 240, 82);
        soundEngine.announce('CHECKPOINT!');
      }
    }
  }

  private hitBigBossWithSweptBullet(
    prevX: number,
    prevY: number,
    curX: number,
    curY: number,
    bw: number,
    bh: number,
    dmg: number,
    bulletVx = 1
  ): HitPoint | null {
    const b = this.bigBoss;
    if (!b || b.defeated || b.submerged) return null;
    const assets = getLoadedAssets();
    return this.applyBigBossPixelHit(
      b,
      dmg,
      (part) => findBossPartSweptImpact(b, part, assets, prevX, prevY, curX, curY, bw, bh),
      Math.sign(bulletVx || 1)
    );
  }

  private hitBigBossWithRect(rx: number, ry: number, rw: number, rh: number, dmg: number): boolean {
    const b = this.bigBoss;
    if (!b || b.defeated || b.submerged) return false;
    const assets = getLoadedAssets();
    return Boolean(
      this.applyBigBossPixelHit(
        b,
        dmg,
        (part) => findBossPartAreaImpact(b, part, assets, rx, ry, rw, rh),
        1
      )
    );
  }

  private applyBigBossPixelHit(
    b: BigBossEntity,
    dmg: number,
    testPart: (part: BigBossEntity['parts'][number]) => HitPoint | null,
    hitDir = 1
  ): HitPoint | null {
    const recoveryBonus = b.aiState === 'RECOVERY' ? 1.3 : 1.0;
    const dir = hitDir === 0 ? 1 : Math.sign(hitDir);
    // Test front-most visible parts first within each priority tier
    const frontToBack = [...b.parts].sort((a, c) => c.zIndex - a.zIndex);

    // 1. Destructible parts (arms, cannons, turrets, pods — each has its own HP bar!)
    for (const part of frontToBack) {
      if (!part.visible || part.destroyed || !part.destructible) continue;
      const impact = testPart(part);
      if (!impact) continue;

      const appliedPartDmg = dmg * recoveryBonus;
      part.hitFlash = 0.08;
      part.hpBarTimer = 1.5;
      // Keep Level 4 Ice Bear arms pinned to their shoulder sockets (rotational jolt only, no positional detach)
      if (b.levelId === 4 && (part.id === 'freezeArm' || part.id === 'fistArm')) {
        part.hitJoltX = 0;
        part.hitJoltY = 0;
        part.hitJoltAngle = dir * 0.085;
      } else {
        part.hitJoltX = dir * 5.2;
        part.hitJoltY = -1.6;
        part.hitJoltAngle = dir * 0.095;
      }
      part.hp = Math.max(0, part.hp - appliedPartDmg);
      b.hp = Math.max(0, b.hp - dmg * 0.85 * recoveryBonus);
      soundEngine.playSfx('HIT_METAL');
      this.shakeAmount = Math.max(this.shakeAmount, 1.8);
      this.particlePool.spawnHitSparks(impact.x, impact.y, '#FFD43B', 7);
      this.spawnVfx({
        kind: 'HIT_SPARK',
        x: impact.x,
        y: impact.y,
        w: 20,
        h: 20,
        vx: 0,
        vy: 0,
        gravity: 0,
        age: 0,
        duration: 0.14,
      });
      this.spawnDamageNumber(appliedPartDmg, impact.x, impact.y, '#FF9500');

      if (part.hp <= 0) {
        const wr = getPartWorldRect(b, part);
        part.hitFlash = 0;
        part.hpBarTimer = 0;
        part.telegraphFlash = 0;
        part.destroyed = true;
        part.visible = false;
        this.hitStopTimer = 0.05;
        this.shakeAmount = Math.max(this.shakeAmount, 9);
        soundEngine.playSfx('PART_BREAK');
        if (!this.isEndless) {
          this.score += 750;
          this.addPopup(`${part.label.toUpperCase()} BROKEN! +750`, '#FF9500', wr.x - this.cameraX + wr.w / 2, wr.y);
        } else {
          this.addPopup(`${part.label.toUpperCase()} BROKEN!`, '#FF9500', wr.x - this.cameraX + wr.w / 2, wr.y);
        }

        // Spawn flying broken part sprite that tumbles, smokes, and bounces on the ground!
        const cx = wr.x + wr.w / 2;
        const cy = wr.y + wr.h / 2;
        this.brokenParts.push({
          sheet: b.sheet,
          rect: part.rect,
          x: cx,
          y: cy,
          w: part.drawW,
          h: part.drawH,
          vx: -70 - Math.random() * 60,
          vy: -175 - Math.random() * 55,
          rot: part.angle,
          vrot: (Math.random() > 0.5 ? 1 : -1) * 7.5,
          life: 1.9,
          flipX: part.flipX,
          bounced: false,
          smokeTimer: 0,
        });
        this.spawnExplosion(cx, cy, true, true);
        this.particlePool.spawnDebris(cx, cy, 10, 'METAL', 1.2);
        // Immediate dark smoke burst right at the live attachment socket
        this.particlePool.spawnSmokeCloud(b.x + part.anchorX + part.offsetX, b.y + part.anchorY + part.offsetY, 5, { dark: true, spread: 10, scale: 0.9 });
        for (let k = 0; k < 2; k++) {
          this.spawnVfx({
            kind: 'DEBRIS',
            x: cx,
            y: cy,
            w: 26,
            h: 26,
            vx: -60 - k * 55,
            vy: -130 - k * 35,
            gravity: 390,
            age: 0,
            duration: 0.85,
            frameOverride: (k + 1) % 4,
          });
        }

        // Drop a useful pickup reward when breaking a boss weapon part! (campaign only)
        if (!this.isEndless) {
          const rewards: PickupKind[] = ['CRATE_H', 'CRATE_R', 'GRENADES', 'CRATE_F', 'HEALTH_EGG'];
          this.pickups.push({
            id: this.nextId++,
            kind: rewards[Math.floor(Math.random() * rewards.length)],
            x: Math.max(this.cameraX + 80, wr.x),
            y: wr.y,
            vy: -160,
            w: 20,
            h: 20,
            bobPhase: 0,
            collected: false,
          });
        }
      }

      this.checkBossDefeated(b);
      return impact;
    }

    // 2. Open Core weak points (2x damage!)
    for (const part of frontToBack) {
      if (!part.visible || part.destroyed || !part.isCore || !part.coreOpen) continue;
      const impact = testPart(part);
      if (!impact) continue;

      part.hitFlash = 0.08;
      part.hitJoltX = dir * 5.0;
      part.hitJoltY = -1.6;
      part.hitJoltAngle = dir * 0.085;
      const critDmg = dmg * 2.0 * recoveryBonus;
      b.hp = Math.max(0, b.hp - critDmg);
      soundEngine.playSfx('HIT_METAL');
      this.shakeAmount = Math.max(this.shakeAmount, 2.5);
      this.particlePool.spawnHitSparks(impact.x, impact.y, '#FFF7AE', 9);
      if (dmg >= 6) this.hitStopTimer = 0.05;
      this.spawnVfx({
        kind: 'HIT_SPARK',
        x: impact.x,
        y: impact.y,
        w: 24,
        h: 24,
        vx: 0,
        vy: 0,
        gravity: 0,
        age: 0,
        duration: 0.16,
      });
      this.spawnDamageNumber(critDmg, impact.x, impact.y, '#D0FA49');

      // Special interactive boss part reactions!
      if (b.levelId === 1 && part.id === 'gunner') {
        b.gunnerDuckTimer = 1.6;
      } else if (b.levelId === 3 && part.id === 'windowBear') {
        b.windowBearHp -= dmg;
        if (b.windowBearHp <= 0) {
          const wr = getPartWorldRect(b, part);
          part.hitFlash = 0;
          part.visible = false;
          part.coreOpen = false;
          b.windowBearActive = false;
          soundEngine.playSfx('ENEMY_SCREAM');
          if (!this.isEndless) {
            this.score += 400;
          }
          this.brokenParts.push({
            sheet: 'bossParts3',
            rect: BOSS_PART_RECTS.L3.bearFall,
            x: wr.x + wr.w / 2,
            y: wr.y + wr.h / 2,
            w: 28,
            h: 24,
            vx: -95,
            vy: -165,
            rot: 0,
            vrot: -8,
            life: 1.3,
            flipX: true,
          });
          this.addPopup('BEAR KNOCKED OUT! +400', '#D0FA49', wr.x - this.cameraX, wr.y - 10);
        }
      }

      this.checkBossDefeated(b);
      return impact;
    }

    // 3. Remaining hittable hull parts
    for (const part of frontToBack) {
      if (!part.visible || part.destroyed || !part.hittable) continue;
      const impact = testPart(part);
      if (!impact) continue;

      part.hitFlash = 0.08;
      part.hitJoltX = dir * 4.4;
      part.hitJoltY = -1.2;
      part.hitJoltAngle = dir * 0.055;
      b.hitFlash = 0.08;
      const hullMult = b.aiState === 'RECOVERY' ? 1.15 : 0.72;
      const appliedDmg = dmg * hullMult;
      b.hp = Math.max(0, b.hp - appliedDmg);
      soundEngine.playSfx('HIT_METAL');
      this.shakeAmount = Math.max(this.shakeAmount, 1.5);
      this.particlePool.spawnHitSparks(impact.x, impact.y, '#FFD43B', 6);
      this.spawnVfx({
        kind: 'HIT_SPARK',
        x: impact.x,
        y: impact.y,
        w: 16,
        h: 16,
        vx: 0,
        vy: 0,
        gravity: 0,
        age: 0,
        duration: 0.12,
      });
      this.spawnDamageNumber(appliedDmg, impact.x, impact.y, '#FFF7AE');
      this.checkBossDefeated(b);
      return impact;
    }

    return null;
  }

  private checkBossDefeated(b: BigBossEntity): void {
    if (b.hp > 0 || b.defeated) return;
    // Trigger authentic Metal Slug Boss Death Slow-Motion Sequence!
    b.hp = 0;
    b.defeated = true;
    b.aiState = 'DEFEATED';
    b.defeatStep = 'FREEZE';
    b.defeatTimer = 0.15; // Step 1: 0.15s impact freeze!
    b.submerged = false;
    b.frozenFloorTimer = 0;
    if (!Number.isFinite(b.x)) b.x = b.baseX;
    if (!Number.isFinite(b.y)) b.y = b.baseY;
    b.pilotParachuteX = b.x + 112;
    b.pilotParachuteY = b.y + 84;
    b.rugPullActive = false;
    b.blizzardTimer = 0;
    b.smokeCoverTimer = 0;
    b.collapseProgress = 0;

    // Clear any lingering player freeze/death/hit-stop state so defeat & victory pose never stall!
    this.hitStopTimer = 0;
    this.slowMoTimer = 0;
    this.player.frozenTimer = 0;
    this.player.freezeMashCount = 0;
    this.player.hurtTimer = 0;
    if (this.player.dead && this.player.lives > 0) {
      this.player.dead = false;
      this.player.y = Math.min(this.player.y, GROUND_Y - this.player.h);
    }

    this.section = 'BOSS_DEFEAT';
    this.whiteFlashAlpha = 1.0; // Crisp white screen flash!
    this.targetCameraZoom = 1.15; // Slight camera zoom-in on the exploding boss!
    this.cameraZoomFocusX = Math.max(80, Math.min(INTERNAL_WIDTH - 80, b.x + b.w * 0.5 - this.cameraX));
    this.cameraZoomFocusY = Math.max(60, Math.min(INTERNAL_HEIGHT - 60, b.y + b.h * 0.5));
    this.chainExplodeTimer = 0;

    this.projectiles = [];
    this.lasers = [];
    this.candles = [];
    this.telegraphs = [];
    this.enemies = [];

    if (this.isEndless) {
      this.recordEndlessBossKill(b.x + b.w * 0.5, b.y + b.h * 0.45);
    } else {
      this.runBossesDestroyed++;
      this.score += 5000 * this.level.id;
    }
    this.shakeAmount = 14;
    soundEngine.setVehicleEngineActive(false);
    soundEngine.playSfx('BOSS_DEATH_EXPLOSION');
    soundEngine.playSfx('BOSS_ROAR');
    soundEngine.stopBgm(0.5);

    if (!this.isEndless) {
      const script = LEVEL_DIALOGUES[this.level.id];
      if (script) {
        this.enqueueDialogue(script.defeat);
        this.enqueueDialogue(script.deekReply);
      }
    }
    this.emitHud();
  }

  private emitLevelCompleteNow(): void {
    if (this.finishedEmitted) return;
    this.finishedEmitted = true;
    this.section = 'LEVEL_CLEAR';
    this.slowMoTimer = 0;
    this.hitStopTimer = 0;
    this.targetCameraZoom = 1.0;
    soundEngine.setVehicleEngineActive(false);
    soundEngine.stopBgm(0.2);
    soundEngine.setAmbience('NONE');
    const clearBonus = 1000 * this.level.id + this.chicksRescuedLevel * 500;
    this.score += clearBonus;
    const levelTimeMs = Math.round((this.runLevelAccumSec + this.levelElapsedSec) * 1000);
    if (this.level.id >= 1 && this.level.id <= 6) {
      this.runLevelTimesMs[this.level.id - 1] = levelTimeMs;
    }
    if (this.runIsFullCampaign && this.level.id === this.runNextExpectedLevel) {
      this.runNextExpectedLevel = this.level.id + 1;
    } else {
      this.runIsFullCampaign = false;
    }

    const stats = {
      levelId: this.level.id,
      levelName: this.level.name,
      score: this.score,
      chicks: this.chicksRescuedLevel,
      clearBonus,
      timeSec: Math.round(this.levelElapsedSec),
    };
    if (this.level.id === 6) {
      const isQualifiedFullRun = this.runIsFullCampaign && this.runNextExpectedLevel === 7;
      const totalTimeMs = isQualifiedFullRun
        ? this.runLevelTimesMs.reduce((sum, t) => sum + t, 0)
        : Math.round(this.elapsedSec * 1000);
      this.callbacks.onFinalVictory({
        score: this.score,
        chicks: this.totalChicksInRun,
        elapsedSec: Math.round(totalTimeMs / 1000),
        totalTimeMs,
        levelTimesMs: [...this.runLevelTimesMs],
        enemiesDestroyed: this.runEnemiesDestroyed,
        bossesDestroyed: this.runBossesDestroyed,
        ammoFired: this.runAmmoFired,
        bombsUsed: this.runBombsUsed,
        livesLost: this.runLivesLost,
        mode: this.difficulty,
        isPractice: !isQualifiedFullRun,
        date: getTodayUtcDateString(),
      });
    } else {
      this.callbacks.onLevelClear(stats);
    }
  }

  private updateBossDefeatSequence(rawDt: number): void {
    const b = this.bigBoss;
    if (!b) {
      this.emitLevelCompleteNow();
      return;
    }
    if (!Number.isFinite(b.defeatTimer)) {
      b.defeatTimer = 0;
    }

    if (b.defeatStep === 'FREEZE') {
      b.defeatTimer -= rawDt;
      if (b.defeatTimer <= 0) {
        b.defeatStep = 'CHAIN';
        b.defeatTimer = 2.05; // Step 2: ~2 seconds of 25% slow-motion chain explosions!
        this.slowMoTimer = 2.05;
      }
      return;
    }

    if (b.defeatStep === 'CHAIN') {
      b.defeatTimer -= rawDt;
      this.chainExplodeTimer -= rawDt;

      // Chain of dramatic explosions across the body over ~2 seconds in slow-mo, popping off surviving parts one by one!
      if (this.chainExplodeTimer <= 0) {
        this.chainExplodeTimer = 0.2;
        const detachable = b.parts.filter(
          (p) => p.visible && p.id !== 'body' && p.id !== 'torso' && p.id !== 'balloon'
        );
        const aliveParts = b.parts.filter((p) => p.visible);
        const chosen =
          detachable.length > 0
            ? detachable[Math.floor(Math.random() * detachable.length)]
            : aliveParts.length > 0
              ? aliveParts[Math.floor(Math.random() * aliveParts.length)]
              : null;
        const wr = chosen ? getPartWorldRect(b, chosen) : null;
        const ex = wr ? wr.x + wr.w * (0.25 + Math.random() * 0.5) : b.x + Math.random() * b.w;
        const ey = wr ? wr.y + wr.h * (0.25 + Math.random() * 0.5) : b.y + Math.random() * b.h;

        this.spawnExplosion(ex, ey, Math.random() < 0.72, true);
        this.particlePool.spawnDebris(ex, ey, 6, 'METAL', 1.25);
        this.spawnVfx({
          kind: 'DEBRIS',
          x: ex,
          y: ey,
          w: 28,
          h: 28,
          vx: (Math.random() - 0.5) * 180,
          vy: -130 - Math.random() * 80,
          gravity: 340,
          age: 0,
          duration: 1.0,
          frameOverride: Math.floor(Math.random() * 4),
        });
        soundEngine.playSfx('EXPLOSION');
        this.shakeAmount = Math.max(this.shakeAmount, 9);

        // Systematically blow off surviving non-body parts one by one as flying tumbling debris!
        if (chosen && chosen.id !== 'body' && chosen.id !== 'torso' && chosen.id !== 'balloon') {
          chosen.visible = false;
          chosen.destroyed = true;
          const pwr = wr ?? getPartWorldRect(b, chosen);
          soundEngine.playSfx('PART_BREAK');
          this.brokenParts.push({
            sheet: b.sheet,
            rect: chosen.rect,
            x: pwr.x + pwr.w / 2,
            y: pwr.y + pwr.h / 2,
            w: chosen.drawW,
            h: chosen.drawH,
            vx: -40 + (Math.random() - 0.5) * 190,
            vy: -155 - Math.random() * 75,
            rot: chosen.angle,
            vrot: (Math.random() > 0.5 ? 1 : -1) * 7.5,
            life: 2.1,
            flipX: chosen.flipX,
            bounced: false,
            smokeTimer: 0,
          });
        }
      }

      if (b.defeatTimer <= 0) {
        b.defeatStep = 'FINAL_BOOM';
        b.defeatTimer = 0.55;
        this.slowMoTimer = 0; // Return to normal speed!
        this.targetCameraZoom = 1.0;
        this.whiteFlashAlpha = 0.92;
        this.shakeAmount = 16;
        this.player.victoryPose = true;
        soundEngine.playSfx('BOSS_DEATH_EXPLOSION');
        soundEngine.stopBgm(0.2);

        // Massive final blast, huge smoke clouds & flying debris everywhere across the boss!
        for (let k = 0; k < 5; k++) {
          const fx = b.x + (k + 0.5) * (b.w / 5);
          const fy = b.y + b.h * (0.3 + (k % 2) * 0.35);
          this.spawnExplosion(fx, fy, true, true);
        }
        this.particlePool.spawnSmokeCloud(b.x + b.w * 0.5, b.y + b.h * 0.5, 14, { dark: true, spread: 34, scale: 1.45 });
        this.particlePool.spawnDebris(b.x + b.w * 0.5, b.y + b.h * 0.45, 16, 'METAL', 1.45);
        this.spawnScorchMark(b.x + b.w * 0.5, GROUND_Y, Math.min(120, b.w * 0.7), 16, 'SCORCH');
      }
      return;
    }

    if (b.defeatStep === 'FINAL_BOOM') {
      b.defeatTimer -= rawDt;
      b.collapseProgress = Math.min(1, (b.collapseProgress ?? 0) + rawDt * 0.45);
      if (b.defeatTimer <= 0) {
        b.defeatStep = 'SINK';
        if (this.isEndless) {
          b.defeatTimer = 1.25;
          soundEngine.playSfx('LEVEL_CLEAR');
          this.spawnEndlessBossDrop(b.x + b.w * 0.35, GROUND_Y - 46);
        } else {
          b.defeatTimer = b.levelId === 6 ? 3.5 : 2.1;
          this.missionCompleteSlam = true;
          soundEngine.playSfx('LEVEL_CLEAR');
          soundEngine.announce('MISSION COMPLETE!');
        }
      }
      return;
    }

    if (b.defeatStep === 'SINK') {
      b.defeatTimer -= rawDt;
      b.collapseProgress = Math.min(1, (b.collapseProgress ?? 0) + rawDt * 0.65);
      b.y += rawDt * (b.levelId === 5 ? 74 : 34); // Zeppelin crashes down / ground bosses collapse & sink!
      if (b.levelId === 5) {
        b.tiltAngle = Math.min(0.45, b.tiltAngle + rawDt * 0.35);
      } else {
        b.tiltAngle = Math.min(0.24, b.tiltAngle + rawDt * 0.14);
      }

      if (Math.random() < rawDt * 15) {
        const sx = b.x + Math.random() * b.w;
        const sy = b.y + Math.random() * b.h * 0.65;
        this.particlePool.spawnSmokeCloud(sx, sy, 4, { dark: true, spread: 18, scale: 1.25 });
        this.particlePool.spawnFireCluster(sx, sy + 4, 3, 10);
      }

      if (b.levelId === 6 && !this.isEndless) {
        b.pilotParachuteY -= rawDt * 24;
        b.pilotParachuteX += Math.sin(this.worldTime * 5) * rawDt * 20;
        if (b.defeatTimer < 2.4) {
          this.xoSmokeAlpha = Math.min(1, this.xoSmokeAlpha + rawDt * 0.8);
        }
      }

      if (b.defeatTimer <= 0 && !this.finishedEmitted) {
        b.defeatStep = 'DONE';
        if (this.isEndless) {
          this.bigBoss = null;
          this.player.victoryPose = false;
          this.section = 'TRAVEL_B';
          this.sectionEndX = this.cameraX + 99999;
          this.maxCameraX = this.cameraX + 180;
          this.endlessWavePendingTimer = 1.8;
        } else {
          this.emitLevelCompleteNow();
        }
      }
      return;
    }

    if (b.defeatStep === 'DONE' && !this.finishedEmitted) {
      if (this.isEndless) {
        this.bigBoss = null;
        this.player.victoryPose = false;
        this.startNextEndlessWave();
      } else {
        this.emitLevelCompleteNow();
      }
    }
  }

  private hitPlayer(): void {
    const p = this.player;
    if (p.dead || p.invulnTimer > 0) return;

    if (this.bigBoss) {
      this.bigBoss.attackHitPlayer = true;
    }

    if (p.inTank && this.tank && this.tank.active) {
      this.tank.armor--;
      this.tank.hitFlash = 0.2;
      p.invulnTimer = 0.85;
      this.shakeAmount = Math.max(this.shakeAmount, 7);
      soundEngine.playSfx('EXPLOSION');
      this.callbacks.onPlayerDamage?.();
      if (this.tank.armor <= 0) {
        this.ejectFromTank(true);
      }
      return;
    }

    if (this.isEndless) {
      this.endlessCombo = 1;
      this.endlessComboTimer = 0;
    }

    p.lives--;
    if (!this.isEndless) {
      this.runLivesLost++;
    }
    p.dead = true;
    p.hurtTimer = 0.5;
    p.respawnTimer = 1.05;
    p.frozenTimer = 0;
    p.weapon = 'PISTOL';
    p.ammo = -1;
    this.shakeAmount = Math.max(this.shakeAmount, 9);
    soundEngine.playSfx(p.lives <= 0 ? 'PLAYER_DEATH' : 'PLAYER_HURT');
    this.callbacks.onPlayerDamage?.();
    this.spawnExplosion(p.x + p.w / 2, p.y + p.h / 2, false);
    this.emitHud();
  }

  private getPlayerHitbox(): { x: number; y: number; w: number; h: number } {
    if (this.player.inTank && this.tank && this.tank.active) {
      return {
        x: this.tank.x + 6,
        y: this.tank.y + 8,
        w: this.tank.w - 12,
        h: this.tank.h - 10,
      };
    }
    return {
      x: this.player.x + 5,
      y: this.player.y + 5,
      w: this.player.w - 10,
      h: this.player.h - 6,
    };
  }

  public spawnVfx(v: VfxSpriteEntity): void {
    if (this.vfxList.length >= 60) {
      this.vfxList.shift();
    }
    this.vfxList.push(v);
  }

  public spawnExplosion(x: number, y: number, big = false, darkSmoke = false): void {
    // Crisp VFX sheet explosion + pooled flash, smoke cluster (5..10 puffs), fire, sparks & debris!
    this.spawnVfx({
      kind: 'EXPLOSION',
      x,
      y,
      w: big ? 68 : 42,
      h: big ? 64 : 40,
      vx: 0,
      vy: 0,
      gravity: 0,
      age: 0,
      duration: big ? 0.52 : 0.36,
    });
    this.particlePool.spawnExplosionBurst(x, y, big ? 'BIG' : 'MEDIUM', darkSmoke);
  }

  private spawnHitSparks(x: number, y: number, color: string, count: number): void {
    this.particlePool.spawnHitSparks(x, y, color, count);
  }

  private spawnDust(x: number, y: number, count: number): void {
    this.particlePool.spawnDustPuff(x, y, count);
  }

  private spawnScorchMark(
    x: number,
    y: number,
    w: number,
    h: number,
    kind: ScorchMark['kind']
  ): void {
    if (this.scorchMarks.length >= 20) {
      this.scorchMarks.shift();
    }
    const maxLife = kind === 'TANK_WRECK' ? 6.0 : kind === 'DRONE_WRECK' ? 5.0 : 4.0;
    this.scorchMarks.push({
      x,
      y,
      w,
      h,
      life: maxLife,
      maxLife,
      kind,
      smokeTimer: 0.1,
    });
  }

  private updateVfx(dt: number): void {
    for (let i = this.vfxList.length - 1; i >= 0; i--) {
      const v = this.vfxList[i];
      v.age += dt;
      if (v.age >= v.duration) {
        this.vfxList.splice(i, 1);
        continue;
      }
      v.vy += v.gravity * dt;
      v.x += v.vx * dt;
      v.y += v.vy * dt;
      if (v.vrot) v.rot = (v.rot ?? 0) + v.vrot * dt;
    }
  }

  private updateBrokenParts(dt: number): void {
    for (let i = this.brokenParts.length - 1; i >= 0; i--) {
      const bp = this.brokenParts[i];
      bp.life -= dt;
      if (bp.life <= 0) {
        this.brokenParts.splice(i, 1);
        continue;
      }
      bp.vy += 460 * dt;
      bp.x += bp.vx * dt;
      bp.y += bp.vy * dt;
      bp.rot += bp.vrot * dt;

      // Trailing smoke from falling detached boss parts!
      bp.smokeTimer = (bp.smokeTimer ?? 0) - dt;
      if (bp.smokeTimer <= 0 && bp.life > 0.3) {
        bp.smokeTimer = 0.09;
        this.particlePool.spawnSmokeCloud(bp.x, bp.y, 1, { dark: true, spread: 4, scale: 0.72 });
      }

      // Bounce once on GROUND_Y with dust/sparks!
      const bottomY = GROUND_Y - Math.min(18, bp.h * 0.25);
      if (bp.y >= bottomY) {
        bp.y = bottomY;
        if (!bp.bounced) {
          bp.bounced = true;
          bp.vy = -Math.max(65, Math.abs(bp.vy) * 0.38);
          bp.vx *= 0.55;
          bp.vrot *= 0.5;
          this.particlePool.spawnDustPuff(bp.x, GROUND_Y, 4, 0);
          this.particlePool.spawnHitSparks(bp.x, GROUND_Y - 2, '#FFD43B', 4);
        } else {
          bp.vy = 0;
          bp.vx *= Math.pow(0.84, dt * 60);
          bp.vrot = 0;
        }
      }
    }
  }

  private updateTelegraphs(dt: number): void {
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const t = this.telegraphs[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.telegraphs.splice(i, 1);
      }
    }
  }

  private updateScreamingBodies(dt: number): void {
    for (let i = this.screamingBodies.length - 1; i >= 0; i--) {
      const sb = this.screamingBodies[i];
      sb.life -= dt;
      sb.vy += GRAVITY * 0.7 * dt;
      sb.x += sb.vx * dt;
      sb.y += sb.vy * dt;
      sb.rot += sb.vrot * dt;
      if (sb.life <= 0) {
        this.screamingBodies.splice(i, 1);
      }
    }
  }

  private hitFallingDroneBear(fb: FallingDroneBear, bulletVx: number, hitX: number, hitY: number): void {
    const dir = bulletVx !== 0 ? Math.sign(bulletVx) : 1;
    fb.state = 'SHOT_AIR';
    fb.hitFlash = 0.1;
    fb.life = 0.36;
    fb.maxLife = 0.36;
    fb.vx = dir * 55;
    fb.vy = -55;
    fb.vrot = dir * 14;
    soundEngine.playSfx('HIT_FLESH');
    soundEngine.playSfx('ENEMY_SCREAM');
    this.particlePool.spawnHitSparks(hitX, hitY, '#FFD43B', 7, -dir);
    this.spawnVfx({
      kind: 'HIT_SPARK',
      x: hitX,
      y: hitY,
      w: 16,
      h: 16,
      vx: 0,
      vy: 0,
      gravity: 0,
      age: 0,
      duration: 0.14,
    });
    if (!fb.pointsAwarded) {
      fb.pointsAwarded = true;
      if (!this.isEndless) {
        this.score += 250;
        this.addPopup('+250 BONUS!', '#D0FA49', hitX - this.cameraX, hitY - 14);
      }
    }
  }

  private updateFallingDroneBears(dt: number): void {
    for (let i = this.fallingDroneBears.length - 1; i >= 0; i--) {
      const fb = this.fallingDroneBears[i];
      fb.animTime += dt;
      if (fb.hitFlash > 0) fb.hitFlash = Math.max(0, fb.hitFlash - dt);

      if (fb.state === 'SHOT_AIR') {
        fb.life -= dt;
        fb.vy += GRAVITY * 0.25 * dt;
        fb.x += fb.vx * dt;
        fb.y += fb.vy * dt;
        fb.rot += fb.vrot * dt;
        if (fb.life <= 0) {
          this.fallingDroneBears.splice(i, 1);
        }
        continue;
      }

      if (fb.state === 'FALLING') {
        fb.vy += GRAVITY * 0.72 * dt;
        fb.x += fb.vx * dt;
        fb.y += fb.vy * dt;
        fb.rot += fb.vrot * dt;

        if (fb.y >= GROUND_Y - 10) {
          fb.y = GROUND_Y - 10;
          fb.vy = -125;
          fb.vx *= 0.55;
          fb.vrot *= 0.45;
          fb.state = 'BOUNCING';
          this.particlePool.spawnDustPuff(fb.x, GROUND_Y, 4, Math.sign(fb.vx));
        }
      } else if (fb.state === 'BOUNCING') {
        fb.vy += GRAVITY * 0.78 * dt;
        fb.x += fb.vx * dt;
        fb.y += fb.vy * dt;
        const diff = fb.targetRot - fb.rot;
        fb.rot += Math.sign(diff) * Math.min(Math.abs(diff), Math.max(6, Math.abs(fb.vrot)) * dt);

        if (fb.y >= GROUND_Y - 9) {
          fb.y = GROUND_Y - 9;
          fb.vy = 0;
          fb.rot = fb.targetRot;
          fb.state = 'DYING_GROUND';
          fb.life = 0.85;
          fb.maxLife = 0.85;
          if (!fb.pointsAwarded) {
            fb.pointsAwarded = true;
            if (!this.isEndless) {
              this.score += 100;
              this.addPopup('+100', '#D0FA49', fb.x - this.cameraX, GROUND_Y - 22);
            }
          }
        }
      } else if (fb.state === 'DYING_GROUND') {
        fb.x += fb.vx * dt;
        fb.vx *= Math.pow(0.8, dt * 60);
        fb.life -= dt;
        if (fb.life <= 0) {
          this.fallingDroneBears.splice(i, 1);
          continue;
        }
      }

      if (fb.x < this.cameraX - 110 || fb.x > this.cameraX + INTERNAL_WIDTH + 150) {
        this.fallingDroneBears.splice(i, 1);
      }
    }
  }

  private updateCrashingCrafts(dt: number): void {
    for (let i = this.crashingCrafts.length - 1; i >= 0; i--) {
      const c = this.crashingCrafts[i];
      if (c.hitFlash > 0) c.hitFlash = Math.max(0, c.hitFlash - dt);

      c.vy += GRAVITY * 0.65 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      if (c.kind === 'RUG_DRONE') {
        // Empty drone tilts and spins down continuously as it falls
        c.rot += c.vrot * dt;
      } else {
        const maxTilt = 1.1;
        c.rot = Math.max(-maxTilt, Math.min(maxTilt, c.rot + c.vrot * dt));
      }

      c.smokeTimer -= dt;
      if (c.smokeTimer <= 0) {
        c.smokeTimer = 0.06;
        this.particlePool.spawnSmokeCloud(c.x, c.y, 1, { dark: true, spread: 4, scale: 0.72 });
      }

      // Crash on the ground and explode!
      if (c.y + c.h * 0.35 >= GROUND_Y) {
        this.spawnExplosion(c.x, GROUND_Y - 6, c.kind === 'JETPACK_BEAR', true);
        this.particlePool.spawnSmokeCloud(c.x, GROUND_Y - 8, 6, { dark: true, spread: 16, scale: 1.0 });
        this.particlePool.spawnDebris(c.x, GROUND_Y - 8, 7, 'METAL', 1.1);
        soundEngine.playSfx(c.kind === 'RUG_DRONE' || c.kind === 'FIGHTER_PLANE' ? 'DRONE_CRASH' : 'EXPLOSION_SMALL');
        this.shakeAmount = Math.max(this.shakeAmount, 4.5);
        this.spawnScorchMark(
          c.x,
          GROUND_Y,
          34,
          9,
          c.kind === 'RUG_DRONE' ? 'DRONE_WRECK' : 'SCORCH'
        );
        this.crashingCrafts.splice(i, 1);
        continue;
      }

      if (c.x < this.cameraX - 100 || c.x > this.cameraX + INTERNAL_WIDTH + 140) {
        this.crashingCrafts.splice(i, 1);
      }
    }
  }

  private updateScorchMarks(dt: number): void {
    for (let i = this.scorchMarks.length - 1; i >= 0; i--) {
      const sm = this.scorchMarks[i];
      sm.life -= dt;
      if (sm.life <= 0) {
        this.scorchMarks.splice(i, 1);
        continue;
      }
      if (sm.kind === 'TANK_WRECK' || sm.kind === 'DRONE_WRECK') {
        sm.smokeTimer -= dt;
        if (sm.smokeTimer <= 0 && sm.life > 1.2) {
          sm.smokeTimer = 0.28 + Math.random() * 0.18;
          this.particlePool.spawnSmokeCloud(
            sm.x + (Math.random() - 0.5) * sm.w * 0.5,
            sm.y - sm.h * 0.5,
            1,
            { dark: true, spread: 4, scale: 0.65 }
          );
        }
      }
    }
  }

  public addPopup(text: string, color: string, x = 240, y = 96): void {
    this.popups.push({
      text,
      color,
      x: Math.max(84, Math.min(INTERNAL_WIDTH - 84, x)),
      y: Math.max(54, Math.min(180, y)),
      life: 1.55,
      maxLife: 1.55,
      scale: 1,
    });
  }

  public spawnDamageNumber(dmg: number, worldX: number, worldY: number, color: string): void {
    const val = Math.max(1, Math.round(dmg));
    if (this.damageNumbers.length >= 24) {
      this.damageNumbers.shift();
    }
    this.damageNumbers.push({
      x: worldX + (Math.random() - 0.5) * 4,
      y: worldY - 3,
      vy: -28,
      text: `${val}`,
      color,
      life: 0.42,
      maxLife: 0.42,
    });
  }

  private updatePopups(dt: number): void {
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      pop.y -= dt * 14;
      if (pop.life <= 0) this.popups.splice(i, 1);
    }
    for (let i = this.damageNumbers.length - 1; i >= 0; i--) {
      const dn = this.damageNumbers[i];
      dn.life -= dt;
      dn.y += dn.vy * dt;
      dn.vy *= 0.94;
      if (dn.life <= 0) this.damageNumbers.splice(i, 1);
    }
  }

  private emitHudThrottled(rawDt: number): void {
    this.hudThrottle -= rawDt;
    if (this.hudThrottle <= 0) {
      this.hudThrottle = 0.05;
      this.emitHud();
    }
  }

  public emitHud(): void {
    let bossBar: HudSnapshot['bossBar'] = null;
    if (this.miniBoss && (this.section === 'MINI_BOSS' || this.section === 'MINI_BOSS_INTRO')) {
      const curHp = this.miniBoss.hp + (this.miniBoss.twinPartner ? this.miniBoss.twinPartner.hp : 0);
      bossBar = {
        name: this.miniBoss.name,
        hp: Math.max(0, Math.ceil(curHp)),
        maxHp: this.miniBoss.maxHp,
        phase: 1,
        maxPhases: 1,
        weakHint: 'MINI-BOSS ENCOUNTER',
        isFinalBoss: false,
        rage: false,
      };
    } else if (
      this.bigBoss &&
      (this.section === 'BIG_BOSS' || this.section === 'BIG_BOSS_INTRO' || this.section === 'BOSS_DEFEAT')
    ) {
      const bossLvl = getLevelById(this.bigBoss.levelId);
      const fillRatio =
        this.section === 'BIG_BOSS_INTRO'
          ? Math.max(0, Math.min(1, 1 - this.introTimer / (this.bigBoss.levelId === 6 ? 2.6 : 2.1)))
          : 1;
      bossBar = {
        name: this.bigBoss.name,
        hp: Math.max(0, Math.ceil(this.bigBoss.hp * fillRatio)),
        maxHp: this.bigBoss.maxHp,
        phase: this.bigBoss.phase,
        maxPhases: this.bigBoss.maxPhases,
        weakHint: this.bigBoss.rageMode ? 'RAGE MODE! DOUBLE ATTACKS!' : bossLvl.weakPointHint,
        isFinalBoss: this.bigBoss.levelId === 6,
        rage: this.bigBoss.rageMode,
      };
    }

    // Clone activeDialogue snapshot so React updates smoothly on every visible character
    const dlgSnap = this.activeDialogue ? { ...this.activeDialogue } : null;

    this.callbacks.onHudUpdate({
      levelId: this.level.id,
      levelName: this.isEndless ? `WAVE ${this.endlessWave}` : this.level.name,
      section: this.section,
      lives: Math.max(0, this.player.lives),
      eggs: this.player.eggs,
      weapon: this.player.weapon,
      ammo: this.player.ammo,
      grenades: this.player.grenades,
      score: this.score,
      cpPoints: this.cpPoints,
      chicksRescued: this.chicksRescuedLevel,
      totalChicksInRun: this.totalChicksInRun,
      elapsedSec: Math.round(this.elapsedSec),
      inTank: this.player.inTank,
      tankArmor: this.tank?.armor ?? 0,
      tankMaxArmor: this.tank?.maxArmor ?? 3,
      frozen: this.player.frozenTimer > 0,
      freezeMashNeeded: Math.max(0, 4 - this.player.freezeMashCount),
      warningText:
        this.section === 'BIG_BOSS_INTRO'
          ? `WARNING! ${(this.bigBoss?.name ?? this.level.bossName)} APPROACHING!`
          : null,
      checkpointBanner: this.checkpointTimer > 0,
      missionCompleteSlam: this.missionCompleteSlam,
      goArrow:
        (this.section === 'TRAVEL_A' || (this.section === 'TRAVEL_B' && this.endlessWavePendingTimer <= 0)) &&
        this.enemies.length <= 1,
      dialogue: dlgSnap,
      bossBar,
      levelClearStats: null,
      isEndless: this.isEndless,
      endlessWave: this.endlessWave,
      waveBannerText: this.isEndless && this.endlessWaveBannerTimer > 0 ? `WAVE ${this.endlessWave}` : null,
      waveBannerSubtext:
        this.isEndless && this.endlessWaveBannerTimer > 0
          ? this.endlessWave % 3 === 0
            ? 'BOSS WAVE!'
            : this.endlessWave % 5 === 0
              ? 'DANGER RISING!'
              : this.level.name.toUpperCase()
          : null,
      comboMultiplier: this.isEndless ? this.endlessCombo : 1,
      comboTimerRatio: this.isEndless ? Math.max(0, Math.min(1, this.endlessComboTimer / 2.0)) : 0,
    });
  }
}

function pointToSegmentDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
