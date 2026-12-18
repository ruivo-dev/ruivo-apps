# Backend integration: daily world, cloud saves, leaderboard, ghost ships (LD-008)

Status: implemented on `ws26-client` · 2026-12-18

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
| POST | `/api/leaderboard` | `{ name, score, seed }` - run score submission |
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
  name field and a `Share` button.
- The submitted score is the Bloom Run score chip (collected lights plus
  chapter payouts). The score of a run is stored in
  `lumen-drift:last-run:v1` at session end; with a name set it is posted
  automatically on `pagehide`, and can be re-shared from the intro card.
- An empty name is a valid choice: nothing is submitted and the field stays
  optional. The name is remembered across reloads.

## Ghost ships

- While a run is active, the path is sampled every **0.75 s** as
  `[t, x, y, z, yaw]` (rounded), capped at **1200 frames** (the API accepts
  1500 / 64 KB).
- At session end the run is posted with the day's seed, the score and the
  pilot name (or `Wanderer`). Runs shorter than 4 frames or 20 world units are
  not posted.
- One ghost for the day is fetched at boot and replayed as a translucent
  arrow + glow marker (3 draw calls, not a full ship clone) interpolated
  between frames. The marker fades out when the recording ends. A full
  ship-and-animation replay is left as a follow-up.

## Fallback matrix

| Situation | Daily seed | Cloud save | Leaderboard | Ghosts |
|---|---|---|---|---|
| Online, API healthy | server seed, cached | restore on boot, throttled push | top 5 + submit | fetch 1, record + post |
| Cached seed, offline | today's cached seed | local only | unavailable | record locally, no post |
| First load of the day, offline | `DEFAULT_SEED` | local only | unavailable | record locally, no post |
| Timeout (3 s; 1.5 s at boot) | fallback seed | pull/push skipped | unavailable | post skipped |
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
| `lumen-drift:last-run:v1` | `{ score, seed, date, at, submitted }` |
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

## Left for a future auth pass

- Real accounts/sessions so a profile id is not a bearer token (and saves can
  be revoked or moved between devices).
- Server-side score validation / anti-cheat; today the client reports its own
  score.
- Name ownership and rename policy; leaderboard dedupe per pilot (each
  submission is stored separately).
- Save merge policy (e.g. max-of-both wallets) instead of boot-time
  last-write-wins, plus a delete/export path for the cloud copy.
- Ghost moderation, expiry and a richer replay (full ship pose/animation,
  not just a path marker).

## Testing

- `node scripts/test-net.mjs` - mocked fetch only, no real network: base URL
  resolution, timeout/offline/HTTP fallbacks, per-date seed caching, save
  pull/import/push, leaderboard submit/fetch, ghost record/post/validate/replay.
- `bash scripts/build.sh`, `node scripts/test-world.mjs`,
  `node scripts/test-onboarding.mjs`, `node scripts/test-meta.mjs`.
- `node scripts/smoke.mjs .` (Playwright) runs with `?api=off` so the browser
  test never depends on the API or the network; the wait/screenshot timeouts
  are widened for this Pi's software rendering.

## Follow-ups

- The ghost replay is a marker, not a full ship; a real replay would reuse the
  scout model with a ghost material budget.
- The intro board is the only leaderboard surface; an end-of-run summary would
  need a run-end state the game does not have yet.
