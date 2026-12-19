# Backend integration: daily world, cloud saves, accounts, leaderboard, ghost ships, reports (LD-008, LD-037, LD-038, LD-039, LD-057, LD-058, LD-059, LD-060)

Status: LD-008/LD-039/LD-057/LD-058/LD-059/LD-060 client merged to `lumen-drift` (v0.31.0); backend shipped and deployed (`pi4-homelab` `4c02807`) · 2026-12-19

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
| GET | `/api/save/:profileId` | cloud save restore (blob + `x-save-updated-at`, `x-save-revision`; needs `x-save-token`) |
| PUT | `/api/save/:profileId` | cloud save push (opaque versioned JSON; `x-save-token`, optional `x-save-revision`) |
| DELETE | `/api/save/:profileId` | delete the cloud copy only (needs `x-save-token`; local save untouched) |
| POST | `/api/save/:profileId/recover` | `{ recovery }` - re-issue a save token from the save's recovery secret |
| POST | `/api/account/register` | `{ username, password }` - create an account, returns a session token |
| POST | `/api/account/login` | `{ username, password }` - sign in on this device, returns a session token |
| POST | `/api/account/logout` | sign out this session (`x-account-token`) |
| POST | `/api/account/revoke` | sign out every session of the account (`x-account-token`) |
| GET | `/api/account/me` | `{ accountId, username, saves }` for the signed-in account |
| GET | `/api/account/saves` | `{ saves: [{ profileId, updatedAt, revision }] }` |
| POST | `/api/account/saves/link` | `{ profileId, recovery? }` - link this device's save to the account (`x-account-token`, optional `x-save-token`) |
| GET | `/api/ghosts?seed=S&limit=N` | one recorded run to replay |
| POST | `/api/ghosts` | `{ name, seed, score, frames }` - own run at session end |
| POST | `/api/reports` | `{ kind: "leaderboard"\|"ghost", id, reason? }` - flag a public entry |

Save calls send `x-save-client: 2` (capability marker) and `x-save-token` once
issued. `profileId` is a 20-character random id (`[A-Za-z0-9_-]`) kept in
localStorage; the save token is the actual credential (LD-039). Account
requests carry `x-account-token` instead; a save linked to an account accepts
only that account's session token (LD-058).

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
- **Save auth (LD-039).** The first auth-capable `PUT` creates the save and
  returns a random 192-bit `token` (response body + `x-save-token`); the
  client stores it in `lumen-drift:save-token:v1` and sends it as
  `x-save-token` on every GET/PUT. Legacy pre-LD-039 rows stay readable by old
  cached clients until claimed; auth-capable clients claim them on the first
  GET/PUT. The save blob carries a random `cloudRecovery` secret (32 chars of
  `[A-Za-z0-9_-]`, generated once per profile and persisted locally). On a
  401 the client calls `POST /api/save/:profileId/recover` with
  `{ recovery }`; the server verifies its hash and rotates in a fresh token,
  which replaces the stored one and the request is retried once. Only hashes
  (`token_hash`, `recovery_hash`) are stored server-side.
- **CAS revision.** Every GET/PUT returns `x-save-revision` (monotonic
  integer, persisted in `lumen-drift:save-rev:v1`). PUT sends
  `x-save-revision` when known; a stale value gets `409` with the current
  revision instead of overwriting. The client then pulls, merges and retries
  the PUT once with the merged blob and fresh revision.
- **Accounts and cross-device saves (LD-058).** Accounts are optional. The
  hangar's Account row can create an account or sign in with a username and
  password; the server stores only an scrypt hash with a per-account salt and
  issues a random 192-bit session token (stored server-side as a SHA-256 hash,
  sent as `x-account-token`, kept in `lumen-drift:account:v1`). The password is
  never stored. Registering or signing in on a device links its existing cloud
  save to the account (`POST /api/account/saves/link` proves ownership with the
  save token or the save's recovery secret); the legacy save token and recovery
  hash are then discarded server-side and the device uses the account session.
  Signing in elsewhere lists the account's saves and restores the newest (or a
  chosen) one: the client switches `profileId`, pulls, merges local and remote
  progress with the usual `mergeSaves`, and pushes the merged blob once if it
  differs. Sign out removes this device's session; "Revoke all" invalidates
  every session of the account. Up to 20 sessions per account are kept (newest
  first). A 401 from a save call means the session was revoked: the client
  clears the stored session and keeps playing locally, with the exact same
  offline fallback as signed-out play. `POST /api/save/:profileId/recover` is
  refused (409) for linked saves - sign in instead.
- On boot (never blocking) the save is pulled. If there is no local save it is
  imported. If both sides exist they are **merged** (`mergeSaves` in
  `meta.js`): `owned` unlocks and `regions` are unioned, wallet amounts
  (`lumen`/`earned`/`spent`), `odometer`/`distancePaid` and counters take the
  max of both sides, `equipped` comes from the newer side (by `updatedAt`),
  unknown top-level fields favour the newer side and `cloudRecovery` prefers
  the server copy. If the merged blob differs from the remote copy it is
  marked dirty and pushed back. A 404 leaves the local profile untouched.
- Changes are pushed on a throttle (`SAVE_PUSH_SECONDS = 8`) through
  `update(dt)`, and flushed on `pagehide` / hidden tab with `keepalive`.
  Identical blobs are not re-sent.
- **Save data controls (LD-057).** The hangar's "Save data" row offers:
  - **Export save** - downloads `lumen-drift-save-<profileId>.json`, a pretty
    JSON backup of the local save blob (including `cloudRecovery`; the UI
    warns to keep it private).
  - **Delete cloud save** - two-step confirm, then authenticated
    `DELETE /api/save/:profileId` (recovers a lost token once, like GET/PUT).
    Only the remote row is removed; local progress, settings and unlocks stay.
    Success/404 clears the stored token and revision; local changes made
    before the delete are marked saved so it does not immediately recreate the
    cloud copy. The next local change creates a fresh cloud save and token.
    Offline or failed deletes leave credentials and the cloud copy unchanged.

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
- **Moderation and expiry (LD-059).** Public display names (leaderboard, ghost
  ships, and `name`/`pilotName`/`displayName`/`playerName` fields in save
  blobs) go through a lightweight server-side blocklist with common leetspeak
  folding and separator handling. Blocked names get `400
  {"error":"name contains blocked language"}`; ordinary names keep the existing
  validation. Ghost pools keep **14 days** (`GHOST_RETENTION_DAYS`), at most
  **25 per seed** (highest scores kept) and **500 globally**; expired or
  overflow rows are pruned on both `GET`/`POST /api/ghosts`. A missing/expired
  pool returns `{"ghosts":[]}` and the client falls back silently with no
  ghost. A rejected ghost post (`400`) is not marked sent, so a later retry can
  still post it.

## Reporting and moderation (LD-060)

- The daily board's rows and the replayed ghost ship carry a quiet flag button.
  It sends only `{ kind, id, reason: "other" }` - no name, score or save data -
  and the button disables while the call runs. Success shows `Report sent.
  Thanks.` in the board note; offline shows `Offline. Report not sent.`;
  anything else resets the button.
- The server dedupes per (target, reason) and keeps a counter, so repeat
  reports cannot grow the table. Open reports are capped at 5,000 and resolved
  ones are pruned after 90 days. Only existing public rows can be reported
  (404 otherwise), with a 1 KB body cap and the normal write rate limit.
- Operator routes (`GET /api/admin/reports`, `POST /api/admin/hide`) require
  the `x-admin-token` header matching the server's `ADMIN_TOKEN`. Hiding a row
  removes it from the public leaderboard/ghost lists (it stays hidden across
  later score writes) and marks its reports `hidden`; restoring marks them
  `dismissed`. Without `ADMIN_TOKEN` configured both routes answer 401.

## Fallback matrix

| Situation | Daily seed | Cloud save | Leaderboard | Ghosts |
|---|---|---|---|---|
| Online, API healthy | server seed, cached | restore on boot, throttled push | top 5 deduped + best-only submit | fetch 1, ship replay, record + post |
| Cached seed, offline | today's cached seed | local only | unavailable | record locally, no post |
| First load of the day, offline | `DEFAULT_SEED` | local only | unavailable | record locally, no post |
| Timeout (3 s; 1.5 s at boot) | fallback seed | pull/push skipped | unavailable (quiet note) | post skipped |
| HTTP error / 5xx | fallback seed | local copy kept | unavailable | post skipped |
| `?api=off` or no `fetch` | cached or fallback | local only | unavailable | record locally, no post |
| Account session revoked (401) | unaffected | session cleared, local only | unavailable | record locally, no post |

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
| `lumen-drift:save-token:v1` | per-profile save token issued by the API (LD-039); cleared on cloud delete (LD-057) |
| `lumen-drift:save-rev:v1` | last seen cloud save revision for CAS (LD-039); cleared on cloud delete (LD-057) |
| `lumen-drift:account:v1` | `{ accountId, username, token }` account session (LD-058); token only, no password |
| `lumen-drift:meta:v1` | existing meta blob (this is what the cloud save stores; includes `cloudRecovery`) |

The save blob is the meta `exportSave()` object plus `profileId`; the backend
stores it opaquely and returns it unchanged.

## Privacy note

The cloud save is protected by a random per-profile bearer token (stored only
as a SHA-256 hash server-side) plus a recovery secret embedded in the blob
(also stored only as a hash). Knowing a `profileId` alone is no longer enough
to read, overwrite or delete a claimed save. The token and recovery secret
live in this browser's localStorage. The hangar can export the local save
(including the recovery secret) or delete the cloud copy (LD-057). Pilot
names, scores and ghost paths are still public to anyone reading the
leaderboard/ghosts endpoints. With an optional account (LD-058) the API also
stores the username, a salted scrypt password hash and hashed session tokens;
the session token lives in this browser's localStorage and can be revoked from
the hangar. Nothing else leaves the browser: no cookies, no fingerprinting, no
email.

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

## Backend implementation (LD-039 save auth, LD-057 delete)

Backend commit adds migration `003_save_auth` (`token_hash`, `recovery_hash`,
`revision` on `saves`), `api/src/save-auth.js` (token generation, SHA-256
hashing, constant-time compare, `x-save-token` parsing, capability/legacy
helpers), store methods `createSave`/`claimSave`/`claimSaveToken`/
`updateSaveBlob` (CAS on `x-save-revision`)/`rotateSaveToken`/`deleteSave`,
the recover route, CORS `x-save-token`/`x-save-client`/`x-save-revision` and
exposed `X-Save-Token`/`X-Save-Revision`, plus tests in `api/test/` (fake
store and Postgres integration). Legacy rows with NULL `token_hash` remain
accessible to old clients; the first auth-capable GET/PUT claims them.
LD-057 adds authenticated `DELETE /api/save/:profileId` (401 without token,
404 when missing, 200 `{ profileId, deleted: true }`) and allows `DELETE` in
CORS, with tests for token enforcement, removal and legacy-claim-then-delete.
LD-059 adds `api/src/ghost-policy.js` (14-day retention, 25 per seed, 500
global), migration `004_ghost_expiry` (`ghosts_created_idx`), store
`pruneGhosts` called by `listGhosts`/`addGhost`, the name moderation blocklist
in `api/src/validation.js` (applies to leaderboard/ghost names and save
display-name fields), and tests for expiry/pruning, per-seed cap, moderation
rejection and CORS/auth preservation.
LD-058 adds `api/src/account-auth.js` (scrypt password hashing, 192-bit session
tokens hashed with SHA-256, `x-account-token` parsing, 20-session cap),
migration `005_accounts` (`accounts`, `account_sessions`, `saves.account_id`),
account/session/link/list store methods, the `/api/account/*` routes, account
auth integrated into save GET/PUT/DELETE/create, CORS for
`x-account-token`/`X-Account-Token`, and tests in `api/test/` (fake store and
Postgres integration).

## Left for account follow-ups

- Name ownership and rename policy beyond the per-seed unique best row;
  trusted server-issued run nonces/anti-cheat beyond the rate ceiling.
- Abuse reporting review UI for operators beyond the JSON admin routes.
- Password reset / email or passkey recovery (accounts are username+password
  only, with no recovery channel yet).

## Testing

- `node scripts/test-net.mjs` - mocked fetch only, no real network: base URL
  resolution, timeout/offline/HTTP fallbacks, per-date seed caching, save
  pull/import/push/merge, save auth token/recovery/409 retry, save backup
  JSON and cloud delete/401-retry/404/offline, leaderboard
  submit/fetch/dedupe/rank/bounds/best-only, ghost
  record/post/validate/pose interpolation/loop/fallback, empty/404 ghost pool
  fallback and rejected-post retry (LD-059), account register/login/link/
  restore/merge/logout/revoke/expired-session/offline fallbacks and
  account-scoped cloud delete (LD-058), and report payload/offline/rejection
  plus leaderboard/ghost id retention (LD-060).
- `bash scripts/build.sh`, `node scripts/test-world.mjs`,
  `node scripts/test-onboarding.mjs`, `node scripts/test-meta.mjs`.
- `node scripts/smoke.mjs .` (Playwright) runs with `?api=off` so the browser
  test never depends on the API or the network; the wait/screenshot timeouts
  are widened for this Pi's software rendering.

## Follow-ups

- The intro board is the only leaderboard surface; an end-of-run summary would
  need a run-end state the game does not have yet.
- Server-side changes in the section above (dedupe migration, upsert, score bounds) landed in `pi4-homelab/api` (`d253844`) and are deployed.
