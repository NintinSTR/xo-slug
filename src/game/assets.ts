import { fetchCachedImage } from './assetCache';
import { LEVEL_MUSIC_MAP, MusicSampleKey, soundEngine } from './audio';
import { SpriteRect } from './types';

// Right-sized WebP assets (95.5% smaller than original PNGs) + Lite pack CP coin sprites.
// Sprite sheets are scaled to exact 0.5x of original dimensions (still >= drawn size on 480x270 canvas).
// Backgrounds are resized to exact INTERNAL_HEIGHT (270px) preserving seamless tile proportions.
export const ASSET_URLS = {
  logo: '/assets/opt/logo.webp',
  deek: '/assets/opt/deek.webp',
  enemies: '/assets/opt/enemies.webp',
  minibosses123: '/assets/opt/minibosses123.webp',
  minibosses456: '/assets/opt/minibosses456.webp',
  // Articulated multi-part boss sprite sheets (0.5x crisp WebP)
  bossParts1: '/assets/opt/bossParts1.webp',
  bossParts2: '/assets/opt/bossParts2.webp',
  bossParts3: '/assets/opt/bossParts3.webp',
  bossParts4: '/assets/opt/bossParts4.webp',
  bossParts5: '/assets/opt/bossParts5.webp',
  bossParts6: '/assets/opt/bossParts6.webp',
  // Dedicated VFX sprite sheet (0.5x crisp WebP)
  vfx: '/assets/opt/vfx.webp',
  // Rug Lord title backdrop (exact 635x384 canvas size WebP)
  boss6: '/assets/opt/boss6_title.webp',
  // Seamless looping backgrounds (270px tall WebP)
  bg1: '/assets/opt/bg1.webp',
  bg2: '/assets/opt/bg2.webp',
  bg3: '/assets/opt/bg3.webp',
  bg4: '/assets/opt/bg4.webp',
  bg5: '/assets/opt/bg5.webp',
  bg6: '/assets/opt/bg6.webp',
  // CP Coin pickup & HUD sprites (Lite pack, crisp original green alpha)
  cpCoin32: '/assets/aistudio/cp_coin_32_450f39ac.png',
  cpCoin64: '/assets/aistudio/cp_coin_64_90dc3793.png',
  cpCoinSpin: '/assets/aistudio/cp_coin_spin_8f_64_18be7185.png',
} as const;

export type AssetKey = keyof typeof ASSET_URLS;

// Scale helper mapping verified original 1x coordinates to exact 0.5x optimized WebP sheets
const s = (x: number, y: number, w: number, h: number): SpriteRect => ({
  x: Math.round(x * 0.5),
  y: Math.round(y * 0.5),
  w: Math.max(1, Math.round(w * 0.5)),
  h: Math.max(1, Math.round(h * 0.5)),
});

// Verified pixel rects from player_deek_sprites (512x512 WebP, 0.5x of 1024x1024)
export const DEEK_FRAMES = {
  idle: [
    s(30, 24, 187, 178),
    s(234, 24, 186, 178),
    s(436, 24, 188, 178),
  ] as SpriteRect[],
  run: [
    s(22, 220, 150, 174),
    s(185, 220, 151, 171),
    s(348, 220, 145, 175),
    s(504, 220, 154, 172),
    s(668, 220, 150, 175),
    s(830, 220, 187, 175),
  ] as SpriteRect[],
  shoot: [
    s(28, 414, 264, 180),
    s(292, 414, 260, 180),
    s(552, 414, 233, 180),
  ] as SpriteRect[],
  jump: s(793, 412, 185, 188),
  jumpShoot: [
    s(29, 608, 227, 192),
    s(270, 609, 222, 184),
  ] as SpriteRect[],
  crouchShoot: s(558, 624, 280, 162),
  throw: [
    s(28, 818, 176, 184),
    s(286, 818, 177, 184),
  ] as SpriteRect[],
  grenadeSprite: s(229, 867, 29, 39),
  hurt: s(569, 821, 191, 182),
  victoryBody: s(792, 805, 183, 199),
  victoryFull: s(780, 762, 222, 242),
  portrait: s(56, 26, 120, 112),
};

// Verified rects from enemies_and_pickups (704x384 WebP, 0.5x of 1408x768)
export const ENEMY_FRAMES = {
  bearIdle: [
    s(27, 44, 75, 97),
    s(112, 44, 75, 97),
  ] as SpriteRect[],
  bearRun: [
    s(222, 44, 73, 97),
    s(295, 44, 64, 97),
    s(368, 44, 76, 97),
    s(454, 44, 75, 97),
  ] as SpriteRect[],
  bearShoot: [
    s(556, 44, 87, 97),
    s(645, 44, 75, 97),
    s(726, 44, 69, 97),
    s(795, 44, 113, 97),
  ] as SpriteRect[],
  bearDeath: [
    s(931, 28, 69, 113),
    s(1011, 52, 80, 89),
    s(1100, 79, 89, 62),
    s(1199, 36, 87, 102),
    s(1297, 42, 82, 98),
  ] as SpriteRect[],
  shieldBear: [
    s(30, 254, 88, 110),
    s(127, 254, 90, 110),
    s(227, 254, 82, 110),
  ] as SpriteRect[],
  bazookaBear: [
    s(335, 300, 146, 63),
    s(489, 267, 97, 96),
    s(595, 263, 131, 100),
  ] as SpriteRect[],
  jetpackBear: [
    s(745, 228, 62, 108),
    s(818, 220, 64, 122),
    s(892, 229, 60, 132),
    s(964, 260, 60, 104),
  ] as SpriteRect[],
  rugDrone: [
    s(1048, 300, 105, 52),
    s(1163, 298, 105, 52),
    s(1279, 301, 105, 52),
  ] as SpriteRect[],
  miniTank: [
    s(32, 439, 148, 119),
    s(197, 434, 148, 124),
    s(362, 435, 149, 123),
    s(527, 435, 183, 123),
  ] as SpriteRect[],
  pickups: {
    CRATE_H: s(62, 620, 94, 90),
    CRATE_F: s(237, 620, 94, 90),
    CRATE_R: s(411, 620, 94, 90),
    GRENADES: s(584, 630, 79, 80),
    GOLD_COIN: s(742, 629, 70, 77),
    XO_TOKEN: s(897, 629, 70, 77),
    HEALTH_EGG: s(1036, 634, 104, 71),
  },
  hostageTied: s(1203, 635, 56, 75),
  hostageSalute: s(1293, 604, 71, 107),
};

export const MINIBOSS_FRAMES = {
  L1_PUMP_COPTER: { sheet: 'minibosses123' as AssetKey, rect: s(12, 69, 455, 306) },
  L2_DOCK_CRANE: { sheet: 'minibosses123' as AssetKey, rect: s(474, 71, 460, 640) },
  L3_SAND_WORM: { sheet: 'minibosses123' as AssetKey, rect: s(958, 120, 430, 590) },
  L4_YETI_WALKER: { sheet: 'minibosses456' as AssetKey, rect: s(25, 84, 377, 575) },
  L5_BOMBER_JET: { sheet: 'minibosses456' as AssetKey, rect: s(406, 122, 532, 377) },
  L6_LASER_BEAR_FLY: { sheet: 'minibosses456' as AssetKey, rect: s(999, 129, 352, 275) },
  L6_LASER_BEAR_A: { sheet: 'minibosses456' as AssetKey, rect: s(945, 398, 224, 262) },
  L6_LASER_BEAR_B: { sheet: 'minibosses456' as AssetKey, rect: s(1170, 398, 224, 262) },
};

// Non-overlapping articulated sub-part rects sliced from the cleaned mini-boss sheets
export const MINIBOSS_SUBPARTS = {
  L2_DOCK_CRANE: {
    boom: s(556, 71, 238, 266),
    body: s(594, 330, 204, 138),
    clawArm: s(792, 214, 142, 254),
    legsLeft: s(506, 462, 206, 249),
    legsRight: s(710, 462, 208, 249),
  },
  L3_SAND_WORM: {
    drillHead: s(960, 120, 382, 238),
    midCoil: s(1126, 312, 262, 196),
    sandBase: s(958, 500, 430, 210),
  },
  L4_YETI_WALKER: {
    cannons: s(54, 84, 312, 94),
    torso: s(132, 170, 198, 248),
    armBack: s(25, 194, 116, 298),
    armFront: s(320, 266, 82, 202),
    legBack: s(76, 414, 152, 245),
    legFront: s(226, 414, 160, 245),
  },
  L5_BOMBER_JET: {
    fuselage: s(406, 122, 532, 284),
    bombRack: s(636, 398, 172, 101),
  },
  L6_LASER_BEAR_A: {
    upper: s(945, 398, 224, 172),
    legs: s(976, 564, 162, 96),
  },
};

// Verified pixel rects for all 6 articulated boss part sheets (0.5x WebP)
export const BOSS_PART_RECTS = {
  L1: {
    body: s(28, 28, 486, 272),
    damagedBody: s(886, 474, 484, 266),
    buzzsawClaw: s(540, 68, 418, 146),
    flameClaw: s(992, 82, 380, 152),
    legs: s(26, 316, 308, 216),
    eyes: s(378, 348, 152, 124),
    twinCannon: s(622, 334, 402, 114),
    gunnerShoot: s(50, 552, 250, 182),
    gunnerDuck: s(348, 572, 222, 142),
    gunnerPanic: s(636, 536, 224, 178),
  },
  L2: {
    body: s(26, 28, 652, 242),
    damagedBody: s(8, 474, 684, 290),
    jaw: s(750, 36, 312, 196),
    tail: s(1132, 34, 246, 214),
    harpoonPod: s(30, 314, 186, 106),
    deckCannon: s(278, 316, 172, 94),
    periscopeTower: s(524, 284, 124, 162),
    captainPoint: s(740, 284, 174, 200),
    captainLaugh: s(990, 284, 128, 202),
    captainAngry: s(1210, 288, 156, 198),
  },
  L3: {
    body: s(10, 38, 780, 288),
    damagedBody: s(544, 396, 820, 334),
    drill: s(852, 18, 318, 196),
    doubleCannon: s(876, 248, 334, 132),
    smokestack: s(1236, 230, 118, 144),
    wheelDrive: s(40, 354, 348, 162),
    roofMortar: s(56, 524, 106, 74),
    bearStand: s(40, 626, 80, 114),
    bearGrenade: s(184, 628, 108, 112),
    bearFall: s(346, 638, 116, 98),
  },
  L4: {
    torso: s(16, 22, 410, 376),
    // Cleanly isolated non-overlapping slots populated by cleanAndOutlineSpriteSheet on bossParts4 (704x584)
    freezeArm: { x: 0, y: 384, w: 142, h: 171 } as SpriteRect,
    fistArm: { x: 160, y: 384, w: 120, h: 189 } as SpriteRect,
    shoulderPod: s(942, 40, 256, 240),
    vaultCoreOpen: s(1210, 180, 182, 162),
    upperLeg: s(66, 444, 148, 184),
    fullLeg: s(264, 444, 208, 284),
    headIdle: s(572, 488, 206, 170),
    headRoar: s(854, 476, 202, 238),
    headCracked: s(1130, 484, 214, 186),
  },
  L5: {
    balloon: s(28, 12, 632, 256),
    damagedBalloon: s(808, 450, 596, 254),
    gondola: s(692, 92, 652, 150),
    frontGatling: s(8, 306, 494, 162),
    turret: s(670, 318, 138, 78),
    propFrames: [
      s(902, 268, 148, 150),
      s(1086, 268, 126, 132),
      s(1262, 268, 124, 132),
    ] as SpriteRect[],
    bombBayClosed: s(6, 568, 268, 100),
    bombBayOpen: s(296, 542, 306, 170),
    fighterPlane: s(626, 582, 162, 86),
  },
  L6: {
    head: s(196, 0, 354, 260),
    drillArm: s(740, 42, 432, 190),
    gatlingArm: s(8, 300, 444, 198),
    pilotLevers: s(466, 292, 120, 100),
    pilotLaugh: s(594, 294, 110, 98),
    pilotParachute: [
      s(712, 276, 90, 122),
      s(594, 404, 92, 122),
    ] as SpriteRect[],
    treads: s(810, 342, 512, 130),
    missilePod: s(66, 578, 254, 176),
    smokestack: s(462, 592, 110, 162),
    damagedCoreBody: s(784, 538, 394, 260),
  },
};

// Verified pixel rects for vfx_effects_sheet (704x384 WebP, 0.5x of 1408x768)
export const VFX_RECTS = {
  waterSplash: [
    s(24, 54, 140, 76),
    s(192, 38, 142, 92),
    s(376, 56, 128, 74),
    s(564, 76, 108, 54),
    s(746, 92, 96, 38),
  ] as SpriteRect[],
  explosion: [
    s(24, 170, 132, 124),
    s(188, 168, 156, 126),
    s(364, 164, 152, 130),
    s(540, 156, 150, 138),
    s(728, 158, 138, 136),
    s(898, 156, 144, 138),
    s(1086, 162, 122, 108),
  ] as SpriteRect[],
  hitSpark: [
    s(38, 352, 62, 62),
    s(168, 340, 82, 82),
    s(314, 354, 64, 62),
    s(444, 344, 72, 72),
  ] as SpriteRect[],
  muzzleFlash: [
    s(726, 340, 104, 82),
    s(874, 340, 132, 82),
    s(1048, 346, 140, 72),
    s(1228, 340, 156, 80),
  ] as SpriteRect[],
  smoke: [
    s(28, 472, 90, 124),
    s(172, 470, 80, 126),
    s(312, 468, 78, 116),
    s(456, 470, 68, 96),
    s(598, 470, 64, 66),
  ] as SpriteRect[],
  debris: [
    s(770, 474, 112, 116),
    s(908, 476, 142, 118),
    s(1076, 484, 90, 100),
    s(1188, 484, 186, 106),
  ] as SpriteRect[],
  groundCrack: [
    s(12, 680, 156, 74),
    s(196, 664, 150, 90),
    s(372, 664, 152, 90),
    s(558, 684, 142, 66),
  ] as SpriteRect[],
  warningCircleBig: s(772, 642, 108, 106),
  warningAimLine: s(878, 690, 248, 10),
  warningCircleSmall: s(1126, 664, 66, 64),
};

export interface SpriteAlphaMask {
  width: number;
  height: number;
  // 1 where pixel alpha > 40, 0 otherwise
  solid: Uint8Array;
}

export interface LoadedAssets {
  images: Record<AssetKey, HTMLImageElement | HTMLCanvasElement>;
  whiteMasks: Partial<Record<AssetKey, HTMLCanvasElement>>;
  redMasks: Partial<Record<AssetKey, HTMLCanvasElement>>;
  alphaMasks: Partial<Record<AssetKey, SpriteAlphaMask>>;
  xoSlugTank: HTMLCanvasElement;
  roosterLifeIcon: HTMLCanvasElement;
  commandPortrait: HTMLCanvasElement;
}

// Start bundle: ONLY title art, player sprites, shared core, and Level 1 assets
export const START_ASSET_KEYS: AssetKey[] = [
  'logo',
  'boss6',
  'deek',
  'enemies',
  'vfx',
  'cpCoin32',
  'cpCoin64',
  'cpCoinSpin',
  'bg1',
  'minibosses123',
  'bossParts1',
];

// Assets required for each individual level (Levels 1-6)
export const LEVEL_ASSET_KEYS: Record<number, AssetKey[]> = {
  1: ['bg1', 'minibosses123', 'bossParts1'],
  2: ['bg2', 'minibosses123', 'bossParts2'],
  3: ['bg3', 'minibosses123', 'bossParts3'],
  4: ['bg4', 'minibosses456', 'bossParts4'],
  5: ['bg5', 'minibosses456', 'bossParts5'],
  6: ['bg6', 'minibosses456', 'bossParts6'],
};

const BOSS_AND_MINIBOSS_KEYS = new Set<AssetKey>([
  'bossParts1',
  'bossParts2',
  'bossParts3',
  'bossParts4',
  'bossParts5',
  'bossParts6',
  'minibosses123',
  'minibosses456',
]);

const MASK_KEYS = new Set<AssetKey>([
  'enemies',
  'minibosses123',
  'minibosses456',
  'bossParts1',
  'bossParts2',
  'bossParts3',
  'bossParts4',
  'bossParts5',
  'bossParts6',
]);

// Clean green chroma-key fringe, erode jagged semi-transparent edges by 1px (on 0.5x sheet),
// prune stray specks, and add a crisp 2px dark pixel-art outline (#090A10) matching the art style.
function cleanAndOutlineSpriteSheet(
  img: HTMLImageElement,
  opts: {
    erodePasses: number;
    outlineRadius: number;
    stripGridLines?: boolean;
    cleanDockCraneBall?: boolean;
    isolateL4Arms?: boolean;
  }
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = opts.isolateL4Arms ? img.height + 200 : img.height;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);
  if (img.width === 0 || img.height === 0) return c;

  try {
    const w = img.width;
    const h = img.height;
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    // Pass 1: Strip faint alpha, gridlines, strong chroma-key green, and Dock Crane's baked static wrecking ball
    for (let y = 0; y < h; y++) {
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        const i = (rowOff + x) * 4;
        const a = d[i + 3];
        if (a === 0) continue;

        if (opts.cleanDockCraneBall && y >= 61 && y <= 213 && x >= 233) {
          const maxClearX = Math.min(298, 281 + (y - 55) * 0.14);
          if (x < maxClearX) {
            d[i + 3] = 0;
            continue;
          }
        }

        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];

        // Faint semi-transparent background remnant
        if (a < (opts.erodePasses === 0 ? 44 : 68)) {
          d[i + 3] = 0;
          continue;
        }
        // Thin green / pale mint separator lines on sheets like Zeppelin/Whale
        if (
          opts.stripGridLines &&
          ((g > 195 && r < 155 && b < 155) || (g > 220 && r > 210 && b > 210 && a < 220))
        ) {
          d[i + 3] = 0;
          continue;
        }
        // Chroma-key green background remnants & floating green blobs
        if (
          (g > 130 && g - r > 26 && g - b > 26) ||
          (g > 92 && g - r > 32 && g - b > 28) ||
          (g > 165 && g > r + 18 && g > b + 24 && a < 245)
        ) {
          d[i + 3] = 0;
          continue;
        }
      }
    }

    // Pass 2: Erode jagged alpha & green-tinted edge pixels
    const solid = new Uint8Array(w * h);
    const toClear = new Uint8Array(w * h);
    for (let pass = 0; pass < opts.erodePasses; pass++) {
      for (let p = 0; p < w * h; p++) {
        solid[p] = d[p * 4 + 3] > 0 ? 1 : 0;
      }
      toClear.fill(0);

      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const p = row + x;
          if (!solid[p]) continue;

          // Count transparent 4-neighbors
          let transN = 0;
          if (x === 0 || !solid[p - 1]) transN++;
          if (x === w - 1 || !solid[p + 1]) transN++;
          if (y === 0 || !solid[p - w]) transN++;
          if (y === h - 1 || !solid[p + w]) transN++;
          if (transN === 0) continue;

          const i = p * 4;
          const r = d[i];
          const g = d[i + 1];
          const b = d[i + 2];
          const a = d[i + 3];
          const maxRB = r > b ? r : b;

          // Clear semi-transparent edge pixels, green-tinted edge pixels, and jagged perimeter spikes
          const isGreenEdge = g > maxRB + 6 || (g > 85 && g > r + 4 && g > b + 12);
          const isJaggedOuter =
            pass === 0
              ? a < 242 || transN >= 2 || isGreenEdge || (r + g + b > 95)
              : a < 225 || transN >= 3 || isGreenEdge;

          if (isJaggedOuter) {
            toClear[p] = 1;
          }
        }
      }

      for (let p = 0; p < w * h; p++) {
        if (toClear[p]) d[p * 4 + 3] = 0;
      }
    }

    // Pass 2b: Prune tiny isolated 1-2px stray specks + despill any green halo left on outer edge
    for (let p = 0; p < w * h; p++) solid[p] = d[p * 4 + 3] > 0 ? 1 : 0;
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const p = row + x;
        if (!solid[p]) continue;
        const n8 =
          solid[p - w - 1] + solid[p - w] + solid[p - w + 1] +
          solid[p - 1] + solid[p + 1] +
          solid[p + w - 1] + solid[p + w] + solid[p + w + 1];
        if (n8 <= 2) {
          d[p * 4 + 3] = 0;
          solid[p] = 0;
        } else if (n8 < 8) {
          // Despill outer edge pixels so zero green cast survives
          const i = p * 4;
          const maxRB = d[i] > d[i + 2] ? d[i] : d[i + 2];
          if (d[i + 1] > maxRB + 3) {
            d[i + 1] = maxRB;
          }
          // Snap surviving edge pixels to full opacity for crisp pixel-art edges
          d[i + 3] = 255;
        }
      }
    }

    // Pass 3: Add a clean, uniform dark pixel-art outline (#090A10) around the cleaned silhouette
    const rad = opts.outlineRadius;
    if (rad > 0) {
      const r2 = rad * rad + 1;
      const offsets: Array<[number, number]> = [];
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if ((dx !== 0 || dy !== 0) && dx * dx + dy * dy <= r2) {
            offsets.push([dx, dy]);
          }
        }
      }
      const outlineMask = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const p = row + x;
          if (!solid[p]) continue;
          // Only boundary pixels need to dilate into transparent neighbors
          const onEdge =
            x === 0 || x === w - 1 || y === 0 || y === h - 1 ||
            !solid[p - 1] || !solid[p + 1] || !solid[p - w] || !solid[p + w];
          if (!onEdge) continue;
          for (let k = 0; k < offsets.length; k++) {
            const nx = x + offsets[k][0];
            const ny = y + offsets[k][1];
            if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
              const np = ny * w + nx;
              if (!solid[np]) outlineMask[np] = 1;
            }
          }
        }
      }
      for (let p = 0; p < w * h; p++) {
        if (outlineMask[p]) {
          const i = p * 4;
          d[i] = 9;
          d[i + 1] = 10;
          d[i + 2] = 16;
          d[i + 3] = 255;
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);

    // For Level 4 Ice Bear Colossus: copy spotless, non-overlapping isolated arms into the lower strip
    // so freezeArm's cannon tip and fistArm's shoulder pad never bleed into each other's sprite rect.
    if (opts.isolateL4Arms) {
      // Isolated freezeArm (src: 232, 21, 142, 171 -> dst: 0, 384)
      ctx.drawImage(c, 232, 21, 142, 171, 0, 384, 142, 171);
      // Clear fistArm shoulder-pad corner intrusion in top-right of freezeArm rect
      ctx.clearRect(0 + 116, 384 + 0, 26, 88);

      // Isolated fistArm (src: 351, 21, 120, 189 -> dst: 160, 384)
      ctx.drawImage(c, 351, 21, 120, 189, 160, 384, 120, 189);
      // Clear freezeArm cannon-nozzle corner intrusion in bottom-left of fistArm rect
      ctx.clearRect(160 + 0, 384 + 94, 28, 95);
    }
  } catch {
    // Ignore CORS fallback if ever triggered
  }
  return c;
}

function createTintMask(img: HTMLImageElement | HTMLCanvasElement, color: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

const ALPHA_HIT_THRESHOLD = 40;

function buildAlphaMask(img: HTMLImageElement | HTMLCanvasElement): SpriteAlphaMask {
  const w = img.width;
  const h = img.height;
  const solid = new Uint8Array(w * h);
  if (w === 0 || h === 0) {
    return { width: w, height: h, solid };
  }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);
  try {
    const data = ctx.getImageData(0, 0, w, h).data;
    for (let i = 0, p = 0; p < solid.length; i += 4, p++) {
      solid[p] = data[i + 3] > ALPHA_HIT_THRESHOLD ? 1 : 0;
    }
  } catch {
    // Fallback if canvas is tainted
    solid.fill(1);
  }
  return { width: w, height: h, solid };
}

function createXoSlugTankCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 68;
  c.height = 46;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const px = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  px(4, 15, 6, 12, '#2B2F42');
  px(5, 11, 3, 5, '#58607A');
  px(4, 9, 5, 2, '#1A1C28');
  px(16, 8, 28, 12, '#0D0E14');
  px(17, 9, 26, 10, '#A293FF');
  px(18, 9, 24, 3, '#C7BDFF');
  px(17, 16, 26, 3, '#7262CC');
  px(23, 5, 12, 4, '#0D0E14');
  px(24, 6, 10, 2, '#FF87A6');
  px(38, 6, 14, 4, '#0D0E14');
  px(39, 7, 12, 2, '#D0FA49');
  px(42, 11, 24, 7, '#0D0E14');
  px(43, 12, 21, 5, '#7262CC');
  px(43, 12, 21, 2, '#A293FF');
  px(61, 10, 6, 9, '#0D0E14');
  px(62, 11, 4, 7, '#FF87A6');
  px(9, 19, 44, 14, '#0D0E14');
  px(10, 20, 42, 12, '#FF87A6');
  px(11, 20, 40, 3, '#FFB5C8');
  px(10, 29, 42, 3, '#CC5878');
  px(50, 21, 6, 10, '#0D0E14');
  px(50, 22, 5, 8, '#FF87A6');
  px(52, 23, 3, 3, '#18DAEB');
  px(20, 22, 18, 8, '#0D0E14');
  px(21, 23, 16, 6, '#141622');
  px(23, 24, 1, 1, '#D0FA49');
  px(27, 24, 1, 1, '#D0FA49');
  px(24, 25, 3, 2, '#D0FA49');
  px(23, 27, 1, 1, '#D0FA49');
  px(27, 27, 1, 1, '#D0FA49');
  px(30, 24, 5, 1, '#FF87A6');
  px(30, 27, 5, 1, '#FF87A6');
  px(30, 25, 1, 2, '#FF87A6');
  px(34, 25, 1, 2, '#FF87A6');
  px(7, 32, 49, 12, '#0D0E14');
  px(8, 33, 47, 10, '#2B2F42');
  px(9, 34, 45, 8, '#1A1D29');
  for (const wx of [11, 22, 33, 44]) {
    px(wx, 34, 8, 8, '#0D0E14');
    px(wx + 1, 35, 6, 6, '#5D6682');
    px(wx + 2, 36, 4, 4, '#A293FF');
    px(wx + 3, 37, 2, 2, '#FF87A6');
  }
  for (let tx = 9; tx < 54; tx += 4) {
    px(tx, 32, 2, 2, '#58607A');
    px(tx, 42, 2, 2, '#58607A');
  }
  return c;
}

function createRoosterLifeCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const px = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  px(4, 1, 2, 3, '#FF87A6');
  px(7, 0, 2, 4, '#FF87A6');
  px(10, 2, 2, 2, '#FF87A6');
  px(3, 4, 9, 9, '#090A10');
  px(4, 5, 7, 7, '#D0FA49');
  px(3, 5, 9, 2, '#6E7344');
  px(1, 6, 2, 2, '#6E7344');
  px(8, 7, 2, 2, '#FFFFFF');
  px(9, 7, 1, 2, '#090A10');
  px(11, 8, 4, 3, '#FF9500');
  px(12, 9, 2, 1, '#FFB84D');
  px(10, 11, 2, 3, '#FF87A6');
  px(4, 12, 6, 3, '#A293FF');
  return c;
}

// Crisp 32x32 pixel XO HQ Command Officer Portrait for mission briefings
function createCommandPortraitCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const px = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  px(0, 0, 32, 32, '#141B2D');
  for (let y = 2; y < 32; y += 4) px(0, y, 32, 1, '#1E293B');
  px(6, 4, 20, 6, '#090A10');
  px(7, 5, 18, 4, '#2C3E50');
  px(13, 6, 6, 2, '#D0FA49');
  px(6, 9, 20, 2, '#111827');
  px(9, 11, 14, 11, '#090A10');
  px(10, 11, 12, 10, '#FDBA74');
  px(10, 13, 12, 3, '#18DAEB');
  px(11, 14, 4, 1, '#FFFFFF');
  px(7, 13, 3, 5, '#475569');
  px(9, 18, 5, 2, '#94A3B8');
  px(4, 22, 24, 10, '#090A10');
  px(5, 23, 22, 9, '#334155');
  px(13, 23, 6, 9, '#1E293B');
  px(14, 25, 4, 3, '#FF87A6');
  return c;
}

let cachedAssets: LoadedAssets | null = null;
const loadedAssetKeys = new Set<AssetKey>();
const inFlightAssetLoads = new Map<AssetKey, Promise<void>>();
let startBundlePromise: Promise<LoadedAssets> | null = null;

// Background sequential preloader queue (levels 2..6 + streaming music warming)
const bgQueueKeys: AssetKey[] = [];
const bgMusicQueue: MusicSampleKey[] = [];
let bgPumpRunning = false;
let bgPreloadInitialized = false;

function ensureAssetsContainer(): LoadedAssets {
  if (!cachedAssets) {
    cachedAssets = {
      images: {} as Record<AssetKey, HTMLImageElement | HTMLCanvasElement>,
      whiteMasks: {},
      redMasks: {},
      alphaMasks: {},
      xoSlugTank: createXoSlugTankCanvas(),
      roosterLifeIcon: createRoosterLifeCanvas(),
      commandPortrait: createCommandPortraitCanvas(),
    };
  }
  return cachedAssets;
}

export function getLoadedAssets(): LoadedAssets | null {
  return cachedAssets;
}

function loadSingleAssetKey(key: AssetKey): Promise<void> {
  if (loadedAssetKeys.has(key)) return Promise.resolve();
  const existing = inFlightAssetLoads.get(key);
  if (existing) return existing;

  const container = ensureAssetsContainer();
  const p = fetchCachedImage(ASSET_URLS[key])
    .then((rawImg) => {
      if (BOSS_AND_MINIBOSS_KEYS.has(key) && rawImg.width > 0) {
        if (key === 'bossParts4') {
          // Level 4 Ice Bear Colossus: no erode or internal per-part outline (outer 1px #1B2A3A outline is drawn on whole boss)
          container.images[key] = cleanAndOutlineSpriteSheet(rawImg, {
            erodePasses: 0,
            outlineRadius: 0,
            isolateL4Arms: true,
          });
        } else {
          container.images[key] = cleanAndOutlineSpriteSheet(rawImg, {
            erodePasses: 1,
            outlineRadius: 2,
            stripGridLines: key === 'bossParts5' || key === 'bossParts2',
            cleanDockCraneBall: key === 'minibosses123',
          });
        }
      } else {
        container.images[key] = rawImg;
      }

      if (MASK_KEYS.has(key) && container.images[key] && container.images[key].width > 0) {
        container.whiteMasks[key] = createTintMask(container.images[key], '#FFFFFF');
        container.alphaMasks[key] = buildAlphaMask(container.images[key]);
      }
      loadedAssetKeys.add(key);
    })
    .finally(() => {
      inFlightAssetLoads.delete(key);
    });

  inFlightAssetLoads.set(key, p);
  return p;
}

// Step 1: Load ONLY what is needed to start (Title art, Player, Shared core, Level 1)
export function loadStartAssets(
  onProgress?: (loaded: number, total: number) => void
): Promise<LoadedAssets> {
  if (startBundlePromise) {
    return startBundlePromise;
  }

  ensureAssetsContainer();
  const total = START_ASSET_KEYS.length;
  let loaded = 0;

  startBundlePromise = Promise.all(
    START_ASSET_KEYS.map((key) =>
      loadSingleAssetKey(key).then(() => {
        loaded += 1;
        onProgress?.(loaded, total);
      })
    )
  ).then(() => ensureAssetsContainer());

  return startBundlePromise;
}

// Compatibility wrapper
export async function loadAllAssets(onProgress?: (pct: number) => void): Promise<LoadedAssets> {
  return loadStartAssets((loaded, total) => {
    onProgress?.(total > 0 ? Math.round((loaded / total) * 100) : 100);
  });
}

export function isLevelAssetsReady(levelId: number): boolean {
  const keys = LEVEL_ASSET_KEYS[levelId] ?? LEVEL_ASSET_KEYS[1];
  return keys.every((k) => loadedAssetKeys.has(k));
}

export async function ensureLevelAssetsLoaded(levelId: number): Promise<void> {
  const keys = LEVEL_ASSET_KEYS[levelId] ?? LEVEL_ASSET_KEYS[1];
  const missing = keys.filter((k) => !loadedAssetKeys.has(k));
  if (missing.length === 0) return;
  await Promise.all(missing.map((k) => loadSingleAssetKey(k)));
}

export function isAllLevelsReady(): boolean {
  for (let lvl = 1; lvl <= 6; lvl++) {
    if (!isLevelAssetsReady(lvl)) return false;
  }
  return true;
}

function yieldToMainThread(delayMs = 90): Promise<void> {
  return new Promise((resolve) => {
    const ric =
      typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function'
        ? window.requestIdleCallback.bind(window)
        : null;
    if (ric) {
      ric(() => resolve(), { timeout: Math.max(120, delayMs) });
    } else {
      globalThis.setTimeout(resolve, delayMs);
    }
  });
}

async function pumpBackgroundQueue(): Promise<void> {
  if (bgPumpRunning) return;
  bgPumpRunning = true;
  try {
    // Load remaining image assets one by one quietly in the background
    while (bgQueueKeys.length > 0) {
      const nextKey = bgQueueKeys.shift()!;
      if (loadedAssetKeys.has(nextKey)) continue;
      await yieldToMainThread(100);
      await loadSingleAssetKey(nextKey);
    }
    // Then gently warm remaining music tracks in browser Cache Storage one by one
    while (bgMusicQueue.length > 0) {
      const nextTrack = bgMusicQueue.shift()!;
      await yieldToMainThread(250);
      await soundEngine.warmMusicTrack(nextTrack);
    }
  } finally {
    bgPumpRunning = false;
    if (bgQueueKeys.length > 0 || bgMusicQueue.length > 0) {
      void pumpBackgroundQueue();
    }
  }
}

// Prioritize loading a specific level's assets & music in the background (e.g. next level while playing)
export function preloadLevelInBackground(levelId: number): void {
  if (levelId < 1 || levelId > 6) return;
  const keys = LEVEL_ASSET_KEYS[levelId] ?? [];
  // Insert missing keys at the front of the queue so next level always finishes first
  for (let i = keys.length - 1; i >= 0; i--) {
    const k = keys[i];
    if (loadedAssetKeys.has(k)) continue;
    const existingIdx = bgQueueKeys.indexOf(k);
    if (existingIdx !== -1) bgQueueKeys.splice(existingIdx, 1);
    bgQueueKeys.unshift(k);
  }
  const track = LEVEL_MUSIC_MAP[levelId];
  if (track) {
    const idx = bgMusicQueue.indexOf(track);
    if (idx !== -1) bgMusicQueue.splice(idx, 1);
    bgMusicQueue.unshift(track);
  }
  void pumpBackgroundQueue();
}

// Step 2: Quietly load Levels 2-6 images & warm music tracks one by one after Title Screen appears
export function startBackgroundPreload(): void {
  if (bgPreloadInitialized) {
    void pumpBackgroundQueue();
    return;
  }
  bgPreloadInitialized = true;

  const remainingLevels = [2, 3, 4, 5, 6];
  for (const lvl of remainingLevels) {
    const keys = LEVEL_ASSET_KEYS[lvl] ?? [];
    for (const k of keys) {
      if (!loadedAssetKeys.has(k) && !bgQueueKeys.includes(k)) {
        bgQueueKeys.push(k);
      }
    }
  }

  const musicOrder: MusicSampleKey[] = [
    'title_theme',
    'level1_market_street',
    'boss_battle',
    'level2_liquidation_docks',
    'level3_gas_fee_canyon',
    'level4_cold_wallet_tundra',
    'level5_leverage_skies',
    'level6_bear_fortress',
  ];
  for (const track of musicOrder) {
    if (!bgMusicQueue.includes(track)) {
      bgMusicQueue.push(track);
    }
  }

  // Slight delay after Title Screen mounts so initial render & music start stay instantaneous
  window.setTimeout(() => {
    void pumpBackgroundQueue();
  }, 350);
}
