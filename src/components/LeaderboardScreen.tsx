import React, { useEffect, useState } from 'react';
import { RefreshCw, Trophy, WifiOff } from 'lucide-react';
import { soundEngine } from '../game/audio';
import {
  fetchLeaderboard,
  flushPendingRuns,
  getPendingRunCount,
  LeaderboardEntry,
  LeaderboardSnapshot,
} from '../game/leaderboard';
import { formatLevelTimeShort, formatTimeMs } from '../game/playerProfile';
import { Difficulty } from '../game/types';

const MODES: Difficulty[] = ['EASY', 'NORMAL', 'HARD'];

function rankBadgeStyle(rank: number): string {
  if (rank === 1) return 'text-[#FACC15] font-bold';
  if (rank === 2) return 'text-[#E2E8F0] font-bold';
  if (rank === 3) return 'text-[#F97316] font-bold';
  return 'text-[#94A3B8]';
}

function rowHighlightClass(rank: number, isSelf: boolean): string {
  if (isSelf) {
    return 'bg-[#D0FA49]/18 border-l-4 border-l-[#D0FA49]';
  }
  if (rank === 1) return 'bg-[#FACC15]/10';
  if (rank === 2) return 'bg-[#E2E8F0]/8';
  if (rank === 3) return 'bg-[#F97316]/10';
  return 'even:bg-[#141726]/65';
}

export const LeaderboardScreen: React.FC<{
  initialMode: Difficulty;
  playerId: string;
  playerName: string;
  onBack: () => void;
}> = ({ initialMode, playerId, playerName, onBack }) => {
  const [mode, setMode] = useState<Difficulty>(initialMode);
  const [snapshot, setSnapshot] = useState<LeaderboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [pendingCount, setPendingCount] = useState(() => getPendingRunCount());

  const loadBoard = async (targetMode: Difficulty) => {
    setLoading(true);
    try {
      await flushPendingRuns();
      setPendingCount(getPendingRunCount());
      const data = await fetchLeaderboard(targetMode, playerId);
      setSnapshot(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadBoard(mode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, playerId]);

  const top50 = snapshot?.top50 ?? [];
  const playerInTop50 = top50.some((e) => e.playerId === playerId);
  const pinnedOutside: { entry: LeaderboardEntry; rank: number } | null =
    !playerInTop50 && snapshot?.playerEntry && snapshot.playerRank
      ? { entry: snapshot.playerEntry, rank: snapshot.playerRank }
      : null;

  return (
    <div className="w-full h-full bg-[#0C0E18] p-3 sm:p-5 flex flex-col justify-between overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#2C3147] pb-2.5">
        <div className="flex items-center gap-2.5">
          <Trophy className="w-5 h-5 text-[#FACC15] shrink-0" />
          <div>
            <h2 className="font-pixel text-sm sm:text-lg text-[#D0FA49]">WORLD LEADERBOARD</h2>
            <div className="font-silk text-[10px] text-[#94A3B8]">
              FULL CAMPAIGN SPEEDRUNS (L1-L6) · PLAYER:{' '}
              <span className="text-[#18DAEB]">{playerName}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              soundEngine.playSfx('MENU_MOVE');
              void loadBoard(mode);
            }}
            aria-label="Refresh leaderboard"
            className="pixel-btn bg-[#1D2133] text-[#18DAEB] px-2.5 py-1.5 font-pixel text-[9px] flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">REFRESH</span>
          </button>
          <button
            type="button"
            onClick={onBack}
            className="pixel-btn bg-[#FF87A6] text-[#090A10] px-4 py-1.5 font-pixel text-[10px] cursor-pointer"
          >
            BACK
          </button>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {MODES.map((m) => {
            const active = mode === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  soundEngine.playSfx('MENU_MOVE');
                  setMode(m);
                }}
                className={`pixel-btn px-3.5 py-1.5 font-pixel text-[9px] sm:text-[10px] cursor-pointer ${
                  active ? 'bg-[#D0FA49] text-[#090A10]' : 'bg-[#1B1F30] text-[#CBD5E1]'
                }`}
              >
                {m}
              </button>
            );
          })}
        </div>

        {pendingCount > 0 && (
          <div className="font-silk text-[10px] text-[#FF9500] flex items-center gap-1">
            <WifiOff className="w-3.5 h-3.5" />
            {pendingCount} offline run{pendingCount > 1 ? 's' : ''} waiting to sync
          </div>
        )}
      </div>

      {/* Top 50 Scrollable Table */}
      <div className="mt-2.5 flex-1 min-h-0 flex flex-col border-2 border-[#2B314A] bg-[#0F1220] overflow-hidden">
        <div className="flex-1 overflow-auto">
          {loading ? (
            <div className="h-full flex items-center justify-center font-pixel text-xs text-[#D0FA49] animate-pulse p-6">
              LOADING WORLD RANKS...
            </div>
          ) : snapshot?.offline ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 gap-2">
              <WifiOff className="w-7 h-7 text-[#FF87A6]" />
              <div className="font-pixel text-xs text-[#FF87A6]">OFFLINE MODE</div>
              <div className="font-silk text-xs text-[#94A3B8] max-w-sm">
                Could not reach the world leaderboard right now. Any full runs you finish offline will upload automatically next time you connect.
              </div>
            </div>
          ) : top50.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 gap-2">
              <Trophy className="w-7 h-7 text-[#FACC15]" />
              <div className="font-pixel text-xs text-[#D0FA49]">NO {mode} RUNS YET</div>
              <div className="font-silk text-xs text-[#94A3B8] max-w-sm">
                Beat Levels 1 through 6 in order from PRESS START to claim World Rank #1!
              </div>
            </div>
          ) : (
            <table className="w-full text-left border-collapse tabular-nums">
              <thead className="sticky top-0 z-10 bg-[#171B2E] border-b-2 border-[#2F3754] font-pixel text-[8px] sm:text-[9px] text-[#94A3B8]">
                <tr>
                  <th className="py-2 px-2 sm:px-3 w-12">RANK</th>
                  <th className="py-2 px-2">NAME</th>
                  <th className="py-2 px-2 text-right text-[#D0FA49]">TOTAL TIME</th>
                  <th className="py-2 px-1.5 text-right hidden sm:table-cell">L1</th>
                  <th className="py-2 px-1.5 text-right hidden sm:table-cell">L2</th>
                  <th className="py-2 px-1.5 text-right hidden sm:table-cell">L3</th>
                  <th className="py-2 px-1.5 text-right hidden sm:table-cell">L4</th>
                  <th className="py-2 px-1.5 text-right hidden sm:table-cell">L5</th>
                  <th className="py-2 px-1.5 pr-3 text-right hidden sm:table-cell">L6</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2338] text-[9px] sm:text-[10px]">
                {top50.map((entry, idx) => {
                  const rank = idx + 1;
                  const isSelf = entry.playerId === playerId;
                  return (
                    <tr
                      key={`${entry.mode}_${entry.playerId}`}
                      className={rowHighlightClass(rank, isSelf)}
                    >
                      <td className={`py-2 px-2 sm:px-3 font-pixel ${rankBadgeStyle(rank)}`}>
                        #{rank}
                      </td>
                      <td className="py-2 px-2 font-pixel text-white truncate max-w-[140px] sm:max-w-[180px]">
                        {entry.name}
                        {isSelf && (
                          <span className="ml-1.5 text-[7px] text-[#090A10] bg-[#D0FA49] px-1 py-0.5">
                            YOU
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2 text-right font-pixel text-[#D0FA49]">
                        {formatTimeMs(entry.totalTimeMs)}
                      </td>
                      {[0, 1, 2, 3, 4, 5].map((li) => (
                        <td
                          key={li}
                          className={`py-2 px-1.5 text-right font-silk text-[10px] text-[#94A3B8] hidden sm:table-cell ${
                            li === 5 ? 'pr-3' : ''
                          }`}
                        >
                          {formatLevelTimeShort(entry.levelTimesMs[li] ?? 0)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Pinned player rank footer if outside Top 50 */}
        {pinnedOutside && (
          <div className="border-t-2 border-[#D0FA49] bg-[#1A2128] px-3 py-2 flex items-center justify-between gap-2 text-[9px] sm:text-[10px] tabular-nums">
            <div className="flex items-center gap-3 min-w-0">
              <span className="font-pixel text-[#D0FA49]">#{pinnedOutside.rank}</span>
              <span className="font-pixel text-white truncate">
                {pinnedOutside.entry.name}
                <span className="ml-1.5 text-[7px] text-[#090A10] bg-[#D0FA49] px-1 py-0.5">
                  YOU
                </span>
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="font-pixel text-[#D0FA49]">
                {formatTimeMs(pinnedOutside.entry.totalTimeMs)}
              </span>
              <span className="hidden md:inline font-silk text-[10px] text-[#94A3B8]">
                {pinnedOutside.entry.levelTimesMs
                  .slice(0, 6)
                  .map((t, i) => `L${i + 1} ${formatLevelTimeShort(t)}`)
                  .join(' · ')}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom info line */}
      <div className="mt-2 flex items-center justify-between pr-28 sm:pr-36 font-silk text-[10px] text-[#64748B]">
        <span>Top 50 fastest full runs (L1-L6 in order) · Best time per player per mode</span>
      </div>
    </div>
  );
};
