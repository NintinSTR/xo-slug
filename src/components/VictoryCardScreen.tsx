import React, { useEffect, useRef, useState } from 'react';
import { Download, Flame, Loader2 } from 'lucide-react';
import { LoadedAssets } from '../game/assets';
import { soundEngine } from '../game/audio';
import { submitCampaignRun, SubmitRunResult } from '../game/leaderboard';
import {
  downloadVictoryCardPng,
  drawVictoryCardToCanvas,
  shareVictoryOnX,
  VICTORY_CARD_HEIGHT,
  VICTORY_CARD_WIDTH,
} from '../game/victoryCard';
import { VictoryRunStats } from '../game/types';

// Crisp white X (Twitter) brand mark SVG
const XBrandLogo: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

export const VictoryCardScreen: React.FC<{
  assets: LoadedAssets;
  stats: VictoryRunStats;
  playerId: string;
  playerName: string;
  isMobile: boolean;
  gamepadConnected: boolean;
  padFocusIndex: number;
  onContinueToEndless: () => void;
}> = ({
  assets,
  stats,
  playerId,
  playerName,
  isMobile,
  gamepadConnected,
  padFocusIndex,
  onContinueToEndless,
}) => {
  const cardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [worldRank, setWorldRank] = useState<number | null>(null);
  const [rankLoading, setRankLoading] = useState(!stats.isPractice);
  const [submitNote, setSubmitNote] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'X' | 'DOWNLOAD' | null>(null);

  const focusRing = (idx: number) =>
    gamepadConnected && padFocusIndex === idx
      ? 'ring-3 ring-[#18DAEB] ring-offset-2 ring-offset-[#090A10]'
      : '';

  // Submit full campaign run to Firebase Firestore (or queue if offline) and resolve World Rank
  useEffect(() => {
    let active = true;
    if (stats.isPractice) {
      setRankLoading(false);
      setWorldRank(null);
      setSubmitNote(null);
      return;
    }

    setRankLoading(true);
    submitCampaignRun(stats, playerId, playerName)
      .then((res: SubmitRunResult) => {
        if (!active) return;
        setWorldRank(res.worldRank);
        if (res.status === 'QUEUED_OFFLINE') {
          setSubmitNote('Offline: run saved locally and will upload next time you connect.');
        } else if (res.status === 'REJECTED_CHEAT_GUARD') {
          setSubmitNote(res.reason ?? 'Run did not qualify for world leaderboard.');
        } else {
          setSubmitNote(null);
        }
      })
      .finally(() => {
        if (active) setRankLoading(false);
      });

    return () => {
      active = false;
    };
  }, [stats, playerId, playerName]);

  // Draw the exact 1200x675 victory card onto the on-screen canvas (re-draw once web fonts finish loading)
  useEffect(() => {
    const draw = () => {
      const c = cardCanvasRef.current;
      if (!c) return;
      drawVictoryCardToCanvas(c, assets, stats, playerName, worldRank, rankLoading);
    };
    draw();
    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) draw();
      });
    }
    return () => {
      cancelled = true;
    };
  }, [assets, stats, playerName, worldRank, rankLoading]);

  const handlePostOnX = async () => {
    if (busyAction) return;
    setBusyAction('X');
    soundEngine.playSfx('MENU_CLICK');
    try {
      const res = await shareVictoryOnX(assets, stats, playerName, worldRank, isMobile);
      if (res === 'OPENED_X_SAVED_CARD') {
        setShareNote('Card saved, add it to your post.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadCard = async () => {
    if (busyAction) return;
    setBusyAction('DOWNLOAD');
    soundEngine.playSfx('MENU_CLICK');
    try {
      const ok = await downloadVictoryCardPng(assets, stats, playerName, worldRank);
      if (ok) {
        setShareNote('Saved xo-slug-victory.png (1200x675).');
      }
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="relative w-full h-full bg-[#07080F] flex flex-col items-center justify-center p-2.5 sm:p-4 overflow-hidden">
      {/* Centered big 16:9 XO Market Victory Card */}
      <div className="w-full max-w-[960px] flex-1 min-h-0 flex items-center justify-center">
        <canvas
          ref={cardCanvasRef}
          width={VICTORY_CARD_WIDTH}
          height={VICTORY_CARD_HEIGHT}
          className="max-w-full max-h-full w-auto h-auto object-contain block shadow-[0_12px_40px_rgba(0,0,0,0.85)]"
          style={{ aspectRatio: '16 / 9' }}
        />
      </div>

      {/* Status / Save Notes */}
      {(shareNote || submitNote) && (
        <div className="mt-1.5 text-center font-silk text-[11px] sm:text-xs text-[#D0FA49]">
          {shareNote ?? submitNote}
        </div>
      )}

      {/* 3 Action Buttons underneath card in exact required order */}
      <div className="mt-2.5 sm:mt-3 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5 pb-1">
        <button
          type="button"
          onClick={handlePostOnX}
          disabled={busyAction !== null}
          className={`pixel-btn bg-black text-white border-2 border-white px-5 sm:px-7 py-2.5 sm:py-3 font-pixel text-[10px] sm:text-xs flex items-center gap-2 cursor-pointer hover:bg-[#14171F] whitespace-nowrap ${focusRing(0)}`}
        >
          {busyAction === 'X' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <XBrandLogo className="w-4 h-4" />
          )}
          POST ON X
        </button>

        <button
          type="button"
          onClick={handleDownloadCard}
          disabled={busyAction !== null}
          className={`pixel-btn bg-[#FF87A6] text-[#090A10] px-4 sm:px-5 py-2.5 sm:py-3 font-pixel text-[10px] sm:text-xs flex items-center gap-2 cursor-pointer whitespace-nowrap ${focusRing(1)}`}
        >
          {busyAction === 'DOWNLOAD' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          DOWNLOAD CARD
        </button>

        <button
          type="button"
          onClick={onContinueToEndless}
          className={`pixel-btn bg-[#D0FA49] text-[#090A10] px-4 sm:px-5 py-2.5 sm:py-3 font-pixel text-[10px] sm:text-xs flex items-center gap-2 cursor-pointer whitespace-nowrap ${focusRing(2)}`}
        >
          <Flame className="w-4 h-4 fill-current" />
          CONTINUE TO ENDLESS RUN
        </button>
      </div>
    </div>
  );
};
