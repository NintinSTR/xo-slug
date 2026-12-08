import {
  AssetKey,
  ENEMY_FRAMES,
  LoadedAssets,
  MINIBOSS_FRAMES,
  SpriteAlphaMask,
} from './assets';
import { BossPart, EnemyEntity, MiniBossEntity } from './entities';
import { SpriteRect } from './types';

export interface WorldBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PartRigEntity {
  x: number;
  y: number;
  w: number;
  h: number;
  sheet: AssetKey;
  levelId?: number;
  tiltAngle?: number;
  defeated?: boolean;
}

export interface HitPoint {
  x: number;
  y: number;
}

export interface SpritePlacement {
  sheet: AssetKey;
  rect: SpriteRect;
  x: number;
  y: number;
  w: number;
  h: number;
  flipX: boolean;
}

interface TightUVBounds {
  minU: number;
  minV: number;
  maxU: number;
  maxV: number;
}

const tightBoundsCache = new Map<string, TightUVBounds>();
const debugOutlineCache = new Map<string, HTMLCanvasElement>();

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

/**
 * Computes normalized [0..1] tight non-transparent pixel bounds (alpha > 40)
 * inside a SpriteRect once and caches it.
 */
export function getTightSpriteUVBounds(
  mask: SpriteAlphaMask | undefined,
  sheet: AssetKey,
  rect: SpriteRect
): TightUVBounds {
  if (!mask || mask.width === 0 || rect.w <= 0 || rect.h <= 0) {
    return { minU: 0, minV: 0, maxU: 1, maxV: 1 };
  }
  const key = `${sheet}:${rect.x},${rect.y},${rect.w},${rect.h}`;
  const cached = tightBoundsCache.get(key);
  if (cached) return cached;

  const x0 = Math.max(0, Math.floor(rect.x));
  const y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(mask.width, Math.ceil(rect.x + rect.w));
  const y1 = Math.min(mask.height, Math.ceil(rect.y + rect.h));

  let minX = x1;
  let minY = y1;
  let maxX = x0 - 1;
  let maxY = y0 - 1;

  for (let y = y0; y < y1; y++) {
    const rowOff = y * mask.width;
    for (let x = x0; x < x1; x++) {
      if (mask.solid[rowOff + x] === 1) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  let bounds: TightUVBounds;
  if (maxX < minX || maxY < minY) {
    bounds = { minU: 0, minV: 0, maxU: 1, maxV: 1 };
  } else {
    bounds = {
      minU: (minX - rect.x) / rect.w,
      minV: (minY - rect.y) / rect.h,
      maxU: (maxX + 1 - rect.x) / rect.w,
      maxV: (maxY + 1 - rect.y) / rect.h,
    };
  }
  tightBoundsCache.set(key, bounds);
  return bounds;
}

// =========================================================================
// UNIFIED ARTICULATED PART EXACT TRANSFORM (matches renderer 1:1 for Big & Mini Bosses!)
// =========================================================================

function getActiveRigTilt(rig: PartRigEntity): number {
  const t = rig.tiltAngle ?? 0;
  return Math.abs(t) > 0.002 ? t : 0;
}

export function bossPartLocalToWorld(
  boss: PartRigEntity,
  part: BossPart,
  lx: number,
  ly: number
): HitPoint {
  const sx = part.flipX ? -part.scaleX : part.scaleX;
  const sy = part.scaleY;
  const x1 = lx * sx;
  const y1 = ly * sy;

  const totalAngle = part.angle + (part.hitJoltAngle ?? 0);
  const cosA = totalAngle !== 0 ? Math.cos(totalAngle) : 1;
  const sinA = totalAngle !== 0 ? Math.sin(totalAngle) : 0;
  const px = boss.x + part.anchorX + part.offsetX + (part.hitJoltX ?? 0);
  const py = boss.y + part.anchorY + part.offsetY + (part.hitJoltY ?? 0);

  let wx = x1 * cosA - y1 * sinA + px;
  let wy = x1 * sinA + y1 * cosA + py;

  const rigTilt = getActiveRigTilt(boss);
  if (rigTilt !== 0) {
    const cx = boss.x + boss.w * 0.5;
    const cy = boss.y + boss.h * 0.5;
    const cosT = Math.cos(rigTilt);
    const sinT = Math.sin(rigTilt);
    const dx = wx - cx;
    const dy = wy - cy;
    wx = dx * cosT - dy * sinT + cx;
    wy = dx * sinT + dy * cosT + cy;
  }

  return { x: wx, y: wy };
}

export function bossPartWorldToUV(
  boss: PartRigEntity,
  part: BossPart,
  wx: number,
  wy: number
): { u: number; v: number } | null {
  let x2 = wx;
  let y2 = wy;

  const rigTilt = getActiveRigTilt(boss);
  if (rigTilt !== 0) {
    const cx = boss.x + boss.w * 0.5;
    const cy = boss.y + boss.h * 0.5;
    const cosT = Math.cos(-rigTilt);
    const sinT = Math.sin(-rigTilt);
    const dx = x2 - cx;
    const dy = y2 - cy;
    x2 = dx * cosT - dy * sinT + cx;
    y2 = dx * sinT + dy * cosT + cy;
  }

  const px = boss.x + part.anchorX + part.offsetX + (part.hitJoltX ?? 0);
  const py = boss.y + part.anchorY + part.offsetY + (part.hitJoltY ?? 0);
  const tx = x2 - px;
  const ty = y2 - py;

  const totalAngle = part.angle + (part.hitJoltAngle ?? 0);
  const cosA = totalAngle !== 0 ? Math.cos(-totalAngle) : 1;
  const sinA = totalAngle !== 0 ? Math.sin(-totalAngle) : 0;
  const x1 = tx * cosA - ty * sinA;
  const y1 = tx * sinA + ty * cosA;

  const sx = part.flipX ? -part.scaleX : part.scaleX;
  const sy = part.scaleY;
  if (Math.abs(sx) < 1e-5 || Math.abs(sy) < 1e-5) return null;

  const lx = x1 / sx;
  const ly = y1 / sy;

  const ox = -part.drawW * part.pivotX;
  const oy = -part.drawH * part.pivotY;
  const u = (lx - ox) / part.drawW;
  const v = (ly - oy) / part.drawH;
  if (u < 0 || u >= 1 || v < 0 || v >= 1) return null;
  return { u, v };
}

/**
 * Computes the exact tight world-space bounding box of a boss/mini-boss part's visible pixels,
 * accounting for position, pivot, flipX, scaleX/Y, part.angle, hitJolt, and rig tiltAngle.
 */
export function getBossPartWorldBox(
  boss: PartRigEntity,
  part: BossPart,
  assets: LoadedAssets | null
): WorldBox {
  const mask = assets?.alphaMasks[boss.sheet];
  const uv = getTightSpriteUVBounds(mask, boss.sheet, part.rect);
  const ox = -part.drawW * part.pivotX;
  const oy = -part.drawH * part.pivotY;

  const lx0 = ox + uv.minU * part.drawW;
  const lx1 = ox + uv.maxU * part.drawW;
  const ly0 = oy + uv.minV * part.drawH;
  const ly1 = oy + uv.maxV * part.drawH;

  const c1 = bossPartLocalToWorld(boss, part, lx0, ly0);
  const c2 = bossPartLocalToWorld(boss, part, lx1, ly0);
  const c3 = bossPartLocalToWorld(boss, part, lx1, ly1);
  const c4 = bossPartLocalToWorld(boss, part, lx0, ly1);

  const minX = Math.min(c1.x, c2.x, c3.x, c4.x);
  const maxX = Math.max(c1.x, c2.x, c3.x, c4.x);
  const minY = Math.min(c1.y, c2.y, c3.y, c4.y);
  const maxY = Math.max(c1.y, c2.y, c3.y, c4.y);

  return {
    x: minX,
    y: minY,
    w: Math.max(1, maxX - minX),
    h: Math.max(1, maxY - minY),
  };
}

function isMaskSolidAtUV(mask: SpriteAlphaMask, rect: SpriteRect, u: number, v: number): boolean {
  const srcX = Math.min(mask.width - 1, Math.max(0, rect.x + Math.floor(u * rect.w)));
  const srcY = Math.min(mask.height - 1, Math.max(0, rect.y + Math.floor(v * rect.h)));
  return mask.solid[srcY * mask.width + srcX] === 1;
}

export function isBossPartSolidAtWorld(
  boss: PartRigEntity,
  part: BossPart,
  wx: number,
  wy: number,
  assets: LoadedAssets | null
): boolean {
  const uv = bossPartWorldToUV(boss, part, wx, wy);
  if (!uv) return false;
  const mask = assets?.alphaMasks[boss.sheet];
  if (!mask) return true;
  return isMaskSolidAtUV(mask, part.rect, uv.u, uv.v);
}

/**
 * Fast AABB check followed by swept pixel-accurate alpha check along a bullet's travel segment.
 * Returns the exact world coordinates where the bullet first touches a non-transparent pixel, or null.
 */
export function findBossPartSweptImpact(
  boss: PartRigEntity,
  part: BossPart,
  assets: LoadedAssets | null,
  prevX: number,
  prevY: number,
  curX: number,
  curY: number,
  bw: number,
  bh: number
): HitPoint | null {
  const box = getBossPartWorldBox(boss, part, assets);

  // 1. Fast swept AABB broadphase
  const sweepMinX = Math.min(prevX, curX);
  const sweepMinY = Math.min(prevY, curY);
  const sweepMaxX = Math.max(prevX, curX) + bw;
  const sweepMaxY = Math.max(prevY, curY) + bh;
  if (!rectsOverlap(sweepMinX, sweepMinY, sweepMaxX - sweepMinX, sweepMaxY - sweepMinY, box.x, box.y, box.w, box.h)) {
    return null;
  }

  // 2. Step along the bullet's path to locate the first solid pixel (alpha > 40)
  const dx = curX - prevX;
  const dy = curY - prevY;
  const dist = Math.hypot(dx, dy);
  if (!Number.isFinite(dist)) return null;
  const steps = Math.min(80, Math.max(1, Math.ceil(dist / 2)));

  // Sample offsets inside the bullet hitbox (center + leading/vertical spread for rockets/flames)
  const halfW = bw * 0.5;
  const halfH = bh * 0.5;
  const leadX = dx > 0.5 ? bw - 1 : dx < -0.5 ? 1 : halfW;
  const leadY = dy > 0.5 ? bh - 1 : dy < -0.5 ? 1 : halfH;
  const offsets: Array<[number, number]> =
    bw <= 12 && bh <= 10
      ? [
          [leadX, halfH],
          [halfW, halfH],
          [leadX, Math.max(1, halfH - 2)],
          [leadX, Math.min(bh - 1, halfH + 2)],
        ]
      : [
          [leadX, halfH],
          [halfW, halfH],
          [halfW, leadY],
          [halfW, Math.max(1, bh * 0.25)],
          [halfW, Math.min(bh - 1, bh * 0.75)],
          [Math.max(1, bw * 0.25), halfH],
          [Math.min(bw - 1, bw * 0.75), halfH],
        ];

  for (let s = 0; s <= steps; s++) {
    const t = steps === 0 ? 1 : s / steps;
    const bx = prevX + dx * t;
    const by = prevY + dy * t;
    for (let k = 0; k < offsets.length; k++) {
      const wx = bx + offsets[k][0];
      const wy = by + offsets[k][1];
      if (wx < box.x || wx > box.x + box.w || wy < box.y || wy > box.y + box.h) continue;
      if (isBossPartSolidAtWorld(boss, part, wx, wy, assets)) {
        return { x: wx, y: wy };
      }
    }
  }

  return null;
}

/**
 * Area-of-effect (grenade blast / melee) pixel check against a boss or mini-boss part.
 */
export function findBossPartAreaImpact(
  boss: PartRigEntity,
  part: BossPart,
  assets: LoadedAssets | null,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): HitPoint | null {
  const box = getBossPartWorldBox(boss, part, assets);
  if (!rectsOverlap(rx, ry, rw, rh, box.x, box.y, box.w, box.h)) {
    return null;
  }

  const ix0 = Math.max(rx, box.x);
  const iy0 = Math.max(ry, box.y);
  const ix1 = Math.min(rx + rw, box.x + box.w);
  const iy1 = Math.min(ry + rh, box.y + box.h);
  const centerX = rx + rw * 0.5;
  const centerY = ry + rh * 0.5;

  const step = Math.max(2, Math.min(6, Math.floor(Math.min(ix1 - ix0, iy1 - iy0) / 4)));
  let best: HitPoint | null = null;
  let bestDistSq = Infinity;

  for (let wy = iy0; wy <= iy1; wy += step) {
    for (let wx = ix0; wx <= ix1; wx += step) {
      if (isBossPartSolidAtWorld(boss, part, wx, wy, assets)) {
        const dSq = (wx - centerX) * (wx - centerX) + (wy - centerY) * (wy - centerY);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          best = { x: wx, y: wy };
        }
      }
    }
  }
  return best;
}

// =========================================================================
// NORMAL ENEMIES & MINI-BOSSES SHARED SPRITE PLACEMENT + PIXEL HIT CHECK
// =========================================================================

export function getEnemySpritePlacement(e: EnemyEntity): SpritePlacement {
  const flip = e.facing < 0;
  switch (e.kind) {
    case 'BEAR_SOLDIER': {
      let frame: SpriteRect;
      if (e.state === 'PANIC') {
        frame = ENEMY_FRAMES.bearRun[Math.floor(e.animTime * 16) % ENEMY_FRAMES.bearRun.length];
      } else if (e.state === 'SHOOT') {
        frame = ENEMY_FRAMES.bearShoot[Math.floor(e.animTime * 8) % ENEMY_FRAMES.bearShoot.length];
      } else if (Math.abs(e.vx) > 4) {
        frame = ENEMY_FRAMES.bearRun[Math.floor(e.animTime * 9) % ENEMY_FRAMES.bearRun.length];
      } else {
        frame = ENEMY_FRAMES.bearIdle[Math.floor(e.animTime * 4) % ENEMY_FRAMES.bearIdle.length];
      }
      return { sheet: 'enemies', rect: frame, x: e.x - 3, y: e.y - 2, w: e.w + 6, h: e.h + 2, flipX: flip };
    }
    case 'SHIELD_BEAR': {
      const frame = ENEMY_FRAMES.shieldBear[Math.floor(e.animTime * 6) % ENEMY_FRAMES.shieldBear.length];
      return { sheet: 'enemies', rect: frame, x: e.x - 2, y: e.y - 2, w: e.w + 4, h: e.h + 2, flipX: flip };
    }
    case 'BAZOOKA_BEAR': {
      const frame = ENEMY_FRAMES.bazookaBear[e.fireCooldown < 0.25 ? 2 : 1];
      return { sheet: 'enemies', rect: frame, x: e.x - 4, y: e.y - 2, w: e.w + 8, h: e.h + 2, flipX: flip };
    }
    case 'JETPACK_BEAR': {
      const frame = ENEMY_FRAMES.jetpackBear[Math.floor(e.animTime * 10) % ENEMY_FRAMES.jetpackBear.length];
      return { sheet: 'enemies', rect: frame, x: e.x - 2, y: e.y, w: e.w + 4, h: e.h, flipX: flip };
    }
    case 'RUG_DRONE': {
      const frame = ENEMY_FRAMES.rugDrone[Math.floor(e.animTime * 10) % ENEMY_FRAMES.rugDrone.length];
      return { sheet: 'enemies', rect: frame, x: e.x, y: e.y, w: e.w, h: e.h, flipX: false };
    }
    case 'MINI_TANK': {
      const frame = ENEMY_FRAMES.miniTank[Math.floor(e.animTime * 8) % ENEMY_FRAMES.miniTank.length];
      return { sheet: 'enemies', rect: frame, x: e.x - 4, y: e.y - 2, w: e.w + 8, h: e.h + 2, flipX: true };
    }
  }
}

export function getMiniBossMainPlacement(mb: MiniBossEntity): SpritePlacement | null {
  if ((mb.levelId === 3 && mb.burrowed) || mb.hp <= 0) return null;
  if (mb.levelId === 6) {
    return {
      sheet: 'minibosses456',
      rect: MINIBOSS_FRAMES.L6_LASER_BEAR_A.rect,
      x: mb.x,
      y: mb.y,
      w: mb.w,
      h: mb.h,
      flipX: true,
    };
  }
  const map: Record<number, { sheet: AssetKey; rect: SpriteRect }> = {
    1: MINIBOSS_FRAMES.L1_PUMP_COPTER,
    2: MINIBOSS_FRAMES.L2_DOCK_CRANE,
    3: MINIBOSS_FRAMES.L3_SAND_WORM,
    4: MINIBOSS_FRAMES.L4_YETI_WALKER,
    5: MINIBOSS_FRAMES.L5_BOMBER_JET,
  };
  const info = map[mb.levelId];
  if (!info) return null;
  return {
    sheet: info.sheet,
    rect: info.rect,
    x: mb.x,
    y: mb.y,
    w: mb.w,
    h: mb.h,
    flipX: mb.levelId === 5 && mb.passDir > 0,
  };
}

export function getMiniBossTwinPlacement(mb: MiniBossEntity): SpritePlacement | null {
  if (mb.levelId !== 6 || !mb.twinPartner || !mb.twinPartner.alive) return null;
  return {
    sheet: 'minibosses456',
    rect: MINIBOSS_FRAMES.L6_LASER_BEAR_FLY.rect,
    x: mb.twinPartner.x,
    y: mb.twinPartner.y,
    w: 68,
    h: 56,
    flipX: false,
  };
}

export function getSpritePlacementTightBox(
  pl: SpritePlacement,
  assets: LoadedAssets | null
): WorldBox {
  const mask = assets?.alphaMasks[pl.sheet];
  const uv = getTightSpriteUVBounds(mask, pl.sheet, pl.rect);
  const minU = pl.flipX ? 1 - uv.maxU : uv.minU;
  const maxU = pl.flipX ? 1 - uv.minU : uv.maxU;
  return {
    x: pl.x + minU * pl.w,
    y: pl.y + uv.minV * pl.h,
    w: Math.max(1, (maxU - minU) * pl.w),
    h: Math.max(1, (uv.maxV - uv.minV) * pl.h),
  };
}

export function isSpritePlacementSolidAtWorld(
  pl: SpritePlacement,
  wx: number,
  wy: number,
  assets: LoadedAssets | null
): boolean {
  let u = (wx - pl.x) / pl.w;
  const v = (wy - pl.y) / pl.h;
  if (u < 0 || u >= 1 || v < 0 || v >= 1) return false;
  if (pl.flipX) u = 1 - u;
  const mask = assets?.alphaMasks[pl.sheet];
  if (!mask) return true;
  return isMaskSolidAtUV(mask, pl.rect, u, v);
}

export function findSpritePlacementSweptImpact(
  pl: SpritePlacement,
  assets: LoadedAssets | null,
  prevX: number,
  prevY: number,
  curX: number,
  curY: number,
  bw: number,
  bh: number
): HitPoint | null {
  const box = getSpritePlacementTightBox(pl, assets);

  // 1. Fast swept AABB check
  const sweepMinX = Math.min(prevX, curX);
  const sweepMinY = Math.min(prevY, curY);
  const sweepMaxX = Math.max(prevX, curX) + bw;
  const sweepMaxY = Math.max(prevY, curY) + bh;
  if (!rectsOverlap(sweepMinX, sweepMinY, sweepMaxX - sweepMinX, sweepMaxY - sweepMinY, box.x, box.y, box.w, box.h)) {
    return null;
  }

  // 2. Pixel check along bullet path
  const dx = curX - prevX;
  const dy = curY - prevY;
  const dist = Math.hypot(dx, dy);
  if (!Number.isFinite(dist)) return null;
  const steps = Math.min(80, Math.max(1, Math.ceil(dist / 2)));
  const halfW = bw * 0.5;
  const halfH = bh * 0.5;
  const leadX = dx > 0.5 ? bw - 1 : dx < -0.5 ? 1 : halfW;

  const offsets: Array<[number, number]> = [
    [leadX, halfH],
    [halfW, halfH],
    [halfW, Math.max(1, halfH - 2)],
    [halfW, Math.min(bh - 1, halfH + 2)],
  ];

  for (let s = 0; s <= steps; s++) {
    const t = steps === 0 ? 1 : s / steps;
    const bx = prevX + dx * t;
    const by = prevY + dy * t;
    for (let k = 0; k < offsets.length; k++) {
      const wx = bx + offsets[k][0];
      const wy = by + offsets[k][1];
      if (wx < box.x || wx > box.x + box.w || wy < box.y || wy > box.y + box.h) continue;
      if (isSpritePlacementSolidAtWorld(pl, wx, wy, assets)) {
        return { x: wx, y: wy };
      }
    }
  }
  return null;
}

export function findSpritePlacementAreaImpact(
  pl: SpritePlacement,
  assets: LoadedAssets | null,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): HitPoint | null {
  const box = getSpritePlacementTightBox(pl, assets);
  if (!rectsOverlap(rx, ry, rw, rh, box.x, box.y, box.w, box.h)) {
    return null;
  }
  const ix0 = Math.max(rx, box.x);
  const iy0 = Math.max(ry, box.y);
  const ix1 = Math.min(rx + rw, box.x + box.w);
  const iy1 = Math.min(ry + rh, box.y + box.h);
  const centerX = rx + rw * 0.5;
  const centerY = ry + rh * 0.5;
  const step = Math.max(2, Math.min(5, Math.floor(Math.min(ix1 - ix0, iy1 - iy0) / 4)));
  let best: HitPoint | null = null;
  let bestDistSq = Infinity;

  for (let wy = iy0; wy <= iy1; wy += step) {
    for (let wx = ix0; wx <= ix1; wx += step) {
      if (isSpritePlacementSolidAtWorld(pl, wx, wy, assets)) {
        const dSq = (wx - centerX) * (wx - centerX) + (wy - centerY) * (wy - centerY);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          best = { x: wx, y: wy };
        }
      }
    }
  }
  return best;
}

// =========================================================================
// GREEN ALPHA-MASK DEBUG HITBOX OUTLINE GENERATOR (H KEY TOGGLE)
// =========================================================================

/**
 * Generates and caches a crisp 1px neon-green (#00FF55) pixel-accurate silhouette outline
 * traced directly from the alpha > 40 mask at the sprite's rendered size.
 */
export function getDebugOutlineCanvas(
  assets: LoadedAssets,
  sheet: AssetKey,
  rect: SpriteRect,
  drawW: number,
  drawH: number
): HTMLCanvasElement | null {
  const mask = assets.alphaMasks[sheet];
  if (!mask || mask.width === 0) return null;
  const rw = Math.max(1, Math.round(drawW));
  const rh = Math.max(1, Math.round(drawH));
  const key = `${sheet}:${rect.x},${rect.y},${rect.w},${rect.h}:${rw}x${rh}`;
  const cached = debugOutlineCache.get(key);
  if (cached) return cached;

  const grid = new Uint8Array(rw * rh);
  for (let y = 0; y < rh; y++) {
    const srcY = Math.min(mask.height - 1, Math.max(0, rect.y + Math.floor(((y + 0.5) / rh) * rect.h)));
    const srcRow = srcY * mask.width;
    const dstRow = y * rw;
    for (let x = 0; x < rw; x++) {
      const srcX = Math.min(mask.width - 1, Math.max(0, rect.x + Math.floor(((x + 0.5) / rw) * rect.w)));
      grid[dstRow + x] = mask.solid[srcRow + srcX];
    }
  }

  const c = document.createElement('canvas');
  c.width = rw;
  c.height = rh;
  const ctx = c.getContext('2d')!;
  const imgData = ctx.createImageData(rw, rh);
  const d = imgData.data;

  for (let y = 0; y < rh; y++) {
    const row = y * rw;
    for (let x = 0; x < rw; x++) {
      if (grid[row + x] !== 1) continue;
      const isEdge =
        x === 0 ||
        x === rw - 1 ||
        y === 0 ||
        y === rh - 1 ||
        grid[row + x - 1] === 0 ||
        grid[row + x + 1] === 0 ||
        grid[row - rw + x] === 0 ||
        grid[row + rw + x] === 0;
      if (isEdge) {
        const idx = (row + x) * 4;
        d[idx] = 0;
        d[idx + 1] = 255;
        d[idx + 2] = 85;
        d[idx + 3] = 255;
      }
    }
  }
  ctx.putImageData(imgData, 0, 0);
  debugOutlineCache.set(key, c);
  return c;
}
