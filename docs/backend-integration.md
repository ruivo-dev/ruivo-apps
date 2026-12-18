# Backend integration: daily world, cloud saves, leaderboard, ghost ships (LD-008, LD-037, LD-038)

Status: LD-008 client on `ws26-client`; LD-037/LD-038 client on `ws28-online` (merged to `lumen-drift`); LD-037/LD-038 backend shipped and deployed (`pi4-homelab` `d253844`) · 2026-12-18

The game is still a fully static Three.js app. Everything in this document is
an optional layer on top of it: when the API is unreachable, disabled or slow,
Lumen Drift plays exactly as it did before, from the local save. The client
half lives in `apps/lumen-drift/net.js` (HTTP) and `apps/lumen-drift/online.js`
(game logic), with small hooks in `app.js`, `index.html` and `styles.css`.

The backend itself is deployed at https://api.ruivo.dev (source of truth:
`pi4-homelab/api`).

## Endpoints used

| Method | Path | Used for |
|---|---|---|
| GET | `/api/seed/today` | `{ date, seed }` - the shared daily world seed |
| GET | `/api/leaderboard?limit=N&seed=S` | daily top-N panel on the intro card |
| POST | `/api/leaderboard` | `{ name, score, seed, seconds? }` - run score submission |
| GET | `/api/save/:profileId` | cloud save restore (blob + `x-save-updated-at`) |
| PUT | `/api/save/:profileId` | cloud save push (opaque versioned JSON) |
| GET | `/api/ghosts?seed=S&limit=N` | one recorded run to replay |
| POST | `/api/ghosts` | `{ name, seed, score, frames }` - own run at session end |

No auth is sent. `profileId` is a 20-character random id (`[A-Za-z0-9_-]`) kept
in localStorage; the API treats it as the whole identity of a cloud save.

## API base URL

Resolution order (`resolveApiBase()` in `net.js`):

1. `?api=<url>` on the page URL - a real URL is remembered in localStorage,
   `?api=off` disables networking for this load.
2. localStorage `lumen-drift:api-base:v1`.
3. `https://api.ruivo.dev` (the constant `API_BASE_DEFAULT`).

Examples: `?api=http://localhost:8000` for local development,
`?api=off` for a hermetic smoke run.

## Daily seeded world

- `resolveDaySeed()` runs once at boot, before `createWorld({ seed })`.
- The seed is cached per UTC day in `lumen-drift:daily-seed:v1` together with
  the server date and the API base it came from. A cache hit is synchronous:
  reloads of the same day never touch the network.
- On a cache miss the fetch is awaited with a **1.5 s** cap (the normal client
  timeout is 3 s), then the game boots with `DEFAULT_SEED` from `world.js`.
  `navigator.onLine === false` skips the request entirely.
- The intro card shows the day and seed subtly:
  `Daily world · Dec 18 · seed 0001E240`. The seed feeds everything
  `createWorld` seeds: region phase, flora/fauna placement and RNG streams.

## Cloud saves

- One profile per browser: `lumen-drift:profile-id:v1`.
- On boot (never blocking) the save is pulled. It is imported only when the
  local `lumen-drift:meta:v1` blob is **missing**, or when the remote
  `updatedAt` (header or blob field) is **newer** than the local one. A 404 or
  an older remote blob leaves the local profile untouched.
- Changes are pushed on a throttle (`SAVE_PUSH_SECONDS = 8`) through
  `update(dt)`, and flushed on `pagehide` / hidden tab with `keepalive`.
  Identical blobs are not re-sent.
- Conflict policy is deliberately minimal: boot-time last-write-wins by
  `updatedAt`, then the local copy is authoritative and pushes over the cloud
  copy. There is no merge of two divergent wallets.

## Leaderboard

- The intro card has a small top-5 list for the day's seed, a remembered pilot
  name field and a `Share` button. Each row shows `#rank`, pilot name and
  best score; the local pilot's row is highlighted, and the note shows the
  pilot's `Rank #N · best S ✦` when they are on the board (or the last run).
- The submitted score is the Bloom Run score chip (collected lights plus
  chapter payouts). The score and duration of a run are stored in
  `lumen-drift:last-run:v1` at session end; with a name set it is posted
  automatically on `pagehide`, and can be re-shared from the intro card.
- An empty name is a valid choice: nothing is submitted and the field stays
  optional. The name is remembered across reloads.

### Score bounds (LD-038)

Client-side bounds are derived from the same loop math the game runs:

- 16 orbiting lights recycle at least 134 units away at the 35 u/s boost cap:
  at most `16 * 35 / 134 ~= 4.18` collected lights per second.
- A bloomed chapter pays `12` lights per `3` beacon shrines spaced `245`
  units: at most `12 * 35 / (3 * 245) ~= 0.57` payout lights per second.
- Storm gusts only scatter carried lights, so they cannot raise the ceiling
  (~4.75 lights/s total). The client caps at `SCORE_RATE_MAX = 6`/s plus 40
  short-run slack, and an absolute `SCORE_MAX = 100000`.
- `checkScoreBounds(score, seconds)` rejects non-integers/negatives
  (`score-invalid`) and scores above `min(100000, ceil(6 * seconds + 40))`
  (`score-out-of-range`) with a clear message before any network call.
- When the run duration is known, `POST /api/leaderboard` includes an
  optional `seconds` field so the backend can apply the same rate bound.

### Per-pilot best and board state (LD-038)

- The client keeps `lumen-drift:best-run:v1`, keyed by `seed:lowercase(name)`.
  `submitScore` skips any score that does not beat the stored best
  (`{ ok: true, skipped: true, reason: "not-best" }`) without touching the
  network, and updates the local best only after the API accepts the score.
- `GET /api/leaderboard` is defensively deduped client-side too (while older
  API deployments may still return duplicates): case-insensitive pilot names
  collapse to the highest score, out-of-range scores are dropped, and entries
  carry `{ rank, name, score, best, seed }` sorted by score descending.
- Claimed scores that fail validation or the server (400/429/timeout/HTTP)
  are shown quietly in the board note with the server's message when present
  and an `.is-error` style; the board list stays usable and the game keeps
  playing. Offline still reads "Offline" / "Board unavailable".

## Ghost ships

- While a run is active, the path is sampled every **0.75 s** as
  `[t, x, y, z, yaw]` (rounded), capped at **1200 frames** (the API accepts
  1500 / 64 KB).
- At session end the run is posted with the day's seed, the score and the
  pilot name (or `Wanderer`). Runs shorter than 4 frames or 20 world units are
  not posted.
- One ghost for the day is fetched at boot (sanitized to monotonic finite
  frames) and replayed by `ghostPose`/`ghostReplay` in `online.js`:
  - **Pose replay (LD-037):** non-uniform cubic Hermite interpolation of
    x/y/z and shortest-arc yaw between the 0.75 s samples, so there is no
    popping at frame seams. Bank comes from the interpolated yaw rate
    (`0.35 rad/s -> rad`, clamped to `±0.55`), pitch from climb rate
    (clamped to `±0.5`).
  - **Ship render cost:** the Kite-class silhouette from the scout's existing
    `shipGeos` parts (hull, nose, dome, wings, winglets, fin, nacelles,
    nozzles) is merged into one vertex-colored `BufferGeometry` -> **1 draw
    call**, plus one 20-point `Line` engine trail -> **1 draw call**
    (**2 total**). It wears the equipped skin colors and trail tint, fades
    in over 0.45 s, fades out over 0.9 s at the recording end, then loops
    from `t = 0`.
  - **Marker fallback:** when frames are missing or malformed,
    `ghostReplay` returns `mode: "marker"` and the legacy translucent arrow
    + ring + glow marker (3 draw calls) is used instead; with no usable pose
    it bobs in the start lane.
  - With `?debug=1`, `__lumenDebug.forceGhost(raw)` injects a ghost without
    network (pass `undefined` to clear) and `__lumenDebug.getGhost()` reports
    mode/reason, visibility, draw calls, loop count and current pose.

## Fallback matrix

| Situation | Daily seed | Cloud save | Leaderboard | Ghosts |
|---|---|---|---|---|
| Online, API healthy | server seed, cached | restore on boot, throttled push | top 5 deduped + best-only submit | fetch 1, ship replay, record + post |
| Cached seed, offline | today's cached seed | local only | unavailable | record locally, no post |
| First load of the day, offline | `DEFAULT_SEED` | local only | unavailable | record locally, no post |
| Timeout (3 s; 1.5 s at boot) | fallback seed | pull/push skipped | unavailable (quiet note) | post skipped |
| HTTP error / 5xx | fallback seed | local copy kept | unavailable | post skipped |
| `?api=off` or no `fetch` | cached or fallback | local only | unavailable | record locally, no post |

Every network call resolves to `{ ok, status, error, data, updatedAt }` with
`error` one of `null`, `"offline"`, `"timeout"` or `"http"` - nothing throws
into the game loop, and failures are silent in the UI (the board just reads
"Board unavailable" / "Offline").

## localStorage keys

| Key | Contents |
|---|---|
| `lumen-drift:daily-seed:v1` | `{ day, date, seed, base }` - today's world seed |
| `lumen-drift:profile-id:v1` | random cloud-save id (20 chars) |
| `lumen-drift:pilot-name:v1` | remembered leaderboard/ghost name |
| `lumen-drift:last-run:v1` | `{ score, seed, date, at, submitted, seconds? }` |
| `lumen-drift:best-run:v1` | `{ "seed:lowercase(name)": { name, seed, score, at } }` - per-pilot best |
| `lumen-drift:api-base:v1` | dev API override from `?api=` |
| `lumen-drift:meta:v1` | existing meta blob (this is what the cloud save stores) |

The save blob is the meta `exportSave()` object plus `profileId`; the backend
stores it opaquely and returns it unchanged.

## Privacy note

The cloud save has **no authentication**: knowing (or guessing) a
`profileId` is enough to read and overwrite it. Ids are random 20-char strings
and are never displayed, but they are not secrets in any cryptographic sense.
Pilot names, scores and ghost paths are public to anyone reading the
leaderboard/ghosts endpoints. Nothing else leaves the browser: no cookies, no
fingerprinting, no email.

## Backend implementation (LD-037/LD-038, shipped)

The client half is merged to `lumen-drift`, and the backend half was implemented on `pi4-homelab` commit `d253844` and deployed to https://api.ruivo.dev on 2026-12-18 (migration `002_leaderboard_best` applied at startup). Implemented:

1. **Dedupe migration + unique best row.** Add migration `002_leaderboard_best`
   in `api/src/db.js` (`MIGRATIONS`):

   ```sql
   -- Keep the highest score per (seed, case-insensitive trimmed name);
   -- ties keep the earliest row. Then drop impossible legacy scores.
   DELETE FROM leaderboard a
   USING leaderboard b
   WHERE a.seed = b.seed
     AND lower(btrim(a.name)) = lower(btrim(b.name))
     AND (
       a.score < b.score
       OR (a.score = b.score AND (a.created_at > b.created_at
           OR (a.created_at = b.created_at AND a.id > b.id)))
     );
   DELETE FROM leaderboard WHERE score > 100000;
   UPDATE leaderboard SET name = btrim(name) WHERE name <> btrim(name);
   CREATE UNIQUE INDEX IF NOT EXISTS leaderboard_seed_name_uidx
     ON leaderboard (seed, lower(name));
   ALTER TABLE leaderboard
     ADD CONSTRAINT leaderboard_score_max CHECK (score <= 100000);
   ```

2. **Upsert instead of insert.** In `createPgStore().addScore`, replace the
   plain `INSERT` with:

   ```sql
   INSERT INTO leaderboard (name, score, seed)
   VALUES ($1, $2, $3)
   ON CONFLICT (seed, lower(name)) DO UPDATE
     SET score = GREATEST(leaderboard.score, EXCLUDED.score),
         name = CASE WHEN EXCLUDED.score >= leaderboard.score
                     THEN EXCLUDED.name ELSE leaderboard.name END,
         created_at = CASE WHEN EXCLUDED.score > leaderboard.score
                           THEN now() ELSE leaderboard.created_at END
   RETURNING id, name, score, seed, created_at;
   ```

   Keep `GET /api/leaderboard` ordered by `score DESC, created_at ASC`; it can
   now return `{ rank, ... }` or leave ranking to the client. Pruning can stay
   at the existing 1000-row cap.

3. **Server-side score bounds.** In `api/src/validation.js` lower
   `LIMITS.scoreMax` from `1_000_000_000` to `100000` (matches the loop-math
   ceiling) so `parseScoreSubmission` returns 400
   `score must be between 0 and 100000`. Accept optional `seconds`
   (finite number > 0) in the same parser and, when present, reject with 400
   when `score > Math.min(100000, Math.ceil(6 * seconds + 40))`; the client
   now sends `seconds` in the POST body whenever the run duration is known.
   Apply the same 100000 cap to `parseGhost`'s score field.

4. **Ghosts.** `POST /api/ghosts` already accepts `[t,x,y,z,yaw]` arrays;
   optionally trim to the pilot's best frame set per seed and reject
   timestamps that are non-finite/non-monotonic in `parseGhost`. No response
   shape change is required for the client replay.

## Left for a future auth pass

- Real accounts/sessions so a profile id is not a bearer token (and saves can
  be revoked or moved between devices).
- Name ownership and rename policy beyond the per-seed unique best row;
  trusted server-issued run nonces/anti-cheat beyond the rate ceiling.
- Save merge policy (e.g. max-of-both wallets) instead of boot-time
  last-write-wins, plus a delete/export path for the cloud copy.
- Ghost moderation and expiry.

## Testing

- `node scripts/test-net.mjs` - mocked fetch only, no real network: base URL
  resolution, timeout/offline/HTTP fallbacks, per-date seed caching, save
  pull/import/push, leaderboard submit/fetch/dedupe/rank/bounds/best-only,
  ghost record/post/validate/pose interpolation/loop/fallback.
- `bash scripts/build.sh`, `node scripts/test-world.mjs`,
  `node scripts/test-onboarding.mjs`, `node scripts/test-meta.mjs`.
- `node scripts/smoke.mjs .` (Playwright) runs with `?api=off` so the browser
  test never depends on the API or the network; the wait/screenshot timeouts
  are widened for this Pi's software rendering.

## Follow-ups

- The intro board is the only leaderboard surface; an end-of-run summary would
  need a run-end state the game does not have yet.
- Server-side changes in the section above (dedupe migration, upsert, score bounds) landed in `pi4-homelab/api` (`d253844`) and are deployed.
