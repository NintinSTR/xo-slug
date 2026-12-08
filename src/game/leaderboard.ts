import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { validatePlayerName } from './playerProfile';
import { Difficulty, VictoryRunStats } from './types';

export const MIN_TOTAL_TIME_MS = 180_000; // 3 minutes cheat guard
export const MIN_LEVEL_TIME_MS = 20_000; // 20 seconds per level cheat guard
export const MAX_TOTAL_TIME_MS = 86_400_000;
export const MAX_LEVEL_TIME_MS = 14_400_000;

const PENDING_QUEUE_KEY = 'xo_slug_pending_lb_runs_v1';

export interface LeaderboardEntry {
  playerId: string;
  name: string;
  mode: Difficulty;
  totalTimeMs: number;
  levelTimesMs: number[];
  enemiesDestroyed: number;
  bossesDestroyed: number;
  ammoFired: number;
  bombsUsed: number;
  livesLost: number;
  date: string;
}

export interface LeaderboardSnapshot {
  mode: Difficulty;
  top50: LeaderboardEntry[];
  playerEntry: LeaderboardEntry | null;
  playerRank: number | null; // 1-based world rank
  offline: boolean;
}

export interface SubmitRunResult {
  status: 'SAVED' | 'NOT_PERSONAL_BEST' | 'QUEUED_OFFLINE' | 'REJECTED_CHEAT_GUARD' | 'PRACTICE';
  worldRank: number | null;
  reason?: string;
}

interface PendingRunPayload {
  playerId: string;
  name: string;
  mode: Difficulty;
  totalTimeMs: number;
  levelTimesMs: number[];
  enemiesDestroyed: number;
  bossesDestroyed: number;
  ammoFired: number;
  bombsUsed: number;
  livesLost: number;
  date: string;
}

export function validateRunForCheatGuard(
  totalTimeMs: number,
  levelTimesMs: number[]
): { ok: boolean; reason?: string } {
  if (!Number.isFinite(totalTimeMs) || Math.round(totalTimeMs) < MIN_TOTAL_TIME_MS) {
    return { ok: false, reason: 'Run rejected by cheat guard (under 3:00.000 total time).' };
  }
  if (Math.round(totalTimeMs) > MAX_TOTAL_TIME_MS) {
    return { ok: false, reason: 'Run time exceeded maximum allowed limit.' };
  }
  if (!Array.isArray(levelTimesMs) || levelTimesMs.length !== 6) {
    return { ok: false, reason: 'All 6 levels must be completed in order.' };
  }
  for (let i = 0; i < 6; i++) {
    const lt = Math.round(levelTimesMs[i]);
    if (!Number.isFinite(lt) || lt < MIN_LEVEL_TIME_MS) {
      return { ok: false, reason: `Level ${i + 1} rejected by cheat guard (under 20 seconds).` };
    }
    if (lt > MAX_LEVEL_TIME_MS) {
      return { ok: false, reason: `Level ${i + 1} time out of valid range.` };
    }
  }
  return { ok: true };
}

function loadPendingQueue(): PendingRunPayload[] {
  try {
    const raw = window.localStorage.getItem(PENDING_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingRunPayload[]) : [];
  } catch {
    return [];
  }
}

function savePendingQueue(queue: PendingRunPayload[]): void {
  try {
    if (queue.length === 0) {
      window.localStorage.removeItem(PENDING_QUEUE_KEY);
    } else {
      window.localStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(queue));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getPendingRunCount(): number {
  return loadPendingQueue().length;
}

function queueOfflineRun(payload: PendingRunPayload): void {
  const existing = loadPendingQueue();
  const idx = existing.findIndex((r) => r.mode === payload.mode && r.playerId === payload.playerId);
  if (idx >= 0) {
    if (payload.totalTimeMs < existing[idx].totalTimeMs) {
      existing[idx] = payload;
    } else {
      existing[idx].name = payload.name;
    }
  } else {
    existing.push(payload);
  }
  savePendingQueue(existing);
}

function isNetworkOrOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('offline') ||
    msg.includes('unavailable') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('deadline-exceeded')
  );
}

function sanitizePayloadForFirestore(payload: PendingRunPayload): PendingRunPayload {
  const levelTimesMs = payload.levelTimesMs.slice(0, 6).map((ms) =>
    Math.max(MIN_LEVEL_TIME_MS, Math.min(MAX_LEVEL_TIME_MS, Math.round(ms)))
  );
  const sumMs = levelTimesMs.reduce((a, b) => a + b, 0);
  const totalTimeMs = Math.max(MIN_TOTAL_TIME_MS, Math.min(MAX_TOTAL_TIME_MS, sumMs));
  const nameCheck = validatePlayerName(payload.name);
  const safeName = nameCheck.valid ? nameCheck.cleaned : 'Degen Deek 001';

  return {
    playerId: payload.playerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64),
    name: safeName,
    mode: payload.mode,
    totalTimeMs,
    levelTimesMs,
    enemiesDestroyed: Math.max(0, Math.min(100000, Math.round(payload.enemiesDestroyed))),
    bossesDestroyed: Math.max(0, Math.min(50, Math.round(payload.bossesDestroyed))),
    ammoFired: Math.max(0, Math.min(500000, Math.round(payload.ammoFired))),
    bombsUsed: Math.max(0, Math.min(10000, Math.round(payload.bombsUsed))),
    livesLost: Math.max(0, Math.min(1000, Math.round(payload.livesLost))),
    date: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(payload.date) ? payload.date : '2026-01-01',
  };
}

function parseEntryDoc(raw: Record<string, unknown>, fallbackMode: Difficulty, fallbackId: string): LeaderboardEntry {
  const rawLevels = Array.isArray(raw.levelTimesMs) ? raw.levelTimesMs : [0, 0, 0, 0, 0, 0];
  const levelTimesMs = [0, 1, 2, 3, 4, 5].map((i) =>
    typeof rawLevels[i] === 'number' && Number.isFinite(rawLevels[i]) ? Math.round(rawLevels[i]) : 0
  );
  return {
    playerId: typeof raw.playerId === 'string' ? raw.playerId : fallbackId,
    name: typeof raw.name === 'string' ? raw.name : 'Unknown Deek',
    mode:
      raw.mode === 'EASY' || raw.mode === 'NORMAL' || raw.mode === 'HARD'
        ? raw.mode
        : fallbackMode,
    totalTimeMs: typeof raw.totalTimeMs === 'number' ? Math.round(raw.totalTimeMs) : 0,
    levelTimesMs,
    enemiesDestroyed: typeof raw.enemiesDestroyed === 'number' ? Math.round(raw.enemiesDestroyed) : 0,
    bossesDestroyed: typeof raw.bossesDestroyed === 'number' ? Math.round(raw.bossesDestroyed) : 0,
    ammoFired: typeof raw.ammoFired === 'number' ? Math.round(raw.ammoFired) : 0,
    bombsUsed: typeof raw.bombsUsed === 'number' ? Math.round(raw.bombsUsed) : 0,
    livesLost: typeof raw.livesLost === 'number' ? Math.round(raw.livesLost) : 0,
    date: typeof raw.date === 'string' ? raw.date : '',
  };
}

export async function getWorldRankForTime(mode: Difficulty, totalTimeMs: number): Promise<number | null> {
  const path = `leaderboards/${mode}/entries`;
  try {
    const q = query(
      collection(db, 'leaderboards', mode, 'entries'),
      where('totalTimeMs', '>=', MIN_TOTAL_TIME_MS),
      where('totalTimeMs', '<', Math.round(totalTimeMs))
    );
    const snap = await getCountFromServer(q);
    return snap.data().count + 1;
  } catch (err) {
    if (isNetworkOrOfflineError(err)) return null;
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch {
      return null;
    }
  }
}

async function uploadSinglePayload(rawPayload: PendingRunPayload): Promise<SubmitRunResult> {
  const check = validateRunForCheatGuard(rawPayload.totalTimeMs, rawPayload.levelTimesMs);
  if (!check.ok) {
    return { status: 'REJECTED_CHEAT_GUARD', worldRank: null, reason: check.reason };
  }

  const payload = sanitizePayloadForFirestore(rawPayload);
  const docPath = `leaderboards/${payload.mode}/entries/${payload.playerId}`;
  const docRef = doc(db, 'leaderboards', payload.mode, 'entries', payload.playerId);

  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Record<string, unknown>;
      const existingTime =
        typeof existingData.totalTimeMs === 'number' ? Math.round(existingData.totalTimeMs) : Infinity;

      if (existingTime <= payload.totalTimeMs) {
        // Keep the faster personal best; still sync player name if changed
        if (existingData.name !== payload.name) {
          try {
            await updateDoc(docRef, {
              name: payload.name,
              updatedAt: serverTimestamp(),
            });
          } catch {
            // Non-critical name update failure
          }
        }
        const rank = await getWorldRankForTime(payload.mode, existingTime);
        return { status: 'NOT_PERSONAL_BEST', worldRank: rank };
      }
    }

    await setDoc(docRef, {
      playerId: payload.playerId,
      name: payload.name,
      mode: payload.mode,
      totalTimeMs: payload.totalTimeMs,
      levelTimesMs: payload.levelTimesMs,
      enemiesDestroyed: payload.enemiesDestroyed,
      bossesDestroyed: payload.bossesDestroyed,
      ammoFired: payload.ammoFired,
      bombsUsed: payload.bombsUsed,
      livesLost: payload.livesLost,
      date: payload.date,
      updatedAt: serverTimestamp(),
    });

    const rank = await getWorldRankForTime(payload.mode, payload.totalTimeMs);
    return { status: 'SAVED', worldRank: rank };
  } catch (err) {
    if (isNetworkOrOfflineError(err)) {
      queueOfflineRun(payload);
      return { status: 'QUEUED_OFFLINE', worldRank: null };
    }
    try {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    } catch {
      queueOfflineRun(payload);
      return { status: 'QUEUED_OFFLINE', worldRank: null };
    }
  }
}

export async function submitCampaignRun(
  stats: VictoryRunStats,
  playerId: string,
  playerName: string
): Promise<SubmitRunResult> {
  if (stats.isPractice) {
    return { status: 'PRACTICE', worldRank: null };
  }

  const check = validateRunForCheatGuard(stats.totalTimeMs, stats.levelTimesMs);
  if (!check.ok) {
    return { status: 'REJECTED_CHEAT_GUARD', worldRank: null, reason: check.reason };
  }

  const payload: PendingRunPayload = {
    playerId,
    name: playerName,
    mode: stats.mode,
    totalTimeMs: Math.round(stats.totalTimeMs),
    levelTimesMs: stats.levelTimesMs.map((t) => Math.round(t)),
    enemiesDestroyed: stats.enemiesDestroyed,
    bossesDestroyed: stats.bossesDestroyed,
    ammoFired: stats.ammoFired,
    bombsUsed: stats.bombsUsed,
    livesLost: stats.livesLost,
    date: stats.date,
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    queueOfflineRun(payload);
    return { status: 'QUEUED_OFFLINE', worldRank: null };
  }

  return uploadSinglePayload(payload);
}

export async function flushPendingRuns(): Promise<number> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;
  const queue = loadPendingQueue();
  if (queue.length === 0) return 0;

  const remaining: PendingRunPayload[] = [];
  let uploaded = 0;

  for (const item of queue) {
    const res = await uploadSinglePayload(item);
    if (res.status === 'QUEUED_OFFLINE') {
      remaining.push(item);
    } else if (res.status === 'SAVED' || res.status === 'NOT_PERSONAL_BEST') {
      uploaded++;
    }
  }

  savePendingQueue(remaining);
  return uploaded;
}

export async function syncPlayerNameToLeaderboard(playerId: string, newName: string): Promise<void> {
  const check = validatePlayerName(newName);
  if (!check.valid) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  // Also update any offline queued runs so they carry the latest display name
  const queued = loadPendingQueue();
  if (queued.length > 0) {
    let changed = false;
    for (const q of queued) {
      if (q.playerId === playerId && q.name !== check.cleaned) {
        q.name = check.cleaned;
        changed = true;
      }
    }
    if (changed) savePendingQueue(queued);
  }

  const modes: Difficulty[] = ['EASY', 'NORMAL', 'HARD'];
  await Promise.all(
    modes.map(async (mode) => {
      const docPath = `leaderboards/${mode}/entries/${playerId}`;
      const docRef = doc(db, 'leaderboards', mode, 'entries', playerId);
      try {
        const snap = await getDoc(docRef);
        if (!snap.exists()) return;
        const data = snap.data() as Record<string, unknown>;
        if (data.name === check.cleaned) return;
        await updateDoc(docRef, {
          name: check.cleaned,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        if (!isNetworkOrOfflineError(err)) {
          try {
            handleFirestoreError(err, OperationType.UPDATE, docPath);
          } catch {
            // Swallow background name-sync error
          }
        }
      }
    })
  );
}

export async function fetchLeaderboard(mode: Difficulty, playerId: string): Promise<LeaderboardSnapshot> {
  const colPath = `leaderboards/${mode}/entries`;
  try {
    const q = query(
      collection(db, 'leaderboards', mode, 'entries'),
      where('totalTimeMs', '>=', MIN_TOTAL_TIME_MS),
      orderBy('totalTimeMs', 'asc'),
      limit(50)
    );
    const snap = await getDocs(q);
    const top50: LeaderboardEntry[] = snap.docs.map((d) =>
      parseEntryDoc(d.data() as Record<string, unknown>, mode, d.id)
    );

    const inTopIdx = top50.findIndex((entry) => entry.playerId === playerId);
    if (inTopIdx >= 0) {
      return {
        mode,
        top50,
        playerEntry: top50[inTopIdx],
        playerRank: inTopIdx + 1,
        offline: false,
      };
    }

    // Player not in Top 50: look up their personal best & compute their exact world rank
    const ownRef = doc(db, 'leaderboards', mode, 'entries', playerId);
    const ownSnap = await getDoc(ownRef);
    if (!ownSnap.exists()) {
      return {
        mode,
        top50,
        playerEntry: null,
        playerRank: null,
        offline: false,
      };
    }

    const playerEntry = parseEntryDoc(ownSnap.data() as Record<string, unknown>, mode, ownSnap.id);
    const playerRank = await getWorldRankForTime(mode, playerEntry.totalTimeMs);
    return {
      mode,
      top50,
      playerEntry,
      playerRank,
      offline: false,
    };
  } catch (err) {
    if (isNetworkOrOfflineError(err)) {
      return {
        mode,
        top50: [],
        playerEntry: null,
        playerRank: null,
        offline: true,
      };
    }
    try {
      handleFirestoreError(err, OperationType.LIST, colPath);
    } catch {
      return {
        mode,
        top50: [],
        playerEntry: null,
        playerRank: null,
        offline: true,
      };
    }
  }
}
