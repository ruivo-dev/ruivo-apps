# SKYBOUND online (SB-014) — daily leaderboard + ghost client

Status: phase 1 client merged pending review (`apps/skybound/net.js`, no
main.js wiring yet) · 2026-12-19. The game is unchanged when offline: every
call resolves with an empty-but-valid fallback and nothing throws.

## What shipped

`createSkyboundOnline()` in `apps/skybound/net.js`, mirroring Lumen Drift's
`net.js`/`online.js` (LD-008/037/038/059, [backend-integration.md](backend-integration.md)):

- **Daily leaderboard** for `meta.dailySeed()` (local YYYYMMDD): `fetchLeaderboard()`
  returns the deduped top-5 `[{rank, name, score, best, seed}]`, `submitRun({name, score, seconds?})`
  posts it (best-per-pilot locally via `skybound:best-run:v1`, name remembered
  in `skybound:pilot-name:v1`). Client score bounds: ≤100000 server cap,
  generous rate bound `1000/s + 10000` (see header derivation).
- **Ghosts**: `beginRun()` + `recordGhostSample(dt, hero)` records hero
  `position`/`velocity`/orientation (`quaternion` or `hero.group.quaternion`)
  at **10 Hz** as compact 11-element frames
  `[t,x,y,z,vx,vy,vz,qx,qy,qz,qw]` (900 max = 90 s run).
  `postGhost()` posts runs ≥10 frames / ≥20 u travelled; `fetchGhost()` +
  `ghostAt(t)` replay via cubic Hermite (recorded vel = tangents) + nlerp
  orientation. Legacy LD `[t,x,y,z,yaw]` frames are converted on read.
- **API base**: `?api=<url>` / `?api=off`, remembered in
  `skybound:api-base:v1`, default `https://api.ruivo.dev`, 3 s timeout.

## Curl-verified live contract (2026-12-19)

- `GET /api/seed/today` → `200 {"date":"2026-12-19","seed":1105142327}`;
  leaderboard/ghosts GETs return the shapes in the net.js header; `?seed=`
  filters exactly; CORS allows `https://apps.ruivo.dev` POSTs.
- Server score cap **100000** (`400 "score must be between 0 and 100000"`).
- Ghosts: **1–1500 frames** (`400 "frames must contain 1-1500 entries"`);
  11-element frames accepted verbatim (201) and read back unchanged.
  (`game:"skybound"` body field tolerated; probes used throwaway seed
  42424242, ghost pool expires in 14 days server-side.)

## Backend delta needed (pi4-homelab/api — not in this repo)

1. **Game partition.** Boards/ghosts key on `seed` only, so LD + SB would
   share one board under a common seed. SB therefore uses its own
   `dailySeed()` space and never `/api/seed/today`'s seed. Client already
   sends `game:"skybound"` on every query/POST; backend needs the column,
   a `(game, seed, lower(name))` unique index, and per-game ghost pools.
2. **Game-aware score bounds.** The server's optional `seconds` check is
   LD's curve (`6/s + 40`): a real Skybound score was rejected live
   (`5000 in 90s → 400 "score 5000 is not plausible in 90s"`). The client
   omits `seconds` by default; send it only once the backend bounds
   `game=skybound` runs separately (≈89,100 theoretical 90 s ceiling).
3. **Ghost byte cap.** 900 frames × ~70 B JSON ≈ 63 KB worst-case vs LD's
   noted 64 KB assumption (unverified live). Confirm/raise for 11-element
   frames, or accept dropping `vel` (derivable from positions).

## Wiring follow-up (next item, touches main.js — not SB-014)

Create once at boot; `beginRun()` on run start, `recordGhostSample(dt, hero)`
per frame while playing, `flushRun({score, seconds})` at game over,
`fetchLeaderboard()`/`fetchGhost()` for the game-over panel, ghost marker
pose from `ghostAt(elapsed)`. Full sketch in the net.js header comment.

## Tests

- `node --check apps/skybound/net.js` — pass.
- Fake-fetch Node test (13 groups: base resolution, bounds, leaderboard
  dedupe/rank, offline/timeout/HTTP fallbacks, submit payload + best-only
  skip, 10 Hz recording, ghost post/fetch/replay, legacy-frame conversion,
  flushRun) — all pass. Ephemeral script (not shipped, per file scope);
  copy `net.js`/`meta.js` to `.mjs` in a temp dir and run with node.
- `bash scripts/build.sh` — pass (net.js copied to `dist/skybound/`).
