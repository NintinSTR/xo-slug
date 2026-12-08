import {
  AssetKey,
  BOSS_PART_RECTS,
  DEEK_FRAMES,
  ENEMY_FRAMES,
  LoadedAssets,
  VFX_RECTS,
} from './assets';
import { findPart, getPartWorldRect } from './bosses';
import { GameEngine } from './engine';
import { BigBossEntity, EnemyEntity, MiniBossEntity } from './entities';
import {
  getDebugOutlineCanvas,
  getEnemySpritePlacement,
  getMiniBossTwinPlacement,
  SpritePlacement,
} from './hitbox';
import { GROUND_Y, INTERNAL_HEIGHT, INTERNAL_WIDTH, SpriteRect } from './types';

function drawGroundShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  groundY: number,
  radiusX: number,
  radiusY: number,
  alpha = 0.44
): void {
  if (radiusX <= 2 || radiusY <= 1 || alpha <= 0.02) return;
  ctx.save();
  ctx.fillStyle = `rgba(5, 7, 14, ${(alpha * 0.52).toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(Math.round(cx), Math.round(groundY), Math.round(radiusX), Math.round(radiusY), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(5, 7, 14, ${alpha.toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(
    Math.round(cx),
    Math.round(groundY),
    Math.round(radiusX * 0.72),
    Math.max(2, Math.round(radiusY * 0.65)),
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();
  ctx.restore();
}

function drawSpriteWithHitFlash(
  ctx: CanvasRenderingContext2D,
  normalImg: HTMLImageElement | HTMLCanvasElement,
  whiteImg: HTMLImageElement | HTMLCanvasElement | undefined,
  rect: SpriteRect,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  flipX: boolean,
  flashing: boolean
): void {
  drawSprite(ctx, normalImg, rect, dx, dy, dw, dh, flipX);
  if (flashing) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.55;
    drawSprite(ctx, normalImg, rect, dx, dy, dw, dh, flipX);
    if (whiteImg) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.25;
      drawSprite(ctx, whiteImg, rect, dx, dy, dw, dh, flipX);
    }
    ctx.restore();
  }
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | HTMLCanvasElement,
  rect: SpriteRect,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  flipX = false
): void {
  if (!img || img.width === 0) return;
  const rx = Math.round(dx);
  const ry = Math.round(dy);
  const rw = Math.round(dw);
  const rh = Math.round(dh);
  if (flipX) {
    ctx.save();
    ctx.translate(rx + rw, ry);
    ctx.scale(-1, 1);
    ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, rw, rh);
    ctx.restore();
  } else {
    ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, rx, ry, rw, rh);
  }
}

export function renderGameFrame(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  assets: LoadedAssets
): void {
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, INTERNAL_WIDTH, INTERNAL_HEIGHT);

  const sx =
    engine.shakeAmount > 0.2
      ? Math.round((Math.random() - 0.5) * engine.shakeAmount * 2)
      : 0;
  const sy =
    engine.shakeAmount > 0.2
      ? Math.round((Math.random() - 0.5) * engine.shakeAmount * 2)
      : 0;

  ctx.save();
  // Smooth camera zoom (intro zoom-out & boss death slow-mo zoom-in!)
  if (Math.abs(engine.cameraZoom - 1) > 0.002) {
    const fx = engine.cameraZoomFocusX;
    const fy = engine.cameraZoomFocusY;
    ctx.translate(fx, fy);
    ctx.scale(engine.cameraZoom, engine.cameraZoom);
    ctx.translate(-fx, -fy);
  }
  ctx.translate(sx, sy);

  // 1. Intact Single-Piece Seamless Looping Background (no horizontal slicing/tearing)
  drawSeamlessBackground(ctx, engine, assets);

  // 2. Floor Effects (ice sheen, frozen floor, conveyor, rug pull, L6 lava pit!)
  drawFloorEffects(ctx, engine);

  // 2b. Burnt wrecks, scorch marks & crate splinters on ground
  drawScorchMarks(ctx, engine);

  // 3. Boss Arena Platforms & Destructible Cover Crates & L2 Stuck Harpoons
  drawArenaPlatforms(ctx, engine);

  // 4. Red Candle / Ice Spike Hazards
  drawRedCandles(ctx, engine);

  // 5. VFX Telegraphs (Red ground landing circles + red aim lines!)
  drawTelegraphs(ctx, engine, assets);

  // 6. Hostage Chicks & Pickups
  drawHostages(ctx, engine, assets);
  drawPickups(ctx, engine, assets);

  // 7. Mini Boss & Articulated Multi-Part Big Boss
  if (engine.miniBoss) {
    drawMiniBoss(ctx, engine, engine.miniBoss, assets);
  }
  if (engine.bigBoss) {
    drawArticulatedBigBoss(ctx, engine, engine.bigBoss, assets);
  }

  // 8. Regular Enemies
  for (const e of engine.enemies) {
    drawEnemy(ctx, engine, e, assets);
  }

  // 9. XO Slug Tank (with subtle living engine rumble)
  if (engine.tank && engine.tank.active) {
    const t = engine.tank;
    const tx = Math.round(t.x - engine.cameraX);
    const engineRumble = Math.round(Math.sin(engine.worldTime * 16) * 0.8);
    const ty = Math.round(t.y) + engineRumble;
    ctx.save();
    if (t.facing < 0) {
      ctx.translate(tx + t.w, ty);
      ctx.scale(-1, 1);
      ctx.drawImage(assets.xoSlugTank, 0, 0, t.w, t.h);
      if (t.hitFlash > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.5;
        ctx.drawImage(assets.xoSlugTank, 0, 0, t.w, t.h);
      }
    } else {
      ctx.drawImage(assets.xoSlugTank, tx, ty, t.w, t.h);
      if (t.hitFlash > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.5;
        ctx.drawImage(assets.xoSlugTank, tx, ty, t.w, t.h);
      }
    }
    ctx.restore();

    if (!t.occupied && !t.dying && Math.floor(engine.worldTime * 4) % 2 === 0) {
      drawPixelLabel(ctx, 'HOP IN!', tx + t.w / 2, ty - 8, '#FF87A6');
    }
  }

  // 10. Player (Bigger, ultra-readable Deek!)
  drawPlayer(ctx, engine, assets);

  // 11. Projectiles, Grenades, Lasers
  drawProjectiles(ctx, engine, assets);
  drawGrenades(ctx, engine, assets);
  drawLasers(ctx, engine);

  // 12. Crashing Flying Enemies, Falling Drone Bear Riders, Screaming Bear Bodies, Broken Boss Parts, VFX & Particles!
  drawCrashingCrafts(ctx, engine, assets);
  drawFallingDroneBears(ctx, engine, assets);
  drawScreamingBodies(ctx, engine, assets);
  drawBrokenParts(ctx, engine, assets);
  drawVfxSprites(ctx, engine, assets);
  engine.particlePool.draw(ctx, engine.cameraX, engine.worldTime);

  // 13. Weather, Atmospheric Overlays & Rage Red Lighting!
  drawAtmosphericOverlays(ctx, engine);

  // 14. Optional Green Alpha-Mask Hitbox Debug View (toggle with H key, hidden by default)
  if (engine.debugHitboxes) {
    drawDebugHitboxes(ctx, engine, assets);
  }

  // 15. In-world Announcer Popups & Exact-Impact Damage Numbers
  drawPopups(ctx, engine);
  drawDamageNumbers(ctx, engine);

  ctx.restore();

  if (engine.debugHitboxes) {
    ctx.save();
    ctx.fillStyle = 'rgba(9, 10, 16, 0.78)';
    ctx.fillRect(6, INTERNAL_HEIGHT - 16, 118, 11);
    ctx.strokeStyle = '#00FF55';
    ctx.lineWidth = 1;
    ctx.strokeRect(6.5, INTERNAL_HEIGHT - 15.5, 117, 10);
    ctx.font = 'bold 6px "Press Start 2P", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#00FF55';
    ctx.fillText('HITBOX DEBUG [H]', 10, INTERNAL_HEIGHT - 10);
    ctx.restore();
  }

  // 16. Crisp White Screen Flash on Boss Death Freeze / Final Explosion!
  if (engine.whiteFlashAlpha > 0.01) {
    ctx.save();
    ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, engine.whiteFlashAlpha).toFixed(2)})`;
    ctx.fillRect(0, 0, INTERNAL_WIDTH, INTERNAL_HEIGHT);
    ctx.restore();
  }
}

function drawTiledBgImage(
  ctx: CanvasRenderingContext2D,
  bgImg: HTMLImageElement | HTMLCanvasElement | undefined,
  scrollX: number
): void {
  if (!bgImg || bgImg.width <= 0 || bgImg.height <= 0) return;
  const scale = INTERNAL_HEIGHT / bgImg.height;
  const tileW = Math.max(INTERNAL_WIDTH, Math.round(bgImg.width * scale));
  if (!Number.isFinite(tileW) || tileW <= 0) return;

  const rawOffset = Math.floor(scrollX);
  const offset = ((rawOffset % tileW) + tileW) % tileW;

  const margin = 80;
  let drawX = -offset;
  if (drawX > -margin) {
    drawX -= tileW;
  }
  let guard = 0;
  while (drawX < INTERNAL_WIDTH + margin && guard++ < 8) {
    ctx.drawImage(bgImg, 0, 0, bgImg.width, bgImg.height, drawX, 0, tileW, INTERNAL_HEIGHT);
    drawX += tileW;
  }
}

function drawSeamlessBackground(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  assets: LoadedAssets
): void {
  // Overscan backdrop so screen shake or boss zoom-out never exposes blank edges
  ctx.fillStyle = '#0D0F18';
  ctx.fillRect(-80, -48, INTERNAL_WIDTH + 160, INTERNAL_HEIGHT + 96);

  const bgImg = assets.images[engine.level.bgKey as AssetKey];
  const scrollSpeed = 0.65;
  const skyDrift = engine.level.envEffect === 'SKY_WIND' ? engine.worldTime * 36 : 0;
  drawTiledBgImage(ctx, bgImg, (engine.cameraX + skyDrift) * scrollSpeed);

  // Smooth fade from previous wave background in Endless Run (no loading screen!)
  if (engine.prevBgKey && engine.bgFadeAlpha > 0.01) {
    const prevImg = assets.images[engine.prevBgKey];
    if (prevImg && prevImg.width > 0) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, engine.bgFadeAlpha));
      drawTiledBgImage(ctx, prevImg, engine.cameraX * scrollSpeed);
      ctx.restore();
    }
  }

  // Crisp subtle floor grounding strip (extended for zoom/shake overscan)
  ctx.fillStyle = 'rgba(8, 10, 16, 0.34)';
  ctx.fillRect(-80, GROUND_Y, INTERNAL_WIDTH + 160, INTERNAL_HEIGHT - GROUND_Y + 48);
}

function drawFloorEffects(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.fillRect(0, GROUND_Y, INTERNAL_WIDTH, 2);

  // Level 4 Tundra Ice / Ice Bear Colossus Frozen Floor!
  const extraFreeze = (engine.bigBoss?.frozenFloorTimer ?? 0) > 0;
  if (engine.level.envEffect === 'ICE_BLIZZARD' || extraFreeze) {
    ctx.fillStyle = extraFreeze ? 'rgba(24, 218, 235, 0.55)' : 'rgba(24, 218, 235, 0.22)';
    ctx.fillRect(0, GROUND_Y - (extraFreeze ? 2 : 0), INTERNAL_WIDTH, extraFreeze ? 8 : 5);
    if (extraFreeze) {
      ctx.fillStyle = '#FFFFFF';
      for (let x = 8; x < INTERNAL_WIDTH; x += 28) {
        ctx.fillRect(x, GROUND_Y, 10, 1);
      }
    }
  }

  // Level 6 Conveyor Chevrons in Travel B
  if (engine.level.envEffect === 'VOLCANO' && engine.section === 'TRAVEL_B') {
    const shift = Math.floor(engine.worldTime * 48) % 24;
    ctx.fillStyle = '#FF9500';
    for (let x = -shift; x < INTERNAL_WIDTH; x += 24) {
      ctx.fillRect(x, GROUND_Y + 4, 8, 2);
      ctx.fillRect(x + 2, GROUND_Y + 2, 4, 6);
    }
  }

  // Level 6 Rug Lord Arena: Bubbling Lava Pit on Left Edge!
  if (engine.bigBoss && engine.bigBoss.levelId === 6 && !engine.bigBoss.defeated) {
    const pitW = Math.max(0, Math.round(engine.bigBoss.lavaPitLeftX - engine.cameraX));
    if (pitW > 0) {
      ctx.fillStyle = '#7F1D1D';
      ctx.fillRect(0, GROUND_Y - 2, pitW, INTERNAL_HEIGHT - GROUND_Y + 2);
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(0, GROUND_Y, pitW - 2, 8);
      ctx.fillStyle = '#FF9500';
      const wave = Math.floor(engine.worldTime * 10) % 6;
      for (let lx = 2; lx < pitW - 6; lx += 10) {
        ctx.fillRect(lx, GROUND_Y - 1 + ((lx + wave) % 3), 6, 3);
      }
      if (Math.floor(engine.worldTime * 4) % 2 === 0) {
        drawPixelLabel(ctx, 'LAVA', pitW / 2, GROUND_Y - 10, '#FF9500');
      }
    }
  }

  // Level 6 Rug Lord RUG PULL Carpet!
  if (engine.bigBoss?.rugPullActive) {
    const shift = Math.floor(Math.abs(engine.rugPullOffset) * 1.6) % 20;
    ctx.fillStyle = '#B91C1C';
    ctx.fillRect(0, GROUND_Y - 3, INTERNAL_WIDTH, 9);
    ctx.fillStyle = '#FFD43B';
    for (let x = -shift; x < INTERNAL_WIDTH; x += 20) {
      ctx.fillRect(x, GROUND_Y - 2, 10, 2);
      ctx.fillRect(x + 4, GROUND_Y + 3, 10, 2);
    }
  }
}

function drawArenaPlatforms(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
  for (const pl of engine.platforms) {
    const sx = Math.round(pl.x - engine.cameraX);
    const sy = Math.round(pl.y);

    if (pl.kind === 'STEEL') {
      // Tactical steel girder platform
      ctx.fillStyle = '#090A10';
      ctx.fillRect(sx - 1, sy - 1, pl.w + 2, pl.h + 2);
      ctx.fillStyle = '#475569';
      ctx.fillRect(sx, sy, pl.w, pl.h);
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(sx, sy, pl.w, 3);
      ctx.fillStyle = '#D0FA49';
      for (let rx = sx + 6; rx < sx + pl.w - 6; rx += 14) {
        ctx.fillRect(rx, sy + 4, 4, 2);
      }
    } else if (pl.kind === 'CRATE') {
      // Destructible cover crate with battle-damage cracks!
      ctx.fillStyle = '#090A10';
      ctx.fillRect(sx - 1, sy - 1, pl.w + 2, pl.h + 2);
      ctx.fillStyle = '#92400E';
      ctx.fillRect(sx, sy, pl.w, pl.h);
      ctx.fillStyle = '#D97706';
      ctx.fillRect(sx + 2, sy + 2, pl.w - 4, pl.h - 4);
      ctx.fillStyle = '#78350F';
      ctx.fillRect(sx + 3, sy + Math.floor(pl.h / 2) - 1, pl.w - 6, 2);
      ctx.fillRect(sx + Math.floor(pl.w / 2) - 1, sy + 3, 2, pl.h - 6);
      if (pl.hp < pl.maxHp * 0.55) {
        ctx.fillStyle = '#090A10';
        ctx.fillRect(sx + 6, sy + 6, 8, 2);
        ctx.fillRect(sx + 10, sy + 8, 2, 8);
      }
      if (pl.hitFlash > 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.fillRect(sx, sy, pl.w, pl.h);
      }
    } else if (pl.kind === 'HARPOON') {
      // L2 Whale Harpoon stuck in wall (temporary jumpable platform!)
      const blinkOut = (pl.life ?? 9) < 2 && Math.floor(engine.worldTime * 14) % 2 === 0;
      if (blinkOut) continue;
      ctx.fillStyle = '#090A10';
      ctx.fillRect(sx, sy - 1, pl.w + 2, pl.h + 2);
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(sx, sy + 2, pl.w - 6, 5);
      ctx.fillStyle = '#FF9500';
      ctx.fillRect(sx + pl.w - 8, sy, 8, 9);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(sx + 2, sy + 2, pl.w - 10, 2);
    }
  }
}

function drawTelegraphs(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  assets: LoadedAssets
): void {
  const vfxSheet = assets.images.vfx;
  if (!vfxSheet || vfxSheet.width === 0) return;

  for (const t of engine.telegraphs) {
    const pulse = Math.floor(engine.worldTime * 20) % 2 === 0;
    ctx.save();
    ctx.globalAlpha = pulse ? 0.92 : 0.58;

    if (t.kind === 'GROUND_CIRCLE') {
      const sx = Math.round(t.x - engine.cameraX);
      const sy = Math.round(t.y);
      const r = t.radius ?? 30;
      // Squashed ellipse on floor using VFX sheet warning circle!
      drawSprite(
        ctx,
        vfxSheet,
        VFX_RECTS.warningCircleBig,
        sx - r,
        sy - r * 0.42,
        r * 2,
        r * 0.84,
        false
      );
      if (t.label && pulse) {
        drawPixelLabel(ctx, t.label, sx, sy - 18, '#EF4444');
      }
    } else if (t.kind === 'AIM_LINE' && t.x2 !== undefined && t.y2 !== undefined) {
      const x1 = Math.round(t.x - engine.cameraX);
      const y1 = Math.round(t.y);
      const x2 = Math.round(t.x2 - engine.cameraX);
      const y2 = Math.round(t.y2);
      const dx = x2 - x1;
      const dy = y2 - y1;
      const dist = Math.max(12, Math.hypot(dx, dy));
      const ang = Math.atan2(dy, dx);

      ctx.translate(x1, y1);
      ctx.rotate(ang);
      ctx.drawImage(
        vfxSheet,
        VFX_RECTS.warningAimLine.x,
        VFX_RECTS.warningAimLine.y,
        VFX_RECTS.warningAimLine.w,
        VFX_RECTS.warningAimLine.h,
        0,
        -4,
        dist,
        8
      );
      // Pulsing target reticle at tip
      ctx.drawImage(
        vfxSheet,
        VFX_RECTS.warningCircleSmall.x,
        VFX_RECTS.warningCircleSmall.y,
        VFX_RECTS.warningCircleSmall.w,
        VFX_RECTS.warningCircleSmall.h,
        dist - 12,
        -12,
        24,
        24
      );
    }

    ctx.restore();
  }
}

// Reusable offscreen buffers for Level 4 Ice Bear Colossus composite 1px outer silhouette outline & arm shading
const L4_COMP_W = 340;
const L4_COMP_H = 260;
const L4_PAD_X = 85;
const L4_PAD_Y = 52;
let l4CompCanvas: HTMLCanvasElement | null = null;
let l4CompCtx: CanvasRenderingContext2D | null = null;
let l4OutlineMark: Uint8Array | null = null;
let l4ArmShadeCanvas: HTMLCanvasElement | null = null;
let l4ArmShadeCtx: CanvasRenderingContext2D | null = null;

function getL4CompositeBuffer(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  if (!l4CompCanvas) {
    l4CompCanvas = document.createElement('canvas');
    l4CompCanvas.width = L4_COMP_W;
    l4CompCanvas.height = L4_COMP_H;
    l4CompCtx = l4CompCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (!l4CompCtx) return null;
  l4CompCtx.clearRect(0, 0, L4_COMP_W, L4_COMP_H);
  l4CompCtx.imageSmoothingEnabled = false;
  return { canvas: l4CompCanvas, ctx: l4CompCtx };
}

function drawL4ArmShaded(
  targetCtx: CanvasRenderingContext2D,
  normalImg: CanvasImageSource,
  rect: { x: number; y: number; w: number; h: number },
  ox: number,
  oy: number,
  dw: number,
  dh: number,
  isBackArm: boolean
): void {
  if (typeof document === 'undefined' || dw <= 0 || dh <= 0) {
    targetCtx.drawImage(normalImg, rect.x, rect.y, rect.w, rect.h, ox, oy, dw, dh);
    return;
  }
  if (!l4ArmShadeCanvas) {
    l4ArmShadeCanvas = document.createElement('canvas');
    l4ArmShadeCanvas.width = 128;
    l4ArmShadeCanvas.height = 128;
    l4ArmShadeCtx = l4ArmShadeCanvas.getContext('2d');
  }
  if (!l4ArmShadeCtx) {
    targetCtx.drawImage(normalImg, rect.x, rect.y, rect.w, rect.h, ox, oy, dw, dh);
    return;
  }
  if (l4ArmShadeCanvas.width < dw + 2 || l4ArmShadeCanvas.height < dh + 2) {
    l4ArmShadeCanvas.width = Math.max(128, dw + 4);
    l4ArmShadeCanvas.height = Math.max(128, dh + 4);
    l4ArmShadeCtx = l4ArmShadeCanvas.getContext('2d');
    if (!l4ArmShadeCtx) {
      targetCtx.drawImage(normalImg, rect.x, rect.y, rect.w, rect.h, ox, oy, dw, dh);
      return;
    }
  }

  const sctx = l4ArmShadeCtx;
  sctx.globalCompositeOperation = 'source-over';
  sctx.clearRect(0, 0, dw + 2, dh + 2);
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(normalImg, rect.x, rect.y, rect.w, rect.h, 0, 0, dw, dh);

  // Match torso top-down lighting: subtle top highlight, darker underside
  sctx.globalCompositeOperation = 'source-atop';
  const grad = sctx.createLinearGradient(0, 0, 0, dh);
  grad.addColorStop(0, 'rgba(220, 245, 255, 0.16)');
  grad.addColorStop(0.42, 'rgba(255, 255, 255, 0)');
  grad.addColorStop(1, 'rgba(8, 18, 32, 0.24)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, dw, dh);

  // Darken far arm behind torso (~15%) so it reads naturally as the back arm
  if (isBackArm) {
    sctx.fillStyle = 'rgba(8, 16, 30, 0.16)';
    sctx.fillRect(0, 0, dw, dh);
  }
  sctx.globalCompositeOperation = 'source-over';

  targetCtx.drawImage(l4ArmShadeCanvas, 0, 0, dw, dh, ox, oy, dw, dh);
}

function drawL4ShoulderJoint(
  targetCtx: CanvasRenderingContext2D,
  px: number,
  py: number,
  isBackArm: boolean
): void {
  const r = isBackArm ? 9.5 : 10.5;
  targetCtx.save();
  targetCtx.fillStyle = '#0D1521';
  targetCtx.beginPath();
  targetCtx.arc(px, py, r, 0, Math.PI * 2);
  targetCtx.fill();
  targetCtx.fillStyle = isBackArm ? '#1B2A3C' : '#253950';
  targetCtx.beginPath();
  targetCtx.arc(px, py - 1, r * 0.68, 0, Math.PI * 2);
  targetCtx.fill();
  targetCtx.fillStyle = '#0A1019';
  targetCtx.beginPath();
  targetCtx.arc(px, py, r * 0.34, 0, Math.PI * 2);
  targetCtx.fill();
  targetCtx.restore();
}

function drawL4BrokenShoulderStub(
  targetCtx: CanvasRenderingContext2D,
  px: number,
  py: number,
  isBackArm: boolean,
  worldTime: number
): void {
  const dir = isBackArm ? 1 : -1;
  targetCtx.save();
  targetCtx.translate(px, py);

  // Dark recessed socket cavity behind broken collar
  targetCtx.fillStyle = '#0A1019';
  targetCtx.beginPath();
  targetCtx.arc(0, 0, 11, 0, Math.PI * 2);
  targetCtx.fill();

  // Cracked armored steel shoulder collar stub
  targetCtx.fillStyle = isBackArm ? '#26384B' : '#354D66';
  targetCtx.beginPath();
  targetCtx.moveTo(-dir * 8, -9);
  targetCtx.lineTo(dir * 5, -8);
  targetCtx.lineTo(dir * 9, -2);
  targetCtx.lineTo(dir * 6, 3);
  targetCtx.lineTo(dir * 10, 7);
  targetCtx.lineTo(dir * 2, 10);
  targetCtx.lineTo(-dir * 7, 8);
  targetCtx.closePath();
  targetCtx.fill();

  // Top highlight rim on the broken collar
  targetCtx.fillStyle = isBackArm ? '#445F7A' : '#6585A6';
  targetCtx.fillRect(-dir * 5 - 2, -8, 8, 2);

  // Dark torn inner joint opening
  targetCtx.fillStyle = '#0F1824';
  targetCtx.beginPath();
  targetCtx.ellipse(dir * 4, 1, 5, 6.5, 0, 0, Math.PI * 2);
  targetCtx.fill();

  // Frayed broken wires hanging from socket
  targetCtx.strokeStyle = '#18DAEB';
  targetCtx.lineWidth = 1.5;
  targetCtx.beginPath();
  targetCtx.moveTo(dir * 3, 2);
  targetCtx.lineTo(dir * 9, 8 + Math.sin(worldTime * 11) * 1.4);
  targetCtx.stroke();

  targetCtx.strokeStyle = '#F59E0B';
  targetCtx.beginPath();
  targetCtx.moveTo(dir * 4, -2);
  targetCtx.lineTo(dir * 11, 3 + Math.cos(worldTime * 13) * 1.2);
  targetCtx.stroke();

  // Periodic crisp electrical spark flare at the broken socket
  const sparkCycle = Math.floor(worldTime * 16 + (isBackArm ? 3 : 0)) % 6;
  if (sparkCycle === 0 || sparkCycle === 1) {
    targetCtx.fillStyle = sparkCycle === 0 ? '#E0F7FF' : '#38BDF8';
    targetCtx.fillRect(Math.round(dir * 8 - 1), 2, 3, 3);
    targetCtx.fillStyle = '#FACC15';
    targetCtx.fillRect(Math.round(dir * 10), 6, 2, 2);
  }

  targetCtx.restore();
}

// Adds a crisp 1px dark navy (#1B2A3A) outline ONLY on the outer silhouette of the combined Level 4 boss
function applyOuterOutline1px(
  offCtx: CanvasRenderingContext2D,
  w: number,
  h: number,
  r: number,
  g: number,
  b: number
): void {
  const img = offCtx.getImageData(0, 0, w, h);
  const d = img.data;
  const total = w * h;
  if (!l4OutlineMark || l4OutlineMark.length !== total) {
    l4OutlineMark = new Uint8Array(total);
  } else {
    l4OutlineMark.fill(0);
  }

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (d[(row + x) * 4 + 3] >= 110) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX) return;

  const x0 = Math.max(1, minX - 1);
  const y0 = Math.max(1, minY - 1);
  const x1 = Math.min(w - 2, maxX + 1);
  const y1 = Math.min(h - 2, maxY + 1);

  for (let y = y0; y <= y1; y++) {
    const row = y * w;
    for (let x = x0; x <= x1; x++) {
      const idx = row + x;
      if (d[idx * 4 + 3] >= 24) continue;
      if (
        d[(idx - 1) * 4 + 3] >= 110 ||
        d[(idx + 1) * 4 + 3] >= 110 ||
        d[(idx - w) * 4 + 3] >= 110 ||
        d[(idx + w) * 4 + 3] >= 110
      ) {
        l4OutlineMark[idx] = 1;
      }
    }
  }

  for (let y = y0; y <= y1; y++) {
    const row = y * w;
    for (let x = x0; x <= x1; x++) {
      const idx = row + x;
      if (l4OutlineMark[idx]) {
        const p = idx * 4;
        d[p] = r;
        d[p + 1] = g;
        d[p + 2] = b;
        d[p + 3] = 255;
      }
    }
  }

  offCtx.putImageData(img, 0, 0);
}

function drawArticulatedBigBoss(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  boss: BigBossEntity,
  assets: LoadedAssets
): void {
  const normalImg = assets.images[boss.sheet];
  const whiteImg = assets.whiteMasks[boss.sheet] ?? normalImg;
  if (!normalImg || normalImg.width === 0) return;

  // L2 Liquidator Whale submerged under water: draw dark swimming shadow on water surface!
  if (boss.submerged) {
    const sx = Math.round(boss.submergeX - engine.cameraX);
    ctx.save();
    ctx.fillStyle = 'rgba(7, 14, 28, 0.72)';
    ctx.fillRect(sx - 46, GROUND_Y - 6, 92, 10);
    ctx.fillStyle = '#18DAEB';
    const ripple = Math.sin(engine.worldTime * 14) * 6;
    ctx.fillRect(sx - 34 + ripple, GROUND_Y - 8, 68, 2);
    ctx.restore();
    return;
  }

  const introOffset =
    engine.section === 'BIG_BOSS_INTRO' && boss.levelId === 6
      ? Math.round((1 - boss.wallSmashProgress) * 165)
      : 0;

  // Soft dark ground shadow directly beneath every big boss on GROUND_Y (scales with jump/flight altitude!)
  const bossCenterX = boss.x + boss.w * 0.52 - engine.cameraX + introOffset;
  const altitude = Math.max(0, GROUND_Y - (boss.y + boss.h));
  const altScale = Math.max(0.42, 1 - altitude / 210);
  const baseRadiusX = boss.levelId === 5 ? boss.w * 0.44 : boss.w * 0.48;
  const baseRadiusY = boss.levelId === 5 ? 8 : 11;
  drawGroundShadow(
    ctx,
    bossCenterX,
    GROUND_Y + 1,
    baseRadiusX * altScale,
    baseRadiusY * altScale,
    (boss.levelId === 5 ? 0.34 : 0.48) * altScale
  );

  // Sort parts by zIndex so layering is always exact
  const orderedParts = [...boss.parts].sort((a, b) => a.zIndex - b.zIndex);

  // Level 4 Ice Bear Colossus renders into a reusable offscreen composite so we can apply
  // a crisp 1px dark navy (#1B2A3A) outline ONLY around the outer silhouette of the entire boss.
  const isL4 = boss.levelId === 4;
  const l4Buf = isL4 ? getL4CompositeBuffer() : null;
  const drawCtx = l4Buf ? l4Buf.ctx : ctx;
  const compOriginX = l4Buf ? Math.round(boss.x - engine.cameraX) + introOffset - L4_PAD_X : 0;
  const compOriginY = l4Buf ? Math.round(boss.y) - L4_PAD_Y : 0;

  drawCtx.save();
  if (l4Buf) {
    drawCtx.translate(-compOriginX, -compOriginY);
  }
  // Visual-only subtle body shaking when boss is critically damaged (< 40% HP) or during slow-mo death chain
  const hpRatio = boss.hp / Math.max(1, boss.maxHp);
  if ((!boss.defeated && hpRatio < 0.4) || (boss.defeated && boss.defeatStep === 'CHAIN')) {
    const amp = boss.defeated ? 2.2 : 1.35;
    const dmgShakeX = Math.round(Math.sin(engine.worldTime * 48) * amp);
    const dmgShakeY = Math.round(Math.cos(engine.worldTime * 55) * (amp * 0.8));
    drawCtx.translate(dmgShakeX, dmgShakeY);
  }
  // Whole-rig tilt (Zeppelin banking or crashing/collapsing boss tilt during defeat)
  if (Math.abs(boss.tiltAngle) > 0.002) {
    const cx = Math.round(boss.x + boss.w * 0.5 - engine.cameraX) + introOffset;
    const cy = Math.round(boss.y + boss.h * 0.5);
    drawCtx.translate(cx, cy);
    drawCtx.rotate(boss.tiltAngle);
    drawCtx.translate(-cx, -cy);
  }
  // Dramatic downward collapse squash during final boom & sink!
  const collapse = boss.defeated ? boss.collapseProgress ?? 0 : 0;
  if (collapse > 0.01) {
    const bx = Math.round(boss.x + boss.w * 0.5 - engine.cameraX) + introOffset;
    const by = Math.round(boss.y + boss.h);
    drawCtx.translate(bx, by);
    drawCtx.scale(1 + collapse * 0.1, Math.max(0.68, 1 - collapse * 0.24));
    drawCtx.translate(-bx, -by);
  }

  for (const part of orderedParts) {
    const isL4Arm = isL4 && (part.id === 'freezeArm' || part.id === 'fistArm');
    const isL4BackArm = isL4 && part.id === 'fistArm';

    // When a Level 4 arm is broken, keep a smoking, sparking broken shoulder stub at the live joint
    if (isL4Arm && part.destroyed) {
      const stubX = Math.round(boss.x + part.anchorX + part.offsetX - engine.cameraX) + introOffset;
      const stubY = Math.round(boss.y + part.anchorY + part.offsetY);
      drawL4BrokenShoulderStub(drawCtx, stubX, stubY, isL4BackArm, engine.worldTime);
      continue;
    }

    if (!part.visible) continue;

    const flashHit = !part.destroyed && part.hitFlash > 0;
    // Local per-part hit shake + physical bullet hit jolt (keep Level 4 arms pinned to shoulder socket!)
    const partShakeX = !isL4Arm && flashHit ? Math.round(Math.sin(engine.worldTime * 95 + part.zIndex * 2.1) * 1.8) : 0;
    const partShakeY = !isL4Arm && flashHit ? Math.round(Math.cos(engine.worldTime * 110 + part.zIndex * 1.7) * 1.4) : 0;

    const px =
      Math.round(boss.x + part.anchorX + part.offsetX + (isL4Arm ? 0 : (part.hitJoltX ?? 0)) - engine.cameraX) +
      introOffset +
      partShakeX;
    const py = Math.round(boss.y + part.anchorY + part.offsetY + (isL4Arm ? 0 : (part.hitJoltY ?? 0))) + partShakeY;
    const totalAngle = part.angle + (part.hitJoltAngle ?? 0);

    // Draw dark shoulder joint circle directly under each Level 4 arm shoulder pad so background never shows through
    if (isL4Arm) {
      drawL4ShoulderJoint(drawCtx, px, py, isL4BackArm);
    }

    drawCtx.save();
    drawCtx.translate(px, py);
    if (totalAngle !== 0) drawCtx.rotate(totalAngle);
    drawCtx.scale(part.flipX ? -part.scaleX : part.scaleX, part.scaleY);

    const ox = -Math.round(part.drawW * part.pivotX);
    const oy = -Math.round(part.drawH * part.pivotY);
    const dw = Math.round(part.drawW);
    const dh = Math.round(part.drawH);

    // Always draw parts with their real colors (Level 4 arms get directional lighting & back-arm depth shading)
    if (isL4Arm) {
      drawL4ArmShaded(drawCtx, normalImg, part.rect, ox, oy, dw, dh, isL4BackArm);
    } else {
      drawCtx.drawImage(
        normalImg,
        part.rect.x,
        part.rect.y,
        part.rect.w,
        part.rect.h,
        ox,
        oy,
        dw,
        dh
      );
    }

    // Short crisp hit flash ONLY when struck
    if (flashHit) {
      drawCtx.save();
      drawCtx.globalCompositeOperation = 'lighter';
      drawCtx.globalAlpha = 0.52;
      drawCtx.drawImage(
        normalImg,
        part.rect.x,
        part.rect.y,
        part.rect.w,
        part.rect.h,
        ox,
        oy,
        dw,
        dh
      );
      if (whiteImg !== normalImg) {
        drawCtx.globalCompositeOperation = 'source-over';
        drawCtx.globalAlpha = 0.24;
        drawCtx.drawImage(
          whiteImg,
          part.rect.x,
          part.rect.y,
          part.rect.w,
          part.rect.h,
          ox,
          oy,
          dw,
          dh
        );
      }
      drawCtx.restore();
    }

    // Subtle pulsing glowing highlights on eyes, energy cores, and status lights (preserves real sprite colors!)
    const glowPulse = 0.45 + 0.55 * Math.sin(engine.worldTime * (boss.rageMode ? 11 : 5.5));
    if (part.id === 'body' || part.id === 'gondola' || part.id === 'torso') {
      const blinkOn = Math.floor(engine.worldTime * (boss.rageMode ? 12 : 4)) % 2 === 0;
      if (blinkOn) {
        drawCtx.fillStyle = boss.rageMode ? '#EF4444' : '#D0FA49';
        drawCtx.fillRect(ox + 10, oy + 8, 3, 3);
      }
    }
    if (part.id === 'vaultCore' && part.coreOpen) {
      drawCtx.save();
      drawCtx.globalCompositeOperation = 'lighter';
      drawCtx.globalAlpha = 0.28 + glowPulse * 0.28;
      drawCtx.fillStyle = '#18DAEB';
      drawCtx.beginPath();
      drawCtx.arc(ox + dw * 0.5, oy + dh * 0.5, Math.min(dw, dh) * 0.34, 0, Math.PI * 2);
      drawCtx.fill();
      drawCtx.restore();
    } else if (boss.levelId === 4 && part.id === 'head') {
      drawCtx.save();
      drawCtx.globalCompositeOperation = 'lighter';
      drawCtx.globalAlpha = 0.22 + glowPulse * 0.3;
      drawCtx.fillStyle = boss.rageMode ? '#EF4444' : '#18DAEB';
      drawCtx.beginPath();
      drawCtx.arc(ox + dw * 0.52, oy + dh * 0.44, 5.5, 0, Math.PI * 2);
      drawCtx.fill();
      drawCtx.restore();
    } else if (boss.levelId === 6 && part.id === 'head') {
      drawCtx.save();
      drawCtx.globalCompositeOperation = 'lighter';
      drawCtx.globalAlpha = 0.25 + glowPulse * 0.32;
      drawCtx.fillStyle = '#EF4444';
      drawCtx.beginPath();
      drawCtx.arc(ox + dw * 0.62, oy + dh * 0.45, 5, 0, Math.PI * 2);
      drawCtx.fill();
      drawCtx.restore();
    } else if (boss.levelId === 1 && part.id === 'eyes') {
      drawCtx.save();
      drawCtx.globalCompositeOperation = 'lighter';
      drawCtx.globalAlpha = 0.22 + glowPulse * 0.28;
      drawCtx.fillStyle = '#EF4444';
      drawCtx.beginPath();
      drawCtx.arc(ox + dw * 0.34, oy + dh * 0.28, 4, 0, Math.PI * 2);
      drawCtx.arc(ox + dw * 0.68, oy + dh * 0.24, 4, 0, Math.PI * 2);
      drawCtx.fill();
      drawCtx.restore();
    }

    drawCtx.restore();
  }

  drawCtx.restore();

  // Apply 1px dark navy (#1B2A3A) outline ONLY on the outer silhouette of the Level 4 boss and blit
  if (l4Buf) {
    applyOuterOutline1px(l4Buf.ctx, L4_COMP_W, L4_COMP_H, 27, 42, 58);
    ctx.drawImage(l4Buf.canvas, compOriginX, compOriginY);
  }

  // Draw crisp mini HP bars ONLY for 1.5s after a destructible part is hit (with smooth fade-out)
  if (!boss.defeated && engine.section === 'BIG_BOSS') {
    for (const part of orderedParts) {
      if (!part.visible || part.destroyed) continue;
      const wr = getPartWorldRect(boss, part);
      const sx = Math.round(wr.x - engine.cameraX) + introOffset;
      const sy = Math.round(wr.y);

      const barTimer = part.hpBarTimer ?? 0;
      if (part.destructible && part.maxHp > 0 && barTimer > 0) {
        const bw = Math.max(24, Math.min(44, Math.round(wr.w * 0.55)));
        const bx = Math.max(4, Math.min(INTERNAL_WIDTH - bw - 4, Math.round(sx + (wr.w - bw) / 2)));
        const by = Math.max(28, sy - 7);
        const ratio = Math.max(0, part.hp / part.maxHp);
        const alpha = Math.min(1, barTimer / 0.5);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#090A10';
        ctx.fillRect(bx - 1, by - 1, bw + 2, 5);
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(bx, by, bw, 3);
        ctx.fillStyle = ratio > 0.5 ? '#FF9500' : '#EF4444';
        ctx.fillRect(bx, by, Math.round(bw * ratio), 3);
        ctx.restore();
      }

      // Glowing weak-point brackets whenever a Core is OPEN for 2x damage!
      if (part.isCore && part.coreOpen) {
        const pulse = Math.floor(engine.worldTime * 14) % 2 === 0;
        ctx.strokeStyle = pulse ? '#D0FA49' : '#FF87A6';
        ctx.lineWidth = 2;
        ctx.strokeRect(sx + 1, sy + 1, Math.max(4, Math.round(wr.w - 2)), Math.max(4, Math.round(wr.h - 2)));
      }
    }
  }

  // L6 Rug Lord Defeat Special: Suited bear pilot ejects using actual parachute sprite + XO logo in smoke!
  if (boss.levelId === 6 && boss.defeated && (boss.defeatStep === 'SINK' || boss.defeatStep === 'DONE')) {
    const px = Math.round(boss.pilotParachuteX - engine.cameraX);
    const py = Math.round(boss.pilotParachuteY);
    const chuteRect = BOSS_PART_RECTS.L6.pilotParachute[Math.floor(engine.worldTime * 5) % 2];
    drawSprite(ctx, assets.images.bossParts6, chuteRect, px - 18, py - 24, 36, 48, false);
    drawPixelLabel(ctx, 'CURSE YOU DEEK!', px, py - 28, '#FF87A6');

    if (engine.xoSmokeAlpha > 0.05 && assets.images.logo.width > 0) {
      ctx.save();
      ctx.globalAlpha = engine.xoSmokeAlpha;
      const lw = 170;
      const lh = 46;
      const lx = Math.round((INTERNAL_WIDTH - lw) / 2);
      const ly = 54;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(lx - 10, ly - 8, lw + 20, lh + 16);
      ctx.strokeStyle = '#FF87A6';
      ctx.lineWidth = 3;
      ctx.strokeRect(lx - 10, ly - 8, lw + 20, lh + 16);
      ctx.drawImage(assets.images.logo, lx, ly, lw, lh);
      ctx.restore();
    }
  }
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  assets: LoadedAssets
): void {
  const p = engine.player;
  if (p.dead || p.inTank) return;

  if (p.invulnTimer > 0 && Math.floor(engine.worldTime * 18) % 2 === 0) {
    return;
  }

  const sheet = assets.images.deek;
  const px = Math.round(p.x - engine.cameraX);
  const py = Math.round(p.y);

  // Ground shadow directly beneath feet
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillRect(px + 2, p.onGround ? py + p.h - 2 : GROUND_Y - 2, p.w - 4, 4);

  // Slightly larger, ultra-crisp Deek proportions (~20% bigger for instant readability!)
  let frame: SpriteRect = DEEK_FRAMES.idle[0];
  let drawW = 50;
  let drawH = 50;
  let offX = -11;
  let offY = -4;

  if (p.victoryPose) {
    frame = DEEK_FRAMES.victoryFull;
    drawW = 56;
    drawH = 60;
    offX = -14;
    offY = -14;
  } else if (p.hurtTimer > 0) {
    frame = DEEK_FRAMES.hurt;
  } else if (p.throwTimer > 0) {
    const idx = p.throwTimer > 0.12 ? 0 : 1;
    frame = DEEK_FRAMES.throw[idx];
  } else if (p.sliding) {
    frame = DEEK_FRAMES.crouchShoot;
    drawW = 56;
    drawH = 34;
    offX = -14;
    offY = -5;
  } else if (p.crouching) {
    frame = DEEK_FRAMES.crouchShoot;
    drawW = 56;
    drawH = 35;
    offX = -13;
    offY = -6;
  } else if (!p.onGround) {
    if (p.shootAnimTimer > 0) {
      const idx = Math.floor(engine.worldTime * 16) % DEEK_FRAMES.jumpShoot.length;
      frame = DEEK_FRAMES.jumpShoot[idx];
      drawW = 56;
      drawH = 52;
      offX = -12;
      offY = -4;
    } else {
      frame = DEEK_FRAMES.jump;
      drawW = 50;
      drawH = 52;
      offX = -11;
      offY = -4;
    }
  } else if (p.shootAnimTimer > 0) {
    const idx = Math.floor(engine.worldTime * 22) % DEEK_FRAMES.shoot.length;
    frame = DEEK_FRAMES.shoot[idx];
    drawW = 64;
    drawH = 50;
    offX = p.facing > 0 ? -8 : -28;
    offY = -4;
  } else if (Math.abs(p.vx) > 15) {
    const idx = Math.floor(p.animTime * 10) % DEEK_FRAMES.run.length;
    frame = DEEK_FRAMES.run[idx];
    drawW = 46;
    drawH = 50;
    offX = -9;
    offY = -4;
  } else {
    const idx = Math.floor(p.animTime * 4.5) % DEEK_FRAMES.idle.length;
    frame = DEEK_FRAMES.idle[idx];
    drawW = 50;
    drawH = 50;
    offX = -11;
    offY = -4;
  }

  // Visual-only living motion: running bob, subtle idle breathing & weapon recoil kickback
  let bobY = 0;
  if (!p.victoryPose && p.hurtTimer <= 0 && !p.sliding && !p.crouching && p.onGround) {
    if (Math.abs(p.vx) > 15) {
      bobY = -Math.round(Math.abs(Math.sin(p.animTime * 12)) * 2.2);
    } else {
      bobY = Math.round(Math.sin(engine.worldTime * 3.8) * 1.2);
    }
  }
  let recoilX = 0;
  let recoilY = 0;
  if (p.recoilTimer > 0 && !p.victoryPose) {
    const recoilMag = Math.min(3.5, p.recoilTimer * 28);
    recoilX = -Math.round(p.aimX * recoilMag);
    recoilY = -Math.round(p.aimY * recoilMag * 0.45);
  }

  drawSprite(
    ctx,
    sheet,
    frame,
    px + offX + recoilX,
    py + offY + bobY + recoilY,
    drawW,
    drawH,
    p.facing < 0
  );

  // Clear aim direction reticle when aiming up/down/diagonally!
  if (Math.abs(p.aimY) > 0.3 && !p.victoryPose) {
    const ax = px + p.w / 2 + p.aimX * 26;
    const ay = py + p.h / 2 + p.aimY * 26;
    ctx.fillStyle = '#090A10';
    ctx.fillRect(Math.round(ax - 3), Math.round(ay - 3), 6, 6);
    ctx.fillStyle = '#D0FA49';
    ctx.fillRect(Math.round(ax - 2), Math.round(ay - 2), 4, 4);
  }

  // Melee Peck arc
  if (p.meleeTimer > 0) {
    const mx = p.facing > 0 ? px + p.w : px - 20;
    ctx.fillStyle = '#D0FA49';
    ctx.fillRect(mx, py + 8, 18, 5);
    ctx.fillStyle = '#FF9500';
    ctx.fillRect(mx + (p.facing > 0 ? 4 : -2), py + 15, 16, 5);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(mx + (p.facing > 0 ? 8 : 0), py + 22, 12, 3);
  }

  if (p.frozenTimer > 0) {
    ctx.fillStyle = 'rgba(24, 218, 235, 0.48)';
    ctx.fillRect(px - 6, py - 4, p.w + 12, p.h + 6);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.strokeRect(px - 6, py - 4, p.w + 12, p.h + 6);
  }
}

function drawEnemy(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  e: EnemyEntity,
  assets: LoadedAssets
): void {
  const sx = Math.round(e.x - engine.cameraX);
  const sy = Math.round(e.y);
  if (sx + e.w < -40 || sx > INTERNAL_WIDTH + 40) return;

  if (e.kind !== 'JETPACK_BEAR' && e.kind !== 'RUG_DRONE') {
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(sx + 3, GROUND_Y - 2, e.w - 6, 4);
  }

  const pl = getEnemySpritePlacement(e);
  const normalImg = assets.images[pl.sheet];
  const whiteImg = assets.whiteMasks[pl.sheet];

  // Subtle engine rumble on MINI_TANK only; ground soldiers & flying enemies use exact original placement/frames
  const bobY = e.kind === 'MINI_TANK' ? Math.round(Math.sin(engine.worldTime * 18 + e.id) * 0.9) : 0;

  // Draw small bear soldier rider seated on top of every flying drone!
  if (e.kind === 'RUG_DRONE') {
    const riderFrame = ENEMY_FRAMES.bearIdle[Math.floor(e.animTime * 5) % ENEMY_FRAMES.bearIdle.length];
    const riderX = pl.x - engine.cameraX + 10;
    const riderY = pl.y - 13;
    drawSpriteWithHitFlash(
      ctx,
      assets.images.enemies,
      assets.whiteMasks.enemies,
      riderFrame,
      riderX,
      riderY,
      17,
      21,
      true,
      e.hitFlash > 0
    );
  }

  drawSpriteWithHitFlash(
    ctx,
    normalImg,
    whiteImg,
    pl.rect,
    pl.x - engine.cameraX,
    pl.y + bobY,
    pl.w,
    pl.h,
    pl.flipX,
    e.hitFlash > 0
  );

  if (e.kind === 'BEAR_SOLDIER' && e.state === 'PANIC') {
    drawPixelLabel(ctx, '!', sx + e.w / 2, sy - 6, '#FF9500');
  } else if (e.kind === 'MINI_TANK') {
    const ratio = Math.max(0, e.hp / e.maxHp);
    ctx.fillStyle = '#090A10';
    ctx.fillRect(sx + 4, sy - 7, e.w - 8, 4);
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(sx + 5, sy - 6, Math.round((e.w - 10) * ratio), 2);
  }
}

function drawMiniBoss(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  mb: MiniBossEntity,
  assets: LoadedAssets
): void {
  if (mb.levelId === 3 && mb.burrowed) {
    const rx = Math.round(mb.rippleX - engine.cameraX);
    const pulse = Math.floor(engine.worldTime * 16) % 2 === 0;
    ctx.fillStyle = pulse ? '#FF9500' : '#FFD43B';
    ctx.fillRect(rx - 26, GROUND_Y - 8, 52, 8);
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(rx - 14, GROUND_Y - 14, 28, 6);
    drawPixelLabel(ctx, 'WATCH OUT!', rx, GROUND_Y - 22, '#FF9500');
    return;
  }

  const totalHp = mb.hp + (mb.twinPartner ? mb.twinPartner.hp : 0);
  const totalMaxHp = mb.maxHp + (mb.twinPartner ? mb.twinPartner.maxHp : 0);
  const critShake = totalHp / Math.max(1, totalMaxHp) < 0.4;
  const shakeX = critShake ? Math.round(Math.sin(engine.worldTime * 48) * 1.3) : 0;
  const shakeY = critShake ? Math.round(Math.cos(engine.worldTime * 54) * 1.0) : 0;

  const t = mb.timer;
  const windup = mb.windupProgress ?? 0;
  const recoil = mb.attackRecoil ?? 0;

  // Draw unified articulated puppet parts (exact 1:1 transform match with hitbox.ts!)
  if (mb.hp > 0) {
    const normalImg = assets.images[mb.sheet];
    const whiteImg = assets.whiteMasks[mb.sheet] ?? normalImg;
    if (normalImg && normalImg.width > 0) {
      const alt = Math.max(0, GROUND_Y - (mb.y + mb.h));
      const altScale = Math.max(0.4, 1 - alt / 200);
      drawGroundShadow(
        ctx,
        mb.x - engine.cameraX + mb.w * 0.5 + shakeX,
        GROUND_Y + 1,
        mb.w * 0.44 * altScale,
        8 * altScale,
        0.44 * altScale
      );

      // L2 Dock Crane Mech: live swinging wrecking ball behind the articulated crane body!
      if (mb.levelId === 2) {
        const boom = findPart(mb, 'boom');
        const boomAngle = boom ? boom.angle : 0;
        const boomOffY = boom ? boom.offsetY : 0;
        const pivotX = Math.round(mb.x - engine.cameraX + shakeX + mb.w * 0.24 + Math.sin(boomAngle) * 14);
        const pivotY = Math.round(mb.y + shakeY + mb.h * 0.07 + boomOffY);
        const ballX = Math.round(pivotX + Math.sin(mb.swingAngle) * 76);
        const ballY = Math.round(pivotY + Math.cos(mb.swingAngle) * 76 + 14);
        ctx.strokeStyle = '#090A10';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(pivotX, pivotY);
        ctx.lineTo(ballX, ballY);
        ctx.stroke();
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pivotX, pivotY);
        ctx.lineTo(ballX, ballY);
        ctx.stroke();
        ctx.fillStyle = '#090A10';
        ctx.fillRect(ballX - 13, ballY - 13, 26, 26);
        ctx.fillStyle = '#64748B';
        ctx.fillRect(ballX - 11, ballY - 11, 22, 22);
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(ballX - 8, ballY - 8, 8, 6);
        ctx.fillStyle = '#FF9500';
        ctx.fillRect(ballX - 5, ballY - 5, 5, 5);
      }

      const orderedParts = [...mb.parts].sort((a, b) => a.zIndex - b.zIndex);
      ctx.save();
      if (Math.abs(mb.tiltAngle ?? 0) > 0.002) {
        const cx = Math.round(mb.x + mb.w * 0.5 - engine.cameraX) + shakeX;
        const cy = Math.round(mb.y + mb.h * 0.5) + shakeY;
        ctx.translate(cx, cy);
        ctx.rotate(mb.tiltAngle ?? 0);
        ctx.translate(-cx, -cy);
      }

      for (const part of orderedParts) {
        if (!part.visible) continue;
        const flashHit = !part.destroyed && part.hitFlash > 0;
        const partShakeX = flashHit ? Math.round(Math.sin(engine.worldTime * 95 + part.zIndex * 2.1) * 1.8) : 0;
        const partShakeY = flashHit ? Math.round(Math.cos(engine.worldTime * 110 + part.zIndex * 1.7) * 1.4) : 0;

        const px =
          Math.round(mb.x + part.anchorX + part.offsetX + (part.hitJoltX ?? 0) - engine.cameraX) +
          shakeX +
          partShakeX;
        const py = Math.round(mb.y + part.anchorY + part.offsetY + (part.hitJoltY ?? 0)) + shakeY + partShakeY;
        const totalAngle = part.angle + (part.hitJoltAngle ?? 0);

        ctx.save();
        ctx.translate(px, py);
        if (totalAngle !== 0) ctx.rotate(totalAngle);
        ctx.scale(part.flipX ? -part.scaleX : part.scaleX, part.scaleY);

        const ox = -Math.round(part.drawW * part.pivotX);
        const oy = -Math.round(part.drawH * part.pivotY);
        const dw = Math.round(part.drawW);
        const dh = Math.round(part.drawH);

        ctx.drawImage(normalImg, part.rect.x, part.rect.y, part.rect.w, part.rect.h, ox, oy, dw, dh);

        if (flashHit) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.52;
          ctx.drawImage(normalImg, part.rect.x, part.rect.y, part.rect.w, part.rect.h, ox, oy, dw, dh);
          if (whiteImg !== normalImg) {
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 0.24;
            ctx.drawImage(whiteImg, part.rect.x, part.rect.y, part.rect.w, part.rect.h, ox, oy, dw, dh);
          }
          ctx.restore();
        }
        ctx.restore();
      }

      // Signature animated overlays anchored to the moving puppet parts
      if (mb.levelId === 1) {
        const hull = findPart(mb, 'hull');
        const hx = Math.round(mb.x - engine.cameraX + shakeX + (hull?.offsetX ?? 0) + (hull?.hitJoltX ?? 0));
        const hy = Math.round(mb.y + shakeY + (hull?.offsetY ?? 0) + (hull?.hitJoltY ?? 0));
        const hubX = Math.round(hx + mb.w * 0.44);
        const hubY = Math.round(hy + 8);
        const phase = engine.worldTime * 46;
        const bladeSpan = Math.round(28 + Math.abs(Math.sin(phase)) * 26);
        ctx.fillStyle = 'rgba(203, 213, 225, 0.28)';
        ctx.fillRect(hubX - 48, hubY - 2, 96, 4);
        ctx.fillStyle = 'rgba(248, 250, 252, 0.22)';
        ctx.fillRect(hubX - 38, hubY - 1, 76, 2);
        const streakFlip = Math.floor(phase) % 2 === 0;
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(hubX - bladeSpan, hubY - 1, bladeSpan * 2, 3);
        ctx.fillStyle = streakFlip ? '#CBD5E1' : '#64748B';
        ctx.fillRect(hubX - bladeSpan + 2, hubY - 1, bladeSpan - 4, 2);
        ctx.fillStyle = streakFlip ? '#64748B' : '#E2E8F0';
        ctx.fillRect(hubX + 2, hubY - 1, bladeSpan - 4, 2);
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(hubX - 3, hubY - 2, 6, 4);
        ctx.fillStyle = '#FF9500';
        ctx.fillRect(hubX - 1, hubY - 1, 2, 2);

        const tailX = Math.round(hx + mb.w - 8);
        const tailY = Math.round(hy + 18);
        const tailH = Math.floor(phase * 1.4) % 2 === 0 ? 12 : 7;
        ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
        ctx.fillRect(tailX - 1, tailY - Math.floor(tailH / 2), 3, tailH);
      } else if (mb.levelId === 2) {
        const body = findPart(mb, 'body');
        const offY = (body?.offsetY ?? 0) + (body?.hitJoltY ?? 0);
        const eyeGlow = 0.35 + 0.4 * Math.sin(engine.worldTime * 7);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = eyeGlow;
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(Math.round(mb.x - engine.cameraX + shakeX + mb.w * 0.31), Math.round(mb.y + shakeY + mb.h * 0.56 + offY), 4, 4);
        ctx.fillRect(Math.round(mb.x - engine.cameraX + shakeX + mb.w * 0.46), Math.round(mb.y + shakeY + mb.h * 0.56 + offY), 4, 4);
        ctx.restore();
      } else if (mb.levelId === 4) {
        const torso = findPart(mb, 'torso');
        const offY = (torso?.offsetY ?? 0) + (torso?.hitJoltY ?? 0);
        const glow = 0.3 + 0.35 * Math.sin(engine.worldTime * 6);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = glow;
        ctx.fillStyle = '#18DAEB';
        ctx.fillRect(Math.round(mb.x - engine.cameraX + shakeX + mb.w * 0.35), Math.round(mb.y + shakeY + mb.h * 0.32 + offY), 6, 3);
        ctx.restore();
      } else if (mb.levelId === 5) {
        const fuse = findPart(mb, 'fuselage');
        const flipJet = fuse ? fuse.flipX : mb.passDir < 0;
        const propPhase = Math.floor(engine.worldTime * 44) % 2;
        const p1x = Math.round(mb.x - engine.cameraX + shakeX + mb.w * (flipJet ? 0.54 : 0.46));
        const p1y = Math.round(mb.y + shakeY + mb.h * 0.44);
        ctx.fillStyle = 'rgba(226, 232, 240, 0.5)';
        ctx.fillRect(p1x - 1, p1y - (propPhase ? 12 : 7), 3, propPhase ? 24 : 14);
        ctx.fillRect(p1x + (flipJet ? -12 : 12), p1y - (propPhase ? 7 : 12), 3, propPhase ? 14 : 24);
      } else if (mb.levelId === 6) {
        const upper = findPart(mb, 'upper');
        const offY = (upper?.offsetY ?? 0) + (upper?.hitJoltY ?? 0);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.3 + 0.35 * Math.sin(engine.worldTime * 9);
        ctx.fillStyle = '#18DAEB';
        ctx.fillRect(Math.round(mb.x - engine.cameraX + shakeX + mb.w * 0.36), Math.round(mb.y + shakeY + mb.h * 0.25 + offY), 5, 2);
        ctx.restore();
      }
      ctx.restore();

      // Mini HP bars directly above destructible mini-boss parts (only shown for 1.5s after hit, fading smoothly)
      for (const part of orderedParts) {
        const barTimer = part.hpBarTimer ?? 0;
        if (!part.visible || part.destroyed || !part.destructible || part.maxHp <= 0 || barTimer <= 0) continue;
        const wr = getPartWorldRect(mb, part);
        const bw = Math.max(20, Math.min(36, Math.round(wr.w * 0.55)));
        const bx = Math.max(4, Math.min(INTERNAL_WIDTH - bw - 4, Math.round(wr.x - engine.cameraX + (wr.w - bw) / 2)));
        const by = Math.max(28, Math.round(wr.y) - 6);
        const ratio = Math.max(0, part.hp / part.maxHp);
        const alpha = Math.min(1, barTimer / 0.5);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#090A10';
        ctx.fillRect(bx - 1, by - 1, bw + 2, 5);
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(bx, by, bw, 3);
        ctx.fillStyle = ratio > 0.5 ? '#FF9500' : '#EF4444';
        ctx.fillRect(bx, by, Math.round(bw * ratio), 3);
        ctx.restore();
      }
    }
  }

  const twinPl = getMiniBossTwinPlacement(mb);
  if (twinPl && mb.twinPartner) {
    const twinHitX = mb.twinPartner.hitFlash > 0 ? Math.round(Math.sin(engine.worldTime * 95) * 1.8) : 0;
    const twinBob = Math.round(Math.sin(engine.worldTime * 4.5 + 1.8) * 2.2);
    const twinDrawX = twinPl.x - engine.cameraX + shakeX + twinHitX + (mb.twinPartner.hitJoltX ?? 0);
    const twinDrawY = twinPl.y + shakeY + twinBob + (mb.twinPartner.hitJoltY ?? 0);
    const twinAlt = Math.max(0, GROUND_Y - (twinPl.y + twinPl.h));
    const twinScale = Math.max(0.36, 1 - twinAlt / 200);
    drawGroundShadow(ctx, twinDrawX + twinPl.w * 0.5, GROUND_Y + 1, twinPl.w * 0.42 * twinScale, 7 * twinScale, 0.36 * twinScale);

    ctx.save();
    const tcx = Math.round(twinDrawX + twinPl.w * 0.5);
    const tcy = Math.round(twinDrawY + twinPl.h * 0.5);
    ctx.translate(tcx, tcy);
    ctx.rotate(Math.sin(t * 2.8) * 0.08 - windup * 0.1 + recoil * 0.12);
    ctx.translate(-tcx, -tcy);
    drawSpriteWithHitFlash(
      ctx,
      assets.images[twinPl.sheet],
      assets.whiteMasks[twinPl.sheet],
      twinPl.rect,
      twinDrawX,
      twinDrawY,
      twinPl.w,
      twinPl.h,
      twinPl.flipX,
      mb.twinPartner.hitFlash > 0
    );
    ctx.restore();
  }
}

function drawPickups(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  assets: LoadedAssets
): void {
  const sheet = assets.images.enemies;
  const cpSpin = assets.images.cpCoinSpin;
  const cpStatic = assets.images.cpCoin64;

  for (const pk of engine.pickups) {
    const sx = Math.round(pk.x - engine.cameraX);
    if (sx < -34 || sx > INTERNAL_WIDTH + 34) continue;

    if (pk.kind === 'XO_TOKEN') {
      // CP Coin: NO square box! Soft green radial glow + slow vertical float + 8-frame 64x64 spin animation
      const floatY = Math.sin(pk.bobPhase * 0.58) * 3.5;
      const drawSize = 24;
      const cx = Math.round(sx + pk.w * 0.5);
      const cy = Math.round(pk.y + pk.h * 0.5 + floatY);

      ctx.save();
      const glowPulse = 0.82 + 0.18 * Math.sin(engine.worldTime * 4.2 + pk.id);
      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 17 * glowPulse);
      grad.addColorStop(0, 'rgba(74, 222, 128, 0.52)');
      grad.addColorStop(0.55, 'rgba(34, 197, 94, 0.22)');
      grad.addColorStop(1, 'rgba(34, 197, 94, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, 17 * glowPulse, 0, Math.PI * 2);
      ctx.fill();

      const dx = Math.round(cx - drawSize * 0.5);
      const dy = Math.round(cy - drawSize * 0.5);
      if (cpSpin && cpSpin.width >= 512 && cpSpin.height >= 64) {
        const frame = Math.floor(engine.worldTime * 10 + pk.id) % 8;
        ctx.drawImage(cpSpin, frame * 64, 0, 64, 64, dx, dy, drawSize, drawSize);
      } else if (cpStatic && cpStatic.width > 0) {
        ctx.drawImage(cpStatic, 0, 0, cpStatic.width, cpStatic.height, dx, dy, drawSize, drawSize);
      }
      ctx.restore();
      continue;
    }

    if (pk.kind === 'CRATE_S') {
      // Spread Shot Weapon Crate (crisp pixel metal crate with cyan S emblem)
      const sy = Math.round(pk.y + Math.sin(pk.bobPhase * 0.9) * 1.5);
      ctx.fillStyle = '#090A10';
      ctx.fillRect(sx - 1, sy - 1, pk.w + 2, pk.h + 2);
      ctx.fillStyle = '#1E3A5F';
      ctx.fillRect(sx, sy, pk.w, pk.h);
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(sx + 1, sy + 1, pk.w - 2, 3);
      ctx.fillRect(sx + 1, sy + pk.h - 4, pk.w - 2, 3);
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(sx + 3, sy + 5, pk.w - 6, pk.h - 10);
      drawPixelLabel(ctx, 'S', sx + pk.w / 2, sy + pk.h / 2 + 1, '#38BDF8');
      continue;
    }

    if (pk.kind === 'EXTRA_LIFE') {
      // Extra Life 1-UP pickup with soft golden glow + Deek rooster life icon
      const floatY = Math.sin(pk.bobPhase * 0.7) * 2.5;
      const cx = Math.round(sx + pk.w * 0.5);
      const cy = Math.round(pk.y + pk.h * 0.5 + floatY);
      ctx.save();
      const pulse = 0.85 + 0.15 * Math.sin(engine.worldTime * 5 + pk.id);
      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 16 * pulse);
      grad.addColorStop(0, 'rgba(208, 250, 73, 0.58)');
      grad.addColorStop(0.6, 'rgba(255, 212, 59, 0.22)');
      grad.addColorStop(1, 'rgba(255, 212, 59, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, 16 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.drawImage(assets.roosterLifeIcon, Math.round(cx - 10), Math.round(cy - 10), 20, 20);
      drawPixelLabel(ctx, '1UP', cx, cy - 13, '#D0FA49');
      ctx.restore();
      continue;
    }

    const bob = pk.kind === 'GOLD_COIN' ? Math.round(Math.sin(pk.bobPhase) * 3) : 0;
    const sy = Math.round(pk.y + bob);
    const rect = ENEMY_FRAMES.pickups[pk.kind as keyof typeof ENEMY_FRAMES.pickups];
    if (rect) {
      drawSprite(ctx, sheet, rect, sx, sy, pk.w, pk.h, false);
    }
  }
}

function drawHostages(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  assets: LoadedAssets
): void {
  const sheet = assets.images.enemies;
  for (const h of engine.hostages) {
    const sx = Math.round(h.x - engine.cameraX);
    if (sx < -30 || sx > INTERNAL_WIDTH + 30) continue;
    const sy = Math.round(h.y) + Math.round(Math.sin(engine.worldTime * 4 + h.id) * 1);
    const rect = h.freed ? ENEMY_FRAMES.hostageSalute : ENEMY_FRAMES.hostageTied;
    drawSprite(ctx, sheet, rect, sx, sy - (h.freed ? 6 : 0), h.freed ? 22 : 18, h.freed ? 30 : 24, h.fleeing);
    if (!h.freed && Math.floor(engine.worldTime * 4) % 2 === 0) {
      drawPixelLabel(ctx, 'HELP!', sx + 9, sy - 7, '#D0FA49');
    }
  }
}

function drawProjectiles(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  assets: LoadedAssets
): void {
  for (const pr of engine.projectiles) {
    const sx = Math.round(pr.x - engine.cameraX);
    const sy = Math.round(pr.y);

    switch (pr.kind) {
      case 'PISTOL':
      case 'HMG':
        ctx.fillStyle = '#0D0E14';
        ctx.fillRect(sx - 1, sy - 1, pr.w + 2, pr.h + 2);
        ctx.fillStyle = pr.color ?? '#FFF7AE';
        ctx.fillRect(sx, sy, pr.w, pr.h);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(sx + 2, sy + 1, Math.max(2, pr.w - 4), Math.max(1, pr.h - 2));
        break;
      case 'SPREAD':
        ctx.fillStyle = '#0D0E14';
        ctx.fillRect(sx - 1, sy - 1, pr.w + 2, pr.h + 2);
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(sx, sy, pr.w, pr.h);
        ctx.fillStyle = '#E0F2FE';
        ctx.fillRect(sx + 2, sy + 2, Math.max(2, pr.w - 4), Math.max(2, pr.h - 4));
        break;
      case 'FLAME':
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(sx, sy, pr.w, pr.h);
        ctx.fillStyle = '#FF9500';
        ctx.fillRect(sx + 3, sy + 3, pr.w - 6, pr.h - 6);
        ctx.fillStyle = '#FFF7AE';
        ctx.fillRect(sx + 6, sy + 5, Math.max(3, pr.w - 12), Math.max(3, pr.h - 10));
        break;
      case 'HARPOON':
        ctx.fillStyle = '#0D0E14';
        ctx.fillRect(sx - 1, sy - 1, pr.w + 2, pr.h + 2);
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(sx, sy + 1, pr.w, pr.h - 2);
        ctx.fillStyle = '#FF9500';
        ctx.fillRect(sx, sy, 6, pr.h);
        break;
      case 'ROCKET':
      case 'ENEMY_ROCKET': {
        // Pixel-art military olive-green & steel-grey missile with dark warhead tip & flickering flame
        const cx = Math.round(sx + pr.w * 0.5);
        const cy = Math.round(sy + pr.h * 0.5);
        const ang = Math.atan2(pr.vy, pr.vx);
        const flicker = Math.floor(engine.worldTime * 34 + pr.x) % 3;
        const flameLen = 5 + flicker * 2;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);

        // Flickering orange & yellow thruster flame
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(-9 - flameLen, -3, flameLen + 2, 6);
        ctx.fillStyle = '#FF9500';
        ctx.fillRect(-8 - Math.max(3, flameLen - 2), -2, Math.max(3, flameLen - 1), 4);
        ctx.fillStyle = '#FFF7AE';
        ctx.fillRect(-9, -1, 3, 2);

        // Dark 1px pixel outline
        ctx.fillStyle = '#090A10';
        ctx.fillRect(-8, -4, 15, 8);
        ctx.fillRect(6, -3, 3, 6);
        ctx.fillRect(9, -2, 2, 4);
        // Tail stabilizer fins (steel grey)
        ctx.fillStyle = '#475569';
        ctx.fillRect(-8, -5, 4, 2);
        ctx.fillRect(-8, 3, 4, 2);
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(-7, -4, 2, 1);
        ctx.fillRect(-7, 3, 2, 1);

        // Olive green military fuselage with highlight + steel grey collar band
        ctx.fillStyle = pr.fromPlayer ? '#4D5E2A' : '#525B44';
        ctx.fillRect(-7, -3, 12, 6);
        ctx.fillStyle = pr.fromPlayer ? '#6E8538' : '#738060';
        ctx.fillRect(-6, -2, 10, 2);
        // Steel grey band + exhaust nozzle
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(-7, -2, 2, 4);
        ctx.fillStyle = '#64748B';
        ctx.fillRect(2, -3, 3, 6);
        ctx.fillStyle = '#CBD5E1';
        ctx.fillRect(2, -2, 3, 2);

        // Dark gunmetal pointed warhead tip
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(5, -3, 3, 6);
        ctx.fillRect(8, -2, 2, 4);
        ctx.fillStyle = '#334155';
        ctx.fillRect(5, -2, 3, 2);
        ctx.fillStyle = pr.fromPlayer ? '#94A3B8' : '#DC2626';
        ctx.fillRect(6, -1, 2, 1);
        ctx.restore();
        break;
      }
      case 'TANK_SHELL':
      case 'TORPEDO': {
        const cx = Math.round(sx + pr.w * 0.5);
        const cy = Math.round(sy + pr.h * 0.5);
        const ang = Math.atan2(pr.vy, pr.vx);
        const fl = 4 + (Math.floor(engine.worldTime * 28 + pr.x) % 3) * 2;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        ctx.fillStyle = '#FF9500';
        ctx.fillRect(-Math.round(pr.w / 2) - fl, -2, fl, 4);
        ctx.fillStyle = '#FFF7AE';
        ctx.fillRect(-Math.round(pr.w / 2) - 2, -1, 3, 2);
        ctx.fillStyle = '#0D0E14';
        ctx.fillRect(-Math.round(pr.w / 2) - 1, -Math.round(pr.h / 2) - 1, pr.w + 2, pr.h + 2);
        ctx.fillStyle = pr.fromPlayer ? '#556B2F' : '#64748B';
        ctx.fillRect(-Math.round(pr.w / 2), -Math.round(pr.h / 2), pr.w - 3, pr.h);
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(Math.round(pr.w / 2) - 4, -Math.round(pr.h / 2) + 1, 4, pr.h - 2);
        ctx.restore();
        break;
      }
      case 'BOMB':
        ctx.fillStyle = '#0D0E14';
        ctx.fillRect(sx - 1, sy - 1, pr.w + 2, pr.h + 2);
        ctx.fillStyle = '#334155';
        ctx.fillRect(sx, sy, pr.w, pr.h);
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(sx + 2, sy + pr.h - 4, pr.w - 4, 3);
        break;
      case 'CONTAINER':
        ctx.fillStyle = '#0D0E14';
        ctx.fillRect(sx - 1, sy - 1, pr.w + 2, pr.h + 2);
        ctx.fillStyle = '#FF9500';
        ctx.fillRect(sx, sy, pr.w, pr.h);
        ctx.fillStyle = '#B45309';
        ctx.fillRect(sx + 4, sy + 2, 3, pr.h - 4);
        ctx.fillRect(sx + 11, sy + 2, 3, pr.h - 4);
        break;
      case 'SNOWBALL':
        ctx.fillStyle = '#0D0E14';
        ctx.fillRect(sx - 1, sy - 1, pr.w + 2, pr.h + 2);
        ctx.fillStyle = '#E0F2FE';
        ctx.fillRect(sx, sy, pr.w, pr.h);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(sx + 2, sy + 2, 6, 5);
        break;
      case 'FIGHTER_PLANE':
        // Render real diving fighter plane sprite from L5 Zeppelin sheet!
        drawSprite(ctx, assets.images.bossParts5, BOSS_PART_RECTS.L5.fighterPlane, sx - 6, sy - 4, pr.w + 12, pr.h + 8, false);
        break;
      case 'WAVE':
        ctx.fillStyle = pr.color ?? '#18DAEB';
        ctx.fillRect(sx, sy, pr.w, pr.h);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(sx + 2, sy + 2, pr.w - 8, 5);
        break;
      default:
        ctx.fillStyle = '#0D0E14';
        ctx.fillRect(sx - 1, sy - 1, pr.w + 2, pr.h + 2);
        ctx.fillStyle = pr.color ?? '#FF9500';
        ctx.fillRect(sx, sy, pr.w, pr.h);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(sx + 1, sy + 1, Math.max(2, pr.w - 3), Math.max(2, pr.h - 3));
        break;
    }
  }
}

function drawGrenades(ctx: CanvasRenderingContext2D, engine: GameEngine, assets: LoadedAssets): void {
  for (const g of engine.grenades) {
    const sx = Math.round(g.x - engine.cameraX);
    const sy = Math.round(g.y);
    drawSprite(ctx, assets.images.deek, DEEK_FRAMES.grenadeSprite, sx - 6, sy - 7, 11, 14, false);
  }
}

function drawLasers(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
  for (const l of engine.lasers) {
    const x1 = Math.round(l.x - engine.cameraX);
    const y1 = Math.round(l.y);
    const x2 = Math.round(l.targetX - engine.cameraX);
    const y2 = Math.round(l.targetY);

    ctx.save();
    if (l.chargeTimer > 0) {
      ctx.strokeStyle = Math.floor(engine.worldTime * 20) % 2 === 0 ? l.color : '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    } else {
      ctx.strokeStyle = l.color;
      ctx.lineWidth = l.width;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.strokeStyle = l.coreColor;
      ctx.lineWidth = Math.max(3, l.width * 0.42);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawRedCandles(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
  for (const c of engine.candles) {
    const sx = Math.round(c.x - engine.cameraX);
    const isIce = c.kind === 'ICE_SPIKE';
    if (c.warnTimer > 0) {
      const blink = Math.floor(engine.worldTime * 18) % 2 === 0;
      ctx.fillStyle = isIce ? (blink ? '#18DAEB' : '#FFFFFF') : blink ? '#EF4444' : '#FF9500';
      ctx.fillRect(sx, GROUND_Y - 5, c.width, 6);
      drawPixelLabel(ctx, '!', sx + c.width / 2, GROUND_Y - 14, isIce ? '#18DAEB' : '#EF4444');
    } else {
      const h = Math.round(c.height);
      if (isIce) {
        // Jagged ice crystal spire!
        ctx.fillStyle = '#0284C7';
        ctx.fillRect(sx, GROUND_Y - h, c.width, h);
        ctx.fillStyle = '#18DAEB';
        ctx.fillRect(sx + 2, GROUND_Y - h + 3, c.width - 4, h - 3);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(sx + 4, GROUND_Y - h + 5, 3, Math.max(3, h - 10));
        ctx.fillRect(sx + Math.floor(c.width / 2) - 2, GROUND_Y - h - 6, 4, 6);
      } else {
        ctx.fillStyle = '#7F1D1D';
        ctx.fillRect(sx - 1, GROUND_Y - h, c.width + 2, h);
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(sx + 1, GROUND_Y - h + 2, c.width - 2, h - 2);
        ctx.fillStyle = '#FCA5A5';
        ctx.fillRect(sx + 4, GROUND_Y - h + 4, 4, Math.max(2, h - 8));
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(sx + Math.floor(c.width / 2) - 1, GROUND_Y - h - 10, 3, 10);
      }
    }
  }
}

function drawBrokenParts(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  assets: LoadedAssets
): void {
  for (const bp of engine.brokenParts) {
    const img = assets.images[bp.sheet];
    if (!img || img.width === 0) continue;
    const sx = Math.round(bp.x - engine.cameraX);
    const sy = Math.round(bp.y);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, bp.life / 0.35));
    ctx.translate(sx, sy);
    ctx.rotate(bp.rot);
    if (bp.flipX) ctx.scale(-1, 1);
    ctx.drawImage(
      img,
      bp.rect.x,
      bp.rect.y,
      bp.rect.w,
      bp.rect.h,
      -Math.round(bp.w / 2),
      -Math.round(bp.h / 2),
      Math.round(bp.w),
      Math.round(bp.h)
    );
    ctx.restore();
  }
}

function drawVfxSprites(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  assets: LoadedAssets
): void {
  const sheet = assets.images.vfx;
  if (!sheet || sheet.width === 0) return;

  for (const v of engine.vfxList) {
    const frames =
      v.kind === 'WATER_SPLASH'
        ? VFX_RECTS.waterSplash
        : v.kind === 'EXPLOSION'
          ? VFX_RECTS.explosion
          : v.kind === 'HIT_SPARK'
            ? VFX_RECTS.hitSpark
            : v.kind === 'MUZZLE_FLASH'
              ? VFX_RECTS.muzzleFlash
              : v.kind === 'SMOKE'
                ? VFX_RECTS.smoke
                : v.kind === 'DEBRIS'
                  ? VFX_RECTS.debris
                  : VFX_RECTS.groundCrack;

    const progress = Math.max(0, Math.min(0.999, v.age / Math.max(0.01, v.duration)));
    const idx =
      v.frameOverride !== undefined
        ? v.frameOverride % frames.length
        : Math.floor(progress * frames.length);
    const rect = frames[idx];
    const sx = Math.round(v.x - engine.cameraX);
    const sy = Math.round(v.y);

    ctx.save();
    ctx.translate(sx, sy);
    if (v.rot) ctx.rotate(v.rot);
    if (v.flipX) ctx.scale(-1, 1);
    ctx.drawImage(
      sheet,
      rect.x,
      rect.y,
      rect.w,
      rect.h,
      -Math.round(v.w / 2),
      -Math.round(v.h / 2),
      Math.round(v.w),
      Math.round(v.h)
    );
    ctx.restore();
  }
}

function drawScorchMarks(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
  for (const sm of engine.scorchMarks) {
    const sx = Math.round(sm.x - engine.cameraX);
    if (sx + sm.w < -30 || sx - sm.w > INTERNAL_WIDTH + 30) continue;
    const sy = Math.round(sm.y);
    const alpha = Math.min(1, sm.life / 1.2);
    ctx.save();
    ctx.globalAlpha = alpha;

    if (sm.kind === 'TANK_WRECK') {
      // Charred scorch base + smashed mini-tank hull wreckage
      ctx.fillStyle = 'rgba(12, 12, 16, 0.78)';
      ctx.fillRect(sx - Math.round(sm.w * 0.56), sy - 2, Math.round(sm.w * 1.12), 5);
      // Wrecked dark steel hull
      const hw = Math.round(sm.w * 0.78);
      const hh = Math.round(sm.h * 0.45);
      ctx.fillStyle = '#090A10';
      ctx.fillRect(sx - Math.round(hw / 2) - 1, sy - hh - 1, hw + 2, hh + 2);
      ctx.fillStyle = '#27272A';
      ctx.fillRect(sx - Math.round(hw / 2), sy - hh, hw, hh);
      ctx.fillStyle = '#3F3F46';
      ctx.fillRect(sx - Math.round(hw / 2) + 3, sy - hh + 2, hw - 8, 3);
      // Broken bent gun barrel & glowing ember
      ctx.fillStyle = '#18181B';
      ctx.fillRect(sx - 4, sy - hh - 4, 10, 4);
      if (Math.floor(engine.worldTime * 10 + sm.x) % 2 === 0 && sm.life > 1.2) {
        ctx.fillStyle = '#FF9500';
        ctx.fillRect(sx - 2, sy - hh + 1, 3, 2);
      }
    } else if (sm.kind === 'DRONE_WRECK') {
      // Burnt crater + smoking twisted metal scrap
      ctx.fillStyle = 'rgba(12, 12, 16, 0.72)';
      ctx.fillRect(sx - 13, sy - 2, 26, 4);
      ctx.fillStyle = '#18181B';
      ctx.fillRect(sx - 9, sy - 5, 18, 4);
      ctx.fillStyle = '#475569';
      ctx.fillRect(sx - 6, sy - 7, 10, 3);
      if (Math.floor(engine.worldTime * 12 + sm.x) % 2 === 0 && sm.life > 1.0) {
        ctx.fillStyle = '#FF9500';
        ctx.fillRect(sx - 1, sy - 5, 2, 2);
      }
    } else if (sm.kind === 'CRATE_SCORCH') {
      // Wood splinters scattered on ground
      ctx.fillStyle = 'rgba(20, 14, 10, 0.45)';
      ctx.fillRect(sx - 12, sy - 1, 24, 3);
      ctx.fillStyle = '#78350F';
      ctx.fillRect(sx - 10, sy - 3, 7, 2);
      ctx.fillRect(sx + 2, sy - 2, 8, 2);
      ctx.fillStyle = '#B45309';
      ctx.fillRect(sx - 3, sy - 4, 5, 2);
    } else {
      // Generic blast scorch mark
      ctx.fillStyle = 'rgba(12, 12, 16, 0.72)';
      ctx.fillRect(sx - Math.round(sm.w * 0.5), sy - 2, sm.w, 4);
      ctx.fillStyle = 'rgba(30, 30, 36, 0.55)';
      ctx.fillRect(sx - Math.round(sm.w * 0.35), sy - 3, Math.round(sm.w * 0.7), 2);
    }

    ctx.restore();
  }
}

function drawCrashingCrafts(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  assets: LoadedAssets
): void {
  for (const c of engine.crashingCrafts) {
    const normalImg = assets.images[c.sheet];
    const whiteImg = assets.whiteMasks[c.sheet];
    if (!normalImg || normalImg.width === 0) continue;
    const sx = Math.round(c.x - engine.cameraX);
    const sy = Math.round(c.y);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(c.rot);
    drawSpriteWithHitFlash(
      ctx,
      normalImg,
      whiteImg,
      c.rect,
      -Math.round(c.w * 0.5),
      -Math.round(c.h * 0.5),
      c.w,
      c.h,
      c.flipX,
      c.hitFlash > 0
    );
    ctx.restore();
  }
}

function drawFallingDroneBears(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  assets: LoadedAssets
): void {
  const sheet = assets.images.enemies;
  const whiteSheet = assets.whiteMasks.enemies;
  for (const fb of engine.fallingDroneBears) {
    const sx = Math.round(fb.x - engine.cameraX);
    const sy = Math.round(fb.y);

    // Blink & fade out during ground death or mid-air shot death
    if (fb.state === 'DYING_GROUND' && fb.life < 0.55 && Math.floor(engine.worldTime * 22) % 2 === 0) {
      continue;
    }
    if (fb.state === 'SHOT_AIR' && fb.hitFlash <= 0 && Math.floor(engine.worldTime * 28) % 2 === 0) {
      continue;
    }

    let rect: SpriteRect;
    if (fb.state === 'DYING_GROUND') {
      rect = ENEMY_FRAMES.bearDeath[2];
    } else if (fb.state === 'SHOT_AIR') {
      rect = ENEMY_FRAMES.bearDeath[1];
    } else {
      // Arms & legs flailing rapidly while flipping through the air!
      rect = ENEMY_FRAMES.bearDeath[Math.floor(fb.animTime * 14) % 2];
    }

    const alpha =
      fb.state === 'DYING_GROUND'
        ? fb.life < 0.55
          ? Math.max(0.15, fb.life / 0.55)
          : 1
        : fb.state === 'SHOT_AIR'
          ? Math.max(0.15, fb.life / fb.maxLife)
          : 1;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(sx, sy);
    ctx.rotate(fb.rot);
    drawSpriteWithHitFlash(
      ctx,
      sheet,
      whiteSheet,
      rect,
      -12,
      -12,
      24,
      24,
      fb.facing < 0,
      fb.hitFlash > 0
    );
    ctx.restore();

    if (fb.state === 'FALLING' || fb.state === 'BOUNCING') {
      drawPixelLabel(ctx, fb.screamText, sx, sy - 17, '#FFF7AE');
    }
  }
}

function drawScreamingBodies(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  assets: LoadedAssets
): void {
  const sheet = assets.images.enemies;
  for (const sb of engine.screamingBodies) {
    const sx = Math.round(sb.x - engine.cameraX);
    const sy = Math.round(sb.y);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(sb.rot);
    drawSprite(ctx, sheet, ENEMY_FRAMES.bearDeath[1], -14, -14, 28, 28, false);
    ctx.restore();
    drawPixelLabel(ctx, sb.screamText, sx, sy - 16, '#FFF7AE');
  }
}

function drawAtmosphericOverlays(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
  const t = engine.worldTime;
  const cam = engine.cameraX;
  const wrap = (val: number, span: number) => ((val % span) + span) % span;

  switch (engine.level.envEffect) {
    case 'RAIN': {
      // Drifting misty harbour clouds at slow independent parallax
      ctx.fillStyle = 'rgba(180, 225, 255, 0.08)';
      for (let i = 0; i < 4; i++) {
        const cx = INTERNAL_WIDTH + 40 - wrap(i * 150 + cam * 0.25 + t * 18, INTERNAL_WIDTH + 160);
        const cy = 22 + i * 28;
        ctx.fillRect(Math.round(cx), cy, 74, 10);
        ctx.fillRect(Math.round(cx) + 14, cy - 5, 44, 6);
      }
      // Foreground rain streaks moving faster than the backdrop
      ctx.fillStyle = 'rgba(148, 210, 255, 0.48)';
      for (let i = 0; i < 42; i++) {
        const rx = wrap(i * 37 - cam * 1.15 - t * 145, INTERNAL_WIDTH + 40) - 20;
        const ry = wrap(i * 53 + t * 340, INTERNAL_HEIGHT);
        ctx.fillRect(Math.round(rx), Math.round(ry), 1, 9);
      }
      break;
    }
    case 'DESERT_HEAT': {
      // Shimmering desert heat haze bands + blowing canyon dust/smoke
      ctx.fillStyle = 'rgba(255, 180, 70, 0.08)';
      for (let i = 0; i < 6; i++) {
        const hy = GROUND_Y - 12 - i * 16 + Math.round(Math.sin(t * 5 + i) * 3);
        ctx.fillRect(0, hy, INTERNAL_WIDTH, 3);
      }
      ctx.fillStyle = 'rgba(255, 200, 120, 0.16)';
      for (let i = 0; i < 12; i++) {
        const dx = INTERNAL_WIDTH + 20 - wrap(i * 59 + cam * 1.1 + t * 90, INTERNAL_WIDTH + 60);
        const dy = GROUND_Y - 18 - ((i * 23) % 120);
        ctx.fillRect(Math.round(dx), Math.round(dy), 16 + (i % 3) * 8, 2);
      }
      break;
    }
    case 'ICE_BLIZZARD': {
      // Far slow snow + near fast snow for crisp depth parallax
      ctx.fillStyle = 'rgba(224, 242, 254, 0.45)';
      for (let i = 0; i < 20; i++) {
        const rx = INTERNAL_WIDTH - wrap(i * 47 + cam * 0.35 + t * 48, INTERNAL_WIDTH);
        const ry = wrap(i * 33 + t * 34, INTERNAL_HEIGHT);
        ctx.fillRect(Math.round(rx), Math.round(ry), 1, 1);
      }
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      for (let i = 0; i < 34; i++) {
        const rx = INTERNAL_WIDTH - wrap(i * 41 + cam * 1.15 + t * 105, INTERNAL_WIDTH);
        const ry = wrap(i * 29 + t * 62, INTERNAL_HEIGHT);
        ctx.fillRect(Math.round(rx), Math.round(ry), 2, 2);
      }
      break;
    }
    case 'SKY_WIND': {
      // Passing clouds + fast wind streaks at separate parallax speeds
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      for (let i = 0; i < 5; i++) {
        const cx = INTERNAL_WIDTH + 40 - wrap(i * 135 + cam * 0.3 + t * (48 + i * 14), INTERNAL_WIDTH + 160);
        const cy = 18 + i * 38;
        ctx.fillRect(Math.round(cx), cy, 68, 12);
        ctx.fillRect(Math.round(cx) + 12, cy - 6, 44, 8);
      }
      ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
      for (let i = 0; i < 16; i++) {
        const rx = INTERNAL_WIDTH + 30 - wrap(i * 73 + cam * 1.2 + t * 295, INTERNAL_WIDTH + 80);
        const ry = 22 + ((i * 47) % (GROUND_Y - 28));
        ctx.fillRect(Math.round(rx), Math.round(ry), 24, 1);
      }
      break;
    }
    case 'VOLCANO':
    case 'CITY_FIRE': {
      // Drifting dark smoke wisps at slow parallax
      ctx.fillStyle = 'rgba(15, 18, 28, 0.22)';
      for (let i = 0; i < 6; i++) {
        const sx = INTERNAL_WIDTH + 30 - wrap(i * 104 + cam * 0.4 + t * 26, INTERNAL_WIDTH + 100);
        const sy = 30 + ((i * 31) % 90) + Math.round(Math.sin(t * 1.8 + i) * 6);
        ctx.fillRect(Math.round(sx), sy, 34, 10);
        ctx.fillRect(Math.round(sx) + 8, sy - 5, 20, 6);
      }
      // Rising embers moving faster in the foreground
      ctx.fillStyle = engine.level.envEffect === 'VOLCANO' ? '#FF9500' : '#FF87A6';
      for (let i = 0; i < 22; i++) {
        const rx = wrap(i * 61 - cam * 1.1 + Math.sin(t * 2.2 + i) * 18, INTERNAL_WIDTH);
        const ry = INTERNAL_HEIGHT - wrap(i * 31 + t * 44, INTERNAL_HEIGHT);
        ctx.fillRect(Math.round(rx), Math.round(ry), 2, 2);
      }
      break;
    }
  }

  // Boss Rage Mode (<25% HP): Red background pulse & flashing alarm edge!
  if (engine.bigBoss && engine.bigBoss.rageMode && !engine.bigBoss.defeated) {
    const alarmPulse = Math.sin(t * 9) * 0.5 + 0.5;
    ctx.fillStyle = `rgba(220, 38, 38, ${(0.12 + alarmPulse * 0.14).toFixed(2)})`;
    ctx.fillRect(0, 0, INTERNAL_WIDTH, INTERNAL_HEIGHT);
    if (Math.floor(t * 6) % 2 === 0) {
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, INTERNAL_WIDTH - 4, INTERNAL_HEIGHT - 4);
    }
  }

  if (engine.bigBoss && engine.bigBoss.blizzardTimer > 0) {
    const intensity = Math.min(0.76, engine.bigBoss.blizzardTimer * 0.45);
    ctx.fillStyle = `rgba(224, 242, 254, ${intensity.toFixed(2)})`;
    ctx.fillRect(0, 0, INTERNAL_WIDTH, INTERNAL_HEIGHT);
  }

  if (engine.bigBoss && engine.bigBoss.smokeCoverTimer > 0) {
    const intensity = Math.min(0.76, engine.bigBoss.smokeCoverTimer * 0.45);
    ctx.fillStyle = `rgba(12, 14, 22, ${intensity.toFixed(2)})`;
    ctx.fillRect(0, 0, INTERNAL_WIDTH, INTERNAL_HEIGHT);
  }

  if (engine.section === 'BIG_BOSS_INTRO') {
    ctx.fillStyle = 'rgba(8, 10, 16, 0.36)';
    ctx.fillRect(0, 0, INTERNAL_WIDTH, INTERNAL_HEIGHT);
  }
}

function drawPlacementDebugOutline(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  assets: LoadedAssets,
  pl: SpritePlacement
): void {
  const outline = getDebugOutlineCanvas(assets, pl.sheet, pl.rect, pl.w, pl.h);
  if (!outline) return;
  const rx = Math.round(pl.x - engine.cameraX);
  const ry = Math.round(pl.y);
  const rw = Math.round(pl.w);
  const rh = Math.round(pl.h);
  if (pl.flipX) {
    ctx.save();
    ctx.translate(rx + rw, ry);
    ctx.scale(-1, 1);
    ctx.drawImage(outline, 0, 0, rw, rh);
    ctx.restore();
  } else {
    ctx.drawImage(outline, rx, ry, rw, rh);
  }
}

function drawDebugHitboxes(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  assets: LoadedAssets
): void {
  // 1. Articulated Big Boss Parts (green pixel-accurate alpha-mask outlines matching exact transforms!)
  const boss = engine.bigBoss;
  if (boss && !boss.submerged) {
    const introOffset =
      engine.section === 'BIG_BOSS_INTRO' && boss.levelId === 6
        ? Math.round((1 - boss.wallSmashProgress) * 165)
        : 0;
    const orderedParts = [...boss.parts].sort((a, b) => a.zIndex - b.zIndex);

    ctx.save();
    if (Math.abs(boss.tiltAngle) > 0.002) {
      const cx = Math.round(boss.x + boss.w * 0.5 - engine.cameraX) + introOffset;
      const cy = Math.round(boss.y + boss.h * 0.5);
      ctx.translate(cx, cy);
      ctx.rotate(boss.tiltAngle);
      ctx.translate(-cx, -cy);
    }

    for (const part of orderedParts) {
      if (!part.visible || part.destroyed) continue;
      if (!part.hittable && !part.destructible && !part.isCore) continue;
      const outline = getDebugOutlineCanvas(assets, boss.sheet, part.rect, part.drawW, part.drawH);
      if (!outline) continue;

      const px = Math.round(boss.x + part.anchorX + part.offsetX + (part.hitJoltX ?? 0) - engine.cameraX) + introOffset;
      const py = Math.round(boss.y + part.anchorY + part.offsetY + (part.hitJoltY ?? 0));
      const totalAngle = part.angle + (part.hitJoltAngle ?? 0);
      const ox = -Math.round(part.drawW * part.pivotX);
      const oy = -Math.round(part.drawH * part.pivotY);

      ctx.save();
      ctx.translate(px, py);
      if (totalAngle !== 0) ctx.rotate(totalAngle);
      ctx.scale(part.flipX ? -part.scaleX : part.scaleX, part.scaleY);
      ctx.drawImage(outline, ox, oy, Math.round(part.drawW), Math.round(part.drawH));
      ctx.restore();
    }
    ctx.restore();
  }

  // 2. Mini-Boss articulated parts + twin partner green alpha-mask outlines
  const mb = engine.miniBoss;
  if (mb && !mb.burrowed) {
    if (mb.hp > 0) {
      const orderedParts = [...mb.parts].sort((a, b) => a.zIndex - b.zIndex);
      ctx.save();
      if (Math.abs(mb.tiltAngle ?? 0) > 0.002) {
        const cx = Math.round(mb.x + mb.w * 0.5 - engine.cameraX);
        const cy = Math.round(mb.y + mb.h * 0.5);
        ctx.translate(cx, cy);
        ctx.rotate(mb.tiltAngle ?? 0);
        ctx.translate(-cx, -cy);
      }
      for (const part of orderedParts) {
        if (!part.visible || part.destroyed) continue;
        if (!part.hittable && !part.destructible) continue;
        const outline = getDebugOutlineCanvas(assets, mb.sheet, part.rect, part.drawW, part.drawH);
        if (!outline) continue;

        const px = Math.round(mb.x + part.anchorX + part.offsetX + (part.hitJoltX ?? 0) - engine.cameraX);
        const py = Math.round(mb.y + part.anchorY + part.offsetY + (part.hitJoltY ?? 0));
        const totalAngle = part.angle + (part.hitJoltAngle ?? 0);
        const ox = -Math.round(part.drawW * part.pivotX);
        const oy = -Math.round(part.drawH * part.pivotY);

        ctx.save();
        ctx.translate(px, py);
        if (totalAngle !== 0) ctx.rotate(totalAngle);
        ctx.scale(part.flipX ? -part.scaleX : part.scaleX, part.scaleY);
        ctx.drawImage(outline, ox, oy, Math.round(part.drawW), Math.round(part.drawH));
        ctx.restore();
      }
      ctx.restore();
    }
    const twinPl = getMiniBossTwinPlacement(mb);
    if (twinPl) drawPlacementDebugOutline(ctx, engine, assets, twinPl);
  }

  // 3. Normal Enemies green alpha-mask outlines
  for (const e of engine.enemies) {
    const sx = e.x - engine.cameraX;
    if (sx + e.w < -40 || sx > INTERNAL_WIDTH + 40) continue;
    drawPlacementDebugOutline(ctx, engine, assets, getEnemySpritePlacement(e));
  }

  // 4. Destructible Cover Crates outline (enemy-bullet blocker only)
  ctx.save();
  ctx.strokeStyle = '#00FF55';
  ctx.lineWidth = 1;
  for (const pl of engine.platforms) {
    if (pl.kind === 'CRATE' && pl.hp > 0) {
      ctx.strokeRect(
        Math.round(pl.x - engine.cameraX) + 0.5,
        Math.round(pl.y) + 0.5,
        Math.round(pl.w) - 1,
        Math.round(pl.h) - 1
      );
    }
  }

  // 5. Player bullet center dots to verify pixel-exact contact
  ctx.fillStyle = '#FFE066';
  for (const pr of engine.projectiles) {
    if (!pr.fromPlayer) continue;
    ctx.fillRect(
      Math.round(pr.x + pr.w * 0.5 - engine.cameraX) - 1,
      Math.round(pr.y + pr.h * 0.5) - 1,
      2,
      2
    );
  }
  ctx.restore();
}

function drawPopups(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
  for (const pop of engine.popups) {
    drawPixelLabel(ctx, pop.text, Math.round(pop.x), Math.round(pop.y), pop.color);
  }
}

function drawDamageNumbers(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
  if (engine.damageNumbers.length === 0) return;
  ctx.save();
  ctx.font = 'bold 6px "Press Start 2P", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const dn of engine.damageNumbers) {
    const sx = Math.round(dn.x - engine.cameraX);
    const sy = Math.round(dn.y);
    ctx.globalAlpha = Math.max(0, Math.min(1, dn.life / Math.max(0.05, dn.maxLife * 0.45)));
    ctx.fillStyle = '#090A10';
    ctx.fillText(dn.text, sx + 1, sy + 1);
    ctx.fillText(dn.text, sx - 1, sy + 1);
    ctx.fillText(dn.text, sx + 1, sy - 1);
    ctx.fillText(dn.text, sx - 1, sy - 1);
    ctx.fillStyle = dn.color;
    ctx.fillText(dn.text, sx, sy);
  }
  ctx.restore();
}

function drawPixelLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  color: string
): void {
  ctx.save();
  ctx.font = 'bold 8px "Press Start 2P", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#090A10';
  ctx.fillText(text, centerX + 1, y + 1);
  ctx.fillText(text, centerX - 1, y + 1);
  ctx.fillText(text, centerX + 1, y - 1);
  ctx.fillText(text, centerX - 1, y - 1);
  ctx.fillStyle = color;
  ctx.fillText(text, centerX, y);
  ctx.restore();
}
