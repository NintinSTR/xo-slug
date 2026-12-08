# XO Slug World Leaderboard — Security Specification

## 1. Data Invariants
1. Document IDs in `/leaderboard/{entryId}` MUST equal `mode + '_' + playerId` and match `^[a-zA-Z0-9_-]{1,128}$`.
2. `name` MUST be 1–16 characters matching `^[a-zA-Z0-9 ]+$`.
3. `mode` MUST be one of `EASY`, `NORMAL`, or `HARD`, and immutable after creation.
4. `playerId` MUST be 8–64 characters matching `^[a-zA-Z0-9_-]+$` and immutable after creation.
5. Cheat Guard — `totalTimeMs` MUST be an integer `>= 180000` (3 minutes) and `<= 86400000` (24 hours).
6. Cheat Guard — `levelTimesMs` MUST be a list of exactly 6 integers, each `>= 20000` (20 seconds) and `<= 14400000` (4 hours), and their sum MUST be consistent with `totalTimeMs` within `±5000ms`.
7. Stats (`enemiesDestroyed`, `bossesDestroyed`, `ammoFired`, `bombsUsed`, `livesLost`) MUST be non-negative bounded integers.
8. `updatedAt` MUST equal `request.time` (server timestamp).
9. No shadow fields allowed (`hasAll` + `hasOnly`).
10. Updates MUST either strictly improve `totalTimeMs` (`incoming().totalTimeMs < existing().totalTimeMs`) OR only update `name` and `updatedAt` while preserving `totalTimeMs`.
11. Deletions are forbidden (`allow delete: if false`).
12. No PII is stored in `/leaderboard`.

## 2. "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Speed-hack Total Time**: `totalTimeMs: 120000` (under 3 minutes).
2. **Speed-hack Single Level**: `levelTimesMs: [15000, 40000, 40000, 40000, 40000, 40000]` (L1 under 20s).
3. **Inconsistent Sum**: `totalTimeMs: 190000`, `levelTimesMs: [60000, 60000, 60000, 60000, 60000, 60000]`.
4. **Wrong Array Length**: `levelTimesMs: [35000, 35000, 35000]` (only 3 levels).
5. **Array Element Type Poisoning**: `levelTimesMs: ["35000", 35000, 35000, 35000, 35000, 35000]`.
6. **Shadow Field Injection**: valid payload + `isVerified: true` or `admin: true`.
7. **Oversized Name / Bad Characters**: `name: "A".repeat(40)` or `name: "<script>alert(1)</script>"`.
8. **Invalid Document ID Mismatch**: doc ID `EASY_otherplayer` with `mode: "NORMAL"`, `playerId: "p_12345678"`.
9. **Slower Time Overwrite**: updating existing doc with `totalTimeMs: existing.totalTimeMs + 5000`.
10. **Immutable Field Mutation**: changing `mode` or `playerId` on update.
11. **Forged Client Timestamp**: `updatedAt` set to a past client date instead of `request.time`.
12. **Unauthorized Deletion**: deleting any `/leaderboard/{entryId}` document.
