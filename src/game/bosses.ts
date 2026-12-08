import { AssetKey, BOSS_PART_RECTS, getLoadedAssets, MINIBOSS_FRAMES, MINIBOSS_SUBPARTS } from './assets';
import { SfxKind } from './audio';
import { bossPartLocalToWorld, getBossPartWorldBox, PartRigEntity } from './hitbox';
import {
  BigBossEntity,
  BossPart,
  BrokenPartDebris,
  EnemyEntity,
  GrenadeEntity,
  LaserHazard,
  MiniBossEntity,
  ProjectileEntity,
  RedCandleHazard,
  TelegraphMarker,
  VfxSpriteEntity,
} from './entities';
import { DifficultyConfig, EnemyKind, GROUND_Y, INTERNAL_WIDTH, PickupKind, SpriteRect } from './types';

// =========================================================================
// SMOOTH EASING & SPRING DAMPING UTILITIES (No robotic linear motion!)
// =========================================================================

function clamp01(t: number): number {
  return t <= 0 ? 0 : t >= 1 ? 1 : t;
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - (1 - c) * (1 - c) * (1 - c);
}

function easeInOutSine(t: number): number {
  const c = clamp01(t);
  return -(Math.cos(Math.PI * c) - 1) * 0.5;
}

// Stance phase stays flat on ground (0), swing phase lifts smoothly in an eased arc [0..1]
function smoothFootLift(phase: number): number {
  const s = Math.sin(phase);
  return s > 0 ? Math.pow(s, 1.35) : 0;
}

// Frame-rate independent exponential smoothing
function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * Math.max(0, dt)));
}

export interface BossUpdateContext {
  dt: number;
  cameraX: number;
  playerX: number;
  playerY: number;
  diff: DifficultyConfig;
  bossCooldownMult?: number;
  spawnProjectile: (p: ProjectileEntity) => void;
  spawnGrenade: (g: GrenadeEntity) => void;
  spawnEnemy: (kind: EnemyKind, x: number, y: number) => void;
  spawnLaser: (l: LaserHazard) => void;
  spawnCandle: (c: RedCandleHazard) => void;
  spawnVfx: (v: VfxSpriteEntity) => void;
  spawnBrokenPart: (b: BrokenPartDebris) => void;
  spawnTelegraph: (t: TelegraphMarker) => void;
  spawnPickup: (kind: PickupKind, x: number, y: number) => void;
  spawnBubble: (x: number, y: number) => void;
  spawnSmoke: (x: number, y: number, count?: number, dark?: boolean, spread?: number, scale?: number) => void;
  spawnStepPuff: (x: number, y: number, snow?: boolean) => void;
  spawnFire: (x: number, y: number, count?: number, spread?: number) => void;
  spawnSparks: (x: number, y: number, count?: number, color?: string) => void;
  spawnDebris: (x: number, y: number, count?: number, material?: 'METAL' | 'ROCK' | 'WOOD') => void;
  spawnSmallBossBlast: (x: number, y: number) => void;
  triggerShake: (amount: number) => void;
  triggerHitStop: (sec: number) => void;
  triggerPhaseDialogue: (levelId: number, phase: number) => void;
  addPopup: (text: string, color: string, x?: number, y?: number) => void;
  playSfx: (kind: SfxKind) => void;
  enemies: EnemyEntity[];
}

function makePart(partial: Partial<BossPart> & Pick<BossPart, 'id' | 'label' | 'rect' | 'anchorX' | 'anchorY' | 'drawW' | 'drawH'>): BossPart {
  return {
    zIndex: 0,
    pivotX: 0.5,
    pivotY: 0.5,
    offsetX: 0,
    offsetY: 0,
    angle: 0,
    scaleX: 1,
    scaleY: 1,
    flipX: false,
    visible: true,
    recoilX: 0,
    recoilY: 0,
    recoilAngle: 0,
    hitJoltX: 0,
    hitJoltY: 0,
    hitJoltAngle: 0,
    destructible: false,
    hp: 0,
    maxHp: 0,
    destroyed: false,
    isCore: false,
    coreOpen: false,
    hitFlash: 0,
    telegraphFlash: 0,
    smokeTimer: 0,
    hittable: true,
    ...partial,
  };
}

// Convert a mini-boss sheet sub-part rect into an exact articulated BossPart with synced anchor/pivot!
function makeMiniSubPart(
  parentRect: SpriteRect,
  subRect: SpriteRect,
  destW: number,
  destH: number,
  flipX: boolean,
  opts: {
    id: string;
    label: string;
    zIndex: number;
    pivotX: number;
    pivotY: number;
    destructible?: boolean;
    hp?: number;
    hittable?: boolean;
  }
): BossPart {
  const sx = destW / parentRect.w;
  const sy = destH / parentRect.h;
  const relX = (subRect.x - parentRect.x) * sx;
  const relY = (subRect.y - parentRect.y) * sy;
  const drawW = subRect.w * sx;
  const drawH = subRect.h * sy;
  const left = flipX ? destW - relX - drawW : relX;
  const effectivePivotX = flipX ? 1 - opts.pivotX : opts.pivotX;
  const anchorX = left + drawW * effectivePivotX;
  const anchorY = relY + drawH * opts.pivotY;
  return makePart({
    id: opts.id,
    label: opts.label,
    rect: subRect,
    zIndex: opts.zIndex,
    anchorX,
    anchorY,
    drawW,
    drawH,
    pivotX: opts.pivotX,
    pivotY: opts.pivotY,
    flipX,
    destructible: Boolean(opts.destructible),
    hp: opts.hp ?? 0,
    maxHp: opts.hp ?? 0,
    hittable: opts.hittable ?? true,
  });
}

export function getPartWorldRect(boss: PartRigEntity, p: BossPart): { x: number; y: number; w: number; h: number } {
  return getBossPartWorldBox(boss, p, getLoadedAssets());
}

export function findPart(boss: { parts: BossPart[] }, id: string): BossPart | undefined {
  return boss.parts.find((p) => p.id === id);
}

// =========================================================================
// MINI-BOSSES (All 6 rebuilt as true puppet-part rigs with synced hitboxes!)
// =========================================================================

export function createMiniBoss(levelId: number, cameraX: number, baseHp: number, diff: DifficultyConfig): MiniBossEntity {
  const hp = Math.max(25, Math.round(baseHp * diff.bossHpMult));
  const arenaRight = cameraX + INTERNAL_WIDTH;

  switch (levelId) {
    case 1: {
      const P = MINIBOSS_FRAMES.L1_PUMP_COPTER.rect;
      const w = 112;
      const h = 74;
      const hullH = Math.round(P.h * (214 / 306));
      const podOff = Math.round(P.h * (206 / 306));
      const hullRect: SpriteRect = { x: P.x, y: P.y, w: P.w, h: hullH };
      const podRect: SpriteRect = { x: P.x, y: P.y + podOff, w: P.w, h: P.h - podOff };
      return {
        levelId, sheet: 'minibosses123', name: 'PUMP COPTER', x: arenaRight - 130, y: 42, vx: -50, vy: 0, w, h,
        hp, maxHp: hp, hitFlash: 0, telegraphFlash: 0, timer: 0, state: 'MOVE', stateTimer: 1.0,
        attackIndex: 0, lastAttack: -1, subState: 'CIRCLE', burrowed: false, rippleX: 0,
        swingAngle: 0, swingVel: 0, passDir: -1, tiltAngle: 0, bodyLean: 0,
        parts: [
          makeMiniSubPart(P, hullRect, w, h, false, { id: 'hull', label: 'Chopper Hull', zIndex: 2, pivotX: 0.5, pivotY: 0.5 }),
          makeMiniSubPart(P, podRect, w, h, false, { id: 'weaponPod', label: 'Gatling Pod', zIndex: 3, pivotX: 0.5, pivotY: 0.2 }),
        ],
      };
    }
    case 2: {
      const P = MINIBOSS_FRAMES.L2_DOCK_CRANE.rect;
      const S = MINIBOSS_SUBPARTS.L2_DOCK_CRANE;
      const w = 92;
      const h = 126;
      const clawHp = Math.max(16, Math.round(hp * 0.45));
      return {
        levelId, sheet: 'minibosses123', name: 'DOCK CRANE MECH', x: arenaRight - 128, y: GROUND_Y - 126, vx: 0, vy: 0, w, h,
        hp, maxHp: hp, hitFlash: 0, telegraphFlash: 0, timer: 0, state: 'MOVE', stateTimer: 1.1,
        attackIndex: 0, lastAttack: -1, subState: 'PENDULUM', burrowed: false, rippleX: 0,
        swingAngle: 0.9, swingVel: 0, passDir: -1, tiltAngle: 0, bodyLean: 0,
        parts: [
          makeMiniSubPart(P, S.legsLeft, w, h, false, { id: 'legsLeft', label: 'Left Legs', zIndex: 1, pivotX: 0.65, pivotY: 0.08 }),
          makeMiniSubPart(P, S.legsRight, w, h, false, { id: 'legsRight', label: 'Right Legs', zIndex: 2, pivotX: 0.35, pivotY: 0.08 }),
          makeMiniSubPart(P, S.boom, w, h, false, { id: 'boom', label: 'Crane Boom', zIndex: 3, pivotX: 0.65, pivotY: 0.92 }),
          makeMiniSubPart(P, S.body, w, h, false, { id: 'body', label: 'Crane Cab', zIndex: 4, pivotX: 0.5, pivotY: 0.55 }),
          makeMiniSubPart(P, S.clawArm, w, h, false, { id: 'clawArm', label: 'Crane Claw', zIndex: 5, pivotX: 0.14, pivotY: 0.48, destructible: true, hp: clawHp }),
        ],
      };
    }
    case 3: {
      const P = MINIBOSS_FRAMES.L3_SAND_WORM.rect;
      const S = MINIBOSS_SUBPARTS.L3_SAND_WORM;
      const w = 88;
      const h = 116;
      return {
        levelId, sheet: 'minibosses123', name: 'SAND DRILL WORM', x: arenaRight - 120, y: GROUND_Y - 116, vx: 0, vy: 0, w, h,
        hp, maxHp: hp, hitFlash: 0, telegraphFlash: 0, timer: 0, state: 'MOVE', stateTimer: 1.0,
        attackIndex: 0, lastAttack: -1, subState: 'SURFACE', burrowed: false, rippleX: cameraX + 200,
        swingAngle: 0, swingVel: 0, passDir: -1, tiltAngle: 0, bodyLean: 0,
        parts: [
          makeMiniSubPart(P, S.sandBase, w, h, false, { id: 'sandBase', label: 'Sand Base', zIndex: 1, pivotX: 0.5, pivotY: 0.9 }),
          makeMiniSubPart(P, S.midCoil, w, h, false, { id: 'midCoil', label: 'Worm Coil', zIndex: 2, pivotX: 0.55, pivotY: 0.88 }),
          makeMiniSubPart(P, S.drillHead, w, h, false, { id: 'drillHead', label: 'Drill Head', zIndex: 3, pivotX: 0.74, pivotY: 0.78 }),
        ],
      };
    }
    case 4: {
      const P = MINIBOSS_FRAMES.L4_YETI_WALKER.rect;
      const S = MINIBOSS_SUBPARTS.L4_YETI_WALKER;
      const w = 82;
      const h = 120;
      const cannonHp = Math.max(18, Math.round(hp * 0.42));
      return {
        levelId, sheet: 'minibosses456', name: 'YETI WALKER', x: arenaRight - 118, y: GROUND_Y - 120, vx: -30, vy: 0, w, h,
        hp, maxHp: hp, hitFlash: 0, telegraphFlash: 0, timer: 0, state: 'MOVE', stateTimer: 1.0,
        attackIndex: 0, lastAttack: -1, subState: 'STOMP', burrowed: false, rippleX: 0,
        swingAngle: 0, swingVel: 0, passDir: -1, tiltAngle: 0, bodyLean: 0,
        parts: [
          makeMiniSubPart(P, S.legBack, w, h, false, { id: 'legBack', label: 'Back Leg', zIndex: 1, pivotX: 0.5, pivotY: 0.1 }),
          makeMiniSubPart(P, S.armFront, w, h, false, { id: 'armFront', label: 'Far Arm', zIndex: 2, pivotX: 0.25, pivotY: 0.18 }),
          makeMiniSubPart(P, S.legFront, w, h, false, { id: 'legFront', label: 'Front Leg', zIndex: 3, pivotX: 0.45, pivotY: 0.1 }),
          makeMiniSubPart(P, S.cannons, w, h, false, { id: 'cannons', label: 'Snowball Pod', zIndex: 4, pivotX: 0.5, pivotY: 0.8, destructible: true, hp: cannonHp }),
          makeMiniSubPart(P, S.torso, w, h, false, { id: 'torso', label: 'Yeti Cockpit', zIndex: 5, pivotX: 0.5, pivotY: 0.6 }),
          makeMiniSubPart(P, S.armBack, w, h, false, { id: 'armBack', label: 'Slam Arm', zIndex: 6, pivotX: 0.72, pivotY: 0.16 }),
        ],
      };
    }
    case 5: {
      const P = MINIBOSS_FRAMES.L5_BOMBER_JET.rect;
      const S = MINIBOSS_SUBPARTS.L5_BOMBER_JET;
      const w = 126;
      const h = 86;
      const rackHp = Math.max(20, Math.round(hp * 0.42));
      return {
        levelId, sheet: 'minibosses456', name: 'BOMBER JET', x: arenaRight - 140, y: 36, vx: -95, vy: 0, w, h,
        hp, maxHp: hp, hitFlash: 0, telegraphFlash: 0, timer: 0, state: 'MOVE', stateTimer: 0.9,
        attackIndex: 0, lastAttack: -1, subState: 'PASS', burrowed: false, rippleX: 0,
        swingAngle: 0, swingVel: 0, passDir: -1, tiltAngle: 0, bodyLean: 0,
        parts: [
          makeMiniSubPart(P, S.bombRack, w, h, false, { id: 'bombRack', label: 'Bomb Rack', zIndex: 1, pivotX: 0.5, pivotY: 0.08, destructible: true, hp: rackHp }),
          makeMiniSubPart(P, S.fuselage, w, h, false, { id: 'fuselage', label: 'Bomber Hull', zIndex: 2, pivotX: 0.5, pivotY: 0.5 }),
        ],
      };
    }
    default: {
      const eachHp = Math.max(45, Math.round((baseHp / 2) * diff.bossHpMult));
      const P = MINIBOSS_FRAMES.L6_LASER_BEAR_A.rect;
      const S = MINIBOSS_SUBPARTS.L6_LASER_BEAR_A;
      const w = 56;
      const h = 76;
      return {
        levelId: 6, sheet: 'minibosses456', name: 'TWIN LASER BEARS', x: arenaRight - 108, y: GROUND_Y - 76, vx: 0, vy: 0, w, h,
        hp: eachHp, maxHp: eachHp * 2, hitFlash: 0, telegraphFlash: 0, timer: 0, state: 'MOVE', stateTimer: 0.9,
        attackIndex: 0, lastAttack: -1, subState: 'SPLIT', burrowed: false, rippleX: 0,
        swingAngle: 0, swingVel: 0, passDir: -1, tiltAngle: 0, bodyLean: 0,
        parts: [
          makeMiniSubPart(P, S.legs, w, h, true, { id: 'legs', label: 'Bear Legs', zIndex: 1, pivotX: 0.5, pivotY: 0.1 }),
          makeMiniSubPart(P, S.upper, w, h, true, { id: 'upper', label: 'Laser Cannon', zIndex: 2, pivotX: 0.5, pivotY: 0.85 }),
        ],
        twinPartner: {
          x: cameraX + 54, y: 58, vx: 0, vy: 0, hp: eachHp, maxHp: eachHp,
          hitFlash: 0, telegraphFlash: 0, hitJoltX: 0, hitJoltY: 0, alive: true, dashTimer: 2.0,
        },
      };
    }
  }
}

function animateMiniBossRig(mb: MiniBossEntity, ctx: BossUpdateContext): void {
  const { dt } = ctx;
  const t = mb.timer;
  const stepPhase = mb.stepPhase ?? 0;
  const rawWindup = mb.windupProgress ?? 0;
  const windup = easeOutCubic(rawWindup);
  const recoil = easeOutCubic(mb.attackRecoil ?? 0);
  const breatheWave = Math.sin(t * 2.6);
  const breatheScaleY = 1 + breatheWave * 0.022;
  const breatheScaleX = 1 - breatheWave * 0.014;
  const breatheBob = breatheWave * 1.6;
  const follow = Math.sin(t * 2.6 - 0.65) * 2.0;

  // Decay per-part hit flashes, hit jolts, recoil, and emit destroyed-part smoke/sparks!
  const joltDecay = Math.exp(-18 * dt);
  const recoilDecay = Math.exp(-12 * dt);
  for (const part of mb.parts) {
    if (part.hitFlash > 0) part.hitFlash = Math.max(0, part.hitFlash - dt);
    if (part.hpBarTimer && part.hpBarTimer > 0) part.hpBarTimer = Math.max(0, part.hpBarTimer - dt);
    if (part.telegraphFlash > 0) part.telegraphFlash = Math.max(0, part.telegraphFlash - dt);
    if (part.hitJoltX) part.hitJoltX = Math.abs(part.hitJoltX) < 0.05 ? 0 : part.hitJoltX * joltDecay;
    if (part.hitJoltY) part.hitJoltY = Math.abs(part.hitJoltY) < 0.05 ? 0 : part.hitJoltY * joltDecay;
    if (part.hitJoltAngle) part.hitJoltAngle = Math.abs(part.hitJoltAngle) < 0.003 ? 0 : part.hitJoltAngle * joltDecay;
    if (part.recoilX) part.recoilX = Math.abs(part.recoilX) < 0.05 ? 0 : part.recoilX * recoilDecay;
    if (part.recoilY) part.recoilY = Math.abs(part.recoilY) < 0.05 ? 0 : part.recoilY * recoilDecay;
    if (part.recoilAngle) part.recoilAngle = Math.abs(part.recoilAngle) < 0.003 ? 0 : part.recoilAngle * recoilDecay;

    if (part.destroyed && !mb.burrowed && mb.hp > 0) {
      part.smokeTimer -= dt;
      if (part.smokeTimer <= 0) {
        part.smokeTimer = 0.24 + Math.random() * 0.14;
        const ax = mb.x + part.anchorX;
        const ay = mb.y + part.anchorY;
        ctx.spawnSmoke(ax, ay, 2, true, 6, 0.72);
        if (Math.random() < 0.35) ctx.spawnSparks(ax, ay, 3, '#FFD43B');
      }
    }
  }

  if (mb.twinPartner) {
    if (mb.twinPartner.hitJoltX) mb.twinPartner.hitJoltX = Math.abs(mb.twinPartner.hitJoltX) < 0.05 ? 0 : mb.twinPartner.hitJoltX * joltDecay;
    if (mb.twinPartner.hitJoltY) mb.twinPartner.hitJoltY = Math.abs(mb.twinPartner.hitJoltY) < 0.05 ? 0 : mb.twinPartner.hitJoltY * joltDecay;
  }

  switch (mb.levelId) {
    case 1: {
      // L1 PUMP COPTER: banking hull with subtle breathing + independently recoiling weapon pod!
      const hull = findPart(mb, 'hull');
      const pod = findPart(mb, 'weaponPod');
      if (hull) {
        hull.offsetX = damp(hull.offsetX, recoil * 4.5, 16, dt);
        hull.offsetY = breatheBob * 0.6;
        hull.scaleX = breatheScaleX;
        hull.scaleY = breatheScaleY;
      }
      if (pod) {
        pod.offsetX = damp(pod.offsetX, recoil * 7.5 - windup * 2.5 + (pod.recoilX ?? 0), 18, dt);
        pod.offsetY = follow * 0.5 + (pod.recoilY ?? 0);
        pod.angle = damp(pod.angle, windup * -0.14 + recoil * 0.16, 15, dt);
      }
      break;
    }

    case 2: {
      // L2 DOCK CRANE MECH: alternating stepping walker legs, eased cab bob/breathing, swaying boom, snapping claw!
      const walking = Math.abs(mb.vx) > 5;
      const liftL = walking ? smoothFootLift(stepPhase) * -5.8 : 0;
      const liftR = walking ? smoothFootLift(stepPhase + Math.PI) * -5.8 : 0;
      const strideBob = walking ? Math.abs(Math.sin(stepPhase)) * -3.2 : breatheBob;
      const targetLean = windup * 0.09 - recoil * 0.1;
      mb.bodyLean = damp(mb.bodyLean ?? 0, targetLean, 12, dt);

      const lL = findPart(mb, 'legsLeft');
      const lR = findPart(mb, 'legsRight');
      const boom = findPart(mb, 'boom');
      const body = findPart(mb, 'body');
      const claw = findPart(mb, 'clawArm');

      if (lL) {
        lL.offsetY = liftL;
        lL.offsetX = walking ? Math.cos(stepPhase) * 2.5 : 0;
        lL.angle = walking ? Math.sin(stepPhase) * 0.24 : 0;
      }
      if (lR) {
        lR.offsetY = liftR;
        lR.offsetX = walking ? -Math.cos(stepPhase) * 2.5 : 0;
        lR.angle = walking ? -Math.sin(stepPhase) * 0.24 : 0;
      }
      if (body) {
        body.offsetY = strideBob;
        body.angle = (walking ? Math.sin(stepPhase) * 0.03 : 0) + (mb.bodyLean ?? 0);
        body.scaleX = breatheScaleX;
        body.scaleY = breatheScaleY;
      }
      if (boom) {
        boom.offsetY = strideBob * 0.9;
        boom.angle = Math.sin(mb.swingAngle) * 0.1 - windup * 0.15 + recoil * 0.12 + (mb.bodyLean ?? 0) * 0.6;
      }
      if (claw && !claw.destroyed) {
        claw.offsetX = damp(claw.offsetX, windup * 5 - recoil * 8, 15, dt);
        claw.offsetY = strideBob + follow * 0.45;
        claw.angle = Math.sin(t * 2.8) * 0.12 - windup * 0.44 + recoil * 0.38;
      }
      break;
    }

    case 3: {
      // L3 SAND DRILL WORM: grounded sand base + smooth sinusoidal coiling body + vibrating lunging drill head!
      const base = findPart(mb, 'sandBase');
      const mid = findPart(mb, 'midCoil');
      const head = findPart(mb, 'drillHead');
      if (base) {
        base.scaleX = 1 + Math.sin(t * 5) * 0.018;
      }
      if (mid) {
        mid.offsetX = Math.sin(t * 3.1) * 2.6 + windup * 3;
        mid.offsetY = breatheBob * 0.7;
        mid.angle = Math.sin(t * 3.6) * 0.11 - windup * 0.2 + recoil * 0.16;
        mid.scaleX = breatheScaleX;
        mid.scaleY = breatheScaleY;
      }
      if (head) {
        const vibeX = Math.sin(t * 46) * 1.3;
        const vibeY = Math.cos(t * 52) * 1.1;
        head.offsetX = vibeX + windup * 8 - recoil * 11;
        head.offsetY = vibeY + follow * 0.8 - windup * 4;
        head.angle = Math.sin(t * 4.0) * 0.12 + windup * 0.32 - recoil * 0.3;
      }
      break;
    }

    case 4: {
      // L4 YETI WALKER: grounded alternating leg stride, breathing cockpit torso, tilting snowball cannons, swinging slam arms!
      const jumping = mb.subState === 'JUMPING';
      const walking = !jumping && Math.abs(mb.vx) > 4;
      const liftB = jumping ? -3.5 : walking ? smoothFootLift(stepPhase) * -6.2 : 0;
      const liftF = jumping ? -5.5 : walking ? smoothFootLift(stepPhase + Math.PI) * -6.2 : 0;
      const strideBob = walking ? Math.abs(Math.sin(stepPhase)) * -4.2 : jumping ? -2 : breatheBob;
      const crouchY = !jumping && mb.attackIndex === 2 ? windup * 6.5 : 0;

      const targetLean = jumping ? -0.1 : windup * 0.11 - recoil * 0.12;
      mb.bodyLean = damp(mb.bodyLean ?? 0, targetLean, 12, dt);

      const legB = findPart(mb, 'legBack');
      const legF = findPart(mb, 'legFront');
      const torso = findPart(mb, 'torso');
      const armB = findPart(mb, 'armBack');
      const armF = findPart(mb, 'armFront');
      const cannons = findPart(mb, 'cannons');

      if (legB) {
        legB.angle = jumping ? -0.34 : walking ? Math.sin(stepPhase) * 0.38 : 0;
        legB.offsetY = liftB;
        legB.offsetX = walking ? Math.cos(stepPhase) * 2.8 : 0;
      }
      if (legF) {
        legF.angle = jumping ? 0.3 : walking ? -Math.sin(stepPhase) * 0.38 : 0;
        legF.offsetY = liftF;
        legF.offsetX = walking ? -Math.cos(stepPhase) * 2.8 : 0;
      }
      if (torso) {
        torso.offsetY = strideBob + crouchY;
        torso.angle = (walking ? Math.sin(stepPhase) * 0.04 : 0) + (mb.bodyLean ?? 0);
        torso.scaleX = crouchY > 1 ? 1.05 : breatheScaleX;
        torso.scaleY = crouchY > 1 ? 0.94 : breatheScaleY;
      }
      if (cannons && !cannons.destroyed) {
        // Tilt snowball cannons upward during snowball telegraph, then kick back!
        const aimUp = mb.attackIndex === 0 ? -windup * 0.28 : -windup * 0.1;
        cannons.offsetX = damp(cannons.offsetX, recoil * 6.5 + (cannons.recoilX ?? 0), 16, dt);
        cannons.offsetY = strideBob + crouchY + recoil * 1.8 - (mb.attackIndex === 0 ? windup * 2.5 : 0);
        cannons.angle = damp(cannons.angle, aimUp + recoil * 0.18, 14, dt);
      }
      const armSwing = walking ? Math.sin(stepPhase) * 0.26 : Math.sin(t * 2.5) * 0.09;
      const windupArm = windup * -0.64 + recoil * 0.48;
      if (armF) {
        armF.offsetY = strideBob * 0.8 + crouchY + follow * 0.35;
        armF.offsetX = -recoil * 5;
        armF.angle = armSwing + windupArm;
      }
      if (armB) {
        armB.offsetY = strideBob * 0.85 + crouchY + follow * 0.4;
        armB.offsetX = -recoil * 4;
        armB.angle = -armSwing + windupArm * 0.9;
      }
      break;
    }

    case 5: {
      // L5 BOMBER JET: dynamically sync flipX/anchorX with passDir + trembling bomb rack!
      const flip = mb.passDir > 0;
      const P = MINIBOSS_FRAMES.L5_BOMBER_JET.rect;
      const S = MINIBOSS_SUBPARTS.L5_BOMBER_JET;
      const sx = mb.w / P.w;
      const fuse = findPart(mb, 'fuselage');
      const rack = findPart(mb, 'bombRack');
      if (fuse) {
        fuse.flipX = flip;
        fuse.offsetX = damp(fuse.offsetX, recoil * -4 * mb.passDir, 15, dt);
        fuse.scaleX = breatheScaleX;
        fuse.scaleY = breatheScaleY;
      }
      if (rack && !rack.destroyed) {
        rack.flipX = flip;
        const relX = (S.bombRack.x - P.x) * sx;
        const drawW = S.bombRack.w * sx;
        const left = flip ? mb.w - relX - drawW : relX;
        rack.anchorX = left + drawW * 0.5;
        rack.offsetX = windup > 0.1 ? Math.sin(t * 48) * 1.8 : 0;
        rack.offsetY = windup * 3.5 + recoil * 4.5;
      }
      break;
    }

    case 6: {
      // L6 GROUND LASER BEAR: alternating leg kick + breathing upper torso leaning into laser/shots!
      const legs = findPart(mb, 'legs');
      const upper = findPart(mb, 'upper');
      const bob = Math.sin(t * 5.2) * 2.2;
      if (legs) {
        legs.angle = Math.sin(t * 7.8) * 0.18;
        legs.offsetY = smoothFootLift(t * 7.8) * -2.2;
      }
      if (upper) {
        upper.offsetX = damp(upper.offsetX, recoil * 5.5 - windup * 2, 16, dt);
        upper.offsetY = bob;
        upper.angle = damp(upper.angle, windup * 0.14 - recoil * 0.18, 14, dt);
        upper.scaleX = breatheScaleX;
        upper.scaleY = breatheScaleY;
      }
      break;
    }
  }
}

export function updateMiniBoss(mb: MiniBossEntity, ctx: BossUpdateContext): void {
  const { dt, cameraX, playerX, playerY, diff } = ctx;
  const spd = diff.bulletSpeedMult;
  mb.timer += dt;
  if (mb.hitFlash > 0) mb.hitFlash = Math.max(0, mb.hitFlash - dt);
  if (mb.telegraphFlash > 0) mb.telegraphFlash = Math.max(0, mb.telegraphFlash - dt);
  if ((mb.attackRecoil ?? 0) > 0) {
    mb.attackRecoil = Math.max(0, (mb.attackRecoil ?? 0) - dt * 4.2);
  }
  if (mb.state === 'TELEGRAPH') {
    mb.windupProgress = Math.min(1, (mb.windupProgress ?? 0) + dt * 2.1);
  } else {
    mb.windupProgress = Math.max(0, (mb.windupProgress ?? 0) - dt * 4.8);
  }
  if (mb.twinPartner) {
    if (mb.twinPartner.hitFlash > 0) mb.twinPartner.hitFlash = Math.max(0, mb.twinPartner.hitFlash - dt);
    if (mb.twinPartner.telegraphFlash > 0) mb.twinPartner.telegraphFlash = Math.max(0, mb.twinPartner.telegraphFlash - dt);
  }

  const arenaLeft = cameraX + 20;
  const arenaRight = cameraX + INTERNAL_WIDTH - 20;

  // Signature continuous movement per mini-boss
  if (mb.levelId === 1) {
    // Pump Copter circles smoothly, tilts forward into velocity, and sways gently when hovering!
    const prevX = mb.x;
    const nextX = cameraX + 280 + Math.cos(mb.timer * 1.45) * 115;
    mb.vx = dt > 0.0001 ? (nextX - prevX) / dt : 0;
    mb.x = nextX;
    mb.y = 48 + Math.sin(mb.timer * 2.9) * 26;
    const moveTilt = Math.max(-0.2, Math.min(0.2, mb.vx * 0.0014));
    const hoverSway = Math.sin(mb.timer * 3.8) * 0.045;
    const attackTilt = (mb.windupProgress ?? 0) * -0.07 + (mb.attackRecoil ?? 0) * 0.09;
    mb.tiltAngle = damp(mb.tiltAngle ?? 0, moveTilt + hoverSway + attackTilt, 9, dt);
  } else if (mb.levelId === 2) {
    // Crane Mech real pendulum wrecking ball physics + heavy walker stepping!
    const accel = -7.2 * Math.sin(mb.swingAngle);
    mb.swingVel += accel * dt;
    mb.swingAngle += mb.swingVel * dt;
    if (Math.abs(mb.swingAngle) < 0.08 && Math.abs(mb.swingVel) < 2.2) {
      mb.swingVel = (mb.swingVel >= 0 ? 1 : -1) * 2.6;
    }
    const desiredX = cameraX + 332 + Math.sin(mb.timer * 0.9) * 34;
    const dx = desiredX - mb.x;
    mb.vx = Math.max(-32, Math.min(32, dx * 2.2));
    mb.x += mb.vx * dt;
    if (Math.abs(mb.vx) > 6) {
      const prevPhase = mb.stepPhase ?? 0;
      const nextPhase = prevPhase + dt * 5.8;
      mb.stepPhase = nextPhase;
      if (Math.floor(prevPhase / Math.PI) !== Math.floor(nextPhase / Math.PI)) {
        const leftStep = Math.floor(nextPhase / Math.PI) % 2 === 0;
        ctx.triggerShake(1.8);
        ctx.playSfx('LAND');
        ctx.spawnStepPuff(mb.x + (leftStep ? 24 : mb.w - 22), GROUND_Y - 2, false);
      }
    }
  } else if (mb.levelId === 4 && mb.subState === 'JUMPING') {
    mb.vy += 680 * dt;
    mb.x += mb.vx * dt;
    mb.y += mb.vy * dt;
    if (mb.y + mb.h >= GROUND_Y) {
      mb.y = GROUND_Y - mb.h;
      mb.vy = 0;
      mb.vx = 0;
      mb.subState = 'STOMP';
      ctx.triggerShake(8);
      ctx.playSfx('BIG_EXPLOSION');
      ctx.spawnDebris(mb.x + mb.w / 2, GROUND_Y - 4, 6, 'ROCK');
      ctx.spawnStepPuff(mb.x + 22, GROUND_Y - 2, true);
      ctx.spawnStepPuff(mb.x + mb.w - 22, GROUND_Y - 2, true);
      ctx.spawnVfx({
        kind: 'GROUND_CRACK', x: mb.x + mb.w / 2, y: GROUND_Y - 6, w: 68, h: 32,
        vx: 0, vy: 0, gravity: 0, age: 0, duration: 0.75,
      });
      for (let i = -1; i <= 1; i += 2) {
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'ICE_SHARD', x: mb.x + mb.w / 2, y: GROUND_Y - 18,
          vx: i * 175 * spd, vy: 0, w: 14, h: 8, damage: 1, life: 2.5, color: '#18DAEB',
        });
      }
    }
  } else if (mb.levelId === 4) {
    if (Math.abs(mb.vx) < 8) mb.vx = mb.x > cameraX + 300 ? -38 : 38;
    mb.x += mb.vx * dt;
    if (mb.x < cameraX + 190) mb.vx = 38;
    if (mb.x + mb.w > arenaRight) mb.vx = -38;
    const prevPhase = mb.stepPhase ?? 0;
    const nextPhase = prevPhase + dt * 7.2;
    mb.stepPhase = nextPhase;
    if (Math.floor(prevPhase / Math.PI) !== Math.floor(nextPhase / Math.PI)) {
      const frontFoot = Math.floor(nextPhase / Math.PI) % 2 === 0;
      ctx.triggerShake(2.4);
      ctx.playSfx('LAND');
      ctx.spawnStepPuff(mb.x + (frontFoot ? 26 : mb.w - 22), GROUND_Y - 2, true);
    }
  } else if (mb.levelId === 5) {
    // Bomber Jet sweeps from BOTH sides of the screen with gentle banking sway!
    mb.vx = mb.passDir * 135;
    mb.x += mb.vx * dt;
    mb.y = 32 + Math.sin(mb.timer * 3.1) * 14;
    mb.tiltAngle = damp(mb.tiltAngle ?? 0, Math.cos(mb.timer * 3.1) * 0.065 * mb.passDir, 8, dt);
    if (mb.x < cameraX - 150) {
      mb.passDir = 1;
    } else if (mb.x > arenaRight + 110) {
      mb.passDir = -1;
    }
  } else if (mb.levelId === 6) {
    // Twin Laser Bears split up across left & right sides!
    if (mb.hp > 0) {
      mb.x = cameraX + 350 + Math.sin(mb.timer * 1.9) * 45;
      mb.y = GROUND_Y - mb.h - Math.abs(Math.sin(mb.timer * 2.5)) * 42;
    }
    if (mb.twinPartner && mb.twinPartner.alive) {
      mb.twinPartner.x = cameraX + 46 + Math.cos(mb.timer * 1.7) * 44;
      mb.twinPartner.y = 54 + Math.sin(mb.timer * 2.3) * 28;
    }
  }

  // Update articulated mini-boss puppet parts EVERY frame so visuals & hitboxes stay 100% synced!
  animateMiniBossRig(mb, ctx);

  // Mini-boss damage stages (<70% thin smoke trail, <40% thick black smoke, fires & random mini explosions!)
  if (!mb.burrowed) {
    const totalHp = mb.hp + (mb.twinPartner && mb.twinPartner.alive ? mb.twinPartner.hp : 0);
    const hpRatio = totalHp / Math.max(1, mb.maxHp);
    if (hpRatio < 0.7) {
      mb.damageSmokeTimer = (mb.damageSmokeTimer ?? 0) - dt;
      if (mb.damageSmokeTimer <= 0) {
        const critical = hpRatio < 0.4;
        mb.damageSmokeTimer = critical ? 0.11 : 0.19;
        const sx = mb.hp > 0 ? mb.x + mb.w * (0.35 + Math.random() * 0.35) : (mb.twinPartner?.x ?? mb.x) + 30;
        const sy = mb.hp > 0 ? mb.y + mb.h * (0.2 + Math.random() * 0.4) : (mb.twinPartner?.y ?? mb.y) + 22;
        ctx.spawnSmoke(sx, sy, critical ? 3 : 2, critical, critical ? 10 : 5, critical ? 0.88 : 0.65);
        if (critical) {
          ctx.spawnFire(sx, sy + 3, 2, 7);
        }
      }
      if (hpRatio < 0.4) {
        mb.damageBoomTimer = (mb.damageBoomTimer ?? 0.5) - dt;
        if (mb.damageBoomTimer <= 0) {
          mb.damageBoomTimer = 0.62 + Math.random() * 0.48;
          const bx = mb.hp > 0 ? mb.x + 12 + Math.random() * (mb.w - 24) : (mb.twinPartner?.x ?? mb.x) + 28;
          const by = mb.hp > 0 ? mb.y + 10 + Math.random() * (mb.h - 20) : (mb.twinPartner?.y ?? mb.y) + 22;
          ctx.spawnSmallBossBlast(bx, by);
        }
      }
    }
  }

  // Sand worm burrow tracking during telegraph
  if (mb.levelId === 3 && mb.burrowed) {
    if (mb.stateTimer > 0.35) {
      mb.rippleX += (playerX - mb.rippleX) * Math.min(1, dt * 4);
      mb.rippleX = Math.max(arenaLeft + 24, Math.min(arenaRight - 64, mb.rippleX));
    }
  }

  // Unified Telegraph -> Attack -> Recover state machine for every mini-boss!
  mb.stateTimer -= dt;
  if (mb.stateTimer > 0) return;

  if (mb.state === 'MOVE' || mb.state === 'RECOVER') {
    let next = Math.floor(Math.random() * 3);
    if (next === mb.lastAttack) next = (next + 1) % 3;
    mb.attackIndex = next;
    mb.lastAttack = next;
    mb.state = 'TELEGRAPH';
    mb.stateTimer = 0.65;
    mb.telegraphFlash = 0.65;
    if (mb.twinPartner) mb.twinPartner.telegraphFlash = 0.65;
    ctx.playSfx('TELEGRAPH_BEEP');

    // Visual telegraphs for specific mini-boss moves
    if (mb.levelId === 3 && next === 0) {
      mb.burrowed = true;
      mb.rippleX = Math.max(arenaLeft + 24, Math.min(arenaRight - 64, playerX));
      mb.stateTimer = 1.05;
      ctx.spawnTelegraph({ kind: 'GROUND_CIRCLE', x: mb.rippleX, y: GROUND_Y - 4, radius: 34, life: 1.05, maxLife: 1.05 });
    } else if (mb.levelId === 4 && next === 2) {
      ctx.spawnTelegraph({ kind: 'GROUND_CIRCLE', x: playerX, y: GROUND_Y - 4, radius: 36, life: 0.75, maxLife: 0.75 });
    } else if (mb.levelId === 1 && next === 0) {
      ctx.spawnTelegraph({ kind: 'AIM_LINE', x: mb.x + 14, y: mb.y + mb.h - 14, x2: playerX, y2: playerY, life: 0.65, maxLife: 0.65 });
    }
    return;
  }

  if (mb.state === 'TELEGRAPH') {
    mb.state = 'ATTACK';
    mb.stateTimer = 0.25;
    mb.attackRecoil = 1.0;
    executeMiniBossAttack(mb, ctx, spd, arenaLeft, arenaRight);
    return;
  }

  if (mb.state === 'ATTACK') {
    mb.state = 'RECOVER';
    const cdMult = ctx.bossCooldownMult ?? 1;
    mb.stateTimer = 1.05 * cdMult;
  }
}

function executeMiniBossAttack(
  mb: MiniBossEntity,
  ctx: BossUpdateContext,
  spd: number,
  arenaLeft: number,
  arenaRight: number
): void {
  const { playerX, playerY } = ctx;
  const atk = mb.attackIndex;

  switch (mb.levelId) {
    case 1: // Pump Copter: 0=gatling strafe, 1=rocket pod volley, 2=drop 2 bear soldiers
      if (atk === 0) {
        ctx.playSfx('HMG');
        const mx = mb.x + 12;
        const my = mb.y + mb.h - 14;
        const ang = Math.atan2(playerY - my, playerX - mx);
        ctx.spawnVfx({
          kind: 'MUZZLE_FLASH', x: mx - 4, y: my, w: 28, h: 18,
          vx: 0, vy: 0, gravity: 0, age: 0, duration: 0.12, flipX: true,
        });
        ctx.spawnSparks(mx - 2, my, 5, '#FFF7AE');
        for (let i = -1; i <= 2; i++) {
          ctx.spawnProjectile({
            fromPlayer: false, kind: 'ENEMY_BULLET', x: mx, y: my,
            vx: Math.cos(ang + i * 0.09) * 190 * spd, vy: Math.sin(ang + i * 0.09) * 190 * spd,
            w: 6, h: 6, damage: 1, life: 3, color: '#FF9500',
          });
        }
      } else if (atk === 1) {
        ctx.playSfx('ROCKET');
        ctx.spawnSmoke(mb.x + 42, mb.y + mb.h - 10, 4, false, 10, 0.72);
        for (let i = 0; i < 3; i++) {
          ctx.spawnProjectile({
            fromPlayer: false, kind: 'ENEMY_ROCKET', x: mb.x + 28 + i * 16, y: mb.y + mb.h - 10,
            vx: -110 * spd - i * 15, vy: 35 + i * 24, w: 14, h: 7, damage: 1, life: 4, shootable: true, hp: 1,
          });
        }
      } else {
        if (ctx.enemies.length < 4) {
          ctx.spawnEnemy('BEAR_SOLDIER', mb.x + 30, mb.y + mb.h);
          ctx.spawnEnemy('BEAR_SOLDIER', mb.x + 68, mb.y + mb.h);
        }
      }
      break;

    case 2: // Dock Crane Mech: 0=throw container (needs clawArm), 1=ground shockwave, 2=overhead crane bomb drop
      if (atk === 0 && !findPart(mb, 'clawArm')?.destroyed) {
        ctx.playSfx('ROCKET');
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'CONTAINER', x: mb.x + 12, y: mb.y + 42,
          vx: -145 * spd, vy: -200, w: 22, h: 16, damage: 1, life: 4, gravity: 450, shootable: true, hp: 2,
        });
      } else if (atk === 1 || (atk === 0 && findPart(mb, 'clawArm')?.destroyed)) {
        ctx.playSfx('EXPLOSION');
        ctx.triggerShake(5);
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'WAVE', x: mb.x - 10, y: GROUND_Y - 18,
          vx: -185 * spd, vy: 0, w: 22, h: 18, damage: 1, life: 3, color: '#FF9500',
        });
      } else {
        ctx.playSfx('GRENADE_THROW');
        for (let i = 0; i < 2; i++) {
          ctx.spawnProjectile({
            fromPlayer: false, kind: 'BOMB', x: Math.max(arenaLeft + 20, playerX - 30 + i * 60), y: 20,
            vx: 0, vy: 65, w: 10, h: 14, damage: 1, life: 3, gravity: 290, shootable: true, hp: 1,
          });
        }
      }
      break;

    case 3: // Sand Drill Worm: 0=burst under player, 1=rock barrage, 2=sand wave tremor
      if (atk === 0) {
        mb.burrowed = false;
        mb.x = mb.rippleX - mb.w / 2;
        mb.y = GROUND_Y - mb.h;
        ctx.triggerShake(8);
        ctx.playSfx('BIG_EXPLOSION');
        ctx.spawnVfx({ kind: 'GROUND_CRACK', x: mb.rippleX, y: GROUND_Y - 6, w: 74, h: 36, vx: 0, vy: 0, gravity: 0, age: 0, duration: 0.8 });
        ctx.spawnVfx({ kind: 'EXPLOSION', x: mb.rippleX, y: GROUND_Y - 24, w: 54, h: 52, vx: 0, vy: 0, gravity: 0, age: 0, duration: 0.45 });
      } else if (atk === 1) {
        ctx.playSfx('EXPLOSION');
        for (let i = 0; i < 4; i++) {
          ctx.spawnProjectile({
            fromPlayer: false, kind: 'ROCK', x: mb.x + 20, y: mb.y + 30,
            vx: (playerX < mb.x ? -1 : 1) * (85 + i * 42) * spd, vy: -165 - i * 26,
            w: 10, h: 10, damage: 1, life: 3.5, gravity: 430, shootable: true, hp: 1,
          });
        }
      } else {
        ctx.playSfx('EXPLOSION');
        ctx.triggerShake(5);
        for (const dir of [-1, 1]) {
          ctx.spawnProjectile({
            fromPlayer: false, kind: 'WAVE', x: mb.x + mb.w / 2, y: GROUND_Y - 16,
            vx: dir * 165 * spd, vy: 0, w: 20, h: 16, damage: 1, life: 3, color: '#FF9500',
          });
        }
      }
      break;

    case 4: // Yeti Walker: 0=twin snowballs (needs cannons), 1=stomp ice shards, 2=leap slam!
      if (atk === 0 && !findPart(mb, 'cannons')?.destroyed) {
        ctx.playSfx('ROCKET');
        for (let i = 0; i < 2; i++) {
          ctx.spawnProjectile({
            fromPlayer: false, kind: 'SNOWBALL', x: mb.x + 12 + i * 24, y: mb.y + 18,
            vx: (-130 - i * 45) * spd, vy: -120, w: 14, h: 14, damage: 1, life: 3.5, gravity: 330, shootable: true, hp: 1,
          });
        }
      } else if (atk === 1 || (atk === 0 && findPart(mb, 'cannons')?.destroyed)) {
        ctx.playSfx('FREEZE');
        ctx.triggerShake(6);
        for (let i = 0; i < 3; i++) {
          ctx.spawnProjectile({
            fromPlayer: false, kind: 'ICE_SHARD', x: mb.x + 10, y: GROUND_Y - 18 - i * 16,
            vx: (-175 - i * 20) * spd, vy: -24 * i, w: 14, h: 7, damage: 1, life: 3, color: '#18DAEB',
          });
        }
      } else {
        ctx.playSfx('JUMP');
        mb.subState = 'JUMPING';
        mb.vy = -370;
        mb.vx = Math.max(-180, Math.min(180, (playerX - (mb.x + mb.w / 2)) * 1.1));
      }
      break;

    case 5: // Bomber Jet: 0=carpet bombs (needs bombRack), 1=tail gun fan, 2=diving rocket strike
      if (atk === 0 && !findPart(mb, 'bombRack')?.destroyed) {
        ctx.playSfx('GRENADE_THROW');
        for (let i = 0; i < 3; i++) {
          ctx.spawnProjectile({
            fromPlayer: false, kind: 'BOMB', x: mb.x + 30 + i * 28, y: mb.y + mb.h - 12,
            vx: mb.passDir * 30, vy: 45 + i * 18, w: 10, h: 14, damage: 1, life: 3, gravity: 300, shootable: true, hp: 1,
          });
        }
      } else if (atk === 1 || (atk === 0 && findPart(mb, 'bombRack')?.destroyed)) {
        ctx.playSfx('HMG');
        const ang = Math.atan2(playerY - (mb.y + mb.h / 2), playerX - (mb.x + mb.w / 2));
        for (let i = -1; i <= 1; i++) {
          ctx.spawnProjectile({
            fromPlayer: false, kind: 'ENEMY_BULLET', x: mb.x + mb.w / 2, y: mb.y + mb.h / 2,
            vx: Math.cos(ang + i * 0.16) * 200 * spd, vy: Math.sin(ang + i * 0.16) * 200 * spd,
            w: 6, h: 6, damage: 1, life: 3, color: '#FF9500',
          });
        }
      } else {
        ctx.playSfx('ROCKET');
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'ENEMY_ROCKET', x: mb.x + mb.w / 2, y: mb.y + mb.h,
          vx: (playerX - (mb.x + mb.w / 2)) * 0.85, vy: 145 * spd, w: 14, h: 8, damage: 1, life: 3.5, shootable: true, hp: 1,
        });
      }
      break;

    case 6: // Twin Laser Bears: 0=crossing laser beams, 1=dual aimed burst, 2=jetpack bomb cross
      if (atk === 0) {
        ctx.playSfx('LASER');
        if (mb.hp > 0) {
          ctx.spawnLaser({
            x: mb.x + 8, y: mb.y + 24, targetX: arenaLeft, targetY: GROUND_Y - 12,
            width: 10, color: '#FF2A55', coreColor: '#FFFFFF', chargeTimer: 0.72, activeTimer: 0.65,
          });
        }
        if (mb.twinPartner && mb.twinPartner.alive) {
          ctx.spawnLaser({
            x: mb.twinPartner.x + 32, y: mb.twinPartner.y + 26, targetX: arenaRight, targetY: GROUND_Y - 12,
            width: 10, color: '#18DAEB', coreColor: '#FFFFFF', chargeTimer: 0.72, activeTimer: 0.65,
          });
        }
      } else if (atk === 1) {
        ctx.playSfx('HMG');
        const pts: Array<[number, number]> = [];
        if (mb.hp > 0) pts.push([mb.x + 10, mb.y + 28]);
        if (mb.twinPartner && mb.twinPartner.alive) pts.push([mb.twinPartner.x + 28, mb.twinPartner.y + 30]);
        for (const [sx, sy] of pts) {
          const ang = Math.atan2(playerY - sy, playerX - sx);
          for (let k = -1; k <= 1; k += 2) {
            ctx.spawnProjectile({
              fromPlayer: false, kind: 'ENEMY_BULLET', x: sx, y: sy,
              vx: Math.cos(ang + k * 0.1) * 205 * spd, vy: Math.sin(ang + k * 0.1) * 205 * spd,
              w: 7, h: 7, damage: 1, life: 3, color: '#FF87A6',
            });
          }
        }
      } else {
        ctx.playSfx('GRENADE_THROW');
        if (mb.twinPartner && mb.twinPartner.alive) {
          for (let i = 0; i < 2; i++) {
            ctx.spawnProjectile({
              fromPlayer: false, kind: 'BOMB', x: mb.twinPartner.x + 24 + i * 24, y: mb.twinPartner.y + 42,
              vx: 50, vy: 30, w: 10, h: 12, damage: 1, life: 3, gravity: 280, shootable: true, hp: 1,
            });
          }
        }
      }
      break;
  }
}

// =========================================================================
// ARTICULATED MULTI-PART BIG BOSSES (Levels 1..6)
// =========================================================================

export function createBigBoss(
  levelId: number,
  name: string,
  baseHp: number,
  maxPhases: number,
  cameraX: number,
  diff: DifficultyConfig
): BigBossEntity {
  const hp = Math.max(100, Math.round(baseHp * diff.bossHpMult));
  const rightEdge = cameraX + INTERNAL_WIDTH;
  const partScale = diff.bossHpMult;

  const baseCommon = {
    levelId,
    sheet: `bossParts${levelId}` as AssetKey,
    name,
    vx: 0,
    vy: 0,
    facing: -1 as const,
    hp,
    maxHp: hp,
    phase: 1,
    maxPhases,
    damagedBodyActive: false,
    rageMode: false,
    aiState: 'INTRO' as const,
    stateTimer: 1.6,
    currentAttack: '',
    lastAttack: '',
    chainedAttacksLeft: 0,
    dodgedCounts: {} as Record<string, number>,
    attackHitPlayer: false,
    telegraphDuration: 0.8,
    staggerTimer: 0,
    staggerSteamTimer: 0,
    bodyLean: 0,
    targetBodyLean: 0,
    collapseProgress: 0,
    timer: 0,
    hitFlash: 0,
    submerged: false,
    submergeX: cameraX + 240,
    jumpTargetX: cameraX + 200,
    jumpStartX: rightEdge - 160,
    jumpProgress: 0,
    frozenFloorTimer: 0,
    blizzardTimer: 0,
    smokeCoverTimer: 0,
    rugPullActive: false,
    rugPullTimer: 0,
    drillStuckTimer: 0,
    lavaPitLeftX: cameraX + 46,
    gunnerDuckTimer: 0,
    chargeDir: -1 as const,
    windowBearActive: false,
    windowBearHp: 3,
    propSpeed: 10,
    tiltAngle: 0,
    defeated: false,
    defeatStep: 'FREEZE' as const,
    defeatTimer: 0,
    pilotParachuteX: rightEdge - 120,
    pilotParachuteY: GROUND_Y - 120,
    wallSmashProgress: 0,
  };

  switch (levelId) {
    case 1: {
      // L1: THE FUD CRAB — 6 legs (3 animated pairs), body, buzzsaw claw, flame claw, eye stalks, twin cannon, gunner!
      const R = BOSS_PART_RECTS.L1;
      const x = rightEdge - 180;
      const y = GROUND_Y - 118;
      return {
        ...baseCommon,
        x, y, baseX: x, baseY: y, w: 164, h: 118,
        parts: [
          makePart({ id: 'legsBack', label: 'Legs', rect: R.legs, zIndex: 1, anchorX: 98, anchorY: 88, drawW: 78, drawH: 54, flipX: true, hittable: false }),
          makePart({ id: 'legsMid', label: 'Legs', rect: R.legs, zIndex: 2, anchorX: 74, anchorY: 92, drawW: 80, drawH: 56, flipX: true, hittable: false }),
          makePart({ id: 'body', label: 'Crab Hull', rect: R.body, zIndex: 4, anchorX: 94, anchorY: 72, drawW: 122, drawH: 68, flipX: true }),
          makePart({ id: 'legsFront', label: 'Legs', rect: R.legs, zIndex: 6, anchorX: 112, anchorY: 94, drawW: 78, drawH: 54, flipX: true, hittable: false }),
          makePart({
            id: 'eyes', label: 'Eye Stalks', rect: R.eyes, zIndex: 7, anchorX: 60, anchorY: 42, drawW: 40, drawH: 32,
            flipX: true, isCore: true, coreOpen: true,
          }),
          makePart({
            id: 'twinCannon', label: 'Twin Cannon', rect: R.twinCannon, zIndex: 5, anchorX: 76, anchorY: 34, drawW: 94, drawH: 28,
            flipX: true, destructible: true, hp: Math.round(55 * partScale), maxHp: Math.round(55 * partScale),
          }),
          makePart({
            id: 'gunner', label: 'Bear Gunner', rect: R.gunnerShoot, zIndex: 6, anchorX: 112, anchorY: 24, drawW: 54, drawH: 40,
            flipX: true, destructible: false, isCore: true, coreOpen: false,
          }),
          makePart({
            id: 'buzzsawClaw', label: 'Buzzsaw Claw', rect: R.buzzsawClaw, zIndex: 8, anchorX: 28, anchorY: 56, drawW: 102, drawH: 38,
            pivotX: 0.82, pivotY: 0.5, flipX: true, destructible: true, hp: Math.round(60 * partScale), maxHp: Math.round(60 * partScale),
          }),
          makePart({
            id: 'flameClaw', label: 'Flame Claw', rect: R.flameClaw, zIndex: 9, anchorX: 30, anchorY: 84, drawW: 96, drawH: 40,
            pivotX: 0.82, pivotY: 0.5, flipX: true, destructible: true, hp: Math.round(60 * partScale), maxHp: Math.round(60 * partScale),
          }),
        ],
      };
    }

    case 2: {
      // L2: THE LIQUIDATOR WHALE — hull, hinged toothed jaw, slapping tail fin, harpoon pod, deck cannon, periscope tower, captain!
      const R = BOSS_PART_RECTS.L2;
      const x = rightEdge - 208;
      const y = GROUND_Y - 116;
      return {
        ...baseCommon,
        x, y, baseX: x, baseY: y, w: 196, h: 116,
        parts: [
          makePart({ id: 'tail', label: 'Tail Fin', rect: R.tail, zIndex: 1, anchorX: 186, anchorY: 48, drawW: 66, drawH: 58, pivotX: 0.25, pivotY: 0.75, flipX: true, hittable: false }),
          makePart({ id: 'periscope', label: 'Conning Tower', rect: R.periscopeTower, zIndex: 2, anchorX: 110, anchorY: 22, drawW: 38, drawH: 48, flipX: true, hittable: false }),
          makePart({ id: 'captain', label: 'Captain Bear', rect: R.captainPoint, zIndex: 3, anchorX: 106, anchorY: 16, drawW: 36, drawH: 42, flipX: true, hittable: false }),
          makePart({ id: 'body', label: 'Whale Hull', rect: R.body, zIndex: 4, anchorX: 104, anchorY: 68, drawW: 176, drawH: 66, flipX: true }),
          makePart({
            id: 'jaw', label: 'Open Jaw Core', rect: R.jaw, zIndex: 5, anchorX: 46, anchorY: 78, drawW: 84, drawH: 52,
            pivotX: 0.78, pivotY: 0.45, flipX: false, isCore: true, coreOpen: false,
          }),
          makePart({
            id: 'deckCannon', label: 'Deck Cannon', rect: R.deckCannon, zIndex: 6, anchorX: 146, anchorY: 42, drawW: 48, drawH: 26,
            flipX: true, destructible: true, hp: Math.round(70 * partScale), maxHp: Math.round(70 * partScale),
          }),
          makePart({
            id: 'harpoonPod', label: 'Harpoon Pod', rect: R.harpoonPod, zIndex: 7, anchorX: 120, anchorY: 74, drawW: 52, drawH: 30,
            flipX: true, destructible: true, hp: Math.round(70 * partScale), maxHp: Math.round(70 * partScale),
          }),
        ],
      };
    }

    case 3: {
      // L3: THE GAS GUZZLER — locomotive body, spinning drill, wheel drive, smokestack, roof mortars, double cannon, window bear!
      const R = BOSS_PART_RECTS.L3;
      const x = rightEdge - 216;
      const y = GROUND_Y - 122;
      return {
        ...baseCommon,
        x, y, baseX: x, baseY: y, w: 204, h: 122,
        parts: [
          makePart({ id: 'smokestack', label: 'Smokestack', rect: R.smokestack, zIndex: 2, anchorX: 68, anchorY: 32, drawW: 30, drawH: 38, flipX: true }),
          makePart({ id: 'body', label: 'Engine Hull', rect: R.body, zIndex: 4, anchorX: 124, anchorY: 76, drawW: 176, drawH: 70, flipX: true }),
          makePart({ id: 'wheels', label: 'Drive Wheels', rect: R.wheelDrive, zIndex: 5, anchorX: 124, anchorY: 102, drawW: 112, drawH: 40, flipX: true, hittable: false }),
          makePart({
            id: 'drill', label: 'Giant Drill', rect: R.drill, zIndex: 7, anchorX: 28, anchorY: 88, drawW: 78, drawH: 48,
            pivotX: 0.78, pivotY: 0.5, flipX: true, destructible: true, hp: Math.round(95 * partScale), maxHp: Math.round(95 * partScale),
          }),
          makePart({
            id: 'roofMortar', label: 'Roof Mortar', rect: R.roofMortar, zIndex: 6, anchorX: 98, anchorY: 42, drawW: 32, drawH: 22,
            flipX: true, destructible: true, hp: Math.round(75 * partScale), maxHp: Math.round(75 * partScale),
          }),
          makePart({
            id: 'doubleCannon', label: 'Twin Cannon', rect: R.doubleCannon, zIndex: 7, anchorX: 146, anchorY: 32, drawW: 86, drawH: 34,
            flipX: true, destructible: true, hp: Math.round(85 * partScale), maxHp: Math.round(85 * partScale),
          }),
          makePart({
            id: 'windowBear', label: 'Window Bear', rect: R.bearStand, zIndex: 8, anchorX: 148, anchorY: 54, drawW: 24, drawH: 32,
            flipX: true, visible: false, isCore: true, coreOpen: false,
          }),
        ],
      };
    }

    case 4: {
      // L4: THE ICE BEAR COLOSSUS — walking legs, torso, roaring/cracked head, freeze-ray arm, ice-fist arm, shoulder pod, openable chest vault core!
      const R = BOSS_PART_RECTS.L4;
      const x = rightEdge - 186;
      const y = GROUND_Y - 156;
      return {
        ...baseCommon,
        x, y, baseX: x, baseY: y, w: 162, h: 156,
        parts: [
          makePart({ id: 'legBack', label: 'Back Leg', rect: R.upperLeg, zIndex: 1, anchorX: 68, anchorY: 122, drawW: 44, drawH: 56, pivotX: 0.5, pivotY: 0.15, flipX: true, hittable: false }),
          makePart({ id: 'legFront', label: 'Front Leg', rect: R.fullLeg, zIndex: 2, anchorX: 108, anchorY: 120, drawW: 56, drawH: 76, pivotX: 0.5, pivotY: 0.15, flipX: true, hittable: false }),
          makePart({
            id: 'shoulderPod', label: 'Ice Missile Pod', rect: R.shoulderPod, zIndex: 2.5, anchorX: 112, anchorY: 22, drawW: 66, drawH: 62,
            flipX: true, destructible: true, hp: Math.round(100 * partScale), maxHp: Math.round(100 * partScale),
          }),
          // Far back arm (fistArm): attached to right shoulder socket, behind torso (zIndex 3), hangs outward to the right
          makePart({
            id: 'fistArm', label: 'Spiked Ice Fist', rect: R.fistArm, zIndex: 3, anchorX: 122, anchorY: 54, drawW: 76, drawH: 110,
            pivotX: 0.25, pivotY: 0.16, flipX: false, destructible: true, hp: Math.round(115 * partScale), maxHp: Math.round(115 * partScale),
          }),
          makePart({ id: 'torso', label: 'Colossus Torso', rect: R.torso, zIndex: 4, anchorX: 88, anchorY: 78, drawW: 106, drawH: 98, flipX: true }),
          makePart({
            id: 'vaultCore', label: 'Vault Core', rect: R.vaultCoreOpen, zIndex: 5, anchorX: 78, anchorY: 88, drawW: 44, drawH: 40,
            flipX: true, visible: false, isCore: true, coreOpen: false,
          }),
          makePart({ id: 'head', label: 'Bear Head', rect: R.headIdle, zIndex: 6, anchorX: 72, anchorY: 36, drawW: 56, drawH: 48, flipX: true }),
          // Near front arm (freezeArm): attached to left shoulder socket facing Deek (zIndex 7), hangs outward to the left
          makePart({
            id: 'freezeArm', label: 'Freeze Ray Arm', rect: R.freezeArm, zIndex: 7, anchorX: 43, anchorY: 54, drawW: 85, drawH: 101,
            pivotX: 0.27, pivotY: 0.18, flipX: true, destructible: true, hp: Math.round(115 * partScale), maxHp: Math.round(115 * partScale),
          }),
        ],
      };
    }

    case 5: {
      // L5: THE 100X ZEPPELIN — balloon (+ damaged), gondola, bomb bay (closed/open), front gatling, deck turrets, spinning propellers!
      const R = BOSS_PART_RECTS.L5;
      const x = rightEdge - 238;
      const y = 26;
      return {
        ...baseCommon,
        x, y, baseX: x, baseY: y, w: 224, h: 132,
        parts: [
          makePart({ id: 'balloon', label: '100x Balloon', rect: R.balloon, zIndex: 2, anchorX: 124, anchorY: 44, drawW: 196, drawH: 80 }),
          makePart({ id: 'gondola', label: 'Armored Gondola', rect: R.gondola, zIndex: 3, anchorX: 128, anchorY: 96, drawW: 176, drawH: 44 }),
          makePart({ id: 'bombBay', label: 'Bomb Bay', rect: R.bombBayClosed, zIndex: 4, anchorX: 118, anchorY: 112, drawW: 72, drawH: 30, hittable: false }),
          makePart({
            id: 'frontGatling', label: 'Front Gatling', rect: R.frontGatling, zIndex: 6, anchorX: 44, anchorY: 76, drawW: 108, drawH: 38,
            destructible: true, hp: Math.round(135 * partScale), maxHp: Math.round(135 * partScale),
          }),
          makePart({
            id: 'turret', label: 'Deck Turret', rect: R.turret, zIndex: 6, anchorX: 112, anchorY: 78, drawW: 40, drawH: 24,
            destructible: true, hp: Math.round(110 * partScale), maxHp: Math.round(110 * partScale),
          }),
          makePart({ id: 'prop1', label: 'Propeller 1', rect: R.propFrames[0], zIndex: 7, anchorX: 132, anchorY: 94, drawW: 36, drawH: 36, hittable: false }),
          makePart({ id: 'prop2', label: 'Propeller 2', rect: R.propFrames[1], zIndex: 7, anchorX: 184, anchorY: 94, drawW: 36, drawH: 36, hittable: false }),
        ],
      };
    }

    default: {
      // L6 FINAL BOSS: THE RUG LORD — treads, damaged core body, bear head, cockpit pilot, smokestack, missile pod, drill-claw arm, triple gatling arm!
      const R = BOSS_PART_RECTS.L6;
      const x = rightEdge - 216;
      const y = GROUND_Y - 196;
      return {
        ...baseCommon,
        x, y, baseX: x, baseY: y, w: 206, h: 196,
        parts: [
          makePart({ id: 'smokestack', label: 'Smokestack', rect: R.smokestack, zIndex: 1, anchorX: 152, anchorY: 40, drawW: 38, drawH: 56, hittable: false }),
          makePart({
            id: 'missilePod', label: 'Missile Pod', rect: R.missilePod, zIndex: 2, anchorX: 126, anchorY: 32, drawW: 72, drawH: 50,
            destructible: true, hp: Math.round(170 * partScale), maxHp: Math.round(170 * partScale),
          }),
          makePart({ id: 'treads', label: 'Tank Treads', rect: R.treads, zIndex: 3, anchorX: 112, anchorY: 174, drawW: 162, drawH: 42 }),
          makePart({ id: 'body', label: 'Rug Lord Core', rect: R.damagedCoreBody, zIndex: 4, anchorX: 112, anchorY: 118, drawW: 132, drawH: 88, isCore: true, coreOpen: false }),
          makePart({ id: 'pilot', label: 'Suit Bear Pilot', rect: R.pilotLevers, zIndex: 5, anchorX: 142, anchorY: 130, drawW: 38, drawH: 32, hittable: false }),
          makePart({ id: 'head', label: 'Mecha Bear Head', rect: R.head, zIndex: 6, anchorX: 84, anchorY: 50, drawW: 108, drawH: 78, flipX: true }),
          makePart({
            id: 'gatlingArm', label: 'Triple Gatling Arm', rect: R.gatlingArm, zIndex: 7, anchorX: 156, anchorY: 122, drawW: 126, drawH: 56,
            pivotX: 0.25, pivotY: 0.45, flipX: true, destructible: true, hp: Math.round(190 * partScale), maxHp: Math.round(190 * partScale),
          }),
          makePart({
            id: 'drillArm', label: 'Drill-Claw Arm', rect: R.drillArm, zIndex: 8, anchorX: 46, anchorY: 124, drawW: 128, drawH: 56,
            pivotX: 0.78, pivotY: 0.45, flipX: false, destructible: true, hp: Math.round(190 * partScale), maxHp: Math.round(190 * partScale),
          }),
        ],
      };
    }
  }
}

// =========================================================================
// CONTINUOUS IDLE ANIMATIONS + SMART BOSS STATE MACHINE
// =========================================================================

export function updateBigBoss(boss: BigBossEntity, ctx: BossUpdateContext): void {
  if (boss.defeated) return;
  const { dt } = ctx;
  if (!Number.isFinite(dt) || dt <= 0) return;
  if (!Number.isFinite(boss.x)) boss.x = boss.baseX;
  if (!Number.isFinite(boss.y)) boss.y = boss.baseY;
  if (!Number.isFinite(boss.stateTimer)) boss.stateTimer = 0.2;

  boss.timer += dt;
  if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt);
  if (boss.frozenFloorTimer > 0) boss.frozenFloorTimer = Math.max(0, boss.frozenFloorTimer - dt);
  if (boss.blizzardTimer > 0) boss.blizzardTimer = Math.max(0, boss.blizzardTimer - dt);
  if (boss.smokeCoverTimer > 0) boss.smokeCoverTimer = Math.max(0, boss.smokeCoverTimer - dt);
  if (boss.gunnerDuckTimer > 0) boss.gunnerDuckTimer = Math.max(0, boss.gunnerDuckTimer - dt);
  if (boss.drillStuckTimer > 0) boss.drillStuckTimer = Math.max(0, boss.drillStuckTimer - dt);
  if (boss.rugPullTimer > 0) {
    boss.rugPullTimer = Math.max(0, boss.rugPullTimer - dt);
    if (boss.rugPullTimer <= 0) boss.rugPullActive = false;
  }

  const hpRatio = boss.hp / Math.max(1, boss.maxHp);
  const recoilDecay = Math.exp(-12 * dt);
  const joltDecay = Math.exp(-18 * dt);
  const speedMult = boss.rageMode ? 1.48 : boss.phase === 3 ? 1.32 : boss.phase === 2 ? 1.16 : 1.0;

  boss.bodyLean = damp(boss.bodyLean ?? 0, boss.targetBodyLean ?? 0, 10, dt);

  for (const part of boss.parts) {
    if (part.hitFlash > 0) part.hitFlash = Math.max(0, part.hitFlash - dt);
    if (part.hpBarTimer && part.hpBarTimer > 0) part.hpBarTimer = Math.max(0, part.hpBarTimer - dt);
    if (part.telegraphFlash > 0) part.telegraphFlash = Math.max(0, part.telegraphFlash - dt);
    if (part.recoilX) part.recoilX = Math.abs(part.recoilX) < 0.06 ? 0 : part.recoilX * recoilDecay;
    if (part.recoilY) part.recoilY = Math.abs(part.recoilY) < 0.06 ? 0 : part.recoilY * recoilDecay;
    if (part.recoilAngle) part.recoilAngle = Math.abs(part.recoilAngle) < 0.004 ? 0 : part.recoilAngle * recoilDecay;
    if (part.hitJoltX) part.hitJoltX = Math.abs(part.hitJoltX) < 0.05 ? 0 : part.hitJoltX * joltDecay;
    if (part.hitJoltY) part.hitJoltY = Math.abs(part.hitJoltY) < 0.05 ? 0 : part.hitJoltY * joltDecay;
    if (part.hitJoltAngle) part.hitJoltAngle = Math.abs(part.hitJoltAngle) < 0.003 ? 0 : part.hitJoltAngle * joltDecay;

    // Destroyed parts keep continuously smoking & sparking right at their live moving shoulder/mount socket!
    if (part.destroyed && !boss.submerged) {
      part.smokeTimer -= dt;
      if (part.smokeTimer <= 0) {
        part.smokeTimer = 0.22 + Math.random() * 0.14;
        const ax = boss.x + part.anchorX + part.offsetX;
        const ay = boss.y + part.anchorY + part.offsetY;
        ctx.spawnSmoke(ax, ay, 2, true, 6, 0.78);
        if (Math.random() < 0.35) {
          ctx.spawnSparks(ax, ay, 3, '#FFD43B');
        }
      }
    } else if (part.destructible && !part.destroyed && part.hp < part.maxHp * 0.5 && !boss.submerged) {
      part.smokeTimer -= dt;
      if (part.smokeTimer <= 0) {
        part.smokeTimer = 0.42;
        const wr = getPartWorldRect(boss, part);
        ctx.spawnSmoke(wr.x + wr.w * 0.5, wr.y + wr.h * 0.4, 2, false, 7, 0.68);
      }
    }
  }

  // Boss damage stages across ALL 6 big bosses:
  // <70% HP: thin rising smoke trail; <40% HP: thick black smoke, flickering fires & random small explosions!
  if (!boss.submerged && hpRatio < 0.7) {
    boss.damageSmokeTimer = (boss.damageSmokeTimer ?? 0) - dt;
    if (boss.damageSmokeTimer <= 0) {
      const critical = hpRatio < 0.4;
      boss.damageSmokeTimer = critical ? 0.12 : 0.2;
      const sx = boss.x + boss.w * (0.22 + Math.random() * 0.56);
      const sy = boss.y + boss.h * (0.18 + Math.random() * 0.48);
      ctx.spawnSmoke(sx, sy, critical ? 3 : 2, critical, critical ? 14 : 6, critical ? 0.95 : 0.68);
      if (critical) {
        ctx.spawnFire(sx, sy + 4, 3, 10);
      }
    }

    if (hpRatio < 0.4) {
      boss.damageBoomTimer = (boss.damageBoomTimer ?? 0.45) - dt;
      if (boss.damageBoomTimer <= 0) {
        boss.damageBoomTimer = 0.52 + Math.random() * 0.52;
        const bx = boss.x + 18 + Math.random() * Math.max(20, boss.w - 36);
        const by = boss.y + 18 + Math.random() * Math.max(20, boss.h - 36);
        ctx.spawnSmallBossBlast(bx, by);
      }
    }
  }

  // Check Phase Changes (66% -> Phase 2, 33% -> Phase 3) & Rage Mode (< 25%)!
  if (!boss.rageMode && hpRatio <= 0.25) {
    boss.rageMode = true;
    ctx.playSfx('BOSS_ROAR');
    ctx.triggerShake(9);
    ctx.addPopup('RAGE MODE!', '#EF4444', 240, 72);
  }
  if (boss.phase === 1 && hpRatio <= 0.66) {
    triggerPhaseShift(boss, 2, ctx);
    return;
  }
  if (boss.phase === 2 && hpRatio <= 0.33) {
    triggerPhaseShift(boss, 3, ctx);
    return;
  }

  // Apply always-on idle animation (breathing, follow-through sway, grounded walking, head tracking & phase roar)
  animateBossRigIdle(boss, ctx, speedMult);

  // State Machine: INTRO -> PICK_ATTACK -> TELEGRAPH -> ATTACK -> RECOVERY -> REPOSITION -> PICK_ATTACK
  boss.stateTimer -= dt;

  if (boss.aiState === 'PHASE_TRANSITION') {
    if ((boss.staggerTimer ?? 0) > 0) {
      boss.staggerTimer = Math.max(0, (boss.staggerTimer ?? 0) - dt);
      boss.targetBodyLean = 0.16 * clamp01((boss.staggerTimer ?? 0) / 1.05);
      boss.staggerSteamTimer = (boss.staggerSteamTimer ?? 0) - dt;
      if (boss.staggerSteamTimer <= 0) {
        boss.staggerSteamTimer = 0.11;
        const sx = boss.x + boss.w * (0.28 + Math.random() * 0.48);
        const sy = boss.y + boss.h * (0.2 + Math.random() * 0.42);
        ctx.spawnSmoke(sx, sy, 4, false, 16, 0.92);
        ctx.spawnSparks(sx, sy, 3, '#FFF7AE');
      }
    } else {
      boss.targetBodyLean = 0;
    }
    if (boss.stateTimer <= 0) {
      boss.staggerTimer = 0;
      boss.targetBodyLean = 0;
      boss.aiState = 'PICK_ATTACK';
      boss.stateTimer = 0.2;
    }
    return;
  }

  if (boss.aiState === 'INTRO') {
    boss.targetBodyLean = 0;
    if (boss.stateTimer <= 0) {
      boss.aiState = 'PICK_ATTACK';
      boss.stateTimer = 0.2;
    }
    return;
  }

  if (boss.aiState === 'PICK_ATTACK') {
    const nextAtk = pickWeightedBossAttack(boss);
    boss.currentAttack = nextAtk;
    boss.lastAttack = nextAtk;
    boss.attackHitPlayer = false;
    boss.aiState = 'TELEGRAPH';
    const baseTelegraph = boss.rageMode ? 0.5 : boss.phase === 3 ? 0.62 : boss.phase === 2 ? 0.72 : 0.84;
    boss.telegraphDuration = baseTelegraph;
    boss.stateTimer = baseTelegraph;
    startAttackTelegraph(boss, nextAtk, baseTelegraph, ctx);
    return;
  }

  if (boss.aiState === 'TELEGRAPH') {
    updateAttackTelegraph(boss, ctx);
    if (boss.stateTimer <= 0) {
      boss.aiState = 'ATTACK';
      boss.stateTimer = startBossAttack(boss, boss.currentAttack, ctx);
    }
    return;
  }

  if (boss.aiState === 'ATTACK') {
    updateBossAttack(boss, ctx);
    if (boss.stateTimer <= 0) {
      // Track dodged attacks so smart AI weights them slightly more next time
      if (!boss.attackHitPlayer) {
        boss.dodgedCounts[boss.currentAttack] = (boss.dodgedCounts[boss.currentAttack] ?? 0) + 1;
      }
      boss.targetBodyLean = 0;
      // Below 25% HP (Rage Mode): chain 2 attacks back-to-back!
      if (boss.rageMode && boss.chainedAttacksLeft > 0) {
        boss.chainedAttacksLeft--;
        boss.aiState = 'PICK_ATTACK';
        boss.stateTimer = 0.1;
        return;
      }
      boss.chainedAttacksLeft = boss.rageMode ? 1 : 0;
      boss.aiState = 'RECOVERY';
      const cdMult = ctx.bossCooldownMult ?? 1;
      boss.stateTimer = (boss.rageMode ? 0.85 : boss.phase === 3 ? 1.05 : boss.phase === 2 ? 1.25 : 1.45) * cdMult;
      onEnterRecovery(boss, ctx);
    }
    return;
  }

  if (boss.aiState === 'RECOVERY') {
    boss.targetBodyLean = 0;
    if (boss.stateTimer <= 0) {
      onExitRecovery(boss);
      boss.aiState = 'REPOSITION';
      const cdMult = ctx.bossCooldownMult ?? 1;
      boss.stateTimer = (boss.rageMode ? 0.5 : boss.phase === 3 ? 0.62 : boss.phase === 2 ? 0.74 : 0.85) * cdMult;
    }
    return;
  }

  if (boss.aiState === 'REPOSITION') {
    boss.targetBodyLean = 0;
    updateBossReposition(boss, ctx, speedMult);
    if (boss.stateTimer <= 0) {
      boss.aiState = 'PICK_ATTACK';
      boss.stateTimer = 0.1;
    }
  }
}

function triggerPhaseShift(boss: BigBossEntity, newPhase: number, ctx: BossUpdateContext): void {
  boss.phase = newPhase;
  boss.aiState = 'PHASE_TRANSITION';
  boss.stateTimer = 1.08;
  boss.staggerTimer = 1.05;
  boss.staggerSteamTimer = 0;
  boss.targetBodyLean = 0.16;
  boss.submerged = false;
  boss.rugPullActive = false;
  boss.rugPullTimer = 0;
  boss.vx = 0;
  boss.vy = 0;
  boss.jumpLanded = true;
  if (boss.levelId !== 5) {
    boss.y = boss.baseY;
  }
  onExitRecovery(boss);
  ctx.triggerHitStop(0.065);
  ctx.triggerShake(11);
  ctx.playSfx('BOSS_ROAR');
  ctx.playSfx('PART_BREAK');
  ctx.triggerPhaseDialogue(boss.levelId, newPhase);

  // Swap main body sprite to damaged version + roar/laugh pose!
  boss.damagedBodyActive = true;
  swapDamagedSprites(boss);

  // Explode & spawn thick pooled smoke, steam, fire, and flying metal debris across the hull
  const cx = boss.x + boss.w * 0.5;
  const cy = boss.y + boss.h * 0.45;
  ctx.spawnVfx({
    kind: 'EXPLOSION', x: cx, y: cy,
    w: 74, h: 70, vx: 0, vy: 0, gravity: 0, age: 0, duration: 0.52,
  });
  ctx.spawnSmoke(cx, cy, 10, true, 24, 1.15);
  ctx.spawnFire(cx, cy, 9, 16);
  ctx.spawnDebris(cx, cy, 8, 'METAL');
  for (let i = 0; i < 3; i++) {
    ctx.spawnVfx({
      kind: 'DEBRIS', x: cx, y: cy,
      w: 28, h: 28, vx: -90 - i * 45, vy: -140 - i * 30, gravity: 420, age: 0, duration: 0.9,
      frameOverride: i % 4,
    });
  }
}

function swapDamagedSprites(boss: BigBossEntity): void {
  if (boss.levelId === 1) {
    const body = findPart(boss, 'body');
    if (body) body.rect = BOSS_PART_RECTS.L1.damagedBody;
    const gunner = findPart(boss, 'gunner');
    if (gunner) {
      gunner.rect = BOSS_PART_RECTS.L1.gunnerPanic;
      gunner.coreOpen = true;
    }
  } else if (boss.levelId === 2) {
    const body = findPart(boss, 'body');
    if (body) body.rect = BOSS_PART_RECTS.L2.damagedBody;
    const cap = findPart(boss, 'captain');
    if (cap) cap.rect = boss.phase === 3 ? BOSS_PART_RECTS.L2.captainAngry : BOSS_PART_RECTS.L2.captainLaugh;
  } else if (boss.levelId === 3) {
    const body = findPart(boss, 'body');
    if (body) body.rect = BOSS_PART_RECTS.L3.damagedBody;
  } else if (boss.levelId === 4) {
    const head = findPart(boss, 'head');
    if (head) head.rect = BOSS_PART_RECTS.L4.headCracked;
  } else if (boss.levelId === 5) {
    const balloon = findPart(boss, 'balloon');
    if (balloon) balloon.rect = BOSS_PART_RECTS.L5.damagedBalloon;
  } else if (boss.levelId === 6) {
    const pilot = findPart(boss, 'pilot');
    if (pilot) pilot.rect = BOSS_PART_RECTS.L6.pilotLaugh;
    if (boss.phase === 3) {
      const core = findPart(boss, 'body');
      if (core) core.coreOpen = true;
    }
  }
}

function animateBossRigIdle(boss: BigBossEntity, ctx: BossUpdateContext, speedMult = 1): void {
  const { dt } = ctx;
  const t = boss.timer;
  const breathWave = Math.sin(t * 2.5);
  const breathScaleY = 1 + breathWave * 0.022;
  const breathScaleX = 1 - breathWave * 0.014;
  const breathe = breathWave * 2.2;
  const follow = Math.sin(t * 2.5 - 0.65) * 2.4;
  const lean = boss.bodyLean ?? 0;
  const staggerFrac = clamp01((boss.staggerTimer ?? 0) / 1.05);
  const staggerBack = easeOutCubic(staggerFrac) * 12;
  const roarShake = staggerFrac > 0.05 ? Math.sin(t * 44) * 2.1 * staggerFrac : 0;

  switch (boss.levelId) {
    case 1: {
      // L1 FUD CRAB — grounded 6-leg alternating tripod step, breathing shell, tracking eye stalks, snapping claws!
      const airborne = boss.y < boss.baseY - 4;
      const moving = !airborne && (Math.abs(boss.vx) > 5 || boss.aiState === 'REPOSITION');
      const walkFreq = (moving ? 11.2 : 3.4) * speedMult;
      const liftAmp = moving ? 6.8 : 1.6;
      const strideAmp = moving ? 5.8 : 1.2;
      const prevStep = boss.stepPhase ?? 0;
      const nextStep = prevStep + dt * (moving ? 9.8 * speedMult : 0);
      boss.stepPhase = nextStep;
      if (moving && Math.floor(prevStep / Math.PI) !== Math.floor(nextStep / Math.PI)) {
        const footOffset = Math.floor(nextStep / Math.PI) % 2 === 0 ? 54 : 112;
        ctx.triggerShake(1.9);
        ctx.spawnStepPuff(boss.x + footOffset, GROUND_Y - 2, false);
      }

      const b = findPart(boss, 'body');
      const strideBob = moving ? -Math.abs(Math.sin(nextStep)) * 3.8 : airborne ? -2 : breathe;
      if (b) {
        b.offsetX = damp(b.offsetX, staggerBack + lean * 24, 12, dt);
        b.offsetY = damp(b.offsetY, strideBob, 14, dt);
        b.angle = damp(b.angle, (moving ? Math.sin(nextStep) * 0.035 : 0) + lean * 0.42, 12, dt);
        if (boss.aiState !== 'TELEGRAPH' || boss.currentAttack !== 'CRAB_JUMP_SLAM') {
          b.scaleY = damp(b.scaleY, airborne ? 1.05 : breathScaleY, 10, dt);
          b.scaleX = damp(b.scaleX, airborne ? 0.96 : breathScaleX, 10, dt);
        }
      }
      const legIds: Array<[string, number]> = [
        ['legsBack', 0],
        ['legsMid', 2.09],
        ['legsFront', 4.18],
      ];
      for (const [id, phOff] of legIds) {
        const leg = findPart(boss, id);
        if (!leg) continue;
        if (airborne) {
          leg.offsetY = damp(leg.offsetY, -5, 12, dt);
          leg.offsetX = damp(leg.offsetX, 0, 12, dt);
          leg.angle = damp(leg.angle, 0.16, 12, dt);
        } else {
          const ph = (moving ? nextStep : t * walkFreq) + phOff;
          const lift = smoothFootLift(ph);
          leg.offsetY = -lift * liftAmp;
          leg.offsetX = Math.cos(ph) * strideAmp;
          leg.angle = Math.cos(ph) * (moving ? 0.14 : 0.04);
        }
      }

      const eyes = findPart(boss, 'eyes');
      if (eyes) {
        const dy = ctx.playerY - (boss.y + 42);
        const dx = Math.max(45, Math.abs(ctx.playerX - (boss.x + 60)));
        const lookWave = Math.sin(t * 1.6) * 0.07;
        const targetAng = Math.max(-0.32, Math.min(0.32, Math.atan2(dy, dx) * 0.38 + lookWave));
        eyes.angle = damp(eyes.angle, targetAng, 9, dt);
        eyes.offsetX = staggerBack + lean * 24 + roarShake;
        eyes.offsetY = follow + strideBob * 0.5;
      }
      const cannon = findPart(boss, 'twinCannon');
      if (cannon) {
        cannon.offsetY = follow + strideBob * 0.5 + (cannon.recoilY ?? 0);
        cannon.offsetX = staggerBack + lean * 24 + (cannon.recoilX ?? 0);
        cannon.angle = lean * 0.25 + (cannon.recoilAngle ?? 0);
      }
      const gunner = findPart(boss, 'gunner');
      if (gunner) {
        gunner.offsetX = staggerBack + lean * 22;
        gunner.offsetY = follow + strideBob * 0.5 + (boss.gunnerDuckTimer > 0 ? 10 : 0);
        if (boss.gunnerDuckTimer > 0) {
          gunner.rect = BOSS_PART_RECTS.L1.gunnerDuck;
        } else if (boss.aiState === 'PHASE_TRANSITION') {
          gunner.rect = BOSS_PART_RECTS.L1.gunnerPanic;
        } else {
          gunner.rect = BOSS_PART_RECTS.L1.gunnerShoot;
        }
      }
      const saw = findPart(boss, 'buzzsawClaw');
      const flame = findPart(boss, 'flameClaw');
      if (saw && boss.aiState !== 'ATTACK' && boss.aiState !== 'TELEGRAPH') {
        saw.angle = damp(saw.angle, Math.sin(t * 2.8) * 0.15 + lean * 0.35 + (saw.recoilAngle ?? 0), 10, dt);
        saw.offsetX = damp(saw.offsetX, staggerBack + lean * 20 + (saw.recoilX ?? 0), 10, dt);
        saw.offsetY = follow + Math.sin(t * 26) * 0.55;
        saw.scaleY = 1 + Math.sin(t * 4.8) * 0.07;
      }
      if (flame && boss.aiState !== 'ATTACK' && boss.aiState !== 'TELEGRAPH') {
        flame.angle = damp(flame.angle, Math.cos(t * 2.5) * 0.14 + lean * 0.35 + (flame.recoilAngle ?? 0), 10, dt);
        flame.offsetX = damp(flame.offsetX, staggerBack + lean * 20 + (flame.recoilX ?? 0), 10, dt);
        flame.offsetY = follow;
        flame.scaleY = 1 + Math.cos(t * 4.5) * 0.07;
      }
      break;
    }

    case 2: {
      // L2 LIQUIDATOR WHALE — heavy ocean buoyancy breathing, whipping tail, roaring mechanical jaw, harpoon pod tilt!
      const b = findPart(boss, 'body');
      const tail = findPart(boss, 'tail');
      const cap = findPart(boss, 'captain');
      const jaw = findPart(boss, 'jaw');
      const deckCannon = findPart(boss, 'deckCannon');
      const harpoonPod = findPart(boss, 'harpoonPod');
      const roaring = boss.aiState === 'PHASE_TRANSITION';

      if (b) {
        b.offsetX = damp(b.offsetX, staggerBack + lean * 22, 10, dt);
        b.offsetY = breathe * 1.45;
        b.angle = damp(b.angle, lean * 0.35 + Math.sin(t * 1.9) * 0.02, 8, dt);
        b.scaleY = breathScaleY;
        b.scaleX = breathScaleX;
      }
      if (tail && boss.currentAttack !== 'TAIL_SLAP') {
        tail.angle = damp(tail.angle, Math.sin(t * 3.4 * speedMult) * 0.24 + (tail.recoilAngle ?? 0), 10, dt);
        tail.offsetX = staggerBack + lean * 18;
        tail.offsetY = follow * 1.4;
      }
      if (deckCannon) {
        deckCannon.offsetX = staggerBack + lean * 22 + (deckCannon.recoilX ?? 0);
        deckCannon.offsetY = follow + (deckCannon.recoilY ?? 0);
        deckCannon.angle = lean * 0.2 + (deckCannon.recoilAngle ?? 0);
      }
      if (harpoonPod && !(boss.aiState === 'TELEGRAPH' && boss.currentAttack === 'HARPOON_WALL')) {
        harpoonPod.offsetX = staggerBack + lean * 20 + (harpoonPod.recoilX ?? 0);
        harpoonPod.offsetY = follow + (harpoonPod.recoilY ?? 0);
        harpoonPod.angle = damp(harpoonPod.angle, harpoonPod.recoilAngle ?? 0, 10, dt);
      }
      if (cap) {
        cap.offsetX = staggerBack + lean * 22 + roarShake;
        cap.offsetY = follow + (boss.aiState === 'ATTACK' && boss.currentAttack === 'CAPTAIN_VOLLEY' ? -6 : 0);
        if (roaring) cap.rect = BOSS_PART_RECTS.L2.captainLaugh;
        else if (boss.rageMode) cap.rect = BOSS_PART_RECTS.L2.captainAngry;
        else cap.rect = BOSS_PART_RECTS.L2.captainPoint;
      }
      if (jaw && boss.currentAttack !== 'JAW_TORPEDO') {
        const targetJaw = roaring ? 0.5 + Math.sin(t * 38) * 0.09 : Math.sin(t * 2.5) * 0.07 + (jaw.recoilAngle ?? 0);
        jaw.angle = damp(jaw.angle, targetJaw, 12, dt);
        jaw.offsetX = staggerBack + lean * 22 + roarShake;
        jaw.offsetY = follow;
      }
      break;
    }

    case 3: {
      // L3 GAS GUZZLER — rumbling boiler breathing, churning drive wheels, tilting mortar, vibrating drill!
      const drill = findPart(boss, 'drill');
      const wheels = findPart(boss, 'wheels');
      const body = findPart(boss, 'body');
      const stack = findPart(boss, 'smokestack');
      const mortar = findPart(boss, 'roofMortar');
      const cannon = findPart(boss, 'doubleCannon');
      if (body) {
        body.offsetX = damp(body.offsetX, staggerBack + lean * 20, 12, dt);
        body.offsetY = Math.sin(t * 14) * 1.15;
        body.scaleY = 1 + Math.sin(t * 3.6) * 0.018;
        body.scaleX = 1 - Math.sin(t * 3.6) * 0.012;
      }
      if (wheels) {
        wheels.offsetX = Math.sin(t * (boss.aiState === 'ATTACK' ? 28 : 13 * speedMult)) * 2.4;
        wheels.offsetY = Math.cos(t * 14) * 0.8;
      }
      if (stack) {
        stack.offsetX = staggerBack + lean * 20;
        stack.offsetY = follow * 0.5 + (stack.recoilY ?? 0);
        stack.scaleY = 1 + (stack.recoilY ? 0.09 : Math.sin(t * 6) * 0.03);
      }
      if (mortar && !(boss.aiState === 'TELEGRAPH' && boss.currentAttack === 'WALKING_MORTARS')) {
        mortar.offsetX = staggerBack + lean * 20;
        mortar.offsetY = follow * 0.6 + (mortar.recoilY ?? 0);
        mortar.angle = damp(mortar.angle, mortar.recoilAngle ?? 0, 10, dt);
      }
      if (cannon) {
        cannon.offsetX = staggerBack + lean * 20 + (cannon.recoilX ?? 0);
        cannon.offsetY = follow * 0.6 + (cannon.recoilY ?? 0);
        cannon.angle = damp(cannon.angle, cannon.recoilAngle ?? 0, 10, dt);
      }
      if (drill && !drill.destroyed) {
        const spin = boss.currentAttack === 'DRILL_LUNGE' ? 32 : 14 * speedMult;
        drill.offsetY = Math.sin(t * spin) * 2.1;
        if (boss.aiState !== 'ATTACK' && boss.aiState !== 'TELEGRAPH') {
          drill.offsetX = damp(drill.offsetX, staggerBack + lean * 20 + (drill.recoilX ?? 0), 10, dt);
        }
      }
      break;
    }

    case 4: {
      // L4 ICE BEAR COLOSSUS — true grounded walking legs, breathing chest, player-tracking roaring head, tilting missile pod!
      const airborne = boss.y < boss.baseY - 4;
      const walking = !airborne && (boss.aiState === 'REPOSITION' || Math.abs(boss.vx) > 5);
      const legB = findPart(boss, 'legBack');
      const legF = findPart(boss, 'legFront');
      const torso = findPart(boss, 'torso');
      const head = findPart(boss, 'head');
      const fArm = findPart(boss, 'freezeArm');
      const iArm = findPart(boss, 'fistArm');
      const pod = findPart(boss, 'shoulderPod');
      const core = findPart(boss, 'vaultCore');

      const stepFreq = 7.6 * speedMult;
      const prevStep = boss.stepPhase ?? 0;
      const nextStep = prevStep + dt * (walking ? stepFreq : 0);
      boss.stepPhase = nextStep;

      const strideBob = walking ? -Math.abs(Math.sin(nextStep)) * 5.2 : airborne ? -2 : breathe;
      const hipTilt = walking ? Math.sin(nextStep) * 0.045 : Math.sin(t * 2.4) * 0.015;
      const torsoShiftX = staggerBack + lean * 26;

      if (torso) {
        torso.offsetX = damp(torso.offsetX, torsoShiftX, 12, dt);
        if (boss.aiState !== 'TELEGRAPH' || boss.currentAttack !== 'FROST_JUMP_SLAM') {
          torso.offsetY = damp(torso.offsetY, strideBob, 14, dt);
          torso.scaleY = damp(torso.scaleY, airborne ? 1.05 : breathScaleY, 10, dt);
          torso.scaleX = damp(torso.scaleX, airborne ? 0.96 : breathScaleX, 10, dt);
        }
        torso.angle = damp(torso.angle, hipTilt + lean * 0.5, 12, dt);
      }
      if (core) {
        core.offsetX = torsoShiftX;
        core.offsetY = torso ? torso.offsetY : strideBob;
      }
      if (pod && !(boss.aiState === 'TELEGRAPH' && boss.currentAttack === 'CURVED_ICE_MISSILES')) {
        pod.offsetX = torsoShiftX + (pod.recoilX ?? 0);
        pod.offsetY = damp(pod.offsetY, strideBob * 0.9 + follow * 0.3 + (pod.recoilY ?? 0), 12, dt);
        pod.angle = damp(pod.angle, (pod.recoilAngle ?? 0) + Math.sin(t * 2.5) * 0.03 + lean * 0.3, 12, dt);
      }

      if (head) {
        const dy = ctx.playerY - (boss.y + 42);
        const dx = Math.max(40, Math.abs(ctx.playerX - (boss.x + 72)));
        const idleLook = Math.sin(t * 1.45) * 0.06;
        const trackPitch = Math.max(-0.26, Math.min(0.24, Math.atan2(dy, dx) * 0.55 + idleLook));
        const roaring =
          boss.aiState === 'TELEGRAPH' ||
          boss.aiState === 'PHASE_TRANSITION' ||
          (boss.aiState === 'ATTACK' &&
            (boss.currentAttack === 'ICE_BREATH_VOLLEY' ||
              boss.currentAttack === 'FREEZE_RAY' ||
              boss.currentAttack === 'FROST_JUMP_SLAM'));
        const headVibe = roaring ? Math.sin(t * 42) * (boss.aiState === 'PHASE_TRANSITION' ? 2.2 : 1.1) : 0;
        head.offsetX = torsoShiftX + headVibe;
        head.offsetY = strideBob * 0.85 + follow * 0.45 + (roaring ? Math.cos(t * 38) * 1.2 : 0);
        head.angle = damp(head.angle, trackPitch + (roaring ? -0.14 : 0) + lean * 0.35, 10, dt);
        if (roaring) {
          head.rect = BOSS_PART_RECTS.L4.headRoar;
        } else if (boss.damagedBodyActive) {
          head.rect = BOSS_PART_RECTS.L4.headCracked;
        } else {
          head.rect = BOSS_PART_RECTS.L4.headIdle;
        }
      }

      if (legB && legF) {
        if (airborne) {
          legB.angle = damp(legB.angle, -0.32, 12, dt);
          legF.angle = damp(legF.angle, 0.28, 12, dt);
          legB.offsetY = damp(legB.offsetY, -4, 12, dt);
          legF.offsetY = damp(legF.offsetY, -6, 12, dt);
          legB.offsetX = damp(legB.offsetX, 0, 12, dt);
          legF.offsetX = damp(legF.offsetX, 0, 12, dt);
        } else if (walking) {
          const liftB = smoothFootLift(nextStep);
          const liftF = smoothFootLift(nextStep + Math.PI);
          legB.angle = Math.sin(nextStep - 0.35) * 0.36;
          legF.angle = -Math.sin(nextStep - 0.35) * 0.36;
          legB.offsetY = -liftB * 7.5;
          legF.offsetY = -liftF * 7.5;
          legB.offsetX = Math.cos(nextStep) * 4.5;
          legF.offsetX = -Math.cos(nextStep) * 4.5;
          if (Math.floor(prevStep / Math.PI) !== Math.floor(nextStep / Math.PI)) {
            const frontStep = Math.floor(nextStep / Math.PI) % 2 === 0;
            ctx.triggerShake(3.4);
            ctx.playSfx('LAND');
            ctx.spawnStepPuff(boss.x + (frontStep ? 104 : 66), GROUND_Y - 2, true);
          }
        } else {
          legB.angle = damp(legB.angle, 0, 11, dt);
          legF.angle = damp(legF.angle, 0, 11, dt);
          legB.offsetY = damp(legB.offsetY, 0, 11, dt);
          legF.offsetY = damp(legF.offsetY, 0, 11, dt);
          legB.offsetX = damp(legB.offsetX, 0, 11, dt);
          legF.offsetX = damp(legF.offsetX, 0, 11, dt);
        }
      }

      // Lock both arms strictly to the torso's live shoulder sockets EVERY frame (bob, step bounce, lean, crouch, jump)!
      const tOffX = torso ? torso.offsetX : torsoShiftX;
      const tOffY = torso ? torso.offsetY : strideBob;
      const tAng = torso ? torso.angle : 0;
      const tSX = torso ? torso.scaleX : 1;
      const tSY = torso ? torso.scaleY : 1;
      const tAnchorX = torso ? torso.anchorX : 88;
      const tAnchorY = torso ? torso.anchorY : 78;
      const cosT = Math.cos(tAng);
      const sinT = Math.sin(tAng);

      const lockArmToShoulder = (arm: BossPart) => {
        const dx0 = arm.anchorX - tAnchorX;
        const dy0 = arm.anchorY - tAnchorY;
        const sx = dx0 * tSX;
        const sy = dy0 * tSY;
        const rx = sx * cosT - sy * sinT;
        const ry = sx * sinT + sy * cosT;
        arm.offsetX = tOffX + (rx - dx0);
        arm.offsetY = tOffY + (ry - dy0);
      };

      const isFreezeBusy =
        (boss.aiState === 'TELEGRAPH' || boss.aiState === 'ATTACK') && boss.currentAttack === 'FREEZE_RAY';
      const isFistBusy =
        (boss.aiState === 'TELEGRAPH' || boss.aiState === 'ATTACK') && boss.currentAttack === 'ICE_FIST_SPIKES';
      const MAX_ARM_RAD = 0.61; // 35 degrees max shoulder rotation

      if (fArm) {
        lockArmToShoulder(fArm);
        if (!isFreezeBusy) {
          // Subtle ~3 deg opposite idle/walk swing timed with walk steps, smoothly eased back
          const swing = walking ? Math.sin(nextStep) * 0.075 : Math.sin(t * 2.1) * 0.052;
          const targetAng = Math.max(-MAX_ARM_RAD, Math.min(MAX_ARM_RAD, tAng + swing + (fArm.recoilAngle ?? 0)));
          fArm.angle = damp(fArm.angle, targetAng, 10, dt);
        }
      }
      if (iArm) {
        lockArmToShoulder(iArm);
        if (!isFistBusy) {
          const swing = walking ? -Math.sin(nextStep) * 0.075 : -Math.sin(t * 2.1) * 0.052;
          const targetAng = Math.max(-MAX_ARM_RAD, Math.min(MAX_ARM_RAD, tAng + swing + (iArm.recoilAngle ?? 0)));
          iArm.angle = damp(iArm.angle, targetAng, 10, dt);
        }
      }
      break;
    }

    case 5: {
      // L5 100X ZEPPELIN — breathing gasbag, wave drift, spinning propellers, follow-through gondola sway!
      const balloon = findPart(boss, 'balloon');
      const p1 = findPart(boss, 'prop1');
      const p2 = findPart(boss, 'prop2');
      const gondola = findPart(boss, 'gondola');
      const gat = findPart(boss, 'frontGatling');
      const tur = findPart(boss, 'turret');
      const frameIdx = Math.floor(t * boss.propSpeed) % 3;
      if (balloon) {
        balloon.scaleY = breathScaleY;
        balloon.scaleX = breathScaleX;
        balloon.offsetX = staggerBack * 0.7;
      }
      if (p1) p1.rect = BOSS_PART_RECTS.L5.propFrames[frameIdx];
      if (p2) p2.rect = BOSS_PART_RECTS.L5.propFrames[(frameIdx + 1) % 3];
      if (gondola) {
        gondola.offsetX = staggerBack * 0.6;
        gondola.offsetY = follow * 0.7;
      }
      if (gat) {
        gat.offsetX = staggerBack * 0.6 + (gat.recoilX ?? 0);
        gat.offsetY = follow * 0.7 + (gat.recoilY ?? 0);
        gat.angle = gat.recoilAngle ?? 0;
      }
      if (tur) {
        tur.offsetX = staggerBack * 0.6 + (tur.recoilX ?? 0);
        tur.offsetY = follow * 0.7 + (tur.recoilY ?? 0);
      }
      const targetTilt = (boss.damagedBodyActive ? -0.09 + Math.sin(t * 3.2) * 0.04 : Math.sin(t * 1.8) * 0.03) + lean * 0.45;
      boss.tiltAngle = damp(boss.tiltAngle, targetTilt, 8, dt);
      if (boss.aiState !== 'ATTACK') {
        boss.propSpeed = (boss.rageMode ? 24 : 12) * speedMult;
        const targetY = (boss.damagedBodyActive ? 54 : 26) + Math.sin(t * 1.9 * speedMult) * 20;
        boss.y = damp(boss.y, targetY, 3.2, dt);
      }
      break;
    }

    case 6: {
      // L6 THE RUG LORD — heavy tread rumble, breathing core chassis, tracking/roaring head, tilting missile pod, lever-pulling pilot!
      const moving = Math.abs(boss.vx) > 5 || boss.aiState === 'REPOSITION';
      const head = findPart(boss, 'head');
      const body = findPart(boss, 'body');
      const treads = findPart(boss, 'treads');
      const pilot = findPart(boss, 'pilot');
      const drill = findPart(boss, 'drillArm');
      const gat = findPart(boss, 'gatlingArm');
      const pod = findPart(boss, 'missilePod');

      const prevStep = boss.stepPhase ?? 0;
      const nextStep = prevStep + dt * (moving ? 9.8 * speedMult : 0);
      boss.stepPhase = nextStep;
      if (moving && Math.floor(prevStep / Math.PI) !== Math.floor(nextStep / Math.PI)) {
        ctx.triggerShake(1.8);
        ctx.spawnStepPuff(boss.x + 148, GROUND_Y - 2, false);
      }

      const rumble = moving ? Math.sin(t * 18) * 1.6 : breathe;
      const torsoShiftX = staggerBack + lean * 24;
      if (body) {
        body.offsetX = damp(body.offsetX, torsoShiftX, 12, dt);
        body.offsetY = rumble;
        body.angle = damp(body.angle, lean * 0.42, 12, dt);
        body.scaleY = breathScaleY;
        body.scaleX = breathScaleX;
      }
      if (treads) treads.offsetY = moving ? -Math.abs(Math.sin(t * 22)) * 1.4 : 0;
      if (pod && !(boss.aiState === 'TELEGRAPH' && boss.currentAttack === 'MISSILE_HATCH')) {
        pod.offsetX = torsoShiftX + (pod.recoilX ?? 0);
        pod.offsetY = damp(pod.offsetY, follow * 0.7 + (pod.recoilY ?? 0), 12, dt);
        pod.angle = damp(pod.angle, (pod.recoilAngle ?? 0) + lean * 0.3, 12, dt);
      }
      if (head) {
        const dy = ctx.playerY - (boss.y + 52);
        const dx = Math.max(45, Math.abs(ctx.playerX - (boss.x + 84)));
        const idleLook = Math.sin(t * 1.5) * 0.06;
        const trackPitch = Math.max(-0.22, Math.min(0.2, Math.atan2(dy, dx) * 0.45 + idleLook));
        const roaring = boss.aiState === 'PHASE_TRANSITION' || boss.currentAttack === 'RUG_PULL';
        head.offsetX = torsoShiftX + (roaring ? Math.sin(t * 42) * 2.2 : 0);
        head.offsetY = follow + (roaring ? Math.cos(t * 36) * 1.5 : 0);
        head.angle = damp(head.angle, trackPitch + Math.sin(t * 2.2) * 0.04 + (roaring ? -0.14 : 0) + lean * 0.35, 10, dt);
      }
      if (pilot) {
        pilot.offsetY = follow;
        if (boss.aiState === 'TELEGRAPH') {
          pilot.rect = BOSS_PART_RECTS.L6.pilotLevers;
          pilot.offsetX = torsoShiftX + Math.sin(t * 32) * 2.5;
        } else if (boss.aiState === 'PHASE_TRANSITION' || boss.aiState === 'RECOVERY') {
          pilot.rect = BOSS_PART_RECTS.L6.pilotLaugh;
          pilot.offsetX = torsoShiftX;
        } else {
          pilot.rect = BOSS_PART_RECTS.L6.pilotLevers;
          pilot.offsetX = torsoShiftX;
        }
      }
      if (drill && !drill.destroyed && boss.drillStuckTimer <= 0 && boss.aiState !== 'ATTACK' && boss.aiState !== 'TELEGRAPH') {
        drill.offsetX = damp(drill.offsetX, torsoShiftX + (drill.recoilX ?? 0), 10, dt);
        drill.offsetY = damp(drill.offsetY, follow + (drill.recoilY ?? 0), 10, dt);
        drill.angle = damp(drill.angle, Math.sin(t * 3) * 0.09 + lean * 0.35 + (drill.recoilAngle ?? 0), 10, dt);
      }
      if (gat && !gat.destroyed && boss.aiState !== 'ATTACK' && boss.aiState !== 'TELEGRAPH') {
        gat.offsetX = damp(gat.offsetX, torsoShiftX + (gat.recoilX ?? 0), 10, dt);
        gat.offsetY = damp(gat.offsetY, follow + (gat.recoilY ?? 0), 10, dt);
        gat.angle = damp(gat.angle, Math.cos(t * 2.8) * 0.09 + lean * 0.35 + (gat.recoilAngle ?? 0), 10, dt);
      }
      break;
    }
  }
}

function getAvailableAttacks(boss: BigBossEntity): Array<{ id: string; weight: number }> {
  const alive = (partId: string) => {
    const p = findPart(boss, partId);
    return p ? !p.destroyed : true;
  };
  const pool: Array<{ id: string; weight: number }> = [];

  switch (boss.levelId) {
    case 1:
      if (alive('buzzsawClaw')) pool.push({ id: 'BUZZSAW_SWEEP', weight: 3 });
      if (alive('flameClaw')) pool.push({ id: 'FLAME_ARC', weight: 3 });
      if (alive('twinCannon')) pool.push({ id: 'GUNNER_CANNON', weight: 2.5 });
      pool.push({ id: 'EYE_SHOTS', weight: 2.5 });
      if (boss.phase >= 2) pool.push({ id: 'CRAB_JUMP_SLAM', weight: 3.5 });
      break;

    case 2:
      pool.push({ id: 'JAW_TORPEDO', weight: 3 });
      pool.push({ id: 'TAIL_SLAP', weight: 2.5 });
      if (alive('deckCannon')) pool.push({ id: 'CAPTAIN_VOLLEY', weight: 3 });
      if (alive('harpoonPod')) pool.push({ id: 'HARPOON_WALL', weight: 2.8 });
      if (boss.phase >= 2) pool.push({ id: 'SUBMERGE_BREACH', weight: 3.5 });
      if (boss.phase >= 3) pool.push({ id: 'SCREEN_LEAP', weight: 3.2 });
      break;

    case 3:
      if (alive('drill')) pool.push({ id: 'DRILL_LUNGE', weight: 3 });
      if (alive('roofMortar')) pool.push({ id: 'WALKING_MORTARS', weight: 3 });
      pool.push({ id: 'FIRE_RAIN_GAPS', weight: 2.8 });
      pool.push({ id: 'WINDOW_BEARS', weight: 2.2 });
      if (boss.phase >= 2) pool.push({ id: 'FULL_RAIL_CHARGE', weight: 3.5 });
      break;

    case 4:
      if (alive('freezeArm')) pool.push({ id: 'FREEZE_RAY', weight: 3.5 });
      if (alive('fistArm')) pool.push({ id: 'ICE_FIST_SPIKES', weight: 3 });
      if (alive('shoulderPod')) pool.push({ id: 'CURVED_ICE_MISSILES', weight: 2.8 });
      pool.push({ id: 'ICE_BREATH_VOLLEY', weight: 2.0 });
      if (boss.phase >= 2) pool.push({ id: 'FROST_JUMP_SLAM', weight: 3.2 });
      break;

    case 5:
      if (alive('frontGatling')) pool.push({ id: 'GATLING_SWEEP', weight: 3 });
      pool.push({ id: 'CARPET_BOMB_GAP', weight: 3.2 });
      pool.push({ id: 'FIGHTER_SQUAD', weight: 2.6 });
      if (boss.phase >= 2) pool.push({ id: 'PROP_DASH', weight: 3.2 });
      break;

    case 6:
      if (alive('gatlingArm')) pool.push({ id: 'GATLING_LOW_HIGH', weight: 3 });
      if (alive('drillArm')) pool.push({ id: 'DRILL_GRAB', weight: 3.4 });
      if (alive('missilePod')) pool.push({ id: 'MISSILE_HATCH', weight: 3 });
      if (boss.phase >= 2) pool.push({ id: 'SMOKE_BLAST', weight: 2.2 });
      if (boss.phase >= 3) {
        pool.push({ id: 'CORE_LASER_SWEEP', weight: 3.8 });
        pool.push({ id: 'RUG_PULL', weight: 3.8 });
      }
      break;
  }

  if (pool.length === 0) {
    pool.push({ id: 'DESPERATE_BARRAGE', weight: 1 });
  }
  return pool;
}

function pickWeightedBossAttack(boss: BigBossEntity): string {
  const pool = getAvailableAttacks(boss);
  // Never pick same attack twice in a row (unless only 1 move remains)
  const filtered = pool.length > 1 ? pool.filter((a) => a.id !== boss.lastAttack) : pool;
  let total = 0;
  const weighted = filtered.map((a) => {
    // Boost weight slightly for attacks the player keeps dodging!
    const dodgeBonus = Math.min(2.0, (boss.dodgedCounts[a.id] ?? 0) * 0.35);
    const w = a.weight + dodgeBonus;
    total += w;
    return { id: a.id, w };
  });
  let r = Math.random() * total;
  for (const item of weighted) {
    r -= item.w;
    if (r <= 0) return item.id;
  }
  return weighted[0].id;
}

function flashPart(boss: BigBossEntity, partId: string, dur: number): void {
  const p = findPart(boss, partId);
  if (p) p.telegraphFlash = dur;
}

function startAttackTelegraph(boss: BigBossEntity, atk: string, dur: number, ctx: BossUpdateContext): void {
  ctx.playSfx('TELEGRAPH_BEEP');
  const { cameraX, playerX, playerY } = ctx;

  switch (atk) {
    case 'BUZZSAW_SWEEP':
      flashPart(boss, 'buzzsawClaw', dur);
      break;
    case 'FLAME_ARC':
      flashPart(boss, 'flameClaw', dur);
      break;
    case 'EYE_SHOTS':
      flashPart(boss, 'eyes', dur);
      ctx.spawnTelegraph({ kind: 'AIM_LINE', x: boss.x + 56, y: boss.y + 42, x2: playerX, y2: playerY, life: dur, maxLife: dur });
      break;
    case 'GUNNER_CANNON':
      flashPart(boss, 'twinCannon', dur);
      flashPart(boss, 'gunner', dur);
      break;
    case 'CRAB_JUMP_SLAM':
      boss.jumpStartX = boss.x;
      boss.jumpTargetX = Math.max(cameraX + 40, Math.min(cameraX + INTERNAL_WIDTH - boss.w - 16, playerX - boss.w * 0.4));
      boss.jumpProgress = 0;
      ctx.spawnTelegraph({ kind: 'GROUND_CIRCLE', x: boss.jumpTargetX + boss.w * 0.5, y: GROUND_Y - 4, radius: 52, life: dur + 0.65, maxLife: dur + 0.65 });
      break;

    case 'JAW_TORPEDO':
      flashPart(boss, 'jaw', dur);
      ctx.spawnTelegraph({ kind: 'AIM_LINE', x: boss.x + 20, y: boss.y + 78, x2: cameraX, y2: boss.y + 78, life: dur, maxLife: dur });
      break;
    case 'TAIL_SLAP':
      flashPart(boss, 'tail', dur);
      break;
    case 'CAPTAIN_VOLLEY':
      flashPart(boss, 'captain', dur);
      flashPart(boss, 'deckCannon', dur);
      ctx.spawnTelegraph({ kind: 'GROUND_CIRCLE', x: playerX, y: GROUND_Y - 4, radius: 38, life: dur + 0.3, maxLife: dur + 0.3 });
      break;
    case 'HARPOON_WALL':
      flashPart(boss, 'harpoonPod', dur);
      ctx.spawnTelegraph({ kind: 'AIM_LINE', x: boss.x + 80, y: boss.y + 74, x2: cameraX + 12, y2: GROUND_Y - 68, life: dur, maxLife: dur });
      break;
    case 'SUBMERGE_BREACH':
      boss.submerged = true;
      boss.submergeX = Math.max(cameraX + 70, Math.min(cameraX + INTERNAL_WIDTH - 90, playerX));
      ctx.playSfx('SPLASH');
      spawnDualSplash(boss.x + boss.w * 0.5, GROUND_Y, ctx);
      break;
    case 'SCREEN_LEAP':
      boss.jumpStartX = boss.x;
      boss.jumpTargetX = boss.x > cameraX + INTERNAL_WIDTH * 0.45 ? cameraX + 24 : cameraX + INTERNAL_WIDTH - boss.w - 20;
      boss.jumpProgress = 0;
      ctx.spawnTelegraph({ kind: 'GROUND_CIRCLE', x: boss.jumpTargetX + boss.w * 0.5, y: GROUND_Y - 4, radius: 58, life: dur + 0.85, maxLife: dur + 0.85 });
      break;

    case 'FULL_RAIL_CHARGE':
      ctx.playSfx('TRAIN_HORN');
      flashPart(boss, 'drill', dur);
      ctx.spawnTelegraph({ kind: 'AIM_LINE', x: boss.x, y: GROUND_Y - 38, x2: cameraX, y2: GROUND_Y - 38, life: dur, maxLife: dur });
      break;
    case 'DRILL_LUNGE':
      flashPart(boss, 'drill', dur);
      break;
    case 'WALKING_MORTARS':
      flashPart(boss, 'roofMortar', dur);
      for (let i = 0; i < 3; i++) {
        ctx.spawnTelegraph({ kind: 'GROUND_CIRCLE', x: Math.max(cameraX + 40, playerX - 60 + i * 65), y: GROUND_Y - 4, radius: 22, life: dur + 0.55, maxLife: dur + 0.55 });
      }
      break;
    case 'FIRE_RAIN_GAPS':
      flashPart(boss, 'smokestack', dur);
      break;
    case 'WINDOW_BEARS':
      flashPart(boss, 'windowBear', dur);
      break;

    case 'FREEZE_RAY': {
      flashPart(boss, 'freezeArm', dur);
      const nozzle = getL4FreezeNozzleWorld(boss);
      ctx.spawnTelegraph({ kind: 'AIM_LINE', x: nozzle.x, y: nozzle.y, x2: cameraX, y2: GROUND_Y - 18, life: dur, maxLife: dur });
      break;
    }
    case 'ICE_FIST_SPIKES':
      flashPart(boss, 'fistArm', dur);
      break;
    case 'CURVED_ICE_MISSILES':
      flashPart(boss, 'shoulderPod', dur);
      break;
    case 'ICE_BREATH_VOLLEY':
      flashPart(boss, 'head', dur);
      ctx.spawnTelegraph({ kind: 'AIM_LINE', x: boss.x + 48, y: boss.y + 44, x2: playerX, y2: playerY, life: dur, maxLife: dur });
      break;
    case 'FROST_JUMP_SLAM':
      boss.jumpStartX = boss.x;
      boss.jumpTargetX = Math.max(cameraX + 60, Math.min(cameraX + INTERNAL_WIDTH - boss.w - 18, playerX - boss.w * 0.4));
      boss.jumpProgress = 0;
      boss.jumpLanded = false;
      ctx.spawnTelegraph({ kind: 'GROUND_CIRCLE', x: boss.jumpTargetX + boss.w * 0.5, y: GROUND_Y - 4, radius: 52, life: dur + 0.6, maxLife: dur + 0.6 });
      break;

    case 'CARPET_BOMB_GAP': {
      const bay = findPart(boss, 'bombBay');
      if (bay) {
        bay.rect = BOSS_PART_RECTS.L5.bombBayOpen;
        bay.telegraphFlash = dur;
      }
      break;
    }
    case 'GATLING_SWEEP':
      flashPart(boss, 'frontGatling', dur);
      ctx.spawnTelegraph({ kind: 'AIM_LINE', x: boss.x + 10, y: boss.y + 78, x2: cameraX, y2: GROUND_Y - 22, life: dur, maxLife: dur });
      break;
    case 'PROP_DASH':
      boss.propSpeed = 34; // Propellers visibly speed up!
      flashPart(boss, 'prop1', dur);
      flashPart(boss, 'prop2', dur);
      break;
    case 'FIGHTER_SQUAD':
      flashPart(boss, 'turret', dur);
      break;

    case 'GATLING_LOW_HIGH':
      flashPart(boss, 'gatlingArm', dur);
      flashPart(boss, 'pilot', dur);
      break;
    case 'DRILL_GRAB':
      flashPart(boss, 'drillArm', dur);
      flashPart(boss, 'pilot', dur);
      ctx.spawnTelegraph({ kind: 'AIM_LINE', x: boss.x + 20, y: GROUND_Y - 28, x2: Math.max(cameraX + 30, playerX), y2: GROUND_Y - 28, life: dur, maxLife: dur });
      break;
    case 'MISSILE_HATCH':
      flashPart(boss, 'missilePod', dur);
      break;
    case 'SMOKE_BLAST':
      flashPart(boss, 'smokestack', dur);
      break;
    case 'CORE_LASER_SWEEP':
      flashPart(boss, 'body', dur);
      ctx.spawnTelegraph({ kind: 'AIM_LINE', x: boss.x + 92, y: boss.y + 132, x2: cameraX, y2: GROUND_Y - 14, life: dur, maxLife: dur });
      break;
    case 'RUG_PULL':
      flashPart(boss, 'pilot', dur);
      ctx.addPopup('RUG PULL INCOMING! RUN!', '#FF87A6', 240, 74);
      break;
  }
}

function updateAttackTelegraph(boss: BigBossEntity, ctx: BossUpdateContext): void {
  const { dt, cameraX, playerX } = ctx;
  const wp = easeOutCubic(1 - boss.stateTimer / Math.max(0.1, boss.telegraphDuration ?? 0.75));
  boss.targetBodyLean = 0.095 * wp;

  // Smooth eased wind-up poses + missile/mortar pod upward tilts during telegraph across all 6 bosses!
  if (boss.currentAttack === 'BUZZSAW_SWEEP') {
    const c = findPart(boss, 'buzzsawClaw');
    if (c) {
      c.angle = damp(c.angle, -0.58 * wp, 14, dt);
      c.offsetX = damp(c.offsetX, 12 * wp, 14, dt);
    }
  } else if (boss.currentAttack === 'FLAME_ARC') {
    const f = findPart(boss, 'flameClaw');
    if (f) {
      f.angle = damp(f.angle, -0.4 * wp, 14, dt);
      f.offsetX = damp(f.offsetX, 10 * wp, 14, dt);
    }
  } else if (boss.currentAttack === 'JAW_TORPEDO') {
    const j = findPart(boss, 'jaw');
    if (j) {
      j.angle = damp(j.angle, 0.52 * wp, 12, dt);
      j.coreOpen = true;
    }
  } else if (boss.currentAttack === 'TAIL_SLAP') {
    const tail = findPart(boss, 'tail');
    if (tail) tail.angle = damp(tail.angle, -0.58 * wp, 12, dt);
  } else if (boss.currentAttack === 'HARPOON_WALL') {
    const pod = findPart(boss, 'harpoonPod');
    if (pod) pod.angle = damp(pod.angle, -0.28 * wp, 14, dt);
  } else if (boss.currentAttack === 'SUBMERGE_BREACH' && boss.submerged) {
    boss.submergeX = damp(boss.submergeX, playerX, 4.2, dt);
    boss.submergeX = Math.max(cameraX + 64, Math.min(cameraX + INTERNAL_WIDTH - 80, boss.submergeX));
    if (Math.random() < 0.5) ctx.spawnBubble(boss.submergeX + (Math.random() - 0.5) * 34, GROUND_Y - 2);
  } else if (boss.currentAttack === 'DRILL_LUNGE') {
    const d = findPart(boss, 'drill');
    if (d) d.offsetX = damp(d.offsetX, 18 * wp, 14, dt);
  } else if (boss.currentAttack === 'WALKING_MORTARS') {
    const m = findPart(boss, 'roofMortar');
    if (m) m.angle = damp(m.angle, -0.36 * wp, 14, dt);
  } else if (boss.currentAttack === 'DRILL_GRAB') {
    const d = findPart(boss, 'drillArm');
    if (d) {
      d.offsetX = damp(d.offsetX, 30 * wp, 14, dt);
      d.angle = damp(d.angle, -0.38 * wp, 14, dt);
    }
  } else if (boss.currentAttack === 'GATLING_LOW_HIGH') {
    const g = findPart(boss, 'gatlingArm');
    if (g) {
      g.angle = damp(g.angle, -0.32 * wp, 14, dt);
      g.offsetX = damp(g.offsetX, 12 * wp, 14, dt);
    }
  } else if (boss.currentAttack === 'MISSILE_HATCH') {
    const pod = findPart(boss, 'missilePod');
    if (pod) {
      pod.angle = damp(pod.angle, -0.38 * wp, 14, dt);
      pod.offsetY = damp(pod.offsetY, -5 * wp, 14, dt);
    }
  } else if (boss.currentAttack === 'ICE_FIST_SPIKES') {
    // Rotate purely from right shoulder joint (back/up wind-up, max 35 deg = 0.61 rad)
    const f = findPart(boss, 'fistArm');
    if (f) {
      f.angle = damp(f.angle, -0.56 * wp, 14, dt);
    }
  } else if (boss.currentAttack === 'FREEZE_RAY') {
    // Rotate purely from left shoulder joint (slight lift wind-up before aiming down at Deek, max 35 deg)
    const fa = findPart(boss, 'freezeArm');
    if (fa) {
      fa.angle = damp(fa.angle, 0.32 * wp, 14, dt);
    }
  } else if (boss.currentAttack === 'CURVED_ICE_MISSILES') {
    const pod = findPart(boss, 'shoulderPod');
    if (pod) {
      pod.angle = damp(pod.angle, -0.38 * wp, 14, dt);
      pod.offsetY = damp(pod.offsetY, -5 * wp, 14, dt);
    }
  } else if (boss.currentAttack === 'FROST_JUMP_SLAM' || boss.currentAttack === 'CRAB_JUMP_SLAM') {
    // Deep crouch compression & squash right before launching into the jump!
    const torso = findPart(boss, boss.levelId === 4 ? 'torso' : 'body');
    if (torso) {
      torso.offsetY = damp(torso.offsetY, 10 * wp, 14, dt);
      torso.scaleY = damp(torso.scaleY, 1 - 0.08 * wp, 14, dt);
      torso.scaleX = damp(torso.scaleX, 1 + 0.07 * wp, 14, dt);
    }
  }
}

function startBossAttack(boss: BigBossEntity, atk: string, ctx: BossUpdateContext): number {
  const spd = ctx.diff.bulletSpeedMult;
  const { cameraX, playerX, playerY } = ctx;
  // Lean forward into strikes, slams, and heavy barrages!
  boss.targetBodyLean = -0.11;

  switch (atk) {
    case 'BUZZSAW_SWEEP': {
      ctx.playSfx('EXPLOSION');
      ctx.spawnProjectile({
        fromPlayer: false, kind: 'WAVE', x: boss.x + 12, y: GROUND_Y - 18,
        vx: -195 * spd, vy: 0, w: 26, h: 16, damage: 1, life: 3, color: '#D0FA49',
      });
      ctx.spawnProjectile({
        fromPlayer: false, kind: 'WAVE', x: boss.x + 56, y: GROUND_Y - 46,
        vx: -175 * spd, vy: 0, w: 26, h: 14, damage: 1, life: 3, color: '#FF9500',
      });
      const c = findPart(boss, 'buzzsawClaw');
      if (c) { c.angle = 0.42; c.offsetX = -14; c.recoilX = -10; c.recoilAngle = 0.25; }
      return 0.55;
    }

    case 'FLAME_ARC': {
      ctx.playSfx('FLAME');
      const fl = findPart(boss, 'flameClaw');
      if (fl) { fl.angle = 0.28; fl.offsetX = -10; fl.recoilX = 9; fl.recoilAngle = -0.18; }
      for (let i = 0; i < 6; i++) {
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'FIRE_RAIN', x: boss.x + 14, y: GROUND_Y - 24,
          vx: (-115 - i * 32) * spd, vy: -30 - (i % 2) * 14, w: 15, h: 13, damage: 1, life: 1.5, color: '#FF9500',
        });
      }
      return 0.55;
    }

    case 'EYE_SHOTS': {
      ctx.playSfx('LASER');
      const sx = boss.x + 56;
      const sy = boss.y + 42;
      const ang = Math.atan2(playerY - sy, playerX - sx);
      for (let i = -1; i <= 1; i++) {
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'ENEMY_BULLET', x: sx, y: sy,
          vx: Math.cos(ang + i * 0.12) * 195 * spd, vy: Math.sin(ang + i * 0.12) * 195 * spd,
          w: 7, h: 7, damage: 1, life: 3, color: '#EF4444',
        });
      }
      return 0.45;
    }

    case 'GUNNER_CANNON': {
      ctx.playSfx('HMG');
      const tc = findPart(boss, 'twinCannon');
      if (tc) { tc.recoilX = 11; tc.recoilAngle = 0.14; }
      for (let i = 0; i < 2; i++) {
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'ENEMY_ROCKET', x: boss.x + 58, y: boss.y + 28 + i * 12,
          vx: -175 * spd, vy: 16 + i * 18, w: 14, h: 7, damage: 1, life: 3.5, shootable: true, hp: 1,
        });
      }
      if (boss.gunnerDuckTimer <= 0) {
        const ang = Math.atan2(playerY - (boss.y + 20), playerX - (boss.x + 112));
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'ENEMY_BULLET', x: boss.x + 112, y: boss.y + 20,
          vx: Math.cos(ang) * 190 * spd, vy: Math.sin(ang) * 190 * spd, w: 6, h: 6, damage: 1, life: 3, color: '#FF87A6',
        });
      }
      return 0.45;
    }

    case 'CRAB_JUMP_SLAM':
    case 'FROST_JUMP_SLAM':
      ctx.playSfx('JUMP');
      boss.jumpProgress = 0;
      boss.jumpLanded = false;
      ctx.spawnStepPuff(boss.x + boss.w * 0.5, GROUND_Y - 2, boss.levelId === 4);
      return 0.72;

    case 'JAW_TORPEDO': {
      ctx.playSfx('ROCKET');
      const jaw = findPart(boss, 'jaw');
      if (jaw) jaw.recoilAngle = 0.2;
      ctx.spawnProjectile({
        fromPlayer: false, kind: 'TORPEDO', x: boss.x + 14, y: boss.y + 78,
        vx: -165 * spd, vy: 0, w: 24, h: 10, damage: 1, life: 3.5, shootable: true, hp: 2,
      });
      return 0.55;
    }

    case 'TAIL_SLAP': {
      ctx.playSfx('SPLASH');
      ctx.triggerShake(7);
      const tPart = findPart(boss, 'tail');
      if (tPart) tPart.angle = 0.65;
      spawnDualSplash(boss.x + boss.w - 18, GROUND_Y, ctx);
      ctx.spawnProjectile({
        fromPlayer: false, kind: 'WAVE', x: boss.x + boss.w - 32, y: GROUND_Y - 24,
        vx: -205 * spd, vy: 0, w: 28, h: 24, damage: 1, life: 3.5, color: '#18DAEB',
      });
      return 0.5;
    }

    case 'CAPTAIN_VOLLEY': {
      ctx.playSfx('TANK_CANNON');
      const dc = findPart(boss, 'deckCannon');
      if (dc) { dc.recoilX = 9; dc.recoilAngle = 0.22; }
      for (let i = 0; i < 3; i++) {
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'BOMB', x: boss.x + 135, y: boss.y + 34,
          vx: Math.max(-240, (playerX - (boss.x + 135)) * (0.75 + i * 0.16)),
          vy: -205 - i * 18, w: 10, h: 10, damage: 1, life: 3.5, gravity: 410, shootable: true, hp: 1,
        });
      }
      return 0.55;
    }

    case 'HARPOON_WALL': {
      ctx.playSfx('ROCKET');
      const hpPart = findPart(boss, 'harpoonPod');
      if (hpPart) hpPart.recoilX = 11;
      ctx.spawnProjectile({
        fromPlayer: false, kind: 'HARPOON', x: boss.x + 86, y: boss.y + 72,
        vx: -230 * spd, vy: -12, w: 24, h: 7, damage: 1, life: 3, color: '#FF9500', stickWallAsPlatform: true,
      });
      return 0.45;
    }

    case 'SUBMERGE_BREACH': {
      boss.submerged = false;
      boss.x = Math.max(cameraX + 18, Math.min(cameraX + INTERNAL_WIDTH - boss.w - 12, boss.submergeX - boss.w * 0.5));
      boss.y = GROUND_Y - boss.h - 54;
      ctx.playSfx('SPLASH');
      ctx.triggerShake(10);
      spawnDualSplash(boss.x + boss.w * 0.5, GROUND_Y, ctx);
      return 0.75;
    }

    case 'SCREEN_LEAP':
      ctx.playSfx('SPLASH');
      spawnDualSplash(boss.x + boss.w * 0.5, GROUND_Y, ctx);
      boss.jumpProgress = 0;
      boss.jumpLanded = false;
      return 0.9;

    case 'FULL_RAIL_CHARGE':
      ctx.playSfx('TRAIN_HORN');
      boss.chargeDir = -1;
      return 2.0;

    case 'DRILL_LUNGE': {
      ctx.playSfx('EXPLOSION');
      ctx.triggerShake(6);
      const d = findPart(boss, 'drill');
      if (d) { d.offsetX = -38; d.recoilX = -22; }
      ctx.spawnProjectile({
        fromPlayer: false, kind: 'WAVE', x: boss.x - 16, y: GROUND_Y - 26,
        vx: -225 * spd, vy: 0, w: 26, h: 24, damage: 1, life: 2.8, color: '#FF9500',
      });
      return 0.55;
    }

    case 'WALKING_MORTARS': {
      ctx.playSfx('ROCKET');
      const m = findPart(boss, 'roofMortar');
      if (m) { m.recoilY = 8; m.recoilAngle = 0.2; }
      for (let i = 0; i < 3; i++) {
        const tx = Math.max(cameraX + 40, playerX - 60 + i * 65);
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'BOMB', x: boss.x + 98, y: boss.y + 34,
          vx: (tx - (boss.x + 98)) * 0.95, vy: -220 - i * 16,
          w: 11, h: 11, damage: 1, life: 3.5, gravity: 420, shootable: true, hp: 1,
        });
      }
      return 0.55;
    }

    case 'FIRE_RAIN_GAPS': {
      ctx.playSfx('FLAME');
      const st = findPart(boss, 'smokestack');
      if (st) st.recoilY = 7;
      const safeSlot = Math.floor(Math.random() * 5);
      for (let i = 0; i < 5; i++) {
        if (i === safeSlot) continue;
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'FIRE_RAIN', x: cameraX + 36 + i * 64, y: 12,
          vx: 0, vy: (108 + (i % 2) * 16) * spd, w: 14, h: 16, damage: 1, life: 3, color: '#FF9500',
        });
      }
      return 0.55;
    }

    case 'WINDOW_BEARS': {
      const wb = findPart(boss, 'windowBear');
      if (wb) {
        wb.visible = true;
        wb.coreOpen = true;
        wb.rect = BOSS_PART_RECTS.L3.bearGrenade;
      }
      boss.windowBearActive = true;
      boss.windowBearHp = 3;
      ctx.playSfx('GRENADE_THROW');
      ctx.spawnGrenade({
        fromPlayer: false, x: boss.x + 144, y: boss.y + 54,
        vx: -165 * spd, vy: -180, bounces: 0, fuse: 1.7, rot: 0,
      });
      return 0.75;
    }

    case 'FREEZE_RAY': {
      ctx.playSfx('FREEZE');
      const fa = findPart(boss, 'freezeArm');
      if (fa) {
        // Rotate purely from left shoulder downward toward Deek with crisp upward recoil (within ±35 deg)
        fa.angle = -0.34;
        fa.recoilAngle = 0.16;
      }
      const nozzle = getL4FreezeNozzleWorld(boss);
      ctx.spawnLaser({
        x: nozzle.x, y: nozzle.y, targetX: cameraX, targetY: GROUND_Y - 18,
        width: 15, color: '#18DAEB', coreColor: '#FFFFFF', chargeTimer: 0.25, activeTimer: 0.85,
        isFreeze: true, sweepTargetYEnd: GROUND_Y - 78, sweepTotalTime: 0.85,
      });
      return 1.1;
    }

    case 'ICE_FIST_SPIKES': {
      ctx.playSfx('BIG_EXPLOSION');
      ctx.triggerShake(9);
      const fist = findPart(boss, 'fistArm');
      if (fist) {
        // Slam forward/down from right shoulder joint (within ±35 deg), then recoil & ease back
        fist.angle = 0.54;
        fist.recoilAngle = -0.22;
      }
      const impactX = getL4FistImpactX(boss);
      ctx.spawnStepPuff(impactX, GROUND_Y - 2, true);
      ctx.spawnVfx({ kind: 'GROUND_CRACK', x: impactX, y: GROUND_Y - 6, w: 72, h: 32, vx: 0, vy: 0, gravity: 0, age: 0, duration: 0.8 });
      const firstSpikeX = Math.min(impactX - 42, boss.x - 16);
      for (let i = 0; i < 4; i++) {
        ctx.spawnCandle({
          x: Math.max(cameraX + 26, firstSpikeX - i * 58),
          width: 22, height: 0, maxHeight: 82, warnTimer: 0.35 + i * 0.16, activeTimer: 0.55, kind: 'ICE_SPIKE',
        });
      }
      return 0.75;
    }

    case 'CURVED_ICE_MISSILES': {
      ctx.playSfx('ROCKET');
      const pod = findPart(boss, 'shoulderPod');
      if (pod) { pod.recoilX = 11; pod.recoilY = 5; pod.recoilAngle = 0.18; }
      for (let i = 0; i < 4; i++) {
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'ICE_SHARD', x: boss.x + 108, y: boss.y + 22,
          vx: (-135 - i * 24) * spd, vy: -85 - i * 16, w: 14, h: 8, damage: 1, life: 4,
          shootable: true, hp: 1, curveAccelY: 165, color: '#18DAEB',
        });
      }
      return 0.55;
    }

    case 'ICE_BREATH_VOLLEY': {
      ctx.playSfx('FREEZE');
      const sx = boss.x + 48;
      const sy = boss.y + 44;
      const ang = Math.atan2(playerY - sy, playerX - sx);
      for (let i = -1; i <= 1; i++) {
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'ICE_SHARD', x: sx, y: sy,
          vx: Math.cos(ang + i * 0.15) * 190 * spd, vy: Math.sin(ang + i * 0.15) * 190 * spd,
          w: 14, h: 8, damage: 1, life: 3.2, color: '#18DAEB',
        });
      }
      return 0.52;
    }

    case 'CARPET_BOMB_GAP': {
      ctx.playSfx('GRENADE_THROW');
      const safeGap = Math.floor(Math.random() * 5);
      for (let i = 0; i < 5; i++) {
        if (i === safeGap) continue;
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'BOMB', x: cameraX + 42 + i * 74, y: boss.y + boss.h - 14,
          vx: -14, vy: 55, w: 11, h: 15, damage: 1, life: 3, gravity: 250, shootable: true, hp: 1,
        });
      }
      return 0.65;
    }

    case 'GATLING_SWEEP': {
      ctx.playSfx('HMG');
      const g = findPart(boss, 'frontGatling');
      if (g) { g.recoilX = 12; g.recoilAngle = 0.12; }
      for (let i = 0; i < 6; i++) {
        const ang = Math.PI - 0.52 + i * 0.12;
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'ENEMY_BULLET', x: boss.x + 14, y: boss.y + 78,
          vx: Math.cos(ang) * 215 * spd, vy: Math.sin(ang) * 215 * spd,
          w: 7, h: 6, damage: 1, life: 3, color: '#FF9500',
        });
      }
      return 0.55;
    }

    case 'PROP_DASH': {
      ctx.playSfx('ROCKET');
      boss.vx = boss.x > cameraX + 180 ? -240 : 240;
      return 0.85;
    }

    case 'FIGHTER_SQUAD': {
      ctx.playSfx('ROCKET');
      const tur = findPart(boss, 'turret');
      if (tur) tur.recoilX = 8;
      for (let i = 0; i < 2; i++) {
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'FIGHTER_PLANE', x: boss.x + 28, y: boss.y + 62 + i * 32,
          vx: -155 * spd, vy: 28, w: 26, h: 14, damage: 1, life: 4, shootable: true, hp: 2, homing: true,
        });
      }
      return 0.55;
    }

    case 'GATLING_LOW_HIGH': {
      ctx.playSfx('HMG');
      const g = findPart(boss, 'gatlingArm');
      if (g) { g.recoilX = 13; g.recoilAngle = -0.14; }
      for (let i = 0; i < 4; i++) {
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'ENEMY_BULLET', x: boss.x + 42, y: GROUND_Y - 16,
          vx: (-195 - i * 18) * spd, vy: 0, w: 8, h: 6, damage: 1, life: 3, color: '#FF9500',
        });
      }
      for (let i = 0; i < 4; i++) {
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'ENEMY_BULLET', x: boss.x + 80, y: GROUND_Y - 48,
          vx: (-195 - i * 18) * spd, vy: 0, w: 8, h: 6, damage: 1, life: 3, color: '#FF87A6',
        });
      }
      return 0.55;
    }

    case 'DRILL_GRAB': {
      ctx.playSfx('BIG_EXPLOSION');
      ctx.triggerShake(8);
      const d = findPart(boss, 'drillArm');
      if (d) { d.offsetX = -56; d.offsetY = 38; d.angle = 0.25; d.recoilX = -18; }
      ctx.spawnStepPuff(boss.x - 10, GROUND_Y - 2, false);
      ctx.spawnVfx({ kind: 'GROUND_CRACK', x: boss.x - 10, y: GROUND_Y - 6, w: 74, h: 34, vx: 0, vy: 0, gravity: 0, age: 0, duration: 1.0 });
      return 0.6;
    }

    case 'MISSILE_HATCH': {
      ctx.playSfx('ROCKET');
      const pod = findPart(boss, 'missilePod');
      if (pod) { pod.recoilX = 9; pod.recoilY = 6; }
      for (let i = 0; i < 4; i++) {
        ctx.spawnProjectile({
          fromPlayer: false, kind: 'ENEMY_ROCKET', x: boss.x + 116 + i * 10, y: boss.y + 24,
          vx: (-115 - i * 24) * spd, vy: -95, w: 14, h: 8, damage: 1, life: 4.5, shootable: true, hp: 1, homing: true,
        });
      }
      return 0.6;
    }

    case 'SMOKE_BLAST': {
      ctx.playSfx('FLAME');
      boss.smokeCoverTimer = 2.6;
      ctx.addPopup('SMOKESTACK CLOUD!', '#A293FF', 240, 82);
      return 0.45;
    }

    case 'CORE_LASER_SWEEP': {
      ctx.playSfx('LASER');
      ctx.spawnLaser({
        x: boss.x + 92, y: boss.y + 132, targetX: cameraX, targetY: GROUND_Y - 12,
        width: 20, color: '#EF4444', coreColor: '#FFF7AE', chargeTimer: 0.2, activeTimer: 0.85,
        sweepTargetYEnd: GROUND_Y - 72, sweepTotalTime: 0.85,
      });
      return 1.1;
    }

    case 'RUG_PULL': {
      boss.rugPullActive = true;
      boss.rugPullTimer = 2.8;
      ctx.playSfx('BOSS_ROAR');
      ctx.triggerShake(10);
      for (let i = 0; i < 3; i++) {
        ctx.spawnCandle({
          x: cameraX + 76 + i * 74, width: 22, height: 0, maxHeight: 92, warnTimer: 0.85, activeTimer: 0.65, kind: 'CANDLE',
        });
      }
      return 2.6;
    }

    default: {
      ctx.playSfx('HMG');
      ctx.spawnProjectile({
        fromPlayer: false, kind: 'ENEMY_BULLET', x: boss.x + 20, y: boss.y + boss.h * 0.5,
        vx: -185 * spd, vy: 0, w: 8, h: 8, damage: 1, life: 3, color: '#FF9500',
      });
      return 0.45;
    }
  }
}

function updateBossAttack(boss: BigBossEntity, ctx: BossUpdateContext): void {
  const { dt, cameraX } = ctx;

  if (boss.currentAttack === 'CRAB_JUMP_SLAM' || boss.currentAttack === 'FROST_JUMP_SLAM') {
    boss.jumpProgress = Math.min(1, boss.jumpProgress + dt / 0.72);
    const easedX = easeInOutSine(boss.jumpProgress);
    boss.x = boss.jumpStartX + (boss.jumpTargetX - boss.jumpStartX) * easedX;
    boss.y = boss.baseY - Math.sin(boss.jumpProgress * Math.PI) * 98;
    if (boss.jumpProgress >= 1 && !boss.jumpLanded) {
      boss.jumpLanded = true;
      boss.y = boss.baseY;
      ctx.triggerShake(10);
      ctx.playSfx('BIG_EXPLOSION');
      ctx.spawnStepPuff(boss.x + boss.w * 0.35, GROUND_Y - 2, boss.levelId === 4);
      ctx.spawnStepPuff(boss.x + boss.w * 0.65, GROUND_Y - 2, boss.levelId === 4);
      ctx.spawnVfx({ kind: 'GROUND_CRACK', x: boss.x + boss.w * 0.5, y: GROUND_Y - 6, w: 86, h: 38, vx: 0, vy: 0, gravity: 0, age: 0, duration: 0.9 });
      if (boss.currentAttack === 'FROST_JUMP_SLAM') {
        boss.frozenFloorTimer = 4.2;
        ctx.addPopup('FLOOR FROZEN! SLIPPERY!', '#18DAEB', 240, 82);
      }
    }
  } else if (boss.currentAttack === 'SUBMERGE_BREACH') {
    boss.y = Math.min(boss.baseY, boss.y + dt * 95);
    if (boss.y >= boss.baseY - 2 && boss.stateTimer < 0.1) {
      spawnDualSplash(boss.x + boss.w * 0.5, GROUND_Y, ctx);
    }
  } else if (boss.currentAttack === 'SCREEN_LEAP') {
    boss.jumpProgress = Math.min(1, boss.jumpProgress + dt / 0.9);
    const easedX = easeInOutSine(boss.jumpProgress);
    boss.x = boss.jumpStartX + (boss.jumpTargetX - boss.jumpStartX) * easedX;
    boss.y = boss.baseY - Math.sin(boss.jumpProgress * Math.PI) * 124;
    if (boss.jumpProgress >= 1 && !boss.jumpLanded) {
      boss.jumpLanded = true;
      boss.y = boss.baseY;
      ctx.triggerShake(11);
      ctx.playSfx('SPLASH');
      spawnDualSplash(boss.x + boss.w * 0.5, GROUND_Y, ctx);
    }
  } else if (boss.currentAttack === 'FULL_RAIL_CHARGE') {
    boss.x -= 360 * dt;
    ctx.triggerShake(3);
    if (boss.x + boss.w < cameraX - 24) {
      boss.x = cameraX + INTERNAL_WIDTH + 24;
    }
    if (boss.stateTimer <= 0.08) {
      boss.x = boss.baseX;
    }
  } else if (boss.currentAttack === 'FREEZE_RAY' && boss.levelId === 4) {
    // Smooth shoulder sweep tracking the upward freeze ray beam + crisp recoil decay (clamped within ±35 deg)
    const fa = findPart(boss, 'freezeArm');
    if (fa && !fa.destroyed) {
      const progress = Math.max(0, Math.min(1, 1 - boss.stateTimer / 1.1));
      const targetAngle = -0.34 + progress * 0.4 + (fa.recoilAngle ?? 0);
      fa.angle = damp(fa.angle, Math.max(-0.61, Math.min(0.61, targetAngle)), 12, dt);
    }
  } else if (boss.currentAttack === 'ICE_FIST_SPIKES' && boss.levelId === 4) {
    // Hold forward slam briefly then smoothly ease back from shoulder joint
    const fist = findPart(boss, 'fistArm');
    if (fist && !fist.destroyed) {
      const progress = Math.max(0, Math.min(1, 1 - boss.stateTimer / 0.75));
      const targetAngle = (progress < 0.45 ? 0.52 : 0.52 * (1 - (progress - 0.45) / 0.55)) + (fist.recoilAngle ?? 0);
      fist.angle = damp(fist.angle, Math.max(-0.61, Math.min(0.61, targetAngle)), 12, dt);
    }
  } else if (boss.currentAttack === 'PROP_DASH') {
    boss.x += boss.vx * dt;
    boss.x = Math.max(cameraX + 18, Math.min(cameraX + INTERNAL_WIDTH - boss.w - 14, boss.x));
    boss.y = Math.min(92, boss.y + dt * 52);
  }
}

function getL4FreezeNozzleWorld(boss: BigBossEntity): { x: number; y: number } {
  const fa = findPart(boss, 'freezeArm');
  if (!fa) return { x: boss.x - 14, y: boss.y + 112 };
  // Nozzle tip in unflipped freezeArm local space (u = 0.94, v = 0.84)
  const lx = (-fa.pivotX + 0.94) * fa.drawW;
  const ly = (-fa.pivotY + 0.84) * fa.drawH;
  return bossPartLocalToWorld(boss, fa, lx, ly);
}

function getL4FistImpactX(boss: BigBossEntity): number {
  const fist = findPart(boss, 'fistArm');
  if (!fist) return boss.x + 130;
  // Spiked fist knuckles in unflipped fistArm local space (u = 0.65, v = 0.88)
  const lx = (-fist.pivotX + 0.65) * fist.drawW;
  const ly = (-fist.pivotY + 0.88) * fist.drawH;
  return bossPartLocalToWorld(boss, fist, lx, ly).x;
}

function onEnterRecovery(boss: BigBossEntity, ctx: BossUpdateContext): void {
  // L4 Ice Bear Colossus: Chest Vault Door opens ONLY after Freeze Ray (2x core damage!)
  if (boss.levelId === 4 && boss.currentAttack === 'FREEZE_RAY') {
    const core = findPart(boss, 'vaultCore');
    if (core) {
      core.visible = true;
      core.coreOpen = true;
      ctx.addPopup('VAULT OPEN! 2X CORE DMG!', '#18DAEB', 240, 82);
    }
    boss.stateTimer = 2.0;
  }

  // L6 Rug Lord: If drill-claw missed Deek, it gets STUCK in the floor for free damage!
  if (boss.levelId === 6 && boss.currentAttack === 'DRILL_GRAB' && !boss.attackHitPlayer) {
    boss.drillStuckTimer = 2.4;
    boss.stateTimer = 2.4;
    const core = findPart(boss, 'body');
    if (core) core.coreOpen = true;
    ctx.addPopup('DRILL STUCK! FREE HITS!', '#D0FA49', 240, 80);
  }

  // L5 Zeppelin: close bomb bay doors cleanly after carpet drop
  if (boss.levelId === 5) {
    const bay = findPart(boss, 'bombBay');
    if (bay) bay.rect = BOSS_PART_RECTS.L5.bombBayClosed;
    boss.vx = 0;
  }

  // L3 Window bear retreats if not knocked out
  if (boss.levelId === 3 && boss.windowBearActive) {
    const wb = findPart(boss, 'windowBear');
    if (wb) { wb.visible = false; wb.coreOpen = false; }
    boss.windowBearActive = false;
  }
}

function onExitRecovery(boss: BigBossEntity): void {
  if (boss.levelId === 2) {
    const jaw = findPart(boss, 'jaw');
    if (jaw) { jaw.coreOpen = false; jaw.angle = 0; }
  }
  if (boss.levelId === 4) {
    const core = findPart(boss, 'vaultCore');
    if (core) { core.visible = false; core.coreOpen = false; }
  }
  if (boss.levelId === 6 && boss.phase < 3) {
    const core = findPart(boss, 'body');
    if (core) core.coreOpen = false;
  }
}

function updateBossReposition(boss: BigBossEntity, ctx: BossUpdateContext, speedMult = 1): void {
  const { dt, cameraX } = ctx;
  const minX = cameraX + 160;
  const maxX = cameraX + INTERNAL_WIDTH - boss.w - 8;

  if (boss.levelId === 1 || boss.levelId === 4 || boss.levelId === 6) {
    // Scuttle / stomp / advance-retreat treads actively across the arena — noticeably faster in Phase 2 & 3!
    const desiredX =
      boss.levelId === 6
        ? Math.max(cameraX + 150, Math.min(maxX, boss.baseX - Math.sin(boss.timer * 1.45 * speedMult) * 82))
        : Math.max(minX, Math.min(maxX, boss.baseX - Math.sin(boss.timer * 1.85 * speedMult) * 68));
    const dx = desiredX - boss.x;
    const maxSpd = 76 * speedMult;
    boss.vx = Math.max(-maxSpd, Math.min(maxSpd, dx * 2.5 * speedMult));
    boss.x += boss.vx * dt;
  } else if (boss.levelId === 5) {
    // Wave drift across sky
    const targetX = cameraX + 170 + Math.sin(boss.timer * 1.35 * speedMult) * 88;
    boss.x = damp(boss.x, targetX, 2.7 * speedMult, dt);
  }
}

export function spawnDualSplash(centerX: number, groundY: number, ctx: BossUpdateContext): void {
  // Spawn symmetric splashes on BOTH sides, clamped comfortably inside world so never cut off!
  ctx.spawnVfx({
    kind: 'WATER_SPLASH', x: centerX - 38, y: groundY - 26, w: 66, h: 42,
    vx: -14, vy: -8, gravity: 0, age: 0, duration: 0.48, flipX: true,
  });
  ctx.spawnVfx({
    kind: 'WATER_SPLASH', x: centerX + 38, y: groundY - 26, w: 66, h: 42,
    vx: 14, vy: -8, gravity: 0, age: 0, duration: 0.48, flipX: false,
  });
}
