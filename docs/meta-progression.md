# Meta progression and unlocks (LD-035)

Status: implemented on `ws24-meta` · 2026-12-17

A small profile-level layer on top of the Bloom Run loop: earn **lumen** by
playing, spend it on ship skins and engine-trail colours, and collect a
postcard for every region you fly into. The code lives in
`apps/lumen-drift/meta.js` with a handful of hooks in `app.js`,
`controls.js`, `index.html` and `styles.css`.

## Principles

1. **Cosmetic only.** Flight, carry, combo, storm and shrine rules never read
   the meta state. A brand-new profile can play the whole game; unlocks only
   change how the scout looks. The base skin and trail are free and always
   owned.
2. **Play pays.** Lumen comes from things the loop already rewards - lights
   delivered, chapters bloomed, landmarks found, distance flown - not from
   idling or from a separate minigame.
3. **Small and legible.** One currency, one panel, three tabs. No battle
   pass, no timers, no daily chores.
4. **Forward compatible.** One versioned JSON blob, additive fields,
   unknown keys preserved. The LD-008 backend can store the same blob later
   without a migration.

## Progression model

The wallet has three numbers:

| field | meaning |
|---|---|
| `lumen` | current balance (spendable) |
| `earned` | lifetime lumen earned (never decreases) |
| `spent` | lifetime lumen spent on unlocks |

Each profile also tracks lifetime counters (`deliveries`, `lights`,
`chapters`, `landmarks`, `structures`), a persisted `odometer` and the region
postcards collected. The hangar shows balance, lifetime earned, chapters,
regions and distance flown.

### Currency sources

| source | when | lumen |
|---|---|---|
| Delivery | each light delivered to a shrine (combo multiplier included) | `+lights` |
| Chapter bloom | a chapter of three shrines pays out | `+5` |
| Landmark | first discovery of a landmark | `+1` |
| Structure | first discovery of a structure | `+2` |
| Region | first entry into a region (postcard) | `+3` |
| Distance | every 500 units flown (persisted odometer) | `+1` |

A typical chapter (three deliveries of ~5 lights, one bloom, ~720 units)
pays roughly 20-35 lumen depending on streaks, so the first trail (8)
arrives in the first minute and the first skin (12) in the first chapter.
The full catalog (310 lumen) is a multi-session collection goal, not a gate.

## Unlock table

### Ship skins (`kind: "skin"`)

| id | name | cost | look |
|---|---|---|---|
| `kite-classic` | Kite Classic | 0 | the original gouache scout |
| `ember-moth` | Ember Moth | 12 | warm clay hull, apricot wings |
| `tide-glass` | Tide Glass | 20 | sea-glass hull, deep teal trim |
| `sun-heron` | Sun Heron | 32 | cream hull, golden wing |
| `night-orchid` | Night Orchid | 48 | violet hull for dusk runs |
| `prism-drift` | Prism Drift | 70 | pale shell that catches every season |

A skin defines five colours (`ink`, `hull`, `hullDark`, `wing`, `glass`) that
repaint the scout's gouache materials, seams, canopy and hull accents. The
engine glow keeps following the live season palette so the ship still belongs
to the valley.

### Trails (`kind: "trail"`)

| id | name | cost | look |
|---|---|---|---|
| `season-ribbon` | Season Ribbon | 0 | follows the valley's season palette |
| `apricot-ember` | Apricot Ember | 8 | warm apricot wake |
| `seafoam` | Seafoam | 14 | cool mint foam |
| `violet-hush` | Violet Hush | 22 | quiet lilac ribbon |
| `golden-hour` | Golden Hour | 34 | late sun on the river |
| `aurora` | Aurora | 50 | cold northern shimmer |

The trail tints the engine particle ribbon. `hex: null` means "keep following
the season accent", which is the default.

### Postcards (`kind: "postcard"`)

One per region, free, collected by entering the region once:
Mossy Valley, Crystal Highlands, Autumn Grove, Luminous Wetlands. They are
collection entries (with the region's map colour), not equippable items.

Region ids and names come from `world.js`, so a future region automatically
appears in the postcard tab.

## Persistence schema

One localStorage key: `lumen-drift:meta:v1` (separate from the journey blob
`lumen-drift:progress:v1`, the audio mix and the onboarding flag).

```json
{
  "v": 1,
  "profileId": null,
  "cloudRecovery": "q3V8k...32-char secret",
  "lumen": 34,
  "earned": 120,
  "spent": 86,
  "owned": { "skin:kite-classic": true, "skin:ember-moth": true, "trail:apricot-ember": true },
  "equipped": { "skin": "ember-moth", "trail": "apricot-ember" },
  "regions": { "moss": true, "crystal": true },
  "odometer": 3120.4,
  "distancePaid": 3000,
  "counters": { "deliveries": 9, "lights": 41, "chapters": 2, "landmarks": 6, "structures": 1 },
  "updatedAt": 1766000000000
}
```

| field | type | notes |
|---|---|---|
| `v` | number | schema version written by this client (1) |
| `profileId` | string \| null | reserved for the LD-008 cloud profile |
| `cloudRecovery` | string | random recovery secret for the LD-039 save-token recovery route |
| `lumen` / `earned` / `spent` | non-negative int | wallet |
| `owned` | object of `kind:id` → true | item keys from `ITEMS` |
| `equipped` | object of kind → id | validated against owned; falls back to the default |
| `regions` | object of region id → true | postcards (unknown ids kept) |
| `odometer` / `distancePaid` | number | distance walked vs distance already paid |
| `counters` | object of ints | lifetime tallies for the panel and later leaderboards |
| `updatedAt` | epoch ms | last write |

Reads are liberal: arrays or maps for `owned`, missing fields, an unknown
`v`, or a corrupt blob never throw - a corrupt save becomes a fresh profile.
Unknown top-level keys are preserved through a load/save round-trip so a
newer build or the backend can add fields without this client dropping them.
Private mode / blocked storage simply keeps the profile session-only.

`exportSave()` / `importSave(blob)` are the cloud-save seam: they emit and
accept this exact JSON. `mergeSaves(local, remote)` / `mergeSave(blob)`
(LD-039) merge a divergent cloud copy: `owned` and `regions` are unioned,
wallets (`lumen`/`earned`/`spent`), `odometer`/`distancePaid` and counters
take the componentwise max, `equipped` comes from the newer `updatedAt` side,
unknown top-level fields favour the newer side, and `cloudRecovery` prefers
the remote copy.

## UI

- **Wallet button** in the top bar (`✺ N`) opens the hangar; the `I` key
  toggles it, `Esc` closes it. The button is always available, including on
  the intro card, and the hangar is a real dialog: focus moves to the close
  button, backdrop clicks close it, and every item is a native button with
  an `aria-label` describing its state.
- **Hangar panel**: balance, lifetime stats, three tabs (Ship skins / Trails /
  Postcards) and a card grid. Buying equips immediately; owned items can be
  re-equipped at any time. Postcards show "Visited" once collected. A
  **Save data** row (LD-057) provides "Export save" (JSON backup of the local
  blob including the cloud recovery key) and two-step "Delete cloud save"
  (remote copy only; local progress stays; next change creates a fresh cloud
  save + token).
- **Toasts** (`meta-toast`, top centre): region postcards and the first time
  an item becomes affordable in a session. Delivery/landmark awards are
  silent - the wallet badge is the feedback.
- While the hangar is open, flight input is suspended (`controls.js` checks
  `body.hangar-open`), exactly like the controls legend and photo mode.

## Deliberately left for LD-008 (backend)

- **Cloud saves**: the same blob stored per profile, `profileId` filled in,
  with merge/conflict policy (LD-039: union unlocks, max wallets, CAS
  revision, token + recovery auth).
- **Leaderboards and ghost ships**: the counters here are local only.
- **Daily seeded worlds**: progression is per-profile, not per-seed.
- **Anti-cheat / validation**: a client wallet is trustworthy for a cosmetic
  shop; a ranked board will need server-side checks.
- **Abilities**: no unlock changes flight or the loop, on purpose. If a
  "starting charm" ever ships it belongs with a Bloom Run difficulty pass,
  and the schema already supports new `kind`s without a migration.
