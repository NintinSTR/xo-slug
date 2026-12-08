import { DEEK_FRAMES, LoadedAssets } from './assets';
import { formatTimeMs } from './playerProfile';
import { VictoryRunStats } from './types';

export const VICTORY_CARD_WIDTH = 1200;
export const VICTORY_CARD_HEIGHT = 675;
export const VICTORY_CARD_FILENAME = 'xo-slug-victory.png';

export function buildVictoryXText(stats: VictoryRunStats, worldRank: number | null): string {
  const timeStr = formatTimeMs(stats.totalTimeMs);
  const modeLabel = stats.mode.charAt(0) + stats.mode.slice(1).toLowerCase();
  const firstLine =
    !stats.isPractice && worldRank !== null
      ? `I beat the final boss of XO Slug in ${timeStr} on ${modeLabel} mode, World Rank #${worldRank} 🐔`
      : `I beat the final boss of XO Slug in ${timeStr} on ${modeLabel} mode 🐔`;

  return `${firstLine}\nThink you can beat my time? Play here: https://xo-slug-rug-pull-rumble.ai.studio/\nGame made by @NitinkashyapSTR`;
}

/**
 * Draws the 1200x675 XO Market branded victory card onto any canvas context.
 * Used both for the live on-screen Victory Card and for exporting xo-slug-victory.png
 * so the downloaded PNG matches the on-screen card pixel-for-pixel.
 */
export function drawVictoryCardToCanvas(
  canvas: HTMLCanvasElement,
  assets: LoadedAssets,
  stats: VictoryRunStats,
  playerName: string,
  worldRank: number | null,
  rankLoading = false
): void {
  canvas.width = VICTORY_CARD_WIDTH;
  canvas.height = VICTORY_CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = VICTORY_CARD_WIDTH;
  const H = VICTORY_CARD_HEIGHT;

  // 1. Dark XO Market battlefield base
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#090A10';
  ctx.fillRect(0, 0, W, H);

  // Subtle Level 6 fortress atmosphere behind the card
  const bg6 = assets.images.bg6;
  if (bg6 && bg6.width > 0) {
    ctx.save();
    ctx.globalAlpha = 0.26;
    ctx.drawImage(bg6, 0, 0, W, H);
    ctx.restore();
  }

  // Deep radial vignette + pink/lime atmospheric corner glows
  const baseGrad = ctx.createLinearGradient(0, 0, W, H);
  baseGrad.addColorStop(0, 'rgba(9, 10, 16, 0.88)');
  baseGrad.addColorStop(0.5, 'rgba(13, 15, 26, 0.78)');
  baseGrad.addColorStop(1, 'rgba(9, 10, 16, 0.92)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  const pinkGlow = ctx.createRadialGradient(W * 0.82, H * 0.56, 20, W * 0.82, H * 0.56, 420);
  pinkGlow.addColorStop(0, 'rgba(255, 122, 184, 0.24)');
  pinkGlow.addColorStop(0.5, 'rgba(239, 68, 68, 0.10)');
  pinkGlow.addColorStop(1, 'rgba(9, 10, 16, 0)');
  ctx.fillStyle = pinkGlow;
  ctx.fillRect(0, 0, W, H);

  const limeGlow = ctx.createRadialGradient(W * 0.16, H * 0.65, 10, W * 0.16, H * 0.65, 320);
  limeGlow.addColorStop(0, 'rgba(208, 250, 73, 0.16)');
  limeGlow.addColorStop(1, 'rgba(9, 10, 16, 0)');
  ctx.fillStyle = limeGlow;
  ctx.fillRect(0, 0, W, H);

  // Subtle arcade pixel grid texture
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx < W; gx += 32) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 0; gy < H; gy += 32) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }

  // 2. Defeated Rug Lord boss looming darkened/smoldering behind on the right
  const boss6 = assets.images.boss6;
  if (boss6 && boss6.width > 0) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    const aspect = boss6.width / Math.max(1, boss6.height);
    const bh = 440;
    const bw = Math.round(bh * aspect);
    const bx = W - bw + 72;
    const by = H - bh - 36;
    ctx.globalAlpha = 0.42;
    ctx.filter = 'brightness(0.55) saturate(0.75) contrast(1.1)';
    ctx.drawImage(boss6, bx, by, bw, bh);
    ctx.filter = 'none';

    // Smoke plumes rising from defeated Rug Lord
    const smokeSpots = [
      { x: W - 245, y: 245, r: 46, a: 0.25 },
      { x: W - 185, y: 190, r: 58, a: 0.20 },
      { x: W - 320, y: 310, r: 38, a: 0.22 },
      { x: W - 135, y: 270, r: 44, a: 0.18 },
    ];
    for (const s of smokeSpots) {
      const sg = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, s.r);
      sg.addColorStop(0, `rgba(148, 163, 184, ${s.a})`);
      sg.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp red defeat sparks on the ruined mech
    const sparks = [
      [W - 230, 290],
      [W - 170, 340],
      [W - 290, 365],
      [W - 140, 265],
      [W - 260, 420],
    ];
    ctx.globalAlpha = 0.85;
    for (const [sx, sy] of sparks) {
      ctx.fillStyle = '#FF87A6';
      ctx.fillRect(sx, sy, 5, 5);
      ctx.fillStyle = '#D0FA49';
      ctx.fillRect(sx + 6, sy - 6, 3, 3);
    }
    ctx.restore();
  }

  // 3. Heroic Deek with his minigun on the left
  const deek = assets.images.deek;
  if (deek && deek.width > 0) {
    const r = DEEK_FRAMES.shoot[0];
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    // Soft ground shadow beneath Deek
    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    ctx.beginPath();
    ctx.ellipse(176, 566, 95, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    const dw = 290;
    const dh = Math.round(dw * (r.h / Math.max(1, r.w)));
    ctx.drawImage(deek, r.x, r.y, r.w, r.h, 36, 568 - dh, dw, dh);
    ctx.restore();
  }

  // 4. Outer XO Market arcade frame (pink + lime double border)
  ctx.strokeStyle = '#FF87A6';
  ctx.lineWidth = 6;
  ctx.strokeRect(12, 12, W - 24, H - 24);

  ctx.strokeStyle = '#D0FA49';
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 22, W - 44, H - 44);

  // Corner pixel brackets
  const corners = [
    [12, 12],
    [W - 32, 12],
    [12, H - 32],
    [W - 32, H - 32],
  ];
  ctx.fillStyle = '#D0FA49';
  for (const [cx, cy] of corners) {
    ctx.fillRect(cx, cy, 20, 6);
    ctx.fillRect(cx, cy, 6, 20);
  }

  // 5. Top Row: Real XO Market logo (left) + Player Name & Date & World Rank badge (right)
  const logo = assets.images.logo;
  const logoBoxX = 44;
  const logoBoxY = 38;
  const logoBoxH = 54;
  let logoBoxW = 190;
  if (logo && logo.width > 0) {
    const drawH = 38;
    const drawW = Math.round(drawH * (logo.width / Math.max(1, logo.height)));
    logoBoxW = drawW + 26;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(logoBoxX, logoBoxY, logoBoxW, logoBoxH);
    ctx.strokeStyle = '#FF87A6';
    ctx.lineWidth = 4;
    ctx.strokeRect(logoBoxX, logoBoxY, logoBoxW, logoBoxH);
    ctx.drawImage(logo, logoBoxX + 13, logoBoxY + 8, drawW, drawH);
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(logoBoxX, logoBoxY, logoBoxW, logoBoxH);
    ctx.strokeStyle = '#FF87A6';
    ctx.lineWidth = 4;
    ctx.strokeRect(logoBoxX, logoBoxY, logoBoxW, logoBoxH);
    ctx.fillStyle = '#090A10';
    ctx.font = '700 18px "Press Start 2P", monospace';
    ctx.fillText('XO MARKET', logoBoxX + 16, logoBoxY + 35);
  }

  // Player identity + Date top-right
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 18px "Press Start 2P", monospace';
  ctx.fillText(playerName.toUpperCase(), W - 46, 62);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 13px "Press Start 2P", monospace';
  ctx.fillText(stats.date, W - 46, 88);

  // World Rank or PRACTICE pill badge (top-center-right)
  const rankBadgeText = stats.isPractice
    ? 'PRACTICE'
    : rankLoading
      ? 'WORLD RANK ...'
      : worldRank !== null
        ? `WORLD RANK #${worldRank}`
        : 'WORLD RANK --';
  const badgeColor = stats.isPractice ? '#FF9500' : '#D0FA49';

  ctx.font = '700 17px "Press Start 2P", monospace';
  const rankMetrics = ctx.measureText(rankBadgeText);
  const rbW = Math.max(230, Math.ceil(rankMetrics.width) + 38);
  const rbH = 44;
  const rbX = Math.round(logoBoxX + logoBoxW + 24);
  const rbY = 43;

  ctx.fillStyle = badgeColor;
  ctx.fillRect(rbX, rbY, rbW, rbH);
  ctx.strokeStyle = '#090A10';
  ctx.lineWidth = 3;
  ctx.strokeRect(rbX, rbY, rbW, rbH);
  ctx.fillStyle = '#090A10';
  ctx.textAlign = 'center';
  ctx.fillText(rankBadgeText, rbX + rbW / 2, rbY + 29);

  // 6. Big Bold Headline
  ctx.textAlign = 'center';
  ctx.font = '700 31px "Press Start 2P", monospace';
  ctx.fillStyle = '#090A10';
  ctx.fillText('I BEAT THE FINAL BOSS OF XO SLUG', W / 2 + 4, 150 + 4);
  ctx.fillStyle = '#D0FA49';
  ctx.fillText('I BEAT THE FINAL BOSS OF XO SLUG', W / 2, 150);

  // Pink accent divider bar under headline
  ctx.fillStyle = '#FF87A6';
  ctx.fillRect(180, 168, W - 360, 4);

  // 7. Big Readable Center Stats Panel (framed clearly between Deek on left and Rug Lord on right)
  const panelX = 330;
  const panelY = 192;
  const panelW = 590;
  const panelH = 398;

  ctx.fillStyle = 'rgba(11, 13, 24, 0.90)';
  ctx.fillRect(panelX, panelY, panelW, panelH);
  ctx.strokeStyle = '#FF87A6';
  ctx.lineWidth = 4;
  ctx.strokeRect(panelX, panelY, panelW, panelH);

  // Top highlight bar inside stats panel
  ctx.fillStyle = 'rgba(208, 250, 73, 0.14)';
  ctx.fillRect(panelX + 4, panelY + 4, panelW - 8, 66);

  const statRows: Array<{ label: string; value: string; color: string; big?: boolean }> = [
    { label: 'TOTAL TIME', value: formatTimeMs(stats.totalTimeMs), color: '#D0FA49', big: true },
    { label: 'ENEMIES DESTROYED', value: String(stats.enemiesDestroyed), color: '#FFFFFF' },
    { label: 'BOSSES DESTROYED', value: String(stats.bossesDestroyed), color: '#FF87A6' },
    { label: 'AMMO FIRED', value: String(stats.ammoFired), color: '#18DAEB' },
    { label: 'BOMBS USED', value: String(stats.bombsUsed), color: '#FF9500' },
    { label: 'LIVES LOST', value: String(stats.livesLost), color: '#F87171' },
    { label: 'MODE', value: stats.mode, color: '#A293FF' },
  ];

  let rowY = panelY + 48;
  statRows.forEach((row, idx) => {
    const isHero = Boolean(row.big);
    if (idx > 0) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
      ctx.fillRect(panelX + 20, rowY - 36, panelW - 40, 1);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = isHero ? '#FF87A6' : '#CBD5E1';
    ctx.font = isHero ? '700 18px "Press Start 2P", monospace' : '700 15px "Press Start 2P", monospace';
    ctx.fillText(row.label, panelX + 26, rowY);

    ctx.textAlign = 'right';
    ctx.fillStyle = row.color;
    ctx.font = isHero ? '700 28px "Press Start 2P", monospace' : '700 19px "Press Start 2P", monospace';
    ctx.fillText(row.value, panelX + panelW - 26, rowY);

    rowY += isHero ? 64 : 52;
  });

  // 8. Bottom branded footer line
  ctx.fillStyle = 'rgba(9, 10, 16, 0.88)';
  ctx.fillRect(26, H - 62, W - 52, 36);
  ctx.fillStyle = '#FF87A6';
  ctx.fillRect(26, H - 64, W - 52, 2);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '700 13px "Press Start 2P", monospace';
  ctx.fillText(
    'XO SLUG · game by @NitinkashyapSTR · xo-slug-rug-pull-rumble.ai.studio',
    W / 2,
    H - 38
  );
  ctx.textAlign = 'left';
}

export async function renderVictoryCardBlob(
  assets: LoadedAssets,
  stats: VictoryRunStats,
  playerName: string,
  worldRank: number | null
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  try {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
  } catch {
    // Proceed even if fonts API fails
  }

  const canvas = document.createElement('canvas');
  drawVictoryCardToCanvas(canvas, assets, stats, playerName, worldRank, false);

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export async function downloadVictoryCardPng(
  assets: LoadedAssets,
  stats: VictoryRunStats,
  playerName: string,
  worldRank: number | null
): Promise<boolean> {
  const blob = await renderVictoryCardBlob(assets, stats, playerName, worldRank);
  if (!blob) return false;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = VICTORY_CARD_FILENAME;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

export async function shareVictoryOnX(
  assets: LoadedAssets,
  stats: VictoryRunStats,
  playerName: string,
  worldRank: number | null,
  isMobile: boolean
): Promise<'SHARED_NATIVE' | 'OPENED_X_SAVED_CARD'> {
  const text = buildVictoryXText(stats, worldRank);
  const blob = await renderVictoryCardBlob(assets, stats, playerName, worldRank);

  // On phones, if navigator.share supports files, open the native share sheet with the PNG + text
  if (isMobile && blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], VICTORY_CARD_FILENAME, { type: 'image/png' });
      const canShareFiles =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
      if (canShareFiles) {
        await navigator.share({
          files: [file],
          text,
        });
        return 'SHARED_NATIVE';
      }
    } catch (err) {
      // If user explicitly dismissed the native share sheet, don't force a fallback popup
      if (err instanceof Error && err.name === 'AbortError') {
        return 'SHARED_NATIVE';
      }
    }
  }

  // Save the 1200x675 PNG so player can attach it to their post
  if (blob) {
    const url = URL.createObjectURL(blob);
    const dl = document.createElement('a');
    dl.href = url;
    dl.download = VICTORY_CARD_FILENAME;
    document.body.appendChild(dl);
    dl.click();
    document.body.removeChild(dl);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  // Open X intent in a new tab with pre-written URL-encoded text
  const intentUrl = `https://x.com/intent/post?text=${encodeURIComponent(text)}`;
  const link = document.createElement('a');
  link.href = intentUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  return 'OPENED_X_SAVED_CARD';
}
