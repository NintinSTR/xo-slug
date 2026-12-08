import { GROUND_Y, INTERNAL_WIDTH } from './types';

export type PooledParticleKind =
  | 'SMOKE'
  | 'FIRE'
  | 'SPARK'
  | 'DEBRIS'
  | 'SHELL'
  | 'DUST'
  | 'FLASH'
  | 'BUBBLE'
  | 'RING';

export interface PooledParticle {
  active: boolean;
  kind: PooledParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  size: number;
  endSize: number;
  w: number;
  h: number;
  rot: number;
  vrot: number;
  color: string;
  color2: string;
  life: number;
  maxLife: number;
  bounced: boolean;
  bounceFactor: number;
  flickerPhase: number;
}

export const MAX_PARTICLES = 400;
const MAX_SMOKE_PARTICLES = 150;

const METAL_COLORS = ['#64748B', '#475569', '#94A3B8', '#334155'];
const ROCK_COLORS = ['#78716C', '#57534E', '#A8A29E', '#44403C'];
const WOOD_COLORS = ['#B45309', '#92400E', '#D97706', '#78350F'];
const FIRE_COLORS = ['#FFF7AE', '#FFD43B', '#FF9500', '#EF4444'];
const SPARK_COLORS = ['#FFFFFF', '#FFF7AE', '#FFD43B', '#FF9500'];

function createEmptyParticle(): PooledParticle {
  return {
    active: false,
    kind: 'SPARK',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    gravity: 0,
    drag: 1,
    size: 2,
    endSize: 2,
    w: 2,
    h: 2,
    rot: 0,
    vrot: 0,
    color: '#FFFFFF',
    color2: '#CBD5E1',
    life: 0,
    maxLife: 1,
    bounced: false,
    bounceFactor: 0.4,
    flickerPhase: 0,
  };
}

/**
 * Shared fixed-capacity object-pooled particle system (400 slots).
 * Reuses pre-allocated particle objects with O(activeCount) update & swap-remove,
 * and caps simultaneous smoke puffs so heavy boss explosions stay locked at 60 fps.
 */
export class ParticlePool {
  private readonly pool: PooledParticle[];
  private activeCount = 0;
  private smokeCount = 0;

  constructor(capacity = MAX_PARTICLES) {
    this.pool = new Array(capacity);
    for (let i = 0; i < capacity; i++) {
      this.pool[i] = createEmptyParticle();
    }
  }

  public clear(): void {
    for (let i = 0; i < this.activeCount; i++) {
      this.pool[i].active = false;
    }
    this.activeCount = 0;
    this.smokeCount = 0;
  }

  public get count(): number {
    return this.activeCount;
  }

  private acquire(kind: PooledParticleKind): PooledParticle | null {
    if (kind === 'SMOKE' && this.smokeCount >= MAX_SMOKE_PARTICLES) {
      // Recycle the oldest active smoke puff (smallest remaining life) to keep cap strict
      let oldestIdx = -1;
      let minLife = Infinity;
      for (let i = 0; i < this.activeCount; i++) {
        const p = this.pool[i];
        if (p.kind === 'SMOKE' && p.life < minLife) {
          minLife = p.life;
          oldestIdx = i;
        }
      }
      if (oldestIdx >= 0) {
        return this.pool[oldestIdx];
      }
      return null;
    }

    if (this.activeCount < this.pool.length) {
      const p = this.pool[this.activeCount++];
      p.active = true;
      if (kind === 'SMOKE') this.smokeCount++;
      return p;
    }

    // Pool full: recycle lowest-life particle so new impacts always appear crisp
    let evictIdx = 0;
    let lowestRatio = Infinity;
    for (let i = 0; i < this.activeCount; i++) {
      const p = this.pool[i];
      const ratio = p.life / Math.max(0.01, p.maxLife);
      if (ratio < lowestRatio) {
        lowestRatio = ratio;
        evictIdx = i;
      }
    }
    const recycled = this.pool[evictIdx];
    if (recycled.kind === 'SMOKE' && kind !== 'SMOKE') this.smokeCount = Math.max(0, this.smokeCount - 1);
    if (recycled.kind !== 'SMOKE' && kind === 'SMOKE') this.smokeCount++;
    recycled.active = true;
    return recycled;
  }

  public spawn(opts: {
    kind: PooledParticleKind;
    x: number;
    y: number;
    vx?: number;
    vy?: number;
    gravity?: number;
    drag?: number;
    size?: number;
    endSize?: number;
    w?: number;
    h?: number;
    rot?: number;
    vrot?: number;
    color?: string;
    color2?: string;
    life: number;
    bounceFactor?: number;
  }): PooledParticle | null {
    const p = this.acquire(opts.kind);
    if (!p) return null;
    p.kind = opts.kind;
    p.x = opts.x;
    p.y = opts.y;
    p.vx = opts.vx ?? 0;
    p.vy = opts.vy ?? 0;
    p.gravity = opts.gravity ?? 0;
    p.drag = opts.drag ?? 1;
    p.size = opts.size ?? 3;
    p.endSize = opts.endSize ?? p.size;
    p.w = opts.w ?? p.size;
    p.h = opts.h ?? p.size;
    p.rot = opts.rot ?? 0;
    p.vrot = opts.vrot ?? 0;
    p.color = opts.color ?? '#FFFFFF';
    p.color2 = opts.color2 ?? p.color;
    p.life = opts.life;
    p.maxLife = Math.max(0.01, opts.life);
    p.bounced = false;
    p.bounceFactor = opts.bounceFactor ?? 0.42;
    p.flickerPhase = Math.random() * 20;
    return p;
  }

  /**
   * Soft grey round pixel smoke puffs that grow, drift upward & slightly sideways,
   * and fade out over 0.8 to 1.5 seconds. Spawn in clusters of 5..10 for Metal Slug clouds!
   */
  public spawnSmokeCloud(
    x: number,
    y: number,
    count = 7,
    opts?: {
      dark?: boolean;
      spread?: number;
      scale?: number;
      windX?: number;
      riseSpeed?: number;
      minLife?: number;
      maxLife?: number;
    }
  ): void {
    const dark = opts?.dark ?? false;
    const spread = opts?.spread ?? 14;
    const scale = opts?.scale ?? 1;
    const windX = opts?.windX ?? 0;
    const rise = opts?.riseSpeed ?? 26;
    const minLife = opts?.minLife ?? 0.8;
    const maxLife = opts?.maxLife ?? 1.5;

    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.random() * spread;
      const startSize = (4 + Math.random() * 4) * scale;
      const endSize = (10 + Math.random() * 7) * scale;
      const life = minLife + Math.random() * (maxLife - minLife);
      const tone = Math.random();
      const color = dark
        ? tone < 0.5
          ? '#27272A'
          : '#3F3F46'
        : tone < 0.45
          ? '#94A3B8'
          : tone < 0.8
            ? '#CBD5E1'
            : '#64748B';
      const color2 = dark ? '#18181B' : '#475569';

      this.spawn({
        kind: 'SMOKE',
        x: x + Math.cos(ang) * dist,
        y: y + Math.sin(ang) * dist * 0.75,
        vx: windX + (Math.random() - 0.5) * 26,
        vy: -rise * (0.55 + Math.random() * 0.75),
        gravity: -10,
        drag: 0.96,
        size: startSize,
        endSize,
        color,
        color2,
        life,
      });
    }
  }

  /**
   * Small flickering orange & yellow fire pixels that live under the smoke.
   */
  public spawnFireCluster(x: number, y: number, count = 6, spread = 10): void {
    for (let i = 0; i < count; i++) {
      const col = FIRE_COLORS[Math.floor(Math.random() * FIRE_COLORS.length)];
      this.spawn({
        kind: 'FIRE',
        x: x + (Math.random() - 0.5) * spread * 2,
        y: y + (Math.random() - 0.5) * spread,
        vx: (Math.random() - 0.5) * 32,
        vy: -22 - Math.random() * 38,
        gravity: -18,
        drag: 0.95,
        size: 3 + Math.random() * 3.5,
        endSize: 1.5,
        color: col,
        color2: '#FFF7AE',
        life: 0.22 + Math.random() * 0.24,
      });
    }
  }

  /**
   * Fast tiny yellow sparks that fly out on every bullet impact!
   */
  public spawnHitSparks(x: number, y: number, color = '#FFD43B', count = 6, dirX = 0): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 75 + Math.random() * 125;
      const col = i === 0 ? '#FFFFFF' : i % 2 === 0 ? color : SPARK_COLORS[i % SPARK_COLORS.length];
      this.spawn({
        kind: 'SPARK',
        x,
        y,
        vx: Math.cos(ang) * spd + dirX * 45,
        vy: Math.sin(ang) * spd - 22,
        gravity: 280,
        drag: 0.97,
        size: 1.8 + Math.random() * 1.4,
        color: col,
        life: 0.14 + Math.random() * 0.14,
      });
    }
  }

  /**
   * Small spinning metal, rock, or wood chunks that fall with gravity and bounce once on the ground.
   */
  public spawnDebris(
    x: number,
    y: number,
    count: number,
    material: 'METAL' | 'ROCK' | 'WOOD',
    speedScale = 1
  ): void {
    const palette =
      material === 'WOOD' ? WOOD_COLORS : material === 'ROCK' ? ROCK_COLORS : METAL_COLORS;
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
      const spd = (75 + Math.random() * 120) * speedScale;
      const w = material === 'WOOD' ? 4 + Math.random() * 5 : 3 + Math.random() * 3;
      const h = material === 'WOOD' ? 2 + Math.random() * 2 : 2.5 + Math.random() * 3;
      this.spawn({
        kind: 'DEBRIS',
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 10,
        vx: Math.cos(ang) * spd + (Math.random() - 0.5) * 65 * speedScale,
        vy: Math.sin(ang) * spd - 35 * speedScale,
        gravity: 460,
        drag: 0.995,
        w,
        h,
        size: Math.max(w, h),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() > 0.5 ? 1 : -1) * (8 + Math.random() * 10),
        color: palette[i % palette.length],
        color2: '#090A10',
        life: 0.85 + Math.random() * 0.55,
        bounceFactor: material === 'WOOD' ? 0.36 : 0.44,
      });
    }
  }

  /**
   * Empty brass shell casing popped out of the gun when firing; spins and bounces once on GROUND_Y.
   */
  public spawnShellCasing(x: number, y: number, facing: 1 | -1): void {
    this.spawn({
      kind: 'SHELL',
      x,
      y,
      vx: -facing * (48 + Math.random() * 48),
      vy: -98 - Math.random() * 52,
      gravity: 470,
      drag: 0.99,
      w: 3,
      h: 2,
      size: 3,
      rot: Math.random() * Math.PI,
      vrot: -facing * (12 + Math.random() * 8),
      color: '#FFD43B',
      color2: '#B45309',
      life: 1.05 + Math.random() * 0.25,
      bounceFactor: 0.42,
    });
  }

  /**
   * Subtle ground dust puff for running feet, landing, sliding, and breaking crates.
   */
  public spawnDustPuff(x: number, y: number, count = 3, dirX = 0): void {
    for (let i = 0; i < count; i++) {
      this.spawn({
        kind: 'DUST',
        x: x + (Math.random() - 0.5) * 10,
        y: y - 2,
        vx: dirX * (15 + Math.random() * 20) + (Math.random() - 0.5) * 32,
        vy: -14 - Math.random() * 24,
        gravity: -6,
        drag: 0.93,
        size: 3 + Math.random() * 2,
        endSize: 6.5 + Math.random() * 2.5,
        color: '#D6D3D1',
        color2: '#A8A29E',
        life: 0.26 + Math.random() * 0.16,
      });
    }
  }

  /**
   * Full Metal Slug style explosion burst: bright flash + smoke cluster (5..10 puffs) +
   * flickering fire underneath + fast yellow sparks + spinning metal/rock debris!
   */
  public spawnExplosionBurst(
    x: number,
    y: number,
    scale: 'SMALL' | 'MEDIUM' | 'BIG' = 'MEDIUM',
    darkSmoke = false
  ): void {
    const isBig = scale === 'BIG';
    const isSmall = scale === 'SMALL';

    // 1. Bright core flash
    this.spawn({
      kind: 'FLASH',
      x,
      y,
      size: isBig ? 26 : isSmall ? 12 : 18,
      endSize: isBig ? 36 : isSmall ? 16 : 24,
      color: '#FFFFFF',
      color2: '#FFF7AE',
      life: isBig ? 0.11 : 0.08,
    });

    // 2. Fire flickering pixels under the smoke
    this.spawnFireCluster(x, y, isBig ? 12 : isSmall ? 4 : 7, isBig ? 18 : isSmall ? 7 : 12);

    // 3. Thick cluster of 5..10 growing round smoke puffs
    this.spawnSmokeCloud(x, y - 3, isBig ? 9 : isSmall ? 5 : 6, {
      dark: darkSmoke,
      spread: isBig ? 20 : isSmall ? 8 : 13,
      scale: isBig ? 1.25 : isSmall ? 0.78 : 1.0,
      riseSpeed: isBig ? 30 : 22,
      minLife: isSmall ? 0.8 : 0.9,
      maxLife: isBig ? 1.5 : 1.25,
    });

    // 4. Fast yellow sparks flying outward
    this.spawnHitSparks(x, y, '#FFD43B', isBig ? 12 : isSmall ? 5 : 8);

    // 5. Spinning bouncing debris chunks
    this.spawnDebris(
      x,
      y,
      isBig ? 8 : isSmall ? 3 : 5,
      Math.random() < 0.7 ? 'METAL' : 'ROCK',
      isBig ? 1.15 : isSmall ? 0.75 : 0.95
    );
  }

  public update(dt: number): void {
    let i = 0;
    while (i < this.activeCount) {
      const p = this.pool[i];
      p.life -= dt;
      if (p.life <= 0) {
        if (p.kind === 'SMOKE') this.smokeCount = Math.max(0, this.smokeCount - 1);
        p.active = false;
        this.activeCount--;
        if (i < this.activeCount) {
          // Swap active tail into slot i (zero allocations!)
          const tail = this.pool[this.activeCount];
          this.pool[this.activeCount] = p;
          this.pool[i] = tail;
        }
        continue;
      }

      p.vy += p.gravity * dt;
      if (p.drag < 1) {
        const d = Math.pow(p.drag, dt * 60);
        p.vx *= d;
        p.vy *= d;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.vrot !== 0) {
        p.rot += p.vrot * dt;
      }

      // Ground bounce once for DEBRIS and SHELL casings!
      if ((p.kind === 'DEBRIS' || p.kind === 'SHELL') && p.y >= GROUND_Y - 2) {
        p.y = GROUND_Y - 2;
        if (!p.bounced) {
          p.bounced = true;
          p.vy = -Math.max(42, Math.abs(p.vy) * p.bounceFactor);
          p.vx *= 0.55;
          p.vrot *= 0.6;
        } else {
          p.vy = 0;
          p.vx *= Math.pow(0.82, dt * 60);
          p.vrot = 0;
        }
      }

      i++;
    }
  }

  public draw(ctx: CanvasRenderingContext2D, cameraX: number, worldTime: number): void {
    if (this.activeCount === 0) return;

    // Pass 1: Ground dust, bouncing shells, spinning debris
    for (let i = 0; i < this.activeCount; i++) {
      const p = this.pool[i];
      if (p.kind !== 'DUST' && p.kind !== 'SHELL' && p.kind !== 'DEBRIS') continue;
      const sx = Math.round(p.x - cameraX);
      if (sx < -24 || sx > INTERNAL_WIDTH + 24) continue;
      const sy = Math.round(p.y);
      const t = 1 - p.life / p.maxLife;
      const alpha = Math.max(0, Math.min(1, p.life / Math.min(0.28, p.maxLife)));

      if (p.kind === 'DUST') {
        const r = Math.max(2, Math.round((p.size + (p.endSize - p.size) * t) * 0.5));
        ctx.save();
        ctx.globalAlpha = alpha * 0.68;
        drawPixelPuff(ctx, sx, sy, r, p.color, p.color2);
        ctx.restore();
      } else if (p.kind === 'SHELL') {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(sx, sy);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color2;
        ctx.fillRect(-2, -1, 4, 2);
        ctx.fillStyle = p.color;
        ctx.fillRect(-1, -1, 3, 2);
        ctx.restore();
      } else {
        // DEBRIS chunk
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(sx, sy);
        ctx.rotate(p.rot);
        const rw = Math.max(2, Math.round(p.w));
        const rh = Math.max(2, Math.round(p.h));
        ctx.fillStyle = p.color2;
        ctx.fillRect(-Math.floor(rw / 2) - 1, -Math.floor(rh / 2) - 1, rw + 2, rh + 2);
        ctx.fillStyle = p.color;
        ctx.fillRect(-Math.floor(rw / 2), -Math.floor(rh / 2), rw, rh);
        ctx.restore();
      }
    }

    // Pass 2: Flickering fire pixels UNDER the smoke clouds!
    for (let i = 0; i < this.activeCount; i++) {
      const p = this.pool[i];
      if (p.kind !== 'FIRE') continue;
      const sx = Math.round(p.x - cameraX);
      if (sx < -20 || sx > INTERNAL_WIDTH + 20) continue;
      const sy = Math.round(p.y);
      const lifeRatio = Math.max(0, p.life / p.maxLife);
      const flicker = Math.sin(worldTime * 38 + p.flickerPhase) > -0.25;
      const sz = Math.max(2, Math.round(p.endSize + (p.size - p.endSize) * lifeRatio));

      ctx.save();
      ctx.globalAlpha = Math.min(1, lifeRatio * 1.4);
      ctx.fillStyle = flicker ? p.color : p.color2;
      ctx.fillRect(sx - Math.floor(sz / 2), sy - Math.floor(sz / 2), sz, sz);
      if (sz >= 4 && flicker) {
        ctx.fillStyle = '#FFF7AE';
        ctx.fillRect(sx - 1, sy - 1, 2, 2);
      }
      ctx.restore();
    }

    // Pass 3: Soft round pixel smoke puffs growing & drifting upward
    for (let i = 0; i < this.activeCount; i++) {
      const p = this.pool[i];
      if (p.kind !== 'SMOKE') continue;
      const sx = Math.round(p.x - cameraX);
      if (sx < -30 || sx > INTERNAL_WIDTH + 30) continue;
      const sy = Math.round(p.y);
      const t = 1 - p.life / p.maxLife;
      const diam = p.size + (p.endSize - p.size) * Math.pow(t, 0.72);
      const r = Math.max(2, Math.round(diam * 0.5));
      // Smooth fade-in then long fade-out
      const fadeIn = Math.min(1, t * 7);
      const fadeOut = Math.max(0, Math.min(1, (1 - t) * 1.35));

      ctx.save();
      ctx.globalAlpha = fadeIn * fadeOut * 0.78;
      drawPixelPuff(ctx, sx, sy, r, p.color, p.color2);
      ctx.restore();
    }

    // Pass 4: Bright flashes, fast yellow sparks, bubbles, rings on top
    for (let i = 0; i < this.activeCount; i++) {
      const p = this.pool[i];
      if (p.kind !== 'SPARK' && p.kind !== 'FLASH' && p.kind !== 'BUBBLE' && p.kind !== 'RING') continue;
      const sx = Math.round(p.x - cameraX);
      if (sx < -30 || sx > INTERNAL_WIDTH + 30) continue;
      const sy = Math.round(p.y);
      const lifeRatio = Math.max(0, Math.min(1, p.life / p.maxLife));

      ctx.save();
      ctx.globalAlpha = lifeRatio;
      if (p.kind === 'FLASH') {
        const t = 1 - lifeRatio;
        const r = Math.max(4, Math.round((p.size + (p.endSize - p.size) * t) * 0.5));
        drawPixelPuff(ctx, sx, sy, r, p.color2, p.color);
        ctx.fillStyle = '#FFFFFF';
        const inner = Math.max(2, Math.round(r * 0.55));
        ctx.fillRect(sx - inner, sy - inner, inner * 2, inner * 2);
      } else if (p.kind === 'SPARK') {
        const sz = Math.max(1, Math.round(p.size));
        ctx.fillStyle = p.color;
        ctx.fillRect(sx, sy, sz, sz);
        // Tiny trailing pixel for fast-moving sparks
        if (Math.abs(p.vx) + Math.abs(p.vy) > 95) {
          ctx.globalAlpha = lifeRatio * 0.55;
          ctx.fillRect(sx - Math.sign(p.vx), sy - Math.sign(p.vy), 1, 1);
        }
      } else if (p.kind === 'BUBBLE') {
        const sz = Math.max(2, Math.round(p.size));
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1;
        ctx.strokeRect(sx - Math.floor(sz / 2), sy - Math.floor(sz / 2), sz, sz);
      } else if (p.kind === 'RING') {
        const r = Math.round(p.size * (1.5 - lifeRatio));
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        ctx.strokeRect(sx - r, sy - r, r * 2, r * 2);
      }
      ctx.restore();
    }
  }
}

/**
 * Draws a chunky 16-bit stepped round pixel puff (Metal Slug cloud aesthetic, zero anti-aliasing).
 */
function drawPixelPuff(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  mainColor: string,
  shadeColor: string
): void {
  if (r <= 2) {
    ctx.fillStyle = mainColor;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    return;
  }
  const inner = Math.max(1, Math.round(r * 0.65));
  // Lower/outer shadow ring for volume
  ctx.fillStyle = shadeColor;
  ctx.fillRect(cx - r, cy - inner, r * 2, inner * 2);
  ctx.fillRect(cx - inner, cy - r, inner * 2, r * 2);
  // Brighter upper-left puff body
  ctx.fillStyle = mainColor;
  const topR = Math.max(1, r - 1);
  const topInner = Math.max(1, Math.round(topR * 0.65));
  ctx.fillRect(cx - topR, cy - topInner - 1, topR * 2 - 1, topInner * 2);
  ctx.fillRect(cx - topInner, cy - topR, topInner * 2 - 1, topR * 2 - 1);
}
