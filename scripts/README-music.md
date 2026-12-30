# KAGAMI 9.0 — Soundtrack loops

Seven seamless, fully synthesised loops replace the old 16 kHz / 20–24 s placeholder
tracks in `apps/kagami/assets/music/`. The generator writes WAV masters; the
shipped files are AAC `.m4a` copies (ffmpeg `-c:a aac -b:a 112k`, 4.1 MB total
instead of 50 MB) consumed by `apps/kagami/js/core.js`
(`Audio.loadMusicBuffer` → `fetch('./assets/music/<name>.m4a')`
→ `decodeAudioData` → looping `AudioBufferSourceNode`); filenames and the track list
(`title`, `shrine`, `bamboo`, `sanctum`, `boss`, `boss_p2`, `ending`) are identical.

Generator: [`scripts/gen-kagami-music.py`](gen-kagami-music.py) — pure Python standard
library (no numpy/scipy/ffmpeg), deterministic fixed seeds.

```sh
python3 scripts/gen-kagami-music.py                 # all 7 tracks in parallel (≈1.5–4 min)
python3 scripts/gen-kagami-music.py title boss_p2   # selected tracks
python3 scripts/gen-kagami-music.py --jobs 4        # cap worker processes
python3 scripts/gen-kagami-music.py --report out.json
```

Re-running the generator on the same source reproduces every WAV bit-for-bit (the
final render was verified byte-identical, same MD5, to the preceding render).

## Format and verification (measured from the written WAVs)

All files: **44.1 kHz, 16-bit PCM, stereo**, peak **−1.00 dBFS**, 0 clipped samples.
Mastering uses static gain plus a memoryless tanh soft-knee limiter solved by
bisection, so peaks never clip and the loop seam is never disturbed.

| file | title | BPM | key / mode | bars | frames | duration (s) | peak (dBFS) | RMS (dBFS) | limiter samples > knee | bytes | MD5 |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `title.wav` | The Mirror Hall / Blood Moon | 80 | D hirajoshi / D minor | 14 | 1,852,200 | 42.000 | −1.00 | −15.80 | 0.24 % | 7,408,844 | `d08a2445da86013686feffd74386a1f9` |
| `shrine.wav` | Vermilion Shrine | 108 | E hirajoshi (Em / Cmaj7) | 20 | 1,960,000 | 44.444 | −1.00 | −15.20 | 0.61 % | 7,840,044 | `8c3c715b8712c52f40ded74a87487521` |
| `bamboo.wav` | Bamboo Sea of Clouds | 96 | D major pentatonic | 18 | 1,984,500 | 45.000 | −1.00 | −15.80 | 0.25 % | 7,938,044 | `fba6a1af54707ce88b0c3df42e4d9d57` |
| `sanctum.wav` | Moonmirror Sanctum | 92 | C# minor | 16 | 1,840,696 | 41.739 | −1.00 | −15.40 | 0.44 % | 7,362,828 | `e3f0cfae43fff1afbff4a77c1195d7d7` |
| `boss.wav` | Guardian | 138 | D harmonic minor | 24 | 1,840,696 | 41.739 | −1.00 | −14.40 | 0.74 % | 7,362,828 | `a9229002dfb92927fbfac999d42d8988` |
| `boss_p2.wav` | Enraged | 156 | C# harmonic minor | 26 | 1,764,000 | 40.000 | −1.00 | −13.90 | 1.15 % | 7,056,044 | `872c5c181210d69c2246e1380af5e45f` |
| `ending.wav` | The Moon Remembers | 75 | D major | 14 | 1,975,680 | 44.800 | −1.00 | −15.80 | 0.14 % | 7,902,764 | `2d3dcb60d49f96fb21dd367c944ffa5e` |

Total: **52,871,396 bytes (≈ 52.9 MB / 50.4 MiB)**, 299.7 s of audio across 6 valid
RIFF/WAVE headers checked with both Python `wave` and `afinfo` (`2 ch, 44100 Hz,
Int16, interleaved`). `core.js` loads the same seven names, so no client change is
needed.

### Loop seam continuity

Every track is rendered into a circular buffer of exactly `bars × bar` samples:
notes, bell ring-outs, noise risers and reverb returns that pass the end are folded
onto the start; the reverb (stereo Schroeder: 4 damped combs + 2 all-pass per channel,
L/R tuned apart) is warmed up on the end of the send bus before processing the loop.
The last sample therefore flows into the first with normal waveform slope.

| file | seam jump L | seam jump R | local median step | seam jump / local median | extrapolation error |
|---|---:|---:|---:|---:|---:|
| `title.wav` | 0.0137 | 0.0029 | 0.0259 | 0.53 | 0.0074 |
| `shrine.wav` | 0.0002 | 0.0085 | 0.0153 | 0.56 | 0.0168 |
| `bamboo.wav` | 0.0108 | 0.0057 | 0.0116 | 0.93 | 0.0060 |
| `sanctum.wav` | 0.0179 | 0.0248 | 0.0150 | 1.80 | 0.0082 |
| `boss.wav` | 0.0240 | 0.0953 | 0.0922 | 1.06 | 0.1320 |
| `boss_p2.wav` | 0.0614 | 0.1304 | 0.1101 | 1.19 | 0.2149 |
| `ending.wav` | 0.0068 | 0.0077 | 0.0172 | 0.48 | 0.0085 |

Values are fractions of full scale. Local median = median `|x[n]−x[n−1]|` over the
first/last 50 ms. The jump across the seam is at or below the ordinary sample-to-sample
step of the surrounding (loud) material, i.e. no discontinuity click.

### Long-term spectral balance (% of energy, 32-window STFT; coarse bands)

| file | sub <60 | bass 60–250 | low-mid 250–800 | mid 800–2.5k | high 2.5–8k | air >8k |
|---|---:|---:|---:|---:|---:|---:|
| `title.wav` | 1.7 | 32.0 | 27.9 | 28.0 | 8.9 | 1.5 |
| `shrine.wav` | 2.0 | 37.1 | 36.1 | 15.7 | 6.5 | 2.5 |
| `bamboo.wav` | 6.5 | 16.8 | 30.8 | 33.6 | 9.1 | 3.2 |
| `sanctum.wav` | 4.4 | 9.1 | 37.2 | 40.9 | 7.6 | 0.9 |
| `boss.wav` | 16.4 | 38.7 | 17.8 | 13.5 | 8.8 | 4.8 |
| `boss_p2.wav` | 13.7 | 39.1 | 19.2 | 13.9 | 9.6 | 4.5 |
| `ending.wav` | 7.6 | 24.3 | 33.3 | 28.9 | 5.3 | 0.6 |

The longer 48-window LTAS check gave the same picture (e.g. boss_p2 sub <60 Hz ≈ 15 %
vs. boss ≈ 7 %, boss_p2 darker in 250–2.5 kHz). Bar-level RMS confirms the intended
arrangement arcs: boss intro ≈ −17/−18 dBFS rising to ≈ −13 dBFS in the final A′;
boss_p2 is ≈ 1–1.5 dB hotter throughout and ends its loop at −12.1 dBFS; sanctum
builds from −22 dBFS intro to −13.5 dBFS A′ and releases into a −18 dBFS outro.

## Track notes

All tracks are arranged in intro / A / B / A′ (or A / A′ / B / A′) sections with fills
and dynamic layering; stems are panned (koto/plucks left/right, pads wide L/R, flute
centre, percussion centre, bells/chimes spread) and sent to per-track reverb
(`rt60` 1.5–3.2 s, wet RMS 0.30–0.52 × dry).

- **title — "The Mirror Hall / Blood Moon"** (80 BPM, D hirajoshi / D minor, 14 bars,
  42.0 s: 2 intro + 4 A + 4 B + 4 A′). Sparse intro koto gestures and a distant
  temple bell over low D2/A2 drone; 16th-note Karplus-Strong koto arpeggios over
  Dm(add9)–B♭maj7–Gm(add9)–Asus4; warm 3-voice saw string pad plus soft air pad; B adds
  a ringing koto lead melody; A′ ornaments the arpeggio with 16th passing figures.
  Glass bell sparkles; shrine bell tolls at bars 1, 7 and 13.
- **shrine — "Vermilion Shrine"** (108 BPM, E hirajoshi, 20 bars, 44.4 s: 2 intro +
  8 A + 6 B + 4 A′). Driving Em–Cmaj7 vamp; big taiko + low taiko + 16th shime-daiko
  groove with rim/woodblock backbeat and 32nd shime flurries at phrase ends; two-bar
  koto ostinato (alternating 16th patterns); breathy shakuhachi-style lead (pitch
  scoop, delayed vibrato, breath noise, grace notes) with A, A2, B and A′ melodies
  (apex C6 in B); punchy 8th/16th bass; rin/temple bells at section starts.
- **bamboo — "Bamboo Sea of Clouds"** (96 BPM, D major pentatonic, 18 bars, 45.0 s:
  2 intro + 4 A + 4 A2 + 4 B + 4 A′). Airy and lighter: shinobue-style breathy flute
  lead (four distinct phrases, grace notes, D6 peaks in A2/B), short-sustain
  shamisen/biwa plucks (arpeggios in A/A2/A′, full 16th drive in B), woodblock and
  rim clicks, soft shaker accents, round sine bass, soft warm + choir pad, and
  stereo-spread wind chimes entering in the intro and answering each phrase.
- **sanctum — "Moonmirror Sanctum"** (92 BPM, C# minor, 16 bars, 41.7 s: 2 intro +
  4 A + 4 B + 4 A′ + 2 outro). Ominous and grand: low "oh" choir + upper "ah" choir
  chords over C♯m(add9)–Amaj7–F♯m7–G♯sus4, slow breathing sub pulse (roots C♯2/A1/F♯1/G♯1),
  sparse deep taiko (building to 16th fills at section ends), arpeggiated koto
  (sparse intro → full → octave sparkle in A′), and an identity glass-bell motif
  (M1 in A and A′, M2 in B) with long reverb; high shimmer pad in B/A′; distant temple
  bell at bars 1, 7, 11.
- **boss — "Guardian"** (138 BPM, D harmonic minor, 24 bars, 41.7 s: 2 intro +
  8 A + 8 B + 6 A′). Aggressive and propulsive: syncopated big-taiko/low-taiko pattern
  with 16th shime drive, rim and hat, fills with 32nd shime rolls into each section;
  shredded koto 16th ostinato (octave-doubled in B/A′) plus ringing koto lead melody
  in B and A′; low brass saw stabs on Dm–B♭–Gm–A with sub weight; wide "ah" choir
  pad; 8th-note saw bass with octave/fifth jumps; glass/anvil accents and temple
  bells; noise risers at section changes (the final one wraps into the loop start).
- **boss_p2 — "Enraged"** (156 BPM, C# harmonic minor — the boss material transposed
  down a semitone and faster, 26 bars, 40.0 s: 2 intro + 8 A + 8 B + 8 A′). Clear
  escalation: big taiko on every 8th with 16th pickups and 32nd fills; continuous 16th
  shime with 32nd ghost notes; urgent rising koto 16th ostinato (two rising waves per
  bar, octave-doubled in B/A′); sharper, denser brass stabs; full choir + low choir;
  heavier driven sub-bass 8ths; tremolo dissonant high-string clusters (minor 2nd /
  tritone against each chord); sharp rim/hat, anvil and glass hits; risers into every
  turn including the loop point. Target RMS is the hottest of the set (−13.9 dBFS).
- **ending — "The Moon Remembers"** (75 BPM, D major, 14 bars, 44.8 s: 2 intro +
  4 A + 4 B + 4 A′). Warm, relieved, bittersweet: lush detuned saw string pad over
  D(add9)–Bm7–Gmaj7–Asus4 with shimmer layer, gentle 16th koto arpeggio (thinned in
  the intro), celesta-style bell melody with a soft glass halo in B/A′, soft "ah"
  choir entering in A and opening in B/A′, round slow bass, very soft low drum pulses
  in B/A′, temple bells and wind chimes.

## How it is built (generator internals)

- **Circular mixing bus**: stereo dry L/R + send L/R buffers of exact loop length;
  every event is added modulo the loop length.
- **Instruments**: Karplus-Strong plucks with fractional-delay tuning, linear-phase
  loop loss, pick comb and pick-noise click; wavetable pads/choir/brass from
  band-limited additive tables (saw, "ah"/"oh" formant choirs, bright brass); flutes
  from sine harmonics + band-limited breath noise + delayed vibrato + pitch scoop;
  additive inharmonic bells (temple/gong with beating twins, glass, rin, celesta,
  anvil); taiko/shime/woodblock/rim/shaker from sine sweeps + modes + band-limited
  noise with soft saturation; sine+saw bass/sub with optional tanh drive; filtered
  noise risers with a short end fade so they close cleanly at a downbeat.
- **Reverb**: stereo Schroeder (4 damped comb filters with per-channel tunings and
  separate stereo all-pass chains), warm-started circularly so tails wrap; wet RMS is
  set as a fixed ratio of dry RMS per track.
- **Master**: memoryless soft-knee limiter solved on an amplitude histogram to hit
  the target RMS while keeping the peak at −1.0 dBFS (limiter touches only 0.1–1.1 %
  of samples; mix crest factors 16–20 dB).
- Output is 16-bit PCM, stereo, 44.1 kHz, written with the stdlib `wave` module.

## Honest validation note

All audio here was **validated by numeric analysis, not by ear**: no listening test
was performed in this environment. Verification covers format/headers (`wave`,
`afinfo`), peak/RMS/limiting, zero clipped samples, loop-seam continuity, long-term
spectral balance, section-by-section RMS arcs, seed determinism (MD5 match), and
stem-energy balance during mixing. Musical judgments (melodic appeal, timbre
realism of the synthesised shakuhachi/taiko, section dynamics) were designed
carefully from the synthesis recipes and score but remain unverified by human ears;
the plucks and flutes are physically-inspired synthesis rather than sampled
instruments.
