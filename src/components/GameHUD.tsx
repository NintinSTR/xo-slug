import React, { useEffect, useRef } from 'react';
import { Maximize2, Minimize2, Pause, Volume2, VolumeX } from 'lucide-react';
import { ASSET_URLS, BOSS_PART_RECTS, DEEK_FRAMES, LoadedAssets } from '../game/assets';
import { DialogueSpeaker, HudSnapshot, SpriteRect } from '../game/types';

interface GameHUDProps {
  hud: HudSnapshot;
  assets: LoadedAssets;
  roosterIconUrl: string;
  jumpKeyLabel: string;
  muted: boolean;
  isFullscreen: boolean;
  isMobileLayout?: boolean;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onPause: () => void;
  onSkipDialogue: () => void;
}

const WEAPON_LABEL: Record<HudSnapshot['weapon'], { short: string; color: string }> = {
  PISTOL: { short: 'PISTOL', color: '#E2E8F0' },
  H: { short: 'H-MG', color: '#D0FA49' },
  S: { short: 'SPREAD', color: '#38BDF8' },
  F: { short: 'FLAME', color: '#FF9500' },
  R: { short: 'ROCKET', color: '#FF87A6' },
};

const SPEAKER_COLOR: Record<DialogueSpeaker, string> = {
  COMMAND: '#18DAEB',
  DEEK: '#D0FA49',
  FUD_CRAB: '#FF9500',
  LIQUIDATOR_WHALE: '#38BDF8',
  CAPTAIN_BEAR: '#FF87A6',
  GAS_GUZZLER: '#F97316',
  ICE_BEAR: '#67E8F9',
  ZEPPELIN: '#EF4444',
  RUG_LORD: '#FF2A55',
};

const DialoguePortrait: React.FC<{
  speaker: DialogueSpeaker;
  assets: LoadedAssets;
}> = ({ speaker, assets }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, c.width, c.height);

    // Subtle dark tactical backdrop
    ctx.fillStyle = '#121625';
    ctx.fillRect(0, 0, c.width, c.height);

    if (speaker === 'COMMAND') {
      ctx.drawImage(assets.commandPortrait, 0, 0, c.width, c.height);
      return;
    }

    let img: HTMLImageElement | HTMLCanvasElement | undefined;
    let rect: SpriteRect | undefined;
    switch (speaker) {
      case 'DEEK':
        img = assets.images.deek;
        rect = DEEK_FRAMES.portrait;
        break;
      case 'FUD_CRAB':
        img = assets.images.bossParts1;
        rect = BOSS_PART_RECTS.L1.gunnerPanic;
        break;
      case 'LIQUIDATOR_WHALE':
        img = assets.images.bossParts2;
        rect = BOSS_PART_RECTS.L2.jaw;
        break;
      case 'CAPTAIN_BEAR':
        img = assets.images.bossParts2;
        rect = BOSS_PART_RECTS.L2.captainAngry;
        break;
      case 'GAS_GUZZLER':
        img = assets.images.bossParts3;
        rect = BOSS_PART_RECTS.L3.drill;
        break;
      case 'ICE_BEAR':
        img = assets.images.bossParts4;
        rect = BOSS_PART_RECTS.L4.headRoar;
        break;
      case 'ZEPPELIN':
        img = assets.images.bossParts5;
        rect = BOSS_PART_RECTS.L5.balloon;
        break;
      case 'RUG_LORD':
        img = assets.images.bossParts6;
        rect = BOSS_PART_RECTS.L6.head;
        break;
    }

    if (img && rect && img.width > 0 && img.height > 0) {
      try {
        const sx = Math.max(0, Math.min(img.width - 1, rect.x));
        const sy = Math.max(0, Math.min(img.height - 1, rect.y));
        const sw = Math.max(1, Math.min(img.width - sx, rect.w));
        const sh = Math.max(1, Math.min(img.height - sy, rect.h));
        const scale = Math.min((c.width - 6) / sw, (c.height - 6) / sh);
        const dw = Math.max(1, Math.round(sw * scale));
        const dh = Math.max(1, Math.round(sh * scale));
        const dx = Math.round((c.width - dw) / 2);
        const dy = Math.round((c.height - dh) / 2);
        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
      } catch {
        // Never allow portrait drawing to crash HUD
      }
    }
  }, [speaker, assets]);

  return (
    <canvas
      ref={ref}
      width={56}
      height={56}
      className="w-11 h-11 sm:w-14 sm:h-14 border-2 border-[#334155] bg-[#121625] shrink-0 pixelated"
    />
  );
};

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  assets,
  roosterIconUrl,
  jumpKeyLabel,
  muted,
  isFullscreen,
  isMobileLayout = false,
  onToggleMute,
  onToggleFullscreen,
  onPause,
  onSkipDialogue,
}) => {
  const wInfo = WEAPON_LABEL[hud.weapon];
  const bossPct = hud.bossBar
    ? Math.max(0, Math.min(100, (hud.bossBar.hp / Math.max(1, hud.bossBar.maxHp)) * 100))
    : 0;
  const totalSegments = hud.bossBar?.isFinalBoss ? 24 : 16;

  return (
    <div
      className={`pointer-events-none absolute inset-0 z-20 flex flex-col justify-between ${
        isMobileLayout ? '' : 'p-2 sm:p-3'
      }`}
      style={
        isMobileLayout
          ? {
              paddingTop: 'max(4px, env(safe-area-inset-top))',
              paddingLeft: 'max(6px, env(safe-area-inset-left))',
              paddingRight: 'max(6px, env(safe-area-inset-right))',
              paddingBottom: 'max(4px, env(safe-area-inset-bottom))',
            }
          : undefined
      }
    >
      {/* TOP BAR */}
      <div className={`flex items-start justify-between ${isMobileLayout ? 'gap-1' : 'gap-2'}`}>
        {/* Top-Left: XO Logo + Rooster Lives + Weapon/Ammo/Grenades */}
        <div className={`flex flex-col ${isMobileLayout ? 'gap-0.5' : 'gap-1.5'}`}>
          <div
            className={`flex items-center border-[#2F354D] shadow-[0_2px_0_#090A10] ${
              isMobileLayout
                ? 'gap-1 bg-[#10121C]/75 border px-1.5 py-0.5'
                : 'gap-2 bg-[#10121C]/90 border-2 px-2 py-1 shadow-[0_3px_0_#090A10]'
            }`}
          >
            <div
              className={`bg-white border border-[#FF87A6] shrink-0 ${
                isMobileLayout ? 'px-1 py-[1px]' : 'px-1.5 py-0.5'
              }`}
            >
              <img
                src={ASSET_URLS.logo}
                alt="XO Market"
                className={`${isMobileLayout ? 'h-2.5' : 'h-4 sm:h-5'} w-auto pixelated block`}
                referrerPolicy="no-referrer"
              />
            </div>

            <div className="flex items-center gap-0.5" title="Lives">
              {Array.from({ length: Math.min(5, hud.lives) }).map((_, i) => (
                <img
                  key={i}
                  src={roosterIconUrl}
                  alt="Life"
                  className={`${isMobileLayout ? 'w-3 h-3' : 'w-4 h-4 sm:w-5 sm:h-5'} pixelated`}
                />
              ))}
              {hud.lives > 5 && (
                <span
                  className={`font-pixel ${isMobileLayout ? 'text-[7px]' : 'text-[9px]'} text-[#D0FA49] ml-0.5 tabular-nums`}
                >
                  x{hud.lives}
                </span>
              )}
              {hud.lives === 0 && (
                <span className={`font-pixel ${isMobileLayout ? 'text-[7px]' : 'text-[9px]'} text-[#EF4444]`}>0</span>
              )}
            </div>

            {hud.eggs > 0 && (
              <span
                className={`font-pixel ${isMobileLayout ? 'text-[6px]' : 'text-[8px]'} text-[#FF9500] tabular-nums ml-0.5`}
              >
                EGG {hud.eggs}/3
              </span>
            )}
          </div>

          {/* Weapon + Ammo + Grenades Strip */}
          <div
            className={`flex items-center border-[#2F354D] ${
              isMobileLayout
                ? 'gap-1.5 bg-[#10121C]/75 border px-1.5 py-0.5 shadow-[0_2px_0_#090A10]'
                : 'gap-2.5 bg-[#10121C]/90 border-2 px-2.5 py-1 shadow-[0_3px_0_#090A10]'
            }`}
          >
            <div className="flex items-center gap-1">
              <span
                className={`font-pixel ${isMobileLayout ? 'text-[7px]' : 'text-[9px] sm:text-[10px]'}`}
                style={{ color: wInfo.color }}
              >
                {wInfo.short}
              </span>
              <span
                className={`font-pixel ${isMobileLayout ? 'text-[7px]' : 'text-[9px] sm:text-[10px]'} text-white tabular-nums`}
              >
                {hud.ammo < 0 ? 'INF' : String(hud.ammo).padStart(3, '0')}
              </span>
            </div>
            <span className={`text-[#475569] ${isMobileLayout ? 'text-[8px]' : ''}`}>/</span>
            <div className="flex items-center gap-1">
              <span className={`font-pixel ${isMobileLayout ? 'text-[7px]' : 'text-[9px]'} text-[#D0FA49]`}>BOMB</span>
              <span
                className={`font-pixel ${isMobileLayout ? 'text-[7px]' : 'text-[9px] sm:text-[10px]'} text-white tabular-nums`}
              >
                {String(hud.grenades).padStart(2, '0')}
              </span>
            </div>
            {hud.inTank && (
              <>
                <span className={`text-[#475569] ${isMobileLayout ? 'text-[8px]' : ''}`}>/</span>
                <div className="flex items-center gap-1">
                  <span className={`font-pixel ${isMobileLayout ? 'text-[6px]' : 'text-[8px]'} text-[#FF87A6]`}>
                    SLUG
                  </span>
                  <div className="flex gap-0.5">
                    {Array.from({ length: hud.tankMaxArmor }).map((_, i) => (
                      <span
                        key={i}
                        className={`inline-block ${isMobileLayout ? 'w-1.5 h-1.5' : 'w-2.5 h-2.5'} border border-black ${
                          i < hud.tankArmor ? 'bg-[#FF87A6]' : 'bg-[#1E2235]'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Top-Center: Segmented Boss Health Bar */}
        {hud.bossBar && (
          <div
            className={`flex-1 ${
              isMobileLayout
                ? 'max-w-[230px] mx-0.5 bg-[#10121C]/82 border px-1.5 py-0.5 shadow-[0_2px_0_#090A10]'
                : 'max-w-md mx-1 bg-[#10121C]/95 border-2 px-2.5 py-1.5 shadow-[0_4px_0_#090A10]'
            } ${hud.bossBar.rage ? 'border-[#FF2A55] animate-pulse' : 'border-[#EF4444]'}`}
          >
            <div className={`flex items-center justify-between gap-1.5 ${isMobileLayout ? 'mb-0.5' : 'mb-1'}`}>
              <span
                className={`font-pixel ${isMobileLayout ? 'text-[7px]' : 'text-[9px] sm:text-[10px]'} text-[#FF87A6] truncate`}
              >
                {hud.bossBar.rage ? '⚡ ' : ''}
                {hud.bossBar.name}
              </span>
              <span
                className={`font-pixel ${isMobileLayout ? 'text-[6px]' : 'text-[8px]'} text-[#D0FA49] tabular-nums shrink-0`}
              >
                {hud.bossBar.maxPhases > 1 ? `P${hud.bossBar.phase}/${hud.bossBar.maxPhases} ` : ''}
                {hud.bossBar.hp}/{hud.bossBar.maxHp}
              </span>
            </div>
            <div className={`relative ${isMobileLayout ? 'h-2' : 'h-3'} bg-[#1E1B2E] border border-black overflow-hidden`}>
              <div
                className="h-full transition-[width] duration-75"
                style={{
                  width: `${bossPct}%`,
                  backgroundColor:
                    hud.bossBar.rage
                      ? '#FF2A55'
                      : bossPct > 55
                        ? '#D0FA49'
                        : bossPct > 28
                          ? '#FF9500'
                          : '#EF4444',
                }}
              />
              <div
                className="absolute inset-0 grid"
                style={{ gridTemplateColumns: `repeat(${totalSegments}, minmax(0, 1fr))` }}
              >
                {Array.from({ length: totalSegments }).map((_, idx) => (
                  <div key={idx} className="border-r border-[#090A10]/65 last:border-r-0" />
                ))}
              </div>
            </div>
            {!isMobileLayout && (
              <div
                className={`mt-1 font-silk text-[9px] truncate ${
                  hud.bossBar.rage ? 'text-[#FF87A6]' : 'text-[#CBD5E1]'
                }`}
              >
                {hud.bossBar.weakHint}
              </div>
            )}
          </div>
        )}

        {/* Top-Right: Score + CP Counter + Rescued Chicks + Controls */}
        <div className={`flex items-start ${isMobileLayout ? 'gap-1' : 'gap-1.5'}`}>
          <div
            className={`border-[#2F354D] text-right ${
              isMobileLayout
                ? 'bg-[#10121C]/75 border px-1.5 py-0.5 shadow-[0_2px_0_#090A10]'
                : 'bg-[#10121C]/90 border-2 px-2.5 py-1 shadow-[0_3px_0_#090A10]'
            }`}
          >
            <div className={`flex items-center justify-end ${isMobileLayout ? 'gap-1.5' : 'gap-2.5'}`}>
              <div className="flex items-center gap-0.5" title="CP Points">
                <img
                  src={ASSET_URLS.cpCoin32}
                  alt="CP"
                  className={`${isMobileLayout ? 'w-3 h-3' : 'w-4 h-4'} pixelated shrink-0 block`}
                  referrerPolicy="no-referrer"
                />
                <span
                  className={`font-pixel ${isMobileLayout ? 'text-[7px]' : 'text-[9px] sm:text-[10px]'} text-[#4ADE80] tabular-nums`}
                >
                  {hud.cpPoints}
                </span>
              </div>
              <div
                className={`font-pixel ${isMobileLayout ? 'text-[8px]' : 'text-[10px] sm:text-xs'} text-[#D0FA49] tabular-nums`}
              >
                {String(hud.score).padStart(7, '0')}
              </div>
            </div>
            <div
              className={`flex items-center justify-end ${
                isMobileLayout ? 'gap-1 mt-0 text-[6.5px]' : 'gap-2 mt-0.5 text-[9px]'
              } font-pixel text-[#FF87A6] tabular-nums`}
            >
              {hud.isEndless ? (
                <>
                  <span className="text-[#FF9500]">ENDLESS</span>
                  <span className="text-[#64748B]">·</span>
                  <span className="text-[#18DAEB]">W{hud.endlessWave}</span>
                </>
              ) : (
                <>
                  <span>CHICKS {hud.chicksRescued}</span>
                  <span className="text-[#64748B]">·</span>
                  <span className="text-[#18DAEB]">L{hud.levelId}</span>
                </>
              )}
            </div>
            {hud.isEndless && hud.comboMultiplier > 1 && (
              <div className="mt-0.5 flex items-center justify-end gap-1">
                <div className={`${isMobileLayout ? 'w-9 h-1' : 'w-12 h-1.5'} bg-[#1E2235] border border-[#090A10] overflow-hidden`}>
                  <div
                    className="h-full bg-[#FF9500]"
                    style={{ width: `${Math.round(hud.comboTimerRatio * 100)}%` }}
                  />
                </div>
                <span
                  className={`font-pixel ${isMobileLayout ? 'text-[7px]' : 'text-[9px]'} text-[#FFD43B] tabular-nums`}
                >
                  x{hud.comboMultiplier}
                </span>
              </div>
            )}
          </div>

          <div className={`pointer-events-auto flex items-center ${isMobileLayout ? 'gap-1.5' : 'gap-1'}`}>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              aria-label="Pause Game"
              title="Pause"
              className={
                isMobileLayout
                  ? 'w-8 h-8 rounded-full border border-white/70 bg-white/15 text-white flex items-center justify-center opacity-70 active:opacity-100 active:scale-90 transition-transform cursor-pointer shadow-[0_1px_4px_rgba(0,0,0,0.45)]'
                  : 'pixel-btn bg-[#23273A] text-white p-1.5 flex items-center justify-center cursor-pointer'
              }
            >
              <Pause className={isMobileLayout ? 'w-3.5 h-3.5' : 'w-3.5 h-3.5'} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
              title={muted ? 'Unmute Audio' : 'Mute Audio'}
              className={
                isMobileLayout
                  ? 'w-8 h-8 rounded-full border border-white/70 bg-white/15 text-white flex items-center justify-center opacity-70 active:opacity-100 active:scale-90 transition-transform cursor-pointer shadow-[0_1px_4px_rgba(0,0,0,0.45)]'
                  : 'pixel-btn bg-[#23273A] text-white p-1.5 flex items-center justify-center cursor-pointer'
              }
            >
              {muted ? (
                <VolumeX className={`w-3.5 h-3.5 ${isMobileLayout ? 'text-[#FCA5A5]' : 'text-[#EF4444]'}`} />
              ) : (
                <Volume2 className={`w-3.5 h-3.5 ${isMobileLayout ? 'text-white' : 'text-[#D0FA49]'}`} />
              )}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleFullscreen();
              }}
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              title={isFullscreen ? 'Exit Fullscreen (F11)' : 'Fullscreen (F11)'}
              className={
                isMobileLayout
                  ? 'w-8 h-8 rounded-full border border-white/70 bg-white/15 text-white flex items-center justify-center opacity-70 active:opacity-100 active:scale-90 transition-transform cursor-pointer shadow-[0_1px_4px_rgba(0,0,0,0.45)]'
                  : 'pixel-btn bg-[#23273A] text-white p-1.5 flex items-center justify-center cursor-pointer'
              }
            >
              {isFullscreen ? (
                <Minimize2 className={`w-3.5 h-3.5 ${isMobileLayout ? 'text-white' : 'text-[#18DAEB]'}`} />
              ) : (
                <Maximize2 className={`w-3.5 h-3.5 ${isMobileLayout ? 'text-white' : 'text-[#18DAEB]'}`} />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* CENTER-SCREEN ALERTS: WARNING / MISSION COMPLETE SLAM / CHECKPOINT / FROZEN */}
      <div className="flex flex-col items-center justify-center gap-2 my-auto">
        {hud.warningText && (
          <div className="animate-warning bg-[#8B111E]/95 border-y-4 border-[#EF4444] w-full py-2.5 text-center shadow-[0_6px_0_rgba(0,0,0,0.75)]">
            <div className="font-pixel text-sm sm:text-xl text-[#FFF7AE] tracking-wider">
              {hud.warningText}
            </div>
          </div>
        )}

        {hud.missionCompleteSlam && (
          <div className="bg-[#0D1020]/95 border-y-4 border-[#D0FA49] w-full py-3 text-center shadow-[0_6px_0_rgba(0,0,0,0.85)]">
            <div className="font-pixel text-lg sm:text-3xl text-[#D0FA49] tracking-widest drop-shadow-[0_4px_0_#090A10]">
              MISSION COMPLETE!
            </div>
          </div>
        )}

        {hud.waveBannerText && !hud.warningText && !hud.missionCompleteSlam && (
          <div className="bg-[#0D1020]/92 border-y-4 border-[#FF9500] w-full py-2.5 sm:py-3 text-center shadow-[0_6px_0_rgba(0,0,0,0.85)]">
            <div className="font-pixel text-xl sm:text-3xl text-[#D0FA49] tracking-widest drop-shadow-[0_4px_0_#090A10]">
              {hud.waveBannerText}
            </div>
            {hud.waveBannerSubtext && (
              <div className="font-pixel text-[9px] sm:text-xs text-[#FF9500] tracking-wider mt-1">
                {hud.waveBannerSubtext}
              </div>
            )}
          </div>
        )}

        {hud.checkpointBanner && !hud.warningText && !hud.missionCompleteSlam && !hud.waveBannerText && (
          <div className="bg-[#10121C]/90 border-2 border-[#D0FA49] px-4 py-1.5">
            <span className="font-pixel text-xs sm:text-sm text-[#D0FA49]">
              CHECKPOINT REACHED!
            </span>
          </div>
        )}

        {hud.frozen && (
          <div className="animate-warning bg-[#0E2A3B]/95 border-2 border-[#18DAEB] px-4 py-1.5">
            <span className="font-pixel text-[10px] sm:text-xs text-[#18DAEB]">
              FROZEN! MASH KEYS TO BREAK FREE ({hud.freezeMashNeeded})
            </span>
          </div>
        )}
      </div>

      {/* BOTTOM AREA: RIGHT-EDGE GO ARROW + NON-BLOCKING METAL SLUG DIALOGUE BOX */}
      <div className="flex flex-col items-center gap-2">
        {hud.goArrow && !hud.warningText && !hud.bossBar && !hud.dialogue && (
          <div className="self-end mb-8 mr-2 animate-warning bg-[#10121C]/85 border-2 border-[#D0FA49] px-2.5 py-1">
            <span className="font-pixel text-xs text-[#D0FA49]">GO &gt;&gt;</span>
          </div>
        )}

        {hud.dialogue && (
          <div
            onClick={onSkipDialogue}
            className={`pointer-events-auto cursor-pointer bg-[#0C0F1A]/94 border-2 border-[#475569] shadow-[0_4px_0_#090A10] flex items-center ${
              isMobileLayout
                ? 'w-[54%] max-w-sm px-2 py-1 gap-2 mb-5'
                : 'w-full max-w-xl px-2.5 py-2 gap-3'
            }`}
          >
            <DialoguePortrait speaker={hud.dialogue.speaker} assets={assets} />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2 mb-0.5">
                <span
                  className={`font-pixel ${isMobileLayout ? 'text-[7px]' : 'text-[9px] sm:text-[10px]'} tracking-wide`}
                  style={{ color: SPEAKER_COLOR[hud.dialogue.speaker] }}
                >
                  {hud.dialogue.speakerName}
                </span>
                <span className="font-pixel text-[7px] text-[#94A3B8] shrink-0">
                  {isMobileLayout ? 'TAP SKIP' : `[${jumpKeyLabel}] SKIP`}
                </span>
              </div>
              <p
                className={`font-silk text-white leading-snug ${
                  isMobileLayout ? 'text-[9px] min-h-[1.8em]' : 'text-[11px] sm:text-xs min-h-[2.2em]'
                }`}
              >
                {hud.dialogue.fullText.slice(0, hud.dialogue.visibleChars)}
                {!hud.dialogue.doneTyping && <span className="text-[#D0FA49]">_</span>}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
