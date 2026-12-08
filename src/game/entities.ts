import { AssetKey } from './assets';
import { EnemyKind, PickupKind, SpriteRect, WeaponType } from './types';

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  facing: 1 | -1;
  aimX: number;
  aimY: number;
  onGround: boolean;
  wasOnGround: boolean;
  coyoteTimer: number; // 0.1s coyote time after leaving ledge/platform!
  jumpBufferTimer: number; // 0.12s jump input buffer!
  crouching: boolean;
  sliding: boolean;
  slideTimer: number;
  slideCooldown: number;
  shootAnimTimer: number;
  fireCooldown: number;
  throwTimer: number;
  meleeTimer: number;
  hurtTimer: number;
  invulnTimer: number;
  frozenTimer: number;
  freezeMashCount: number;
  animTime: number;
  lives: number;
  eggs: number;
  weapon: WeaponType;
  ammo: number;
  grenades: number;
  inTank: boolean;
  victoryPose: boolean;
  dead: boolean;
  respawnTimer: number;
  recoilTimer: number;
  runDustTimer: number;
}

export interface TankEntity {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  facing: 1 | -1;
  armor: number;
  maxArmor: number;
  cannonCooldown: number;
  vulcanCooldown: number;
  hitFlash: number;
  wheelPhase: number;
  dying: boolean;
  dyingTimer: number;
  occupied: boolean;
}

export interface EnemyEntity {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  state: 'IDLE' | 'PATROL' | 'SHOOT' | 'PANIC' | 'SWOOP' | 'DEAD';
  stateTimer: number;
  fireCooldown: number;
  animTime: number;
  hitFlash: number;
  baseY: number;
  swoopPhase: number;
}

export interface ProjectileEntity {
  fromPlayer: boolean;
  kind:
    | 'PISTOL'
    | 'HMG'
    | 'SPREAD'
    | 'FLAME'
    | 'ROCKET'
    | 'TANK_SHELL'
    | 'ENEMY_BULLET'
    | 'ENEMY_ROCKET'
    | 'BOMB'
    | 'TORPEDO'
    | 'HARPOON'
    | 'ICE_SHARD'
    | 'SNOWBALL'
    | 'ROCK'
    | 'FIRE_RAIN'
    | 'FIGHTER_PLANE'
    | 'CONTAINER'
    | 'WAVE';
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  damage: number;
  life: number;
  pierceShield?: boolean;
  shootable?: boolean;
  hp?: number;
  homing?: boolean;
  gravity?: number;
  color?: string;
  curveAccelY?: number;
  stickWallAsPlatform?: boolean;
  age?: number;
  accel?: number;
  maxSpeed?: number;
  smokeTimer?: number;
}

export interface GrenadeEntity {
  fromPlayer: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bounces: number;
  fuse: number;
  rot: number;
}

export interface PickupEntity {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  vy: number;
  w: number;
  h: number;
  bobPhase: number;
  collected: boolean;
  hiddenSpot?: boolean;
}

export interface HostageEntity {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  freed: boolean;
  saluteTimer: number;
  fleeing: boolean;
  vx: number;
  droppedReward: boolean;
}

export interface ArenaPlatform {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'STEEL' | 'CRATE' | 'HARPOON';
  hp: number; // > 0 means destructible cover crate!
  maxHp: number;
  life?: number; // temporary platform (e.g. L2 stuck harpoon!)
  hitFlash: number;
  blocksBullets?: boolean;
}

export interface VfxSpriteEntity {
  kind: 'WATER_SPLASH' | 'EXPLOSION' | 'HIT_SPARK' | 'MUZZLE_FLASH' | 'SMOKE' | 'DEBRIS' | 'GROUND_CRACK';
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  gravity: number;
  age: number;
  duration: number;
  flipX?: boolean;
  frameOverride?: number;
  rot?: number;
  vrot?: number;
}

export interface BrokenPartDebris {
  sheet: AssetKey;
  rect: SpriteRect;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  life: number;
  flipX?: boolean;
  bounced?: boolean;
  smokeTimer?: number;
}

export interface TelegraphMarker {
  kind: 'GROUND_CIRCLE' | 'AIM_LINE';
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  radius?: number;
  life: number;
  maxLife: number;
  label?: string;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
  kind: 'SPARK' | 'SMOKE' | 'EXPLOSION' | 'DEBRIS' | 'MUZZLE' | 'ICE' | 'BUBBLE' | 'RING';
}

export interface ShellCasing {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  bounced: boolean;
}

export interface ScreamingBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  life: number;
  screamText: string;
}

export interface CrashingCraft {
  sheet: AssetKey;
  rect: SpriteRect;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  flipX: boolean;
  hitFlash: number;
  smokeTimer: number;
  kind: 'RUG_DRONE' | 'JETPACK_BEAR' | 'FIGHTER_PLANE';
}

export interface FallingDroneBear {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  targetRot: number;
  animTime: number;
  state: 'FALLING' | 'BOUNCING' | 'DYING_GROUND' | 'SHOT_AIR';
  life: number;
  maxLife: number;
  hitFlash: number;
  screamText: string;
  pointsAwarded: boolean;
  facing: 1 | -1;
}

export interface ScorchMark {
  x: number;
  y: number;
  w: number;
  h: number;
  life: number;
  maxLife: number;
  kind: 'SCORCH' | 'TANK_WRECK' | 'DRONE_WRECK' | 'CRATE_SCORCH';
  smokeTimer: number;
}

export interface LaserHazard {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  width: number;
  color: string;
  coreColor: string;
  chargeTimer: number;
  activeTimer: number;
  isFreeze?: boolean;
  sweepTargetYEnd?: number;
  sweepTotalTime?: number;
}

export interface RedCandleHazard {
  x: number;
  width: number;
  height: number;
  maxHeight: number;
  warnTimer: number;
  activeTimer: number;
  kind?: 'CANDLE' | 'ICE_SPIKE';
}

export interface MiniBossEntity {
  levelId: number;
  sheet: AssetKey;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  hitFlash: number;
  telegraphFlash: number;
  timer: number;
  state: 'MOVE' | 'TELEGRAPH' | 'ATTACK' | 'RECOVER';
  stateTimer: number;
  attackIndex: number;
  lastAttack: number;
  subState: string;
  burrowed: boolean;
  rippleX: number;
  swingAngle: number;
  swingVel: number;
  passDir: 1 | -1;
  tiltAngle?: number;
  bodyLean?: number;
  damageSmokeTimer?: number;
  damageBoomTimer?: number;
  stepPhase?: number;
  attackRecoil?: number;
  windupProgress?: number;
  parts: BossPart[];
  twinPartner?: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    hp: number;
    maxHp: number;
    hitFlash: number;
    telegraphFlash: number;
    hitJoltX?: number;
    hitJoltY?: number;
    alive: boolean;
    dashTimer: number;
  };
}

// Articulated multi-part Boss Rig!
export interface BossPart {
  id: string;
  label: string;
  rect: SpriteRect;
  zIndex: number;
  // Position relative to boss (x, y)
  anchorX: number;
  anchorY: number;
  drawW: number;
  drawH: number;
  // Pivot inside drawW/drawH (0..1)
  pivotX: number;
  pivotY: number;
  // Live animated transform offsets
  offsetX: number;
  offsetY: number;
  angle: number;
  scaleX: number;
  scaleY: number;
  flipX: boolean;
  visible: boolean;
  // Spring-damped attack recoil & per-part hit jolt (synced 1:1 with hitbox & renderer!)
  recoilX?: number;
  recoilY?: number;
  recoilAngle?: number;
  hitJoltX?: number;
  hitJoltY?: number;
  hitJoltAngle?: number;
  // Combat properties
  destructible: boolean;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  isCore: boolean;
  coreOpen: boolean;
  hitFlash: number;
  hpBarTimer?: number;
  telegraphFlash: number;
  smokeTimer: number;
  hittable: boolean;
}

export type BossAiState =
  | 'INTRO'
  | 'PICK_ATTACK'
  | 'TELEGRAPH'
  | 'ATTACK'
  | 'RECOVERY'
  | 'REPOSITION'
  | 'PHASE_TRANSITION'
  | 'DEFEATED';

export interface BigBossEntity {
  levelId: number;
  sheet: AssetKey;
  name: string;
  x: number;
  y: number;
  baseX: number;
  baseY: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  facing: -1 | 1; // -1 faces left toward Deek, 1 faces right
  hp: number;
  maxHp: number;
  phase: number; // 1..3
  maxPhases: number;
  damagedBodyActive: boolean;
  rageMode: boolean; // < 25% HP!
  aiState: BossAiState;
  stateTimer: number;
  currentAttack: string;
  lastAttack: string;
  chainedAttacksLeft: number; // In rage mode chains 2 attacks at a time!
  dodgedCounts: Record<string, number>;
  attackHitPlayer: boolean;
  timer: number;
  hitFlash: number;
  parts: BossPart[];
  // Dynamic boss state flags
  submerged: boolean; // L2 Whale diving under dock
  submergeX: number;
  jumpTargetX: number; // L1 Crab / L2 Whale / L4 Ice Bear jump arcs
  jumpStartX: number;
  jumpProgress: number;
  jumpLanded?: boolean;
  stepPhase?: number;
  frozenFloorTimer: number; // L4 Ice Bear jump slam freezes floor!
  blizzardTimer: number;
  smokeCoverTimer: number; // L6 Rug Lord smokestack cloud
  rugPullActive: boolean;
  rugPullTimer: number;
  drillStuckTimer: number; // L6 Rug Lord missed drill grab gets stuck in floor!
  lavaPitLeftX: number; // L6 lava pit edge hazard
  gunnerDuckTimer: number; // L1 gunner ducks when shot!
  chargeDir: -1 | 1; // L3 Gas Guzzler full-screen rail charge
  windowBearActive: boolean;
  windowBearHp: number;
  propSpeed: number; // L5 Zeppelin propeller spin speed
  tiltAngle: number; // L5 damaged balloon tilt
  // Boss death slow-mo sequence
  defeated: boolean;
  defeatStep: 'FREEZE' | 'CHAIN' | 'FINAL_BOOM' | 'SINK' | 'DONE';
  defeatTimer: number;
  pilotParachuteX: number;
  pilotParachuteY: number;
  wallSmashProgress: number;
  damageSmokeTimer?: number;
  damageBoomTimer?: number;
  // Puppet motion polish: eased attack windup/lean, phase stagger & death collapse
  telegraphDuration?: number;
  staggerTimer?: number;
  staggerSteamTimer?: number;
  bodyLean?: number;
  targetBodyLean?: number;
  collapseProgress?: number;
}
