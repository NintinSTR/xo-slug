const PLAYER_NAME_KEY = 'xo_slug_player_name_v1';
const PLAYER_ID_KEY = 'xo_slug_player_id_v1';

export const PLAYER_NAME_MAX_LEN = 16;
export const PLAYER_NAME_REGEX = /^[a-zA-Z0-9 ]+$/;

const RANDOM_PREFIXES = [
  'Degen Deek',
  'Moon Rooster',
  'Bull Runner',
  'Alpha Chick',
  'Rug Slayer',
  'Laser Beak',
  'Turbo Slug',
  'Bear Hunter',
  'Pump Pilot',
  'Neon Rooster',
  'Giga Deek',
  'Crypto Chick',
];

// Curated profanity & slur blocklist checked against collapsed alphanumeric + leetspeak text
const BLOCKED_WORDS = [
  'fuck',
  'fuk',
  'fck',
  'shit',
  'sh1t',
  'bitch',
  'b1tch',
  'asshole',
  'bastard',
  'cunt',
  'dick',
  'cock',
  'pussy',
  'slut',
  'whore',
  'nigger',
  'nigga',
  'n1gger',
  'n1gga',
  'faggot',
  'fag',
  'retard',
  'kike',
  'spic',
  'chink',
  'wetback',
  'tranny',
  'nazi',
  'hitler',
  'rape',
  'rapist',
  'pedophile',
  'pedo',
  'porn',
  'jizz',
  'cum',
  'wank',
  'twat',
  'prick',
  'motherfucker',
  'scamadmin',
  'kys',
];

function normalizeForProfanityCheck(raw: string): string {
  const leet = raw
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/8/g, 'b')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's');
  return leet.replace(/[^a-z]/g, '');
}

export function containsBadWord(name: string): boolean {
  const normalized = normalizeForProfanityCheck(name);
  if (!normalized) return false;
  const words = name
    .toLowerCase()
    .split(/\s+/)
    .map((w) => normalizeForProfanityCheck(w))
    .filter(Boolean);

  for (const bad of BLOCKED_WORDS) {
    if (bad.length <= 3) {
      if (words.includes(bad)) return true;
    } else if (normalized.includes(bad)) {
      return true;
    }
  }
  return false;
}

export function sanitizePlayerNameInput(raw: string): string {
  // Allow only letters, numbers, and spaces, up to 16 chars
  return raw.replace(/[^a-zA-Z0-9 ]/g, '').slice(0, PLAYER_NAME_MAX_LEN);
}

export function validatePlayerName(raw: string): { valid: boolean; cleaned: string; error?: string } {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (cleaned.length === 0) {
    return { valid: false, cleaned, error: 'Name cannot be empty.' };
  }
  if (cleaned.length > PLAYER_NAME_MAX_LEN) {
    return { valid: false, cleaned: cleaned.slice(0, PLAYER_NAME_MAX_LEN), error: 'Max 16 characters.' };
  }
  if (!PLAYER_NAME_REGEX.test(cleaned)) {
    return { valid: false, cleaned, error: 'Use only letters, numbers, and spaces.' };
  }
  if (containsBadWord(cleaned)) {
    return { valid: false, cleaned, error: 'Please choose a cleaner name.' };
  }
  return { valid: true, cleaned };
}

export function generateRandomPlayerName(): string {
  const prefix = RANDOM_PREFIXES[Math.floor(Math.random() * RANDOM_PREFIXES.length)];
  const remaining = PLAYER_NAME_MAX_LEN - prefix.length - 1;
  const digits = remaining >= 4 ? 4 : 3;
  const maxNum = digits === 4 ? 9999 : 999;
  const minNum = digits === 4 ? 100 : 10;
  const num = Math.floor(minNum + Math.random() * (maxNum - minNum));
  const padded = String(num).padStart(digits, '0').slice(0, remaining);
  return `${prefix} ${padded}`.slice(0, PLAYER_NAME_MAX_LEN);
}

export function getOrCreatePlayerName(): string {
  try {
    const existing = window.localStorage.getItem(PLAYER_NAME_KEY);
    if (existing) {
      const check = validatePlayerName(existing);
      if (check.valid) return check.cleaned;
    }
  } catch {
    // Ignore storage errors
  }
  const generated = generateRandomPlayerName();
  persistPlayerName(generated);
  return generated;
}

export function persistPlayerName(name: string): void {
  try {
    window.localStorage.setItem(PLAYER_NAME_KEY, name);
  } catch {
    // Ignore storage errors
  }
}

export function getOrCreatePlayerId(): string {
  try {
    const existing = window.localStorage.getItem(PLAYER_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
  } catch {
    // Ignore storage errors
  }

  let id = 'p_';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      id += Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    } else {
      id += `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    }
  } catch {
    id += `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  }

  try {
    window.localStorage.setItem(PLAYER_ID_KEY, id);
  } catch {
    // Ignore storage errors
  }
  return id;
}

/**
 * Formats milliseconds as mm:ss.ms (e.g. 08:42.315)
 */
export function formatTimeMs(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const totalSec = Math.floor(safe / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const remMs = safe % 1000;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(remMs).padStart(3, '0')}`;
}

/**
 * Compact per-level time for small L1..L6 leaderboard columns (e.g. 1:24 or 0:58)
 */
export function formatLevelTimeShort(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const totalSec = Math.floor(safe / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function getTodayUtcDateString(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
