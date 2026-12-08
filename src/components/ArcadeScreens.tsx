import React, { useEffect, useRef, useState } from 'react';
import { Check, Flame, Gamepad2, Keyboard, Lock, Play, RotateCcw, Share2, Skull, Smartphone, Star, Trophy, User, Volume2, VolumeX } from 'lucide-react';
import { ASSET_URLS, DEEK_FRAMES, LoadedAssets } from '../game/assets';
import { soundEngine } from '../game/audio';
import { VICTORY_CREDITS } from '../game/dialogue';
import { LEVELS } from '../game/levels';
import {
  ControlAction,
  DEFAULT_GAMEPAD_BINDINGS,
  DEFAULT_KEY_BINDINGS,
  Difficulty,
  formatGamepadButton,
  formatKeyCode,
  GamepadAction,
  GamepadBindings,
  HudSnapshot,
  KeyBindings,
  SaveData,
  TouchControlSize,
} from '../game/types';
import { GamepadDebugSnapshot } from '../game/gamepad';

// Crisp pixel sprite cropper component for UI screens (Title Deek, Victory Deek, etc.)
const PixelSpriteView: React.FC<{
  img: HTMLImageElement | HTMLCanvasElement | undefined;
  rect: { x: number; y: number; w: number; h: number };
  width: number;
  height: number;
  className?: string;
}> = ({ img, rect, width, height, className }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !img || img.width === 0) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, c.width, c.height);
  }, [img, rect]);

  return (
    <canvas
      ref={ref}
      width={width}
      height={height}
      className={`pixelated ${className ?? ''}`}
    />
  );
};

export const CREATOR_X_URL = 'https://x.com/NitinkashyapSTR';

const CreatorCreditLink: React.FC<{ className?: string }> = ({ className = '' }) => (
  <a
    href={CREATOR_X_URL}
    target="_blank"
    rel="noopener noreferrer"
    tabIndex={-1}
    className={`inline-block font-silk text-[10px] sm:text-xs text-[#CBD5E1] hover:text-[#FF7AB8] underline decoration-[#FF7AB8]/60 underline-offset-2 transition-colors cursor-pointer ${className}`}
  >
    Made by @NitinkashyapSTR
  </a>
);

// Atmospheric Rug Lord backdrop for TitleScreen: darkened slightly, lower body & tracks falling
// into shadow, thin red edge rim light from the smooth round glow behind it, 1px softened outline,
// layered soft dark ground shadow under tank tracks, and zero rectangular glow box clipping.
const TitleRugLordBackdrop: React.FC<{
  img: HTMLImageElement | HTMLCanvasElement | undefined;
}> = ({ img }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !img || img.width === 0 || img.height === 0) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const w = c.width;
    const h = c.height;
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, w, h);

    try {
      const imgData = ctx.getImageData(0, 0, w, h);
      const d = imgData.data;
      const total = w * h;
      const solid = new Uint8Array(total);
      for (let p = 0; p < total; p++) {
        const a = d[p * 4 + 3];
        if (a < 28) {
          d[p * 4 + 3] = 0;
          solid[p] = 0;
        } else {
          solid[p] = 1;
        }
      }

      // Compute 1..3px inward distance from silhouette boundary for 1px softened outline + thin red rim light
      const dist = new Uint8Array(total);
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const p = row + x;
          if (!solid[p]) continue;
          const isEdge1 =
            x === 0 ||
            x === w - 1 ||
            y === 0 ||
            y === h - 1 ||
            !solid[p - 1] ||
            !solid[p + 1] ||
            !solid[p - w] ||
            !solid[p + w];
          if (isEdge1) {
            dist[p] = 1;
          }
        }
      }
      for (let step = 2; step <= 3; step++) {
        for (let y = 1; y < h - 1; y++) {
          const row = y * w;
          for (let x = 1; x < w - 1; x++) {
            const p = row + x;
            if (!solid[p] || dist[p] !== 0) continue;
            if (
              dist[p - 1] === step - 1 ||
              dist[p + 1] === step - 1 ||
              dist[p - w] === step - 1 ||
              dist[p + w] === step - 1
            ) {
              dist[p] = step;
            }
          }
        }
      }

      for (let y = 0; y < h; y++) {
        const ny = y / h;
        // Let the lower body and tank tracks fall deeply and naturally into shadow
        const lowerT = Math.max(0, Math.min(1, (ny - 0.45) / 0.53));
        const lowerShadow = 1 - lowerT * lowerT * 0.76;
        // Extra subtle darkening right at the bottom contact edge of the tracks
        const trackBaseT = Math.max(0, Math.min(1, (ny - 0.84) / 0.16));
        const trackContactShadow = 1 - trackBaseT * 0.42;
        // Red rim light fades smoothly down into the shadowed lower tracks
        const rimHeightFade = Math.max(0.05, Math.min(1, 1 - Math.max(0, (ny - 0.6) / 0.36)));

        const row = y * w;
        for (let x = 0; x < w; x++) {
          const p = row + x;
          const i = p * 4;
          const a = d[i + 3];
          if (a === 0) continue;

          const nx = x / w;
          let r = d[i];
          let g = d[i + 1];
          let b = d[i + 2];

          // Preserve smoldering red eyes, reactor core, and glowing lights while darkening armor & chassis
          const isEmissiveRed = r > 155 && r > g * 1.85 && r > b * 1.85;
          const isSmokeRegion = ny < 0.18 && nx > 0.71;
          const baseDarken = isEmissiveRed ? 0.92 : isSmokeRegion ? 0.58 : 0.68;
          const verticalShade = isEmissiveRed
            ? 0.62 + 0.38 * lowerShadow
            : lowerShadow * trackContactShadow;
          const shade = baseDarken * verticalShade;

          // Blend gently toward the scene's dark cool-navy shadow tone (#090B14)
          const ambientMix = (1 - shade) * 0.32;
          r = r * shade + 9 * ambientMix;
          g = g * shade + 11 * ambientMix;
          b = b * shade + 20 * ambientMix;

          // Thin red rim light hugging the outer silhouette edges from the red background glow
          const edgeDist = dist[p];
          if ((edgeDist === 1 || edgeDist === 2 || edgeDist === 3) && !isSmokeRegion) {
            // Directional catch-light: stronger on upper/side edges facing the ambient red glow
            const topEdge = y > 0 && !solid[p - w] ? 1 : 0;
            const sideEdge = (x > 0 && !solid[p - 1]) || (x < w - 1 && !solid[p + 1]) ? 1 : 0;
            const bottomOnly = y < h - 1 && !solid[p + w] && !topEdge && !sideEdge;
            const dirFactor = bottomOnly ? 0.25 : topEdge ? 1.05 : 0.85;

            const rimWeight = edgeDist === 1 ? 0.5 : edgeDist === 2 ? 0.28 : 0.08;
            const rimStrength = Math.min(0.68, rimWeight * rimHeightFade * dirFactor);

            r = Math.min(255, r + (248 - r) * rimStrength);
            g = Math.min(255, g * (1 - rimStrength * 0.42) + 46 * rimStrength);
            b = Math.min(255, b * (1 - rimStrength * 0.48) + 52 * rimStrength);
          }

          // Soften the outermost 1px outline so the boss integrates cleanly instead of looking cut out
          let outAlpha = a;
          if (edgeDist === 1) {
            const edgeFade = isSmokeRegion || ny > 0.86 ? 0.42 : 0.52;
            outAlpha = Math.round(a * edgeFade);
          } else if (edgeDist === 2 && a < 245) {
            outAlpha = Math.round(a * 0.84);
          }

          d[i] = Math.max(0, Math.min(255, Math.round(r)));
          d[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
          d[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
          d[i + 3] = outAlpha;
        }
      }

      ctx.putImageData(imgData, 0, 0);
    } catch {
      // Fallback gracefully if image data cannot be read
    }
  }, [img]);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {/* Full-bleed smooth round red ambient glow behind the boss — zero rectangular box edges */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 68% 55%, rgba(239, 68, 68, 0.34) 0%, rgba(215, 36, 36, 0.2) 15%, rgba(153, 27, 27, 0.09) 28%, rgba(127, 29, 29, 0.02) 39%, rgba(127, 29, 29, 0) 50%)',
        }}
      />

      {/* Towering Rug Lord pulled slightly back to the right so drill tip stops short of Deek's muzzle flash */}
      <div
        className="absolute right-[-2.5%] bottom-[3%] h-[82%]"
        style={{ aspectRatio: '1270 / 768' }}
      >
        {/* Soft wide ambient dark ground shadow beneath the tank tracks */}
        <div
          className="absolute"
          style={{
            left: '21%',
            width: '74%',
            bottom: '-4.2%',
            height: '12.5%',
            background:
              'radial-gradient(ellipse at 50% 50%, rgba(3, 4, 9, 0.92) 0%, rgba(4, 5, 11, 0.68) 38%, rgba(6, 7, 14, 0.22) 60%, rgba(6, 7, 14, 0) 76%)',
          }}
        />
        {/* Tight dark contact occlusion shadow directly under the track treads */}
        <div
          className="absolute"
          style={{
            left: '26%',
            width: '64%',
            bottom: '-1.6%',
            height: '6.5%',
            background:
              'radial-gradient(ellipse at 50% 50%, rgba(2, 2, 6, 0.96) 0%, rgba(3, 4, 9, 0.72) 48%, rgba(5, 6, 12, 0) 76%)',
          }}
        />
        <canvas
          ref={canvasRef}
          width={635}
          height={384}
          className="relative w-full h-full block pixelated"
        />
      </div>
    </div>
  );
};

// ---------------- TITLE SCREEN ----------------
export const TitleScreen: React.FC<{
  assets: LoadedAssets;
  save: SaveData;
  playerName: string;
  gamepadName: string | null;
  padFocusIndex: number;
  onSelectDifficulty: (d: Difficulty) => void;
  onStartMission: () => void;
  onOpenMap: () => void;
  onOpenLeaderboard: () => void;
  onStartEndless: () => void;
  onOpenControls: () => void;
  onOpenHowToPlay: () => void;
  onOpenNameModal: () => void;
}> = ({
  assets,
  save,
  playerName,
  gamepadName,
  padFocusIndex,
  onSelectDifficulty,
  onStartMission,
  onOpenMap,
  onOpenLeaderboard,
  onStartEndless,
  onOpenControls,
  onOpenHowToPlay,
  onOpenNameModal,
}) => {
  const b = save.keyBindings;
  const focusRing = (idx: number) =>
    gamepadName && padFocusIndex === idx ? 'ring-3 ring-[#D0FA49] ring-offset-2 ring-offset-[#090A10]' : '';

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0D0E16] flex flex-col justify-between p-4 sm:p-6">
      <img
        src={ASSET_URLS.bg1}
        alt=""
        className="absolute inset-0 w-full h-full object-cover opacity-30 pixelated"
        referrerPolicy="no-referrer"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-[#090A10] via-[#090A10]/65 to-[#090A10]/85" />

      {/* Integrated Rug Lord boss looming in the dark neon battlefield */}
      <TitleRugLordBackdrop img={assets.images.boss6} />

      {/* Top Brand Header */}
      <div className="relative z-10 flex items-center justify-between gap-4">
        <div className="bg-white px-3 py-1.5 border-3 border-[#FF87A6] shadow-[0_4px_0_#090A10]">
          <img
            src={ASSET_URLS.logo}
            alt="XO Market"
            className="h-6 sm:h-8 w-auto pixelated block"
            referrerPolicy="no-referrer"
          />
        </div>
        <div className="text-right font-pixel text-[9px] sm:text-[10px] text-[#CBD5E1] tabular-nums">
          <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-0.5">
            <span className="text-[#18DAEB] text-[8px] sm:text-[9px]">{playerName}</span>
            <span>HIGH SCORE {String(save.bestTotalScore).padStart(7, '0')}</span>
          </div>
          <div className="text-[#D0FA49] mt-1">
            ENDLESS BEST {String(save.endlessBestScore).padStart(7, '0')} · W{save.endlessBestWave}
          </div>
          <div className="text-[#FF87A6] mt-1">
            STAGES CLEARED {save.completedLevels.length}/6
          </div>
        </div>
      </div>

      {/* Center Hero Title */}
      <div className="relative z-10 flex items-center justify-between gap-4 my-auto pb-8 sm:pb-14">
        <div className="max-w-lg sm:max-w-xl">
          <div className="font-pixel text-[10px] sm:text-xs text-[#18DAEB] tracking-widest mb-1.5">
            16-BIT RUN-AND-GUN ARCADE
          </div>
          <h1 className="font-pixel text-2xl sm:text-4xl lg:text-5xl leading-tight text-[#D0FA49] drop-shadow-[0_5px_0_#090A10]">
            XO SLUG
          </h1>
          <div className="font-pixel text-sm sm:text-xl text-[#FF87A6] mt-1 drop-shadow-[0_3px_0_#090A10]">
            RUG PULL RUMBLE
          </div>

          {/* Difficulty Selector */}
          <div className="mt-3 flex items-center gap-2">
            <span className="font-pixel text-[9px] text-[#94A3B8] mr-1">MODE:</span>
            {(['EASY', 'NORMAL', 'HARD'] as Difficulty[]).map((d) => {
              const active = save.difficulty === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => onSelectDifficulty(d)}
                  className={`pixel-btn px-3 py-1.5 font-pixel text-[9px] sm:text-[10px] cursor-pointer whitespace-nowrap ${
                    active ? 'bg-[#D0FA49] text-[#090A10]' : 'bg-[#1D2133] text-[#CBD5E1]'
                  }`}
                >
                  {d}
                </button>
              );
            })}
          </div>

          {/* Action Buttons */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onStartMission}
              className={`pixel-btn bg-[#FF87A6] text-[#090A10] px-4 sm:px-5 py-2 font-pixel text-xs sm:text-sm flex items-center gap-2 cursor-pointer whitespace-nowrap ${focusRing(0)}`}
            >
              <Play className="w-4 h-4 fill-current" />
              PRESS START
            </button>
            <button
              type="button"
              onClick={onOpenMap}
              className={`pixel-btn bg-[#A293FF] text-[#090A10] px-3 sm:px-3.5 py-2 font-pixel text-[10px] sm:text-xs cursor-pointer whitespace-nowrap ${focusRing(1)}`}
            >
              LEVEL SELECT
            </button>
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className={`pixel-btn bg-[#FACC15] text-[#090A10] px-3 sm:px-3.5 py-2 font-pixel text-[10px] sm:text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${focusRing(2)}`}
            >
              <Trophy className="w-3.5 h-3.5" />
              LEADERBOARD
            </button>
            {save.endlessUnlocked ? (
              <button
                type="button"
                onClick={onStartEndless}
                className={`pixel-btn bg-[#FF9500] text-[#090A10] px-3 sm:px-3.5 py-2 font-pixel text-[10px] sm:text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${focusRing(3)}`}
              >
                <Flame className="w-3.5 h-3.5 fill-current" />
                ENDLESS RUN
              </button>
            ) : (
              <button
                type="button"
                onClick={() => soundEngine.playSfx('MENU_MOVE')}
                title="Beat the Rug Lord to unlock"
                className={`pixel-btn bg-[#1B1F30] text-[#94A3B8] px-2.5 py-1.5 font-pixel flex flex-col items-start justify-center cursor-not-allowed opacity-90 ${focusRing(3)}`}
              >
                <span className="flex items-center gap-1.5 text-[10px] sm:text-xs leading-tight whitespace-nowrap">
                  <Lock className="w-3.5 h-3.5 text-[#FF87A6] shrink-0" />
                  ENDLESS RUN
                </span>
                <span className="font-silk text-[9px] text-[#FF87A6] leading-tight mt-0.5 whitespace-nowrap">
                  Beat the Rug Lord to unlock
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenControls}
              className={`pixel-btn bg-[#18DAEB] text-[#090A10] px-3 sm:px-3.5 py-2 font-pixel text-[10px] sm:text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${focusRing(4)}`}
            >
              <Keyboard className="w-3.5 h-3.5" />
              CONTROLS
            </button>
            <button
              type="button"
              onClick={onOpenHowToPlay}
              className={`pixel-btn bg-[#23273B] text-white px-3 sm:px-3.5 py-2 font-pixel text-[10px] sm:text-xs cursor-pointer whitespace-nowrap ${focusRing(5)}`}
            >
              GUIDE
            </button>
          </div>

          {/* NAME button row below the other menu buttons */}
          <div className="mt-2 flex items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenNameModal}
              className={`pixel-btn bg-[#1D2133] text-[#D0FA49] border border-[#D0FA49]/60 px-3.5 py-1.5 font-pixel text-[10px] sm:text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${focusRing(6)}`}
            >
              <User className="w-3.5 h-3.5" />
              NAME
            </button>
            <span className="font-silk text-[10px] sm:text-xs text-[#94A3B8] truncate">
              {playerName}
            </span>
          </div>

          {/* Controller Connection Status */}
          <div className="mt-2 flex items-center gap-2 font-silk text-[11px] sm:text-xs max-w-full">
            <Gamepad2
              className={`w-4 h-4 shrink-0 ${gamepadName ? 'text-[#D0FA49]' : 'text-[#A293FF]'}`}
            />
            {gamepadName ? (
              <span className="text-[#D0FA49] truncate">
                Controller connected: {gamepadName}
              </span>
            ) : (
              <span className="text-[#CBD5E1]">Press any button on your controller</span>
            )}
          </div>
        </div>
      </div>

      {/* Deek Hero Pose in the bottom-left space corner facing the Rug Lord */}
      <div
        className="pointer-events-none hidden sm:block absolute left-[1.5%] bottom-[6.5%] z-10 h-[21%]"
        style={{ aspectRatio: '264 / 180' }}
      >
        <PixelSpriteView
          img={assets.images.deek}
          rect={DEEK_FRAMES.shoot[0]}
          width={264}
          height={180}
          className="w-full h-full block drop-shadow-[0_6px_0_rgba(0,0,0,0.75)]"
        />
      </div>

      {/* Bottom Dynamic Controls Hint + Creator Credit */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pr-32 sm:pr-40 text-[10px] sm:text-xs font-silk text-[#94A3B8]">
        <span>
          MOVE: {formatKeyCode(b.left)}/{formatKeyCode(b.right)} · JUMP: {formatKeyCode(b.jump)} · SHOOT: {formatKeyCode(b.shoot)} · BOMB: {formatKeyCode(b.grenade)} · WASD+JKL &amp; GAMEPAD READY
        </span>
        <CreatorCreditLink />
      </div>
    </div>
  );
};

// ---------------- CONTROLS REMAP SCREEN (KEYBOARD + CONTROLLER TABS + LIVE PAD DEBUG) ----------------
const KEYBOARD_CONTROL_ROWS: Array<{ action: ControlAction; label: string; secondary: string }> = [
  { action: 'left', label: 'MOVE LEFT', secondary: 'A / Stick Left' },
  { action: 'right', label: 'MOVE RIGHT', secondary: 'D / Stick Right' },
  { action: 'up', label: 'AIM UP', secondary: 'W / Stick Up' },
  { action: 'down', label: 'CROUCH / AIM DOWN', secondary: 'S / Stick Down' },
  { action: 'jump', label: 'JUMP / SKIP TEXT', secondary: 'K / Space / Pad A' },
  { action: 'shoot', label: 'SHOOT / PECK', secondary: 'J / Pad X or RT' },
  { action: 'grenade', label: 'GRENADE / CANNON', secondary: 'L / Pad B' },
  { action: 'pause', label: 'PAUSE MENU', secondary: 'Enter / Pad Start' },
];

const GAMEPAD_CONTROL_ROWS: Array<{ action: GamepadAction; label: string; hint: string }> = [
  { action: 'jump', label: 'JUMP / MENU CONFIRM', hint: 'Default: A (BTN 0)' },
  { action: 'shoot', label: 'SHOOT (HOLD)', hint: 'Default: X (BTN 2)' },
  { action: 'shootAlt', label: 'ALT SHOOT (HOLD)', hint: 'Default: RT (BTN 7)' },
  { action: 'grenade', label: 'GRENADE / MENU BACK', hint: 'Default: B (BTN 1)' },
  { action: 'pause', label: 'PAUSE MENU', hint: 'Default: START (BTN 9)' },
  { action: 'left', label: 'D-PAD LEFT', hint: 'Default: BTN 14 + Stick' },
  { action: 'right', label: 'D-PAD RIGHT', hint: 'Default: BTN 15 + Stick' },
  { action: 'up', label: 'D-PAD UP / AIM UP', hint: 'Default: BTN 12 + Stick' },
  { action: 'down', label: 'D-PAD DOWN / CROUCH', hint: 'Default: BTN 13 + Stick' },
];

export const ControlsScreen: React.FC<{
  bindings: KeyBindings;
  gamepadBindings: GamepadBindings;
  gamepadDebug: GamepadDebugSnapshot;
  padCapturedEvent: { button: number; seq: number } | null;
  onUpdateBindings: (next: KeyBindings) => void;
  onUpdateGamepadBindings: (next: GamepadBindings) => void;
  onPadListeningChange: (listening: boolean) => void;
  onBack: () => void;
}> = ({
  bindings,
  gamepadBindings,
  gamepadDebug,
  padCapturedEvent,
  onUpdateBindings,
  onUpdateGamepadBindings,
  onPadListeningChange,
  onBack,
}) => {
  const [tab, setTab] = useState<'KEYBOARD' | 'CONTROLLER'>('KEYBOARD');
  const [listeningKey, setListeningKey] = useState<ControlAction | null>(null);
  const [listeningPad, setListeningPad] = useState<GamepadAction | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const lastHandledSeqRef = useRef<number>(padCapturedEvent?.seq ?? 0);

  // Sync listening status to App so A/B menu navigation pauses while capturing a controller button
  useEffect(() => {
    onPadListeningChange(listeningPad !== null);
    return () => onPadListeningChange(false);
  }, [listeningPad, onPadListeningChange]);

  // Keyboard rebind capture
  useEffect(() => {
    if (!listeningKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const newCode = e.code;

      const conflictAction = (Object.keys(bindings) as ControlAction[]).find(
        (act) => act !== listeningKey && bindings[act] === newCode
      );

      const updated: KeyBindings = { ...bindings };
      if (conflictAction) {
        const oldCode = bindings[listeningKey];
        updated[conflictAction] = oldCode;
        updated[listeningKey] = newCode;
        setNotice(
          `KEY ${formatKeyCode(newCode)} WAS ON ${conflictAction.toUpperCase()} — SWAPPED WITH ${formatKeyCode(oldCode)}!`
        );
      } else {
        updated[listeningKey] = newCode;
        setNotice(`BOUND ${listeningKey.toUpperCase()} TO ${formatKeyCode(newCode)}.`);
      }

      soundEngine.playSfx('MENU_CLICK');
      onUpdateBindings(updated);
      setListeningKey(null);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [listeningKey, bindings, onUpdateBindings]);

  // Controller button rebind capture (triggered strictly on rising-edge new button press from game loop)
  useEffect(() => {
    if (!padCapturedEvent) return;
    if (padCapturedEvent.seq === lastHandledSeqRef.current) return;
    lastHandledSeqRef.current = padCapturedEvent.seq;
    if (!listeningPad) return;

    const newBtn = padCapturedEvent.button;
    const conflictAction = (Object.keys(gamepadBindings) as GamepadAction[]).find(
      (act) => act !== listeningPad && gamepadBindings[act] === newBtn
    );

    const updated: GamepadBindings = { ...gamepadBindings };
    if (conflictAction) {
      const oldBtn = gamepadBindings[listeningPad];
      updated[conflictAction] = oldBtn;
      updated[listeningPad] = newBtn;
      setNotice(
        `${formatGamepadButton(newBtn)} WAS ON ${conflictAction.toUpperCase()} — SWAPPED WITH ${formatGamepadButton(oldBtn)}!`
      );
    } else {
      updated[listeningPad] = newBtn;
      setNotice(`BOUND ${listeningPad.toUpperCase()} TO ${formatGamepadButton(newBtn)}.`);
    }

    soundEngine.playSfx('MENU_CLICK');
    onUpdateGamepadBindings(updated);
    setListeningPad(null);
  }, [padCapturedEvent, listeningPad, gamepadBindings, onUpdateGamepadBindings]);

  const handleReset = () => {
    soundEngine.playSfx('MENU_CLICK');
    setListeningKey(null);
    setListeningPad(null);
    if (tab === 'KEYBOARD') {
      onUpdateBindings({ ...DEFAULT_KEY_BINDINGS });
      setNotice('KEYBOARD CONTROLS RESET TO DEFAULT (ARROWS + Z/X/C/ESC).');
    } else {
      onUpdateGamepadBindings({ ...DEFAULT_GAMEPAD_BINDINGS });
      setNotice('CONTROLLER CONTROLS RESET TO DEFAULT (A=0, B=1, X=2, RT=7, START=9, D-PAD 12-15).');
    }
  };

  const debugBtnText =
    gamepadDebug.pressedButtons.length > 0
      ? gamepadDebug.pressedButtons.map((b) => `#${b}`).join(', ')
      : 'none';
  const debugAxisText =
    gamepadDebug.activeAxes.length > 0
      ? gamepadDebug.activeAxes.map((a) => `A${a.index}=${a.value.toFixed(2)}`).join(' ')
      : 'neutral';

  return (
    <div className="w-full h-full bg-[#0D0E16] p-3.5 sm:p-5 flex flex-col justify-between overflow-y-auto">
      {/* Header + Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#2C3147] pb-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              soundEngine.playSfx('MENU_MOVE');
              setListeningKey(null);
              setListeningPad(null);
              setTab('KEYBOARD');
            }}
            className={`pixel-btn px-3 py-1.5 font-pixel text-[9px] sm:text-[10px] flex items-center gap-1.5 cursor-pointer ${
              tab === 'KEYBOARD' ? 'bg-[#D0FA49] text-[#090A10]' : 'bg-[#1D2133] text-[#CBD5E1]'
            }`}
          >
            <Keyboard className="w-3.5 h-3.5" />
            KEYBOARD
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playSfx('MENU_MOVE');
              setListeningKey(null);
              setListeningPad(null);
              setTab('CONTROLLER');
            }}
            className={`pixel-btn px-3 py-1.5 font-pixel text-[9px] sm:text-[10px] flex items-center gap-1.5 cursor-pointer ${
              tab === 'CONTROLLER' ? 'bg-[#A293FF] text-[#090A10]' : 'bg-[#1D2133] text-[#CBD5E1]'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5" />
            CONTROLLER
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="pixel-btn bg-[#23273B] text-[#FF9500] px-3 py-1.5 font-pixel text-[9px] cursor-pointer"
          >
            RESET TO DEFAULT
          </button>
          <button
            type="button"
            onClick={() => {
              setListeningKey(null);
              setListeningPad(null);
              onBack();
            }}
            className="pixel-btn bg-[#FF87A6] text-[#090A10] px-4 py-1.5 font-pixel text-[10px] cursor-pointer"
          >
            DONE
          </button>
        </div>
      </div>

      {/* Warning / Listening / Swap Banner */}
      <div className="my-1.5 min-h-[24px] flex items-center justify-center">
        {listeningKey ? (
          <div className="bg-[#3B1826] border border-[#FF87A6] px-3 py-1 font-pixel text-[9px] text-[#FFF7AE] animate-pulse">
            PRESS ANY KEY TO BIND [{listeningKey.toUpperCase()}]...
          </div>
        ) : listeningPad ? (
          <div className="bg-[#291840] border border-[#A293FF] px-3 py-1 font-pixel text-[9px] text-[#D0FA49] animate-pulse">
            PRESS ANY CONTROLLER BUTTON TO BIND [{listeningPad.toUpperCase()}]...
          </div>
        ) : notice ? (
          <div className="bg-[#182235] border border-[#18DAEB] px-3 py-1 font-pixel text-[8px] sm:text-[9px] text-[#18DAEB]">
            {notice}
          </div>
        ) : (
          <div className="font-silk text-[11px] text-[#94A3B8] text-center">
            {tab === 'KEYBOARD'
              ? 'CLICK ANY ACTION TO REBIND · SAVED AUTOMATICALLY · SECONDARY WASD + J/K/L ALWAYS ACTIVE'
              : 'CLICK ANY ACTION & PRESS A CONTROLLER BUTTON TO REBIND · LEFT STICK & D-PAD AXES ALWAYS ACTIVE (DEADZONE 0.3)'}
          </div>
        )}
      </div>

      {/* Remappable Actions Grid */}
      {tab === 'KEYBOARD' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 my-auto">
          {KEYBOARD_CONTROL_ROWS.map((row) => {
            const isListening = listeningKey === row.action;
            return (
              <button
                key={row.action}
                type="button"
                onClick={() => {
                  soundEngine.playSfx('MENU_MOVE');
                  setListeningPad(null);
                  setListeningKey(isListening ? null : row.action);
                }}
                className={`flex items-center justify-between gap-2 px-3 py-2 border-2 text-left cursor-pointer transition-colors ${
                  isListening
                    ? 'bg-[#3B1826] border-[#D0FA49]'
                    : 'bg-[#151826] border-[#2C324B] hover:border-[#A293FF]'
                }`}
              >
                <div>
                  <div className="font-pixel text-[9px] sm:text-[10px] text-white">{row.label}</div>
                  <div className="font-silk text-[10px] text-[#64748B] mt-0.5">Alt: {row.secondary}</div>
                </div>
                <span
                  className={`px-2.5 py-1 font-pixel text-[9px] sm:text-[10px] border ${
                    isListening
                      ? 'bg-[#D0FA49] text-[#090A10] border-black'
                      : 'bg-[#0C0E18] text-[#D0FA49] border-[#3F4766]'
                  }`}
                >
                  {isListening ? 'PRESS...' : formatKeyCode(bindings[row.action])}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 my-auto">
          {GAMEPAD_CONTROL_ROWS.map((row) => {
            const isListening = listeningPad === row.action;
            return (
              <button
                key={row.action}
                type="button"
                onClick={() => {
                  soundEngine.playSfx('MENU_MOVE');
                  setListeningKey(null);
                  setListeningPad(isListening ? null : row.action);
                }}
                className={`flex items-center justify-between gap-2 px-2.5 py-2 border-2 text-left cursor-pointer transition-colors ${
                  isListening
                    ? 'bg-[#291840] border-[#D0FA49]'
                    : 'bg-[#151826] border-[#2C324B] hover:border-[#A293FF]'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-pixel text-[8px] sm:text-[9px] text-white truncate">{row.label}</div>
                  <div className="font-silk text-[9px] text-[#64748B] mt-0.5 truncate">{row.hint}</div>
                </div>
                <span
                  className={`px-2 py-1 font-pixel text-[8px] sm:text-[9px] border shrink-0 ${
                    isListening
                      ? 'bg-[#D0FA49] text-[#090A10] border-black'
                      : 'bg-[#0C0E18] text-[#A293FF] border-[#3F4766]'
                  }`}
                >
                  {isListening ? 'PRESS...' : formatGamepadButton(gamepadBindings[row.action])}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Live Controller Debug Line */}
      <div className="mt-2 pt-2 border-t border-[#252A3E] flex items-center justify-between gap-2 mr-32 sm:mr-40 font-mono text-[10px] sm:text-[11px] bg-[#090B12] px-2.5 py-1.5 border border-[#24293D]">
        <div className="flex items-center gap-2 min-w-0">
          <Gamepad2
            className={`w-4 h-4 shrink-0 ${gamepadDebug.connected ? 'text-[#D0FA49]' : 'text-[#64748B]'}`}
          />
          {gamepadDebug.connected ? (
            <span className="text-[#CBD5E1] truncate">
              <span className="text-[#D0FA49] font-bold">PAD LIVE:</span>{' '}
              <span className="text-[#94A3B8]">{gamepadDebug.padName}</span>{' '}
              <span className="text-[#64748B]">({gamepadDebug.mapping})</span> ·{' '}
              <span className="text-[#18DAEB]">BTN: {debugBtnText}</span> ·{' '}
              <span className="text-[#FF87A6]">AXIS: {debugAxisText}</span>
            </span>
          ) : (
            <span className="text-[#94A3B8] truncate">
              <span className="text-[#FF9500] font-bold">PAD LIVE:</span> No controller detected — press any button on your controller
            </span>
          )}
        </div>
        <span className="text-[#64748B] shrink-0 hidden sm:inline">B = BACK</span>
      </div>
    </div>
  );
};

// ---------------- HOW TO PLAY CARD ----------------
export const HowToPlayScreen: React.FC<{
  bindings: KeyBindings;
  onBack: () => void;
}> = ({ bindings, onBack }) => {
  return (
    <div className="w-full h-full bg-[#0D0E16] p-4 sm:p-6 flex flex-col justify-between overflow-y-auto">
      <div className="flex items-center justify-between border-b-2 border-[#2C3147] pb-3">
        <h2 className="font-pixel text-base sm:text-xl text-[#D0FA49]">HOW TO PLAY</h2>
        <button
          type="button"
          onClick={onBack}
          className="pixel-btn bg-[#FF87A6] text-[#090A10] px-4 py-2 font-pixel text-[10px] cursor-pointer"
        >
          BACK
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 my-4">
        <div className="pixel-panel p-4">
          <h3 className="font-pixel text-xs text-[#18DAEB] mb-3">CONTROLS</h3>
          <ul className="space-y-2 text-xs sm:text-sm text-[#E2E8F0]">
            <li>
              <span className="font-pixel text-[10px] text-[#D0FA49]">
                {formatKeyCode(bindings.left)}/{formatKeyCode(bindings.right)}/{formatKeyCode(bindings.up)}/{formatKeyCode(bindings.down)}
              </span>{' '}
              — Move &amp; 8-way aim (plus WASD &amp; Gamepad)
            </li>
            <li>
              <span className="font-pixel text-[10px] text-[#D0FA49]">{formatKeyCode(bindings.jump)} / K</span> — Jump (Hold Down + Jump or Shift to Slide; also skips dialogue)
            </li>
            <li>
              <span className="font-pixel text-[10px] text-[#D0FA49]">{formatKeyCode(bindings.shoot)} / J</span> — Fire weapon (auto Melee Peck up close!)
            </li>
            <li>
              <span className="font-pixel text-[10px] text-[#D0FA49]">{formatKeyCode(bindings.grenade)} / L</span> — Bouncing Grenade / Tank Cannon
            </li>
            <li>
              <span className="font-pixel text-[10px] text-[#D0FA49]">{formatKeyCode(bindings.pause)} / ENTER</span> — Pause &amp; Audio Mixer
            </li>
          </ul>
        </div>

        <div className="pixel-panel p-4">
          <h3 className="font-pixel text-xs text-[#FF87A6] mb-3">BOSS TACTICS &amp; ARSENAL</h3>
          <ul className="space-y-2 text-xs sm:text-sm text-[#E2E8F0]">
            <li><span className="font-pixel text-[10px] text-[#FF9500]">DESTRUCTIBLE PARTS</span> — Shoot boss claws, cannons &amp; pods to break attacks and drop loot!</li>
            <li><span className="font-pixel text-[10px] text-[#D0FA49]">CORE WEAK POINTS</span> — Glowing open cores &amp; recovery windows deal 2x damage!</li>
            <li><span className="font-pixel text-[10px] text-[#18DAEB]">ARENA COVER</span> — Use steel platforms, destructible crates &amp; Whale harpoons to dodge!</li>
            <li><span className="font-pixel text-[10px] text-[#FF87A6]">H / F / R CRATES</span> — Heavy MG, Shield-piercing Flame, Homing Rockets!</li>
            <li><span className="font-pixel text-[10px] text-[#A293FF]">CHICKS &amp; EGGS</span> — Free tied chicks for drops; 3 Eggs = 1-UP!</li>
          </ul>
        </div>
      </div>

      <div className="text-center font-silk text-xs text-[#94A3B8]">
        CLASSIC ARCADE RULES: 1 HIT LOSES A LIFE (2s BLINKING INVINCIBILITY) · GAME OVER RESTARTS THE CURRENT STAGE.
      </div>
    </div>
  );
};

// ---------------- LEVEL SELECT MAP ----------------
export const LevelSelectScreen: React.FC<{
  save: SaveData;
  gamepadConnected: boolean;
  padFocusedLevel: number;
  onSelectLevel: (levelId: number) => void;
  onBack: () => void;
}> = ({ save, gamepadConnected, padFocusedLevel, onSelectLevel, onBack }) => {
  return (
    <div className="w-full h-full bg-[#0E1019] p-4 sm:p-5 flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-pixel text-sm sm:text-lg text-[#D0FA49]">CAMPAIGN ROUTE MAP</h2>
          <p className="font-silk text-[11px] text-[#94A3B8] mt-0.5">
            BEAT EACH STAGE TO UNLOCK THE NEXT SECTOR TOWARD THE BEAR FORTRESS
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="pixel-btn bg-[#23273B] text-white px-3.5 py-2 font-pixel text-[10px] cursor-pointer"
        >
          TITLE
        </button>
      </div>

      <div className="relative flex-1 my-3 pixel-panel overflow-hidden bg-[#111524]">
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'linear-gradient(to right, #334155 1px, transparent 1px), linear-gradient(to bottom, #334155 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />

        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
          {LEVELS.slice(0, -1).map((lvl, idx) => {
            const next = LEVELS[idx + 1];
            const unlocked = save.unlockedLevel >= next.id;
            return (
              <line
                key={lvl.id}
                x1={lvl.mapX}
                y1={lvl.mapY}
                x2={next.mapX}
                y2={next.mapY}
                stroke={unlocked ? '#D0FA49' : '#334155'}
                strokeWidth="1.2"
                strokeDasharray="2.5 1.8"
              />
            );
          })}
        </svg>

        {LEVELS.map((lvl) => {
          const unlocked = lvl.id <= save.unlockedLevel;
          const cleared = save.completedLevels.includes(lvl.id);
          const best = save.bestScores[lvl.id] ?? 0;
          const isPadFocused = gamepadConnected && unlocked && padFocusedLevel === lvl.id;

          return (
            <button
              key={lvl.id}
              type="button"
              disabled={!unlocked}
              onClick={() => unlocked && onSelectLevel(lvl.id)}
              style={{ left: `${lvl.mapX}%`, top: `${lvl.mapY}%` }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center group ${
                unlocked ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
              }`}
            >
              <div
                className={`pixel-btn w-10 h-10 sm:w-12 sm:h-12 flex items-center justify-center font-pixel text-xs sm:text-sm ${
                  cleared
                    ? 'bg-[#D0FA49] text-[#090A10]'
                    : unlocked
                      ? 'bg-[#FF87A6] text-[#090A10]'
                      : 'bg-[#1F2437] text-[#64748B]'
                } ${isPadFocused ? 'ring-3 ring-[#18DAEB] ring-offset-2 ring-offset-[#111524] scale-110' : ''}`}
              >
                {unlocked ? (cleared ? <Star className="w-5 h-5 fill-current" /> : lvl.id) : <Lock className="w-4 h-4" />}
              </div>
              <div className="mt-1.5 bg-[#090A10]/95 border border-[#334155] px-2 py-1 text-center whitespace-nowrap">
                <div className="font-pixel text-[8px] sm:text-[9px] text-white">
                  {lvl.id}. {lvl.name}
                </div>
                <div className="flex items-center justify-center gap-0.5 mt-0.5">
                  {Array.from({ length: lvl.difficultySkulls }).map((_, si) => (
                    <Skull key={si} className="w-2.5 h-2.5 text-[#EF4444]" />
                  ))}
                </div>
                {best > 0 && (
                  <div className="font-pixel text-[7px] text-[#D0FA49] mt-0.5 tabular-nums">
                    BEST {best}
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between pr-32 sm:pr-40 text-[10px] font-pixel text-[#94A3B8]">
        <span>
          DIFFICULTY: <span className="text-[#D0FA49]">{save.difficulty}</span>
        </span>
        <span className="hidden sm:inline">CLICK AN UNLOCKED MISSION NODE TO DEPLOY</span>
      </div>
    </div>
  );
};

// ---------------- LEVEL INTRO CARD ----------------
export const LevelIntroScreen: React.FC<{
  levelId: number;
  difficulty: Difficulty;
  onDeploy: () => void;
}> = ({ levelId, difficulty, onDeploy }) => {
  const lvl = LEVELS[levelId - 1] ?? LEVELS[0];
  return (
    <div className="relative w-full h-full bg-[#090A10] flex items-center justify-center p-4 overflow-hidden">
      <img
        src={ASSET_URLS[lvl.bgKey as keyof typeof ASSET_URLS]}
        alt=""
        className="absolute inset-0 w-full h-full object-cover opacity-35 pixelated"
        referrerPolicy="no-referrer"
      />
      <div className="relative z-10 pixel-panel max-w-lg w-full p-5 sm:p-6 text-center">
        <div className="font-pixel text-[10px] text-[#18DAEB] tracking-widest">
          MISSION {lvl.id} OF 6 · {difficulty}
        </div>
        <h2 className="font-pixel text-lg sm:text-2xl text-[#D0FA49] mt-2">
          {lvl.name.toUpperCase()}
        </h2>
        <p className="font-silk text-xs text-[#CBD5E1] mt-1">{lvl.subtitle}</p>

        <div className="mt-4 flex flex-col items-center gap-1.5">
          <span className="font-pixel text-[9px] text-[#94A3B8]">
            THREAT LEVEL ({lvl.difficultySkulls}/6 SKULLS)
          </span>
          <div className="flex items-center gap-1.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skull
                key={i}
                className={`w-5 h-5 ${
                  i < lvl.difficultySkulls ? 'text-[#EF4444]' : 'text-[#282D42]'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="mt-4 bg-[#0C0E16] border-2 border-[#252A3E] p-3 text-left text-xs space-y-1">
          <div className="text-[#FF9500] font-pixel text-[9px]">
            MINI-BOSS: {lvl.miniBossName}
          </div>
          <div className="text-[#FF87A6] font-pixel text-[9px]">
            SECTOR BOSS: {lvl.bossName}
          </div>
          {lvl.hasTankInTravelB && (
            <div className="text-[#D0FA49] font-pixel text-[9px]">
              INTEL: XO SLUG TANK DEPLOYED IN SECTOR B!
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onDeploy}
          className="mt-5 pixel-btn bg-[#D0FA49] text-[#090A10] px-6 py-3 font-pixel text-xs sm:text-sm cursor-pointer"
        >
          DEPLOY DEEK!
        </button>
      </div>
    </div>
  );
};

// ---------------- LEVEL CLEAR SCREEN (WITH TICKING SCORE TALLY!) ----------------
export const LevelClearScreen: React.FC<{
  assets: LoadedAssets;
  stats: NonNullable<HudSnapshot['levelClearStats']>;
  gamepadConnected: boolean;
  padFocusIndex: number;
  onNextLevel: () => void;
  onMap: () => void;
}> = ({ assets, stats, gamepadConnected, padFocusIndex, onNextLevel, onMap }) => {
  const [shownBonus, setShownBonus] = useState(0);
  const [shownTotal, setShownTotal] = useState(Math.max(0, stats.score - stats.clearBonus));
  const focusRing = (idx: number) =>
    gamepadConnected && padFocusIndex === idx ? 'ring-3 ring-[#18DAEB] ring-offset-2 ring-offset-[#0B0C14]' : '';

  useEffect(() => {
    const startTotal = Math.max(0, stats.score - stats.clearBonus);
    setShownBonus(0);
    setShownTotal(startTotal);
    const steps = 18;
    let cur = 0;
    const id = window.setInterval(() => {
      cur++;
      const frac = Math.min(1, cur / steps);
      setShownBonus(Math.round(stats.clearBonus * frac));
      setShownTotal(Math.round(startTotal + stats.clearBonus * frac));
      soundEngine.playSfx('TALLY_TICK');
      if (cur >= steps) {
        window.clearInterval(id);
      }
    }, 55);
    return () => window.clearInterval(id);
  }, [stats]);

  return (
    <div className="w-full h-full bg-[#0B0C14]/95 flex items-center justify-center p-4">
      <div className="pixel-panel max-w-lg w-full p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-5">
        <PixelSpriteView
          img={assets.images.deek}
          rect={DEEK_FRAMES.victoryFull}
          width={140}
          height={152}
        />
        <div className="flex-1 text-center sm:text-left">
          <div className="font-pixel text-[10px] text-[#18DAEB]">
            MISSION {stats.levelId} COMPLETE!
          </div>
          <h2 className="font-pixel text-base sm:text-xl text-[#D0FA49] mt-1">
            {stats.levelName.toUpperCase()}
          </h2>

          <div className="mt-4 space-y-1.5 font-pixel text-[10px] text-[#E2E8F0] tabular-nums">
            <div className="flex justify-between">
              <span>CHICKS RESCUED</span>
              <span className="text-[#FF87A6]">{stats.chicks}</span>
            </div>
            <div className="flex justify-between">
              <span>CLEAR BONUS</span>
              <span className="text-[#FF9500]">+{shownBonus}</span>
            </div>
            <div className="flex justify-between">
              <span>STAGE TIME</span>
              <span className="text-[#18DAEB]">{stats.timeSec}s</span>
            </div>
            <div className="flex justify-between border-t border-[#2E344C] pt-1.5 text-xs text-[#D0FA49]">
              <span>TOTAL SCORE</span>
              <span>{shownTotal}</span>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2.5 justify-center sm:justify-start">
            <button
              type="button"
              onClick={onNextLevel}
              className={`pixel-btn bg-[#D0FA49] text-[#090A10] px-4 py-2.5 font-pixel text-[10px] cursor-pointer ${focusRing(0)}`}
            >
              NEXT LEVEL &gt;
            </button>
            <button
              type="button"
              onClick={onMap}
              className={`pixel-btn bg-[#23273B] text-white px-4 py-2.5 font-pixel text-[10px] cursor-pointer ${focusRing(1)}`}
            >
              LEVEL SELECT
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------------- PAUSE MODAL (AUDIO MIXER SLIDERS + RESTART CONFIRM + CONTROLS) ----------------
const TOUCH_SIZES: TouchControlSize[] = ['SMALL', 'MEDIUM', 'LARGE'];

export const PauseOverlay: React.FC<{
  save: SaveData;
  gamepadConnected: boolean;
  padFocusIndex: number;
  confirmRestart: boolean;
  onSetConfirmRestart: (v: boolean) => void;
  onResume: () => void;
  onRestart: () => void;
  onOpenControls: () => void;
  onChangeVolume: (key: 'masterVolume' | 'sfxVolume' | 'musicVolume', val: number) => void;
  onToggleMusic: () => void;
  onToggleSfx: () => void;
  onChangeTouchSize: (size: TouchControlSize) => void;
  onChangeTouchOpacity: (opacity: number) => void;
  onQuitToMap: () => void;
}> = ({
  save,
  gamepadConnected,
  padFocusIndex,
  confirmRestart,
  onSetConfirmRestart,
  onResume,
  onRestart,
  onOpenControls,
  onChangeVolume,
  onToggleMusic,
  onToggleSfx,
  onChangeTouchSize,
  onChangeTouchOpacity,
  onQuitToMap,
}) => {
  const [touchSettingsOpen, setTouchSettingsOpen] = useState(false);
  const focusRing = (idx: number) =>
    gamepadConnected && padFocusIndex === idx ? 'ring-3 ring-[#18DAEB] ring-offset-2 ring-offset-[#151826]' : '';
  const sizeIndex = Math.max(0, TOUCH_SIZES.indexOf(save.touchControlSize));

  return (
    <div
      className="absolute inset-0 z-30 bg-[#090A10]/88 flex items-center justify-center p-2 sm:p-4"
      style={{
        paddingTop: 'max(8px, env(safe-area-inset-top))',
        paddingBottom: 'max(8px, env(safe-area-inset-bottom))',
        paddingLeft: 'max(10px, env(safe-area-inset-left))',
        paddingRight: 'max(10px, env(safe-area-inset-right))',
      }}
    >
      <div className="pixel-panel max-w-sm w-full max-h-full overflow-y-auto touch-pan-y p-3.5 sm:p-5 text-center space-y-2">
        <h2 className="font-pixel text-base sm:text-lg text-[#D0FA49]">PAUSED</h2>

        {confirmRestart ? (
          <div className="bg-[#1A1320] border-2 border-[#FF87A6] p-3 space-y-3">
            <div className="font-pixel text-[10px] text-[#FFF7AE]">RESTART LEVEL?</div>
            <p className="font-silk text-[11px] text-[#CBD5E1]">
              Starts from the beginning of this level with full lives and level-start score.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onSetConfirmRestart(false);
                  onRestart();
                }}
                className={`pixel-btn bg-[#D0FA49] text-[#090A10] py-2 font-pixel text-[10px] cursor-pointer ${focusRing(0)}`}
              >
                YES
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('MENU_CLICK');
                  onSetConfirmRestart(false);
                }}
                className={`pixel-btn bg-[#23273B] text-white py-2 font-pixel text-[10px] cursor-pointer ${focusRing(1)}`}
              >
                NO
              </button>
            </div>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={onResume}
              className={`w-full pixel-btn bg-[#D0FA49] text-[#090A10] py-2 font-pixel text-xs cursor-pointer ${focusRing(0)}`}
            >
              RESUME
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('MENU_CLICK');
                  onSetConfirmRestart(true);
                }}
                className={`pixel-btn bg-[#A293FF] text-[#090A10] py-2 font-pixel text-[9px] cursor-pointer ${focusRing(1)}`}
              >
                RESTART LEVEL
              </button>
              <button
                type="button"
                onClick={onOpenControls}
                className={`pixel-btn bg-[#18DAEB] text-[#090A10] py-2 font-pixel text-[9px] cursor-pointer ${focusRing(2)}`}
              >
                CONTROLS
              </button>
            </div>

            {/* Audio Mixer Sliders (Master / SFX / Music) */}
            <div className="bg-[#0D101B] border border-[#2C334D] p-2.5 space-y-2 text-left">
              <div className="flex items-center justify-between gap-2">
                <span className="font-pixel text-[8px] text-[#CBD5E1] w-16">MASTER</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(save.masterVolume * 100)}
                  onChange={(e) => onChangeVolume('masterVolume', Number(e.target.value) / 100)}
                  className="flex-1 accent-[#D0FA49] cursor-pointer h-2"
                />
                <span className="font-pixel text-[8px] text-[#D0FA49] w-8 text-right tabular-nums">
                  {Math.round(save.masterVolume * 100)}%
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-pixel text-[8px] text-[#CBD5E1] w-16">SFX</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(save.sfxVolume * 100)}
                  onChange={(e) => onChangeVolume('sfxVolume', Number(e.target.value) / 100)}
                  className="flex-1 accent-[#18DAEB] cursor-pointer h-2"
                />
                <span className="font-pixel text-[8px] text-[#18DAEB] w-8 text-right tabular-nums">
                  {Math.round(save.sfxVolume * 100)}%
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-pixel text-[8px] text-[#CBD5E1] w-16">MUSIC</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(save.musicVolume * 100)}
                  onChange={(e) => onChangeVolume('musicVolume', Number(e.target.value) / 100)}
                  className="flex-1 accent-[#FF87A6] cursor-pointer h-2"
                />
                <span className="font-pixel text-[8px] text-[#FF87A6] w-8 text-right tabular-nums">
                  {Math.round(save.musicVolume * 100)}%
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={onToggleMusic}
                  className={`pixel-btn bg-[#23273B] text-white py-1.5 font-pixel text-[9px] flex items-center justify-center gap-1 cursor-pointer ${focusRing(3)}`}
                >
                  {save.musicMuted ? (
                    <VolumeX className="w-3.5 h-3.5 text-[#EF4444]" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[#D0FA49]" />
                  )}
                  BGM {save.musicMuted ? 'OFF' : 'ON'}
                </button>
                <button
                  type="button"
                  onClick={onToggleSfx}
                  className={`pixel-btn bg-[#23273B] text-white py-1.5 font-pixel text-[9px] flex items-center justify-center gap-1 cursor-pointer ${focusRing(4)}`}
                >
                  {save.sfxMuted ? (
                    <VolumeX className="w-3.5 h-3.5 text-[#EF4444]" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[#18DAEB]" />
                  )}
                  SFX {save.sfxMuted ? 'OFF' : 'ON'}
                </button>
              </div>
            </div>

            {/* Touch Controls Size & Opacity Settings */}
            <div className="bg-[#0D101B] border border-[#2C334D] text-left">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('MENU_CLICK');
                  setTouchSettingsOpen((v) => !v);
                }}
                className="w-full px-2.5 py-2 flex items-center justify-between gap-2 cursor-pointer hover:bg-white/5"
              >
                <span className="flex items-center gap-1.5 font-pixel text-[8px] text-[#18DAEB]">
                  <Smartphone className="w-3.5 h-3.5 shrink-0" />
                  TOUCH CONTROLS
                </span>
                <span className="font-pixel text-[7px] text-[#CBD5E1] tabular-nums">
                  {save.touchControlSize} · {Math.round(save.touchControlOpacity * 100)}% {touchSettingsOpen ? '▲' : '▼'}
                </span>
              </button>

              {touchSettingsOpen && (
                <div className="px-2.5 pb-2.5 pt-1 border-t border-[#20263B] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-pixel text-[8px] text-[#CBD5E1] w-16">SIZE</span>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={1}
                      value={sizeIndex}
                      onChange={(e) => {
                        const idx = Number(e.target.value);
                        onChangeTouchSize(TOUCH_SIZES[idx] ?? 'MEDIUM');
                      }}
                      className="flex-1 accent-[#18DAEB] cursor-pointer h-2"
                    />
                    <span className="font-pixel text-[8px] text-[#18DAEB] w-14 text-right">
                      {save.touchControlSize}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-pixel text-[8px] text-[#CBD5E1] w-16">OPACITY</span>
                    <input
                      type="range"
                      min={15}
                      max={90}
                      step={5}
                      value={Math.round(save.touchControlOpacity * 100)}
                      onChange={(e) => onChangeTouchOpacity(Number(e.target.value) / 100)}
                      className="flex-1 accent-[#D0FA49] cursor-pointer h-2"
                    />
                    <span className="font-pixel text-[8px] text-[#D0FA49] w-14 text-right tabular-nums">
                      {Math.round(save.touchControlOpacity * 100)}%
                    </span>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onQuitToMap}
              className={`w-full pixel-btn bg-[#8B111E] text-white py-2 font-pixel text-[10px] cursor-pointer ${focusRing(5)}`}
            >
              LEVEL SELECT
            </button>
          </>
        )}

        <div className="pt-1 border-t border-[#252A3E]">
          <CreatorCreditLink />
        </div>
      </div>
    </div>
  );
};

// ---------------- GAME OVER WITH 10..0 CONTINUE COUNTDOWN ----------------
export const GameOverScreen: React.FC<{
  countdown: number;
  score: number;
  levelId: number;
  gamepadConnected: boolean;
  padFocusIndex: number;
  onContinue: () => void;
  onGiveUp: () => void;
}> = ({ countdown, score, levelId, gamepadConnected, padFocusIndex, onContinue, onGiveUp }) => {
  const focusRing = (idx: number) =>
    gamepadConnected && padFocusIndex === idx ? 'ring-3 ring-[#18DAEB] ring-offset-2 ring-offset-[#151826]' : '';

  return (
    <div className="absolute inset-0 z-30 bg-[#090A10]/92 flex items-center justify-center p-4">
      <div className="pixel-panel max-w-md w-full p-6 text-center">
        <div className="font-pixel text-2xl sm:text-3xl text-[#EF4444] drop-shadow-[0_4px_0_#000]">
          CONTINUE?
        </div>
        <div className="font-pixel text-5xl sm:text-6xl text-[#D0FA49] my-3 tabular-nums">
          {countdown}
        </div>
        <div className="font-pixel text-[10px] text-[#94A3B8] tabular-nums">
          SCORE: {score}
        </div>
        <p className="font-silk text-[11px] text-[#CBD5E1] mt-1.5 mb-5">
          Continue restarts Level {levelId} from the beginning with full lives &amp; level-start score.
        </p>
        <div className="flex flex-wrap gap-3 justify-center">
          <button
            type="button"
            onClick={onContinue}
            className={`pixel-btn bg-[#D0FA49] text-[#090A10] px-5 py-3 font-pixel text-xs flex items-center gap-2 cursor-pointer ${focusRing(0)}`}
          >
            <RotateCcw className="w-4 h-4" />
            CONTINUE (LEVEL {levelId})
          </button>
          <button
            type="button"
            onClick={onGiveUp}
            className={`pixel-btn bg-[#23273B] text-white px-4 py-3 font-pixel text-[10px] cursor-pointer ${focusRing(1)}`}
          >
            LEVEL SELECT
          </button>
        </div>

        <div className="mt-4 pt-2 border-t border-[#252A3E]">
          <CreatorCreditLink />
        </div>
      </div>
    </div>
  );
};

// ---------------- ENDLESS RUN GAME OVER SCREEN ----------------
export const EndlessGameOverScreen: React.FC<{
  wave: number;
  score: number;
  bestScore: number;
  bestWave: number;
  isNewBest: boolean;
  gamepadConnected: boolean;
  padFocusIndex: number;
  shareSeq?: number;
  onRetry: () => void;
  onMainMenu: () => void;
}> = ({
  wave,
  score,
  bestScore,
  bestWave,
  isNewBest,
  gamepadConnected,
  padFocusIndex,
  shareSeq = 0,
  onRetry,
  onMainMenu,
}) => {
  const [copied, setCopied] = useState(false);
  const focusRing = (idx: number) =>
    gamepadConnected && padFocusIndex === idx ? 'ring-3 ring-[#18DAEB] ring-offset-2 ring-offset-[#151826]' : '';

  const copyShareText = () => {
    const shareMsg = `I reached wave ${wave} with ${score} points in XO Slug Endless Run`;
    const finish = () => {
      soundEngine.playSfx('MENU_CLICK');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard
        .writeText(shareMsg)
        .then(finish)
        .catch(() => {
          try {
            const ta = document.createElement('textarea');
            ta.value = shareMsg;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
          } catch {
            // Ignore clipboard fallback failure
          }
          finish();
        });
    } else {
      try {
        const ta = document.createElement('textarea');
        ta.value = shareMsg;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        // Ignore clipboard fallback failure
      }
      finish();
    }
  };

  useEffect(() => {
    if (shareSeq > 0) {
      copyShareText();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shareSeq]);

  return (
    <div className="absolute inset-0 z-30 bg-[#090A10]/92 flex items-center justify-center p-4">
      <div className="pixel-panel max-w-md w-full p-5 sm:p-6 text-center">
        <div className="font-pixel text-[10px] text-[#FF9500] tracking-widest mb-1">
          ENDLESS RUN
        </div>
        <div className="font-pixel text-xl sm:text-2xl text-[#EF4444] drop-shadow-[0_4px_0_#000]">
          GAME OVER
        </div>

        {isNewBest && (
          <div className="inline-block mt-2 bg-[#D0FA49] text-[#090A10] px-2.5 py-0.5 font-pixel text-[9px] tracking-wider">
            NEW ENDLESS BEST!
          </div>
        )}

        <div className="mt-4 grid grid-cols-3 gap-2 bg-[#0C0F1A] border-2 border-[#252A3E] p-3 tabular-nums">
          <div>
            <div className="font-pixel text-[7px] text-[#94A3B8]">WAVE REACHED</div>
            <div className="font-pixel text-sm sm:text-base text-[#18DAEB] mt-1">
              W{wave}
            </div>
          </div>
          <div>
            <div className="font-pixel text-[7px] text-[#94A3B8]">SCORE</div>
            <div className="font-pixel text-sm sm:text-base text-[#D0FA49] mt-1">
              {score}
            </div>
          </div>
          <div>
            <div className="font-pixel text-[7px] text-[#94A3B8]">BEST</div>
            <div className="font-pixel text-xs sm:text-sm text-[#FF87A6] mt-1">
              {bestScore}
            </div>
            <div className="font-pixel text-[7px] text-[#94A3B8] mt-0.5">
              WAVE {bestWave}
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2.5 justify-center">
          <button
            type="button"
            onClick={onRetry}
            className={`pixel-btn bg-[#D0FA49] text-[#090A10] px-4 py-2.5 font-pixel text-[10px] sm:text-xs flex items-center gap-1.5 cursor-pointer ${focusRing(0)}`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            RETRY
          </button>
          <button
            type="button"
            onClick={onMainMenu}
            className={`pixel-btn bg-[#23273B] text-white px-4 py-2.5 font-pixel text-[10px] sm:text-xs cursor-pointer ${focusRing(1)}`}
          >
            MAIN MENU
          </button>
          <button
            type="button"
            onClick={copyShareText}
            className={`pixel-btn bg-[#18DAEB] text-[#090A10] px-4 py-2.5 font-pixel text-[10px] sm:text-xs flex items-center gap-1.5 cursor-pointer ${focusRing(2)}`}
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
            {copied ? 'COPIED!' : 'SHARE'}
          </button>
        </div>

        <div className="mt-4 pt-2 border-t border-[#252A3E]">
          <CreatorCreditLink />
        </div>
      </div>
    </div>
  );
};

// ---------------- FINAL VICTORY SCREEN (XO LOGO + ENDING + SCROLLING CREDITS!) ----------------
export const FinalVictoryScreen: React.FC<{
  assets: LoadedAssets;
  stats: { score: number; chicks: number; elapsedSec: number };
  gamepadConnected: boolean;
  padFocusIndex: number;
  onPlayAgain: () => void;
  onMap: () => void;
}> = ({ assets, stats, gamepadConnected, padFocusIndex, onPlayAgain, onMap }) => {
  const mins = Math.floor(stats.elapsedSec / 60);
  const secs = stats.elapsedSec % 60;
  const [creditOffset, setCreditOffset] = useState(0);
  const focusRing = (idx: number) =>
    gamepadConnected && padFocusIndex === idx ? 'ring-3 ring-[#18DAEB] ring-offset-2 ring-offset-[#151826]' : '';

  useEffect(() => {
    const id = window.setInterval(() => {
      setCreditOffset((v) => (v + 1) % 340);
    }, 65);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="relative w-full h-full bg-[#090A10] flex items-center justify-center p-4 overflow-hidden">
      <img
        src={ASSET_URLS.bg6}
        alt=""
        className="absolute inset-0 w-full h-full object-cover opacity-35 pixelated"
        referrerPolicy="no-referrer"
      />
      <div className="relative z-10 pixel-panel max-w-2xl w-full p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row items-center gap-5">
          {/* Ending Vignette: Deek raising the XO Flag atop conquered Bear Fortress */}
          <div className="relative w-48 h-48 bg-[#181B2C] border-3 border-[#FF87A6] flex items-end justify-center overflow-hidden shrink-0">
            <div className="absolute inset-0 bg-gradient-to-t from-[#3B1826] via-[#1C1E33] to-[#0D1020]" />
            <div className="absolute left-6 top-5 bottom-8 w-1.5 bg-[#E2E8F0]" />
            <div className="absolute left-7 top-6 bg-white border-2 border-[#FF87A6] px-2 py-1 shadow-[0_3px_0_#090A10]">
              <img
                src={ASSET_URLS.logo}
                alt="XO Market Flag"
                className="h-5 w-auto pixelated block"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="absolute bottom-0 inset-x-0 h-8 bg-[#3F2028] border-t-2 border-[#FF9500]" />
            <div className="relative z-10 mb-5 ml-10">
              <PixelSpriteView
                img={assets.images.deek}
                rect={DEEK_FRAMES.victoryFull}
                width={106}
                height={116}
              />
            </div>
          </div>

          <div className="flex-1 text-center sm:text-left min-w-0">
            <div className="flex items-center justify-center sm:justify-between gap-2">
              <div className="font-pixel text-[9px] text-[#FF87A6]">THE RUG LORD HAS FALLEN!</div>
              <div className="bg-white px-2 py-0.5 border border-[#FF87A6] hidden sm:block">
                <img src={ASSET_URLS.logo} alt="XO Market" className="h-4 w-auto pixelated block" />
              </div>
            </div>
            <h2 className="font-pixel text-base sm:text-xl text-[#D0FA49] mt-1">
              ALL MISSIONS COMPLETE!
            </h2>

            {/* Scrolling Arcade Credits Ticker */}
            <div className="mt-2.5 h-20 bg-[#0B0D17] border border-[#2C334D] overflow-hidden relative px-2">
              <div
                className="space-y-1.5 text-center py-2"
                style={{ transform: `translateY(${68 - creditOffset}px)` }}
              >
                {VICTORY_CREDITS.map((line, idx) => (
                  <div
                    key={idx}
                    className={`font-pixel text-[8px] leading-relaxed ${
                      idx === 0
                        ? 'text-[#D0FA49]'
                        : line === '---'
                          ? 'text-[#475569]'
                          : 'text-[#CBD5E1]'
                    }`}
                  >
                    {line}
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 font-pixel text-[9px] text-white tabular-nums text-center bg-[#0C0F1A] border border-[#252A3E] p-2">
              <div>
                <div className="text-[#94A3B8] text-[7px]">SCORE</div>
                <div className="text-[#D0FA49] mt-0.5">{stats.score}</div>
              </div>
              <div>
                <div className="text-[#94A3B8] text-[7px]">CHICKS</div>
                <div className="text-[#FF87A6] mt-0.5">{stats.chicks}</div>
              </div>
              <div>
                <div className="text-[#94A3B8] text-[7px]">TIME</div>
                <div className="text-[#18DAEB] mt-0.5">
                  {mins}m {String(secs).padStart(2, '0')}s
                </div>
              </div>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center gap-2.5 justify-center sm:justify-between">
              <div className="flex flex-wrap gap-2.5 justify-center sm:justify-start">
                <button
                  type="button"
                  onClick={onPlayAgain}
                  className={`pixel-btn bg-[#D0FA49] text-[#090A10] px-4 py-2 font-pixel text-[10px] cursor-pointer ${focusRing(0)}`}
                >
                  PLAY AGAIN
                </button>
                <button
                  type="button"
                  onClick={onMap}
                  className={`pixel-btn bg-[#A293FF] text-[#090A10] px-4 py-2 font-pixel text-[10px] cursor-pointer ${focusRing(1)}`}
                >
                  LEVEL SELECT
                </button>
              </div>
              <CreatorCreditLink />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
