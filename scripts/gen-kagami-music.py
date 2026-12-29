#!/usr/bin/env python3
"""
KAGAMI 9.0 — soundtrack generator (pure Python standard library, deterministic).

Writes the seven looping music tracks used by apps/kagami/js/core.js (class Audio):
  fetch('./assets/music/<name>.wav') -> decodeAudioData -> BufferSource(loop = true)

  file      title                      BPM   key / mode               bars  length
  --------  -------------------------  ----  -----------------------  ----  --------
  title     "The Mirror Hall / Blood Moon" 80   D hirajoshi / D minor    14   42.00 s
  shrine    "Vermilion Shrine"            108  E hirajoshi (Em / Cmaj7) 20   44.44 s
  bamboo    "Bamboo Sea of Clouds"         96  D major pentatonic       18   45.00 s
  sanctum   "Moonmirror Sanctum"           92  C# minor                 16   41.74 s
  boss      "Guardian"                    138  D harmonic minor         24   41.74 s
  boss_p2   "Enraged"                     156  C# harmonic minor        26   40.00 s
  ending    "The Moon Remembers"           75  D major                  14   44.80 s

Every file is 44.1 kHz, 16-bit PCM, stereo, peak -1.0 dBFS, RMS matched per track
(-16..-14 dBFS; boss / boss_p2 hotter). See scripts/README-music.md for the full
arrangement notes and verification table.

How the loops are made seamless
  * The whole track is rendered into a circular buffer of exactly bars*bar samples;
    every note, bell tail, riser and reverb return that passes the end is folded
    back onto the start (wrap-around mixing), so sample L-1 flows into sample 0.
  * Reverb is a stereo Schroeder network (4 damped comb filters + 2 all-pass per
    channel) that is warmed up on the end of the send bus before running the loop.
  * Mastering is memoryless: static gain, then a soft-knee tanh ceiling that is
    solved by bisection over an amplitude histogram. Peak sits at -1.0 dBFS and no
    int16 sample clips.

Synthesis (all stdlib: math, random, wave, array)
  koto / shamisen / biwa : Karplus-Strong plucks, fractional delay, lowpass loop,
                           pick-position comb, noise pick click, per-note seed
  strings / pads / choir : band-limited wavetables (saw, choir "ah"/"oh" formants),
                           2-3 detuned voices per note, slow pad envelopes, LFOs
  brass stabs            : bright saw wavetable stacks with fast attack/decay
  flutes                 : sine + harmonics + band-limited breath noise + delayed
                           vibrato + pitch scoop + grace notes
  bells                  : inharmonic additive partials with beating twins + strike
  taiko / shime / rim    : pitched sine sweeps + membrane modes + band-limited skin
                           noise, soft-saturated; woodblock, shaker, noise risers
  bass / sub             : sine + harmonics with pluck decay and optional drive

Usage
  python3 scripts/gen-kagami-music.py                  # render all 7 tracks (parallel)
  python3 scripts/gen-kagami-music.py title boss_p2    # render selected tracks
  python3 scripts/gen-kagami-music.py --jobs 4         # cap worker processes
  python3 scripts/gen-kagami-music.py --report out.json

No third-party packages (no numpy/scipy/ffmpeg) are needed. All random sources are
seeded, so identical source always produces bit-identical WAV files.
"""
import array
import json
import math
import multiprocessing as mp
import os
import random
import sys
import time
import wave

SR = 44100
TAU = 2.0 * math.pi
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "apps", "kagami", "assets", "music")

# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

_NOTE_PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def P(name):
    """Pitch name ('C#4', 'Bb3') -> MIDI note number (C4 = 60)."""
    pc = _NOTE_PC[name[0].upper()]
    i = 1
    while i < len(name) and name[i] in "#b":
        pc += 1 if name[i] == "#" else -1
        i += 1
    return 12 * (int(name[i:]) + 1) + pc


def hz(m):
    """MIDI note number -> frequency in Hz."""
    return 440.0 * (2.0 ** ((m - 69.0) / 12.0))


def db(x):
    return 20.0 * math.log10(max(x, 1e-12))


def _smooth(x):
    return x * x * (3.0 - 2.0 * x)


_SUMPROD = getattr(math, "sumprod", None)


def _sumsq(buf):
    if _SUMPROD is not None:
        return _SUMPROD(buf, buf)
    return sum(v * v for v in buf)


def _gauss(f, c, bw):
    d = (f - c) / bw
    return math.exp(-0.5 * d * d)


# ---------------------------------------------------------------------------
# Mix bus with wrap-around (circular) placement so loops are seamless
# ---------------------------------------------------------------------------


class Mix:
    __slots__ = ("n", "dl", "dr", "sl", "sr", "energy")

    def __init__(self, n):
        self.n = n
        self.dl = [0.0] * n
        self.dr = [0.0] * n
        self.sl = [0.0] * n
        self.sr = [0.0] * n
        self.energy = {}

    def add(self, start, buf, gain=1.0, pan=0.0, send=0.25, stem="misc"):
        """Add mono buffer `buf` at sample `start` (wraps around the loop end)."""
        m = len(buf)
        if m == 0 or gain == 0.0:
            return
        n = self.n
        pan = -1.0 if pan < -1.0 else (1.0 if pan > 1.0 else pan)
        a = (pan + 1.0) * 0.25 * math.pi
        gl = gain * math.cos(a)
        gr = gain * math.sin(a)
        sl = gl * send
        sr = gr * send
        self.energy[stem] = self.energy.get(stem, 0.0) + (_sumsq(buf) * gain * gain)
        dl = self.dl
        dr = self.dr
        sndl = self.sl
        sndr = self.sr
        i = int(round(start)) % n
        k = 0
        if sl == 0.0 and sr == 0.0:
            while k < m:
                c = m - k
                room = n - i
                if c > room:
                    c = room
                end = i + c
                j = k
                while i < end:
                    v = buf[j]
                    dl[i] += v * gl
                    dr[i] += v * gr
                    i += 1
                    j += 1
                k += c
                i = 0
        else:
            while k < m:
                c = m - k
                room = n - i
                if c > room:
                    c = room
                end = i + c
                j = k
                while i < end:
                    v = buf[j]
                    dl[i] += v * gl
                    dr[i] += v * gr
                    sndl[i] += v * sl
                    sndr[i] += v * sr
                    i += 1
                    j += 1
                k += c
                i = 0


# ---------------------------------------------------------------------------
# Wavetable oscillator (pads, strings, choir, brass)
# ---------------------------------------------------------------------------

_TABLES = {}
_TSIZE = 2048


def _get_table(freq, kind):
    key = (kind, round(freq, 2))
    tab = _TABLES.get(key)
    if tab is not None:
        return tab
    kmax = int(0.45 * SR / freq)
    amps = []
    if kind == "saw":  # warm string saw
        kk = min(kmax, 32)
        amps = [(k, 1.0 / (k ** 1.30)) for k in range(1, kk + 1)]
    elif kind == "saw_rich":  # fuller strings
        kk = min(kmax, 44)
        amps = [(k, 1.0 / (k ** 1.10)) for k in range(1, kk + 1)]
    elif kind == "brass":  # bright low brass saw
        kk = min(kmax, 48)
        amps = [(k, 1.0 / (k ** 0.92)) for k in range(1, kk + 1)]
    elif kind == "bass_saw":  # bass pulse
        kk = min(kmax, 26)
        amps = [(k, 1.0 / (k ** 1.55)) for k in range(1, kk + 1)]
    elif kind == "strings_hi":  # tremolo high strings
        kk = min(kmax, 30)
        amps = [(k, 1.0 / (k ** 1.02)) for k in range(1, kk + 1)]
    elif kind == "choir":  # "ah" formant choir
        kk = min(kmax, 64)
        for k in range(1, kk + 1):
            fk = k * freq
            w = (0.09 + _gauss(fk, 680.0, 120.0) + 0.62 * _gauss(fk, 1150.0, 160.0)
                 + 0.30 * _gauss(fk, 2650.0, 260.0) + 0.18 * _gauss(fk, 3400.0, 320.0))
            amps.append((k, w / (k ** 1.05)))
    elif kind == "choir_oh":  # dark "oh" choir
        kk = min(kmax, 56)
        for k in range(1, kk + 1):
            fk = k * freq
            w = (0.12 + _gauss(fk, 430.0, 100.0) + 0.75 * _gauss(fk, 760.0, 135.0)
                 + 0.20 * _gauss(fk, 2500.0, 240.0))
            amps.append((k, w / (k ** 1.10)))
    elif kind == "pad_air":  # soft airy harmonic pad
        kk = min(kmax, 12)
        amps = [(k, 1.0 / (k ** 1.8)) for k in range(1, kk + 1)]
    else:
        raise ValueError(kind)
    tab = [0.0] * _TSIZE
    for k, a in amps:
        if k * freq > 0.46 * SR:
            continue
        wk = TAU * k / _TSIZE
        for i in range(_TSIZE):
            tab[i] += a * math.sin(wk * i)
    peak = max(abs(v) for v in tab) or 1.0
    inv = 1.0 / peak
    tab = [v * inv for v in tab]
    tab.append(tab[0])
    if len(_TABLES) < 4096:
        _TABLES[key] = tab
    return tab


def wt_voice(freq, hold, atk=0.3, rel=0.6, kind="saw", detune=0.0, amp=1.0,
             vib_rate=0.0, vib_depth=0.0, vib_delay=0.25, trem_rate=0.0,
             trem_depth=0.0, phase0=0.0):
    """One wavetable voice. hold+rel = total length in seconds. Smooth attack/release."""
    f = freq * (2.0 ** (detune / 1200.0))
    tab = _get_table(f, kind)
    size = _TSIZE
    hold_n = int(round(hold * SR))
    rel_n = int(round(rel * SR))
    atk_n = int(round(atk * SR))
    if atk_n > hold_n:
        atk_n = hold_n
    total_n = hold_n + rel_n
    if total_n < 4:
        return []
    env = [1.0] * total_n
    if atk_n > 0:
        inv = 1.0 / atk_n
        for i in range(atk_n):
            x = (i + 1) * inv
            env[i] = x * x * (3.0 - 2.0 * x)
    if rel_n > 0:
        inv = 1.0 / rel_n
        for i in range(rel_n):
            x = 1.0 - (i + 1) * inv
            env[hold_n + i] = x * x * (3.0 - 2.0 * x)
    out = [0.0] * total_n
    ph = phase0 * size
    inc = size * f / SR
    if vib_depth == 0.0 and trem_depth == 0.0:
        for n in range(total_n):
            ph += inc
            if ph >= size:
                ph -= size
            i = int(ph)
            out[n] = (tab[i] + (tab[i + 1] - tab[i]) * (ph - i)) * env[n] * amp
        return out
    vph = 0.0
    tph = 0.0
    vd = TAU * vib_rate / SR
    td = TAU * trem_rate / SR
    vd_n = int(vib_delay * SR)
    for n in range(total_n):
        mod = 0.0
        if vib_depth and n > vd_n:
            mod = vib_depth * math.sin(vph)
        vph += vd
        tr = 1.0
        if trem_depth:
            tr = 1.0 - trem_depth * (0.5 + 0.5 * math.sin(tph))
        tph += td
        ph += inc * (1.0 + 0.05776 * mod)
        if ph >= size:
            ph -= size
        elif ph < 0.0:
            ph += size
        i = int(ph)
        out[n] = (tab[i] + (tab[i + 1] - tab[i]) * (ph - i)) * env[n] * amp * tr
    return out


def add_pad(mix, t_s, hold, notes, kind="saw", gain=0.07, send=0.5, atk=0.35,
            rel=0.8, detunes=(-7.0, 7.0), pans=(-0.65, 0.65), vib=None,
            trem=None, stem="pad", rng=None):
    """Add a multi-voice detuned pad chord. `notes` is a list of MIDI numbers."""
    rng = rng or random.Random(9001)
    for m in notes:
        f = hz(m) if isinstance(m, (int, float)) else hz(P(m))
        for di, det in enumerate(detunes):
            buf = wt_voice(f, hold, atk, rel, kind=kind, detune=det,
                           phase0=rng.random(),
                           vib_rate=vib[0] if vib else 0.0,
                           vib_depth=vib[1] if vib else 0.0,
                           trem_rate=trem[0] if trem else 0.0,
                           trem_depth=trem[1] if trem else 0.0)
            mix.add(t_s, buf, gain=gain, pan=pans[di % len(pans)], send=send, stem=stem)


# ---------------------------------------------------------------------------
# Karplus-Strong plucked string (koto / shamisen / biwa)
# ---------------------------------------------------------------------------


def ks_pluck(freq, dur, t60=2.0, bright=0.6, pick=0.22, seed=1, click=0.2,
             damp=0.24, attack=0.0015, tail_fade=0.025):
    """Karplus-Strong string with fractional-delay tuning and linear-phase loop loss.

    freq: Hz; dur: total buffer seconds; t60: ring time of fundamental; bright: 0..1
    excitation lowpass; pick: pick-position comb (0 = none); click: pick transient.
    Returns a list of floats, peak around 0.6.
    """
    total = int(dur * SR)
    if total < 64:
        return []
    N_exact = SR / freq
    if N_exact < 4.0:
        N_exact = 4.0
    d = N_exact - damp
    if d < 2.0:
        d = 2.0
    Di = int(d)
    frac = d - Di
    f1 = 1.0 - frac
    M = max(2, int(N_exact))
    rng = random.Random(seed * 7919 + 17)
    a = 0.10 + 0.85 * bright
    exc = [0.0] * M
    lp = 0.0
    for i in range(M):
        lp += a * (rng.uniform(-1.0, 1.0) - lp)
        exc[i] = lp
    mean = sum(exc) / M
    if pick > 0.0:
        pk = max(1, int(pick * M))
        for i in range(M - 1, pk - 1, -1):
            exc[i] = (exc[i] - mean) - 0.85 * (exc[i - pk] - mean)
    else:
        exc = [v - mean for v in exc]
    peak = max(abs(v) for v in exc) or 1.0
    sc = 0.6 / peak
    exc = [v * sc for v in exc]
    buf = [0.0] * total
    for i in range(min(M, total)):
        buf[i] = exc[i]
    # g is the round-trip gain of the delay loop (one pass per 1/freq seconds):
    # g^(t60 * freq) = 10^-3  ->  60 dB decay in t60 seconds.
    g = 10.0 ** (-3.0 / (max(t60, 0.05) * freq))
    if g > 0.9999:
        g = 0.9999
    b0 = 1.0 - damp
    b1 = damp
    n0 = Di + 1
    if M > n0:
        n0 = M
    # note: if n0 > Di+1 and samples in [Di+1, n0) are zero, they still feed the loop;
    # start straight at Di+1 so the loop is exact (excitation occupies 0..M-1).
    n0 = Di + 1
    if n0 < M:
        n0 = M
    prev = 0.0
    for n in range(n0, total):
        idx = n - Di
        s = buf[idx] * f1 + buf[idx - 1] * frac
        buf[n] = g * (b0 * s + b1 * prev)
        prev = s
    # pick transient (short bright noise burst)
    if click > 0.0:
        cn = min(total, int(0.006 * SR))
        ce = 1.0
        cdec = math.exp(-4.5 / cn)
        hp = 0.0
        for i in range(cn):
            w = rng.uniform(-1.0, 1.0)
            hp = 0.55 * (hp + w - (hp - 0.0))
            buf[i] += w * 0.22 * click * ce * (1.0 if i < 3 else 0.6)
            ce *= cdec
    # attack ramp and tail fade
    an = min(total, max(2, int(attack * SR)))
    for i in range(an):
        buf[i] *= i / an
    fn = min(total, max(2, int(tail_fade * SR)))
    base = total - fn
    inv = 1.0 / fn
    for i in range(fn):
        x = 1.0 - i * inv
        buf[base + i] *= x * x * (3.0 - 2.0 * x)
    return buf


# ---------------------------------------------------------------------------
# Breathy flute (shakuhachi / shinobue)
# ---------------------------------------------------------------------------


def flute_note(freq, dur, seed=0, vib=0.22, vib_rate=5.2, breath=0.28,
               atk=0.055, rel=0.11, scoop=-0.45, bright=0.5, swell=0.18,
               flutter=0.05, late_bite=0.35):
    """Breathy wood flute: sine + harmonics + band-limited breath noise.

    vib is vibrato depth in semitones (0.22 = +-22 cents); scoop is the starting
    pitch offset in semitones decaying over ~30 ms; swell adds a gentle arc.
    """
    n = int(dur * SR)
    if n < 64:
        return []
    rng = random.Random(seed * 6971 + 31)
    out = [0.0] * n
    atk_n = max(1, int(atk * SR))
    rel_n = max(1, int(rel * SR))
    if atk_n + rel_n > n:
        atk_n = min(atk_n, n // 2)
        rel_n = min(rel_n, n - atk_n)
    h2 = 0.20 + 0.26 * bright
    h3 = 0.04 + 0.12 * bright
    h4 = 0.02 + 0.05 * bright
    phase = 0.0
    w = TAU * freq / SR
    scoop_v = scoop
    scoop_dec = math.exp(-1.0 / (0.028 * SR))
    vib_ph = rng.random() * TAU
    vib_inc = TAU * vib_rate / SR
    vd = 0.0
    vd_inc = 1.0 / (0.22 * SR)
    b_ph = rng.random() * TAU
    b_inc = TAU * 4.3 / SR
    lp1 = 0.0
    lp2 = 0.0
    chiff = 1.0
    chiff_dec = math.exp(-1.0 / (0.035 * SR))
    vib_sin = math.sin
    for i in range(n):
        if i < atk_n:
            xx = i / atk_n
            env = xx * xx * (3.0 - 2.0 * xx)
        elif i >= n - rel_n:
            xx = (n - i) / rel_n
            env = xx * xx * (3.0 - 2.0 * xx)
        else:
            env = 1.0
        # gentle swell arc (sine via sin, cheap enough)
        if swell:
            env *= 1.0 + swell * math.sin(math.pi * i / n)
        if vd < 1.0:
            vd += vd_inc
        v = vib * vd * vib_sin(vib_ph) + scoop_v
        scoop_v *= scoop_dec
        vib_ph += vib_inc
        fmod = 1.0 + 0.05776 * v
        phase += w * fmod
        # breath noise: band-limited (difference of two lowpasses) + slow flutter
        wn = rng.uniform(-1.0, 1.0)
        lp1 += 0.34 * (wn - lp1)
        lp2 += 0.075 * (wn - lp2)
        bph_mod = 1.0 + flutter * math.sin(b_ph)
        b_ph += b_inc
        breath_sig = (lp1 - lp2) * breath * (1.0 + late_bite * chiff) * bph_mod
        chiff *= chiff_dec
        # breath noise also rises a touch with pitch amplitude
        tone = (math.sin(phase) + h2 * math.sin(2.0 * phase + 0.35)
                + h3 * math.sin(3.0 * phase + 0.8) + h4 * math.sin(4.0 * phase))
        out[i] = (tone * 0.62 + breath_sig * 1.9) * env
    peak = max(abs(v) for v in out) or 1.0
    sc = 0.8 / peak
    return [v * sc for v in out]


# ---------------------------------------------------------------------------
# Additive bells
# ---------------------------------------------------------------------------

_BELLS = {}


def bell_note(freq, kind="glass", t60=2.4, seed=0, attack=0.004):
    """Additive inharmonic bell. Returns mono buffer, peak ~0.8."""
    key = (kind, round(freq, 2), round(t60, 2), seed, attack)
    cached = _BELLS.get(key)
    if cached is not None:
        return cached
    rng = random.Random(seed * 3203 + 11)
    if kind == "glass":
        partials = [(1.0, 1.0, 1.0), (2.0, 0.42, 0.78), (2.76, 0.33, 0.62),
                    (5.40, 0.20, 0.44), (8.93, 0.09, 0.30)]
        beat = 0.6
    elif kind == "celesta":
        partials = [(1.0, 1.0, 1.0), (2.0, 0.26, 0.70), (3.0, 0.12, 0.50),
                    (4.0, 0.06, 0.36), (5.4, 0.03, 0.25)]
        beat = 0.35
    elif kind == "rin":
        partials = [(1.0, 1.0, 1.0), (2.71, 0.48, 0.75), (5.15, 0.26, 0.55),
                    (8.30, 0.11, 0.38)]
        beat = 0.9
    elif kind == "temple":
        partials = [(0.5, 0.50, 1.45), (1.0, 1.0, 1.0), (1.19, 0.42, 0.80),
                    (1.5, 0.22, 0.62), (2.0, 0.34, 0.55), (2.74, 0.17, 0.45),
                    (3.0, 0.11, 0.40), (4.2, 0.06, 0.30)]
        beat = 0.75
    elif kind == "anvil":
        partials = [(1.0, 1.0, 1.0), (1.47, 0.72, 0.82), (2.09, 0.5, 0.65),
                    (2.56, 0.36, 0.52), (3.17, 0.28, 0.42), (4.71, 0.16, 0.30)]
        beat = 1.7
    else:
        raise ValueError(kind)
    total = int(min(t60 * 1.05, 9.0) * SR)
    out = [0.0] * total
    for ratio, amp, dm in partials:
        f = freq * ratio
        if f > 0.47 * SR:
            continue
        t_part = max(0.05, t60 * dm)
        dec = math.exp(-6.9078 / (t_part * SR))
        env = amp
        # fundamental / main partial gets a slightly detuned twin for beating
        twins = [f]
        if ratio <= 2.01 and beat > 0.0:
            twins.append(f + beat)
        for ti, ff in enumerate(twins):
            a = amp if ti == 0 else amp * 0.55
            e = a
            ph = rng.random() * TAU
            w = TAU * ff / SR
            if ti == 1:
                dec2 = math.exp(-6.9078 / (t_part * 1.15 * SR))
            else:
                dec2 = dec
            for i in range(total):
                out[i] += e * math.sin(ph)
                ph += w
                e *= dec2
    # strike transient
    if kind in ("anvil", "temple", "glass", "celesta"):
        cn = min(total, int(0.012 * SR))
        lpc = 0.0
        e = 1.0
        cdec = math.exp(-5.0 / cn)
        amt = {"anvil": 0.45, "temple": 0.22, "glass": 0.10, "celesta": 0.08}[kind]
        for i in range(cn):
            wv = rng.uniform(-1.0, 1.0)
            lpc += 0.5 * (wv - lpc)
            out[i] += lpc * amt * e
            e *= cdec
    # attack and tail fade
    an = min(total, max(2, int(attack * SR)))
    inv = 1.0 / an
    for i in range(an):
        x = i * inv
        out[i] *= x * x * (3.0 - 2.0 * x)
    fn = min(total, int(0.06 * SR))
    base = total - fn
    inv = 1.0 / fn
    for i in range(fn):
        x = 1.0 - i * inv
        out[base + i] *= x * x * (3.0 - 2.0 * x)
    peak = max(abs(v) for v in out) or 1.0
    sc = 0.8 / peak
    out = [v * sc for v in out]
    if len(_BELLS) < 512:
        _BELLS[key] = out
    return out


# ---------------------------------------------------------------------------
# Percussion
# ---------------------------------------------------------------------------


def taiko_hit(f0=64.0, dur=1.1, drop=0.65, noise=0.32, seed=0, t60=0.72,
              snap=0.55, drive=1.5, pitch_env=0.022, band=0.28):
    """Big taiko / odaiko: pitched sweep body + membrane modes + skin noise."""
    n = int(dur * SR)
    rng = random.Random(seed * 4507 + 5)
    out = [0.0] * n
    modes = ((1.0, 1.0, 1.0, 1.0), (1.58, 0.30, 0.52, 1.25), (2.16, 0.15, 0.34, 1.5),
             (2.62, 0.08, 0.26, 1.7))
    for mult, amp, dmult, dpm in modes:
        f = f0 * mult
        if f > 0.45 * SR:
            continue
        w = TAU * f / SR
        ph = 0.0
        sweep = 1.0
        sdec = math.exp(-1.0 / (pitch_env * SR))
        e = amp
        edec = math.exp(-6.9078 / (max(0.04, t60 * dmult) * SR))
        dm = drop * dpm
        for i in range(n):
            ph += w * (1.0 + dm * sweep)
            sweep *= sdec
            out[i] += e * math.sin(ph)
            e *= edec
    # skin / stick noise transient (band-limited)
    l1 = 0.0
    l2 = 0.0
    e_n = noise
    n_dec = math.exp(-1.0 / (0.028 * SR))
    e_c = snap
    c_dec = math.exp(-1.0 / (0.0035 * SR))
    for i in range(n):
        wv = rng.uniform(-1.0, 1.0)
        l1 += band * (wv - l1)
        l2 += 0.06 * (wv - l2)
        out[i] += (l1 - l2) * 2.6 * e_n + (wv - l1) * 0.5 * e_c
        e_n *= n_dec
        e_c *= c_dec
    # soft saturation + attack ramp + peak normalize
    td = math.tanh(drive)
    pk = 0.0
    for i in range(n):
        v = math.tanh(out[i] * drive) / td
        out[i] = v
        if abs(v) > pk:
            pk = abs(v)
    an = max(2, int(0.0018 * SR))
    sc = 0.92 / (pk or 1.0)
    for i in range(n):
        v = out[i] * sc
        if i < an:
            v *= i / an
        out[i] = v
    return out


def shime_hit(f0=330.0, dur=0.22, seed=0, drop=0.5, t60=0.085, snap=0.8,
              noise=0.55, drive=1.6):
    """Small high shime-daiko: sharp tight crack."""
    n = int(dur * SR)
    rng = random.Random(seed * 7331 + 3)
    out = [0.0] * n
    for mult, amp, dmult, dpm in ((1.0, 1.0, 1.0, 1.0), (1.52, 0.42, 0.6, 1.3),
                                  (2.05, 0.2, 0.42, 1.5)):
        f = f0 * mult
        w = TAU * f / SR
        ph = 0.0
        sw = 1.0
        sdec = math.exp(-1.0 / (0.010 * SR))
        e = amp
        edec = math.exp(-6.9078 / (t60 * dmult * SR))
        dm = drop * dpm
        for i in range(n):
            ph += w * (1.0 + dm * sw)
            sw *= sdec
            out[i] += e * math.sin(ph)
            e *= edec
    l1 = 0.0
    l2 = 0.0
    e_n = noise
    ndec = math.exp(-1.0 / (0.014 * SR))
    e_c = snap
    cdec = math.exp(-1.0 / (0.002 * SR))
    for i in range(n):
        wv = rng.uniform(-1.0, 1.0)
        l1 += 0.52 * (wv - l1)
        l2 += 0.10 * (wv - l2)
        out[i] += (l1 - l2) * 2.2 * e_n + (wv - l1) * 0.9 * e_c
        e_n *= ndec
        e_c *= cdec
    td = math.tanh(drive)
    pk = 0.0
    for i in range(n):
        v = math.tanh(out[i] * drive) / td
        out[i] = v
        if abs(v) > pk:
            pk = abs(v)
    an = max(1, int(0.0008 * SR))
    sc = 0.9 / (pk or 1.0)
    for i in range(n):
        v = out[i] * sc
        if i < an:
            v *= i / an
        out[i] = v
    return out


def rim_hit(freq=1150.0, dur=0.085, seed=0, noise=0.5, t60=0.032):
    """Woodblock / rim click ('ka'): damped resonances + stick noise."""
    n = int(dur * SR)
    rng = random.Random(seed * 911 + 7)
    out = [0.0] * n
    for mult, amp, dm in ((1.0, 1.0, 1.0), (1.52, 0.55, 0.7), (2.37, 0.2, 0.5)):
        f = freq * mult
        if f > 0.45 * SR:
            continue
        w = TAU * f / SR
        ph = rng.random() * TAU
        e = amp
        edec = math.exp(-6.9078 / (t60 * dm * SR))
        for i in range(n):
            out[i] += e * math.sin(ph)
            ph += w
            e *= edec
    hp = 0.0
    e = noise
    edec = math.exp(-1.0 / (0.0035 * SR))
    for i in range(n):
        wv = rng.uniform(-1.0, 1.0)
        hp += 0.7 * (wv - hp)
        out[i] += (wv - hp) * 1.3 * e
        e *= edec
    pk = max(abs(v) for v in out) or 1.0
    an = max(1, int(0.0006 * SR))
    sc = 0.85 / pk
    for i in range(n):
        v = out[i] * sc
        if i < an:
            v *= i / an
        out[i] = v
    return out


def woodblock_hit(freq=820.0, dur=0.12, seed=0, t60=0.055, noise=0.35):
    n = int(dur * SR)
    rng = random.Random(seed * 421 + 13)
    out = [0.0] * n
    for mult, amp, dm in ((1.0, 1.0, 1.0), (2.62, 0.32, 0.55), (4.1, 0.1, 0.35)):
        f = freq * mult
        if f > 0.45 * SR:
            continue
        w = TAU * f / SR
        ph = 0.0
        e = amp
        edec = math.exp(-6.9078 / (t60 * dm * SR))
        for i in range(n):
            out[i] += e * math.sin(ph)
            ph += w
            e *= edec
    hp = 0.0
    e = noise
    edec = math.exp(-1.0 / (0.003 * SR))
    for i in range(n):
        wv = rng.uniform(-1.0, 1.0)
        hp += 0.65 * (wv - hp)
        out[i] += (wv - hp) * 1.0 * e
        e *= edec
    pk = max(abs(v) for v in out) or 1.0
    an = max(1, int(0.0008 * SR))
    sc = 0.85 / pk
    for i in range(n):
        v = out[i] * sc
        if i < an:
            v *= i / an
        out[i] = v
    return out


def shaker_hit(dur=0.09, seed=0, decay=0.030, hp_cut=0.55):
    n = int(dur * SR)
    rng = random.Random(seed * 577 + 21)
    out = [0.0] * n
    lp = 0.0
    e = 1.0
    edec = math.exp(-1.0 / (decay * SR))
    an = max(1, int(0.003 * SR))
    for i in range(n):
        wv = rng.uniform(-1.0, 1.0)
        lp += hp_cut * (wv - lp)
        out[i] = (wv - lp) * e
        e *= edec
        if i < an:
            out[i] *= i / an
    pk = max(abs(v) for v in out) or 1.0
    sc = 0.7 / pk
    return [v * sc for v in out]


def noise_riser(dur, seed=0, power=2.4):
    """Brightening noise swell that peaks at its end."""
    n = int(dur * SR)
    rng = random.Random(seed * 313 + 9)
    out = [0.0] * n
    lp = 0.0
    for i in range(n):
        x = i / max(1, n - 1)
        wv = rng.uniform(-1.0, 1.0)
        a = 0.03 + 0.55 * x * x
        lp += a * (wv - lp)
        hp = wv - lp
        out[i] = (lp * 0.6 + hp * (0.15 + 0.85 * x)) * (x ** power)
    fn = min(n, int(0.012 * SR))
    base = n - fn
    for i in range(fn):
        t = 1.0 - i / fn
        out[base + i] *= t * t * (3.0 - 2.0 * t)
    pk = max(abs(v) for v in out) or 1.0
    sc = 0.72 / pk
    return [v * sc for v in out]


# ---------------------------------------------------------------------------
# Bass / sub voices
# ---------------------------------------------------------------------------


def sine_bass(freq, dur, atk=0.012, rel=0.06, h2=0.3, h3=0.1, h4=0.0,
              sustain=0.78, decay=None, drive=0.0, scoop=0.0):
    """Smooth bass / sub voice with a few harmonics and an optional plucked decay.

    sustain: level after attack (before release), decay: seconds to fall from 1
    to sustain (if None, stays flat). drive: tanh saturation amount.
    """
    n = int(dur * SR)
    if n < 32:
        return []
    atk_n = max(1, min(n // 3, int(atk * SR)))
    rel_n = max(1, min(n // 2, int(rel * SR)))
    out = [0.0] * n
    w = TAU * freq / SR
    ph = 0.0
    sc = scoop
    sc_dec = math.exp(-1.0 / (0.02 * SR))
    if decay:
        d_dec = math.exp(-1.0 / (decay * SR))
        amp = 1.0
    else:
        d_dec = 0.0
        amp = 1.0
    td = math.tanh(drive) if drive > 0.0 else 0.0
    sin = math.sin
    for i in range(n):
        if i < atk_n:
            env = i / atk_n
        elif i >= n - rel_n:
            xx = (n - i) / rel_n
            env = xx * xx * (3.0 - 2.0 * xx)
        else:
            env = 1.0
        if decay and i >= atk_n:
            if amp > sustain:
                amp *= d_dec
                if amp < sustain:
                    amp = sustain
        lvl = env * (amp if decay else sustain + (1.0 - sustain) * env)
        ph += w * (1.0 + 0.05776 * sc)
        sc *= sc_dec
        v = (sin(ph) + h2 * sin(2.0 * ph + 0.3) + h3 * sin(3.0 * ph + 0.7)
             + h4 * sin(4.0 * ph))
        if td:
            v = math.tanh(v * 0.75 * drive) / td
        out[i] = v * lvl
    pk = max(abs(v) for v in out) or 1.0
    sc2 = 0.8 / pk
    return [v * sc2 for v in out]


# ---------------------------------------------------------------------------
# Stereo Schroeder reverb (circular / warm-started so tails wrap at loop end)
# ---------------------------------------------------------------------------


def _reverb_channel(inp, warm, rt60, damp, combs, aps):
    L = len(inp)
    # input with warm-up prefix from the end of the (circular) send buffer
    w = min(warm, L)
    ext = inp[L - w:] + inp
    n_ext = len(ext)
    nc = len(combs)
    cbufs = [[0.0] * d for d in combs]
    cpos = [0] * nc
    clp = [0.0] * nc
    cg = [10.0 ** (-3.0 * (d / SR) / rt60) for d in combs]
    cd = 1.0 - damp
    nap = len(aps)
    abufs = [[0.0] * d for d in aps]
    apos = [0] * nap
    out = [0.0] * L
    for n in range(n_ext):
        x = ext[n]
        acc = 0.0
        for k in range(nc):
            i = cpos[k]
            o = cbufs[k][i]
            f = clp[k]
            f = o * cd + f * damp
            clp[k] = f
            cbufs[k][i] = x + f * cg[k]
            i += 1
            cpos[k] = 0 if i == combs[k] else i
            acc += o
        # series allpasses
        for k in range(nap):
            i = apos[k]
            bo = abufs[k][i]
            y = bo - acc
            abufs[k][i] = acc + bo * 0.5
            i += 1
            apos[k] = 0 if i == aps[k] else i
            acc = y
        if n >= w:
            out[n - w] = acc
    return out


def stereo_reverb(send_l, send_r, rt60=2.2, damp=0.32, warm_s=3.5):
    """Returns (wet_l, wet_r). Runs combs at tunings spread slightly for stereo."""
    warm = int(warm_s * SR)
    combs_l = (1116, 1277, 1422, 1617)
    combs_r = (1139, 1300, 1445, 1640)
    aps_l = (556, 441)
    aps_r = (579, 464)
    wl = _reverb_channel(send_l, warm, rt60, damp, combs_l, aps_l)
    wr = _reverb_channel(send_r, warm, rt60, damp, combs_r, aps_r)
    return wl, wr


# ---------------------------------------------------------------------------
# Mastering: RMS target + memoryless soft-knee limiter (loop-safe) + WAV
# ---------------------------------------------------------------------------


def _make_sat(K, C):
    inv = 1.0 / (C - K)

    def sat(y):
        ay = y if y >= 0.0 else -y
        if ay <= K:
            return y
        s = K + (C - K) * math.tanh((ay - K) * inv)
        return s if y >= 0.0 else -s

    return sat


def master_finish(mix, params, target_rms_db, wet_ratio=0.45, peak_db=-1.0,
                  rt60=2.2, damp=0.32):
    """Mix wet reverb into dry bus, hit target RMS, soft-limit to peak ceiling.

    Returns dict with final float buffers L/R (same circular buffer, no loop
    crossfade needed) and analysis numbers.
    """
    L = mix.n
    dl, dr = mix.dl, mix.dr
    dry_rms = math.sqrt((_sumsq(dl) + _sumsq(dr)) / (2.0 * L))
    rev_l, rev_r = stereo_reverb(mix.sl, mix.sr, rt60=rt60, damp=damp)
    wet_rms0 = math.sqrt((_sumsq(rev_l) + _sumsq(rev_r)) / (2.0 * L))
    wg = (wet_ratio * dry_rms / wet_rms0) if wet_rms0 > 1e-12 else 0.0
    for i in range(L):
        dl[i] += wg * rev_l[i]
        dr[i] += wg * rev_r[i]
    del rev_l, rev_r
    raw_ss = _sumsq(dl) + _sumsq(dr)
    raw_rms = math.sqrt(raw_ss / (2.0 * L))
    maxabs = max(max(max(dl), -min(dl)), max(max(dr), -min(dr)))
    C = 10.0 ** (peak_db / 20.0)
    K = 0.66 * C
    target = 10.0 ** (target_rms_db / 20.0)
    sat = _make_sat(K, C)
    # histogram of |x| for fast limiter solve
    NB = 8192
    hist = [0] * NB
    kbin = NB / maxabs if maxabs > 0 else 0.0
    for arr in (dl, dr):
        for v in arr:
            b = int((v if v >= 0 else -v) * kbin)
            if b >= NB:
                b = NB - 1
            hist[b] += 1
    total = 2 * L
    binw = maxabs / NB
    rms_crest = C * raw_rms / maxabs if maxabs > 0 else 0.0
    info = {"wet_scale": wg, "raw_crest_db": db(maxabs / raw_rms),
            "rms_at_peak_limit": db(rms_crest)}

    def rms_at(g):
        pk = sat(g * maxabs)
        if pk <= 1e-12:
            return 0.0
        ss = 0.0
        # only bins above the knee need tanh; below are linear: optimize by computing
        # linear part in closed form would need sumsq; just loop (8192 iters is fast)
        for bi, c in enumerate(hist):
            if c:
                y = sat(g * (bi + 0.5) * binw)
                ss += c * y * y
        return math.sqrt(ss / total) * (C / pk)

    if target <= rms_crest and maxabs > 0:
        # no limiting required to reach the target: scale directly to RMS target
        g = target / raw_rms
        pk_scaled = 1.0
        limited_pct = 0.0
        final_peak = maxabs * g
    else:
        lo = 0.0
        hi = target / raw_rms
        # ensure hi reaches the target (clipping raises peak-normalized RMS)
        for _ in range(60):
            if rms_at(hi) >= target:
                break
            hi *= 1.6
        for _ in range(48):
            mid = 0.5 * (lo + hi)
            if rms_at(mid) < target:
                lo = mid
            else:
                hi = mid
            if hi - lo < 1e-5 * hi:
                break
        g = 0.5 * (lo + hi)
        pk_raw = sat(g * maxabs)
        pk_scaled = C / pk_raw if pk_raw > 0 else 1.0
        thr = K / (g * binw) if g > 0 else NB + 1
        limited = sum(c for bi, c in enumerate(hist) if bi > thr)
        limited_pct = 100.0 * limited / total
        final_peak = C
    dl2 = [0.0] * L
    dr2 = [0.0] * L
    ss = 0.0
    gs = g * pk_scaled
    use_sat = pk_scaled != 1.0
    for i in range(L):
        v = dl[i] * g
        if use_sat and (v > K or v < -K):
            v = sat(v)
        y = v * pk_scaled
        dl2[i] = y
        ss += y * y
        v = dr[i] * g
        if use_sat and (v > K or v < -K):
            v = sat(v)
        y = v * pk_scaled
        dr2[i] = y
        ss += y * y
    rms_out = math.sqrt(ss / (2.0 * L))
    info.update({
        "gain": g * pk_scaled,
        "limited_pct": limited_pct,
        "target_rms_db": target_rms_db,
        "rms_db": db(rms_out),
        "peak_db": db(final_peak),
    })
    return dl2, dr2, info


def write_wav(path, left, right):
    """Write 44.1 kHz 16-bit stereo PCM WAV from float lists in [-1, 1]."""
    n = len(left)
    data = array.array("h", bytes(4 * n))
    for i in range(n):
        v = left[i] * 32767.0
        if v > 32767.0:
            v = 32767.0
        elif v < -32767.0:
            v = -32767.0
        data[2 * i] = int(round(v))
        v = right[i] * 32767.0
        if v > 32767.0:
            v = 32767.0
        elif v < -32767.0:
            v = -32767.0
        data[2 * i + 1] = int(round(v))
    if sys.byteorder != "little":
        data.byteswap()
    with wave.open(path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())
    return data


def _fft_power(seg, win):
    """Power spectrum of a windowed real segment (in-place radix-2 FFT)."""
    W = len(seg)
    re = [seg[i] * win[i] for i in range(W)]
    im = [0.0] * W
    j = 0
    for i in range(1, W):
        bit = W >> 1
        while j & bit:
            j ^= bit
            bit >>= 1
        j ^= bit
        if i < j:
            re[i], re[j] = re[j], re[i]
            im[i], im[j] = im[j], im[i]
    length = 2
    while length <= W:
        ang = -TAU / length
        wr = math.cos(ang)
        wi_ = math.sin(ang)
        half = length >> 1
        for i in range(0, W, length):
            cr = 1.0
            ci = 0.0
            for k in range(i, i + half):
                ur = re[k]
                ui = im[k]
                vr = re[k + half] * cr - im[k + half] * ci
                vi = re[k + half] * ci + im[k + half] * cr
                re[k] = ur + vr
                im[k] = ui + vi
                re[k + half] = ur - vr
                im[k + half] = ui - vi
                cr, ci = cr * wr - ci * wi_, cr * wi_ + ci * wr
        length <<= 1
    return [re[k] * re[k] + im[k] * im[k] for k in range(W // 2)]


def analyze_wav(path):
    """Read back a written WAV and compute verification metrics.

    Spectral balance uses 32 evenly spaced 16384-point windows summed by energy
    (long-term average spectrum) so quiet passages do not over-weight the mix.
    """
    with wave.open(path, "rb") as w:
        ch = w.getnchannels()
        sw = w.getsampwidth()
        fr = w.getframerate()
        nf = w.getnframes()
        raw = w.readframes(nf)
    data = array.array("h")
    data.frombytes(raw)
    if sys.byteorder != "little":
        data.byteswap()
    n = nf
    left = data[0::2]
    right = data[1::2]
    peak = max(max(left), -min(left), max(right), -min(right))
    ss = float(_sumsq(left) + _sumsq(right))
    rms = math.sqrt(ss / (2.0 * n)) / 32768.0
    peak_fs = peak / 32768.0

    # loop seam continuity: the step across the seam vs the local step size
    def seam_stats(a):
        jump = abs(a[0] - a[-1])
        m = min(2205, n // 4)
        loc = [abs(a[i] - a[i - 1]) for i in range(1, m)]
        loc += [abs(a[-i] - a[-i - 1]) for i in range(1, m)]
        loc.sort()
        med = loc[len(loc) // 2]
        p95 = loc[int(len(loc) * 0.95)]
        extrap = abs(a[0] - (2 * a[-1] - a[-2]))
        return jump, med, p95, extrap

    jl, ml, pl, el = seam_stats(left)
    jr, mr, pr, er = seam_stats(right)

    # long-term average spectrum
    coarse_edges = [0, 60, 250, 800, 2500, 8000, 22050]
    fine_edges = [0, 60, 120, 250, 500, 1000, 2000, 4000, 8000, 12000, 16000, 22050]
    W = 1 << 14
    coarse_e = [0.0] * (len(coarse_edges) - 1)
    fine_e = [0.0] * (len(fine_edges) - 1)
    if n >= W:
        win = [0.5 - 0.5 * math.cos(TAU * i / (W - 1)) for i in range(W)]
        mono = [(left[i] + right[i]) * 0.5 for i in range(n)]
        nwin = 32
        for wi in range(nwin):
            st = int(round((wi + 0.5) / nwin * (n - W)))
            p = _fft_power(mono[st:st + W], win)
            for edges, acc in ((coarse_edges, coarse_e), (fine_edges, fine_e)):
                for b in range(len(edges) - 1):
                    k0 = max(1, int(edges[b] * W / SR))
                    k1 = min(W // 2, int(edges[b + 1] * W / SR))
                    acc[b] += sum(p[k0:k1])
    ct = sum(coarse_e) or 1.0
    ft = sum(fine_e) or 1.0
    band_pct = [round(100.0 * e / ct, 1) for e in coarse_e]
    fine_pct = [round(100.0 * e / ft, 1) for e in fine_e]
    return {
        "channels": ch, "sampwidth": sw, "framerate": fr, "frames": nf,
        "duration": round(nf / fr, 4),
        "peak_dbfs": round(db(peak_fs), 3),
        "rms_dbfs": round(db(rms), 3),
        "clipped_samples": sum(1 for v in left if v >= 32767 or v <= -32767)
        + sum(1 for v in right if v >= 32767 or v <= -32767),
        "seam_jump": round(max(jl, jr) / 32768.0, 6),
        "seam_jump_l": round(jl / 32768.0, 6), "seam_jump_r": round(jr / 32768.0, 6),
        "seam_local_median": round(max(ml, mr) / 32768.0, 6),
        "seam_local_p95": round(max(pl, pr) / 32768.0, 6),
        "seam_jump_vs_local_median": round(max(jl / max(ml, 1), jr / max(mr, 1)), 3),
        "seam_extrap_err": round(max(el, er) / 32768.0, 6),
        "band_pct": dict(zip(["sub<60", "bass60-250", "lowmid250-800",
                              "mid800-2.5k", "high2.5-8k", "air>8k"], band_pct)),
        "band_fine_pct": dict(zip(["0-60", "60-120", "120-250", "250-500", "500-1k",
                                   "1-2k", "2-4k", "4-8k", "8-12k", "12-16k", "16-22k"],
                                  fine_pct)),
        "bytes": os.path.getsize(path),
    }


# ---------------------------------------------------------------------------
# Scheduling helpers
# ---------------------------------------------------------------------------


def S(t):
    """Seconds -> integer sample index."""
    return int(round(t * SR))


def schedule_arp(mix, rng, t0, step_s, pattern, ks_kw, gain, pan=0.0, pan_alt=0.0,
                 send=0.3, stem="koto", accents=None, ring=1.5, vel_default=0.78,
                 accent_every=4, accent_amt=1.0):
    """Schedule a 16-step-per-bar style arpeggio pattern (entries: MIDI or None)."""
    base_seed = rng.randrange(1, 1000000)
    for i, m in enumerate(pattern):
        if m is None or m < 0:
            continue
        if accents is not None:
            v = accents[i]
        elif i % accent_every == 0:
            v = accent_amt
        else:
            v = vel_default
        if v <= 0.0:
            continue
        buf = ks_pluck(hz(m), ring, seed=base_seed + i * 13, **ks_kw)
        p = pan + (pan_alt if (i // max(1, accent_every)) % 2 == 0 else -pan_alt)
        mix.add(S(t0 + i * step_s), buf, gain=gain * v, pan=p, send=send, stem=stem)


def schedule_melody_pluck(mix, rng, t0, beat_s, events, ks_kw, gain, pan=0.0,
                          send=0.3, stem="koto", max_ring=2.4, tail_beats=1.5):
    """events: list of (start_beat, dur_beats, midi, vel). Ring length follows the phrase."""
    base_seed = rng.randrange(1, 1000000)
    ordered = sorted(events, key=lambda e: e[0])
    for i, (sb, db, m, vel) in enumerate(ordered):
        nxt = ordered[i + 1][0] if i + 1 < len(ordered) else sb + db + 1.0
        gap = max(db, min(nxt - sb, db + tail_beats))
        ring = max(0.45, min(max_ring, gap * beat_s + 0.35))
        buf = ks_pluck(hz(m), ring, seed=base_seed + i * 17, **ks_kw)
        mix.add(S(t0 + sb * beat_s), buf, gain=gain * vel, pan=pan, send=send, stem=stem)


def schedule_flute(mix, t0, beat_s, events, gain, pan=0.0, send=0.38, stem="flute",
                   seed_base=1, legato=0.96, **fl_kw):
    """events: list of (start_beat, dur_beats, midi, vel, opts|None).
    opts may hold overrides: vib, breath, atk, rel, scoop, bright, swell, grace.
    """
    for i, ev in enumerate(events):
        sb, db, m = ev[0], ev[1], ev[2]
        vel = ev[3] if len(ev) > 3 and ev[3] is not None else 1.0
        opts = ev[4] if len(ev) > 4 and ev[4] else {}
        dur = max(0.10, db * beat_s * legato)
        if opts.get("full"):
            dur = db * beat_s * legato
        kw = dict(fl_kw)
        kw.update({k: v for k, v in opts.items() if k != "grace"})
        buf = flute_note(hz(m), dur, seed=seed_base * 131 + i * 7, **kw)
        mix.add(S(t0 + sb * beat_s), buf, gain=gain * vel, pan=pan, send=send, stem=stem)
        g = opts.get("grace")
        if g:
            gm, gb = g
            gd = max(0.05, gb * beat_s)
            gkw = {k: v for k, v in kw.items() if k not in ("vib", "atk", "rel")}
            gbuf = flute_note(hz(gm), gd, seed=seed_base * 131 + i * 7 + 3,
                              atk=0.02, rel=0.04, vib=0.08, **gkw)
            mix.add(S(t0 + (sb - gb * 0.9) * beat_s), gbuf, gain=gain * vel * 0.8,
                    pan=pan, send=send, stem=stem)


def add_temple_bell(mix, t_s, midi, gain, t60=5.5, send=0.55, pan=0.15, stem="bell"):
    buf = bell_note(hz(midi), "temple", t60=t60, seed=midi)
    mix.add(S(t_s), buf, gain=gain, pan=pan, send=send, stem=stem)


def add_glass_bell(mix, t_s, midi, gain, t60=2.6, send=0.55, pan=0.0, stem="bell",
                   kind="glass", seed=0):
    buf = bell_note(hz(midi), kind, t60=t60, seed=seed + midi)
    mix.add(S(t_s), buf, gain=gain, pan=pan, send=send, stem=stem)


def add_chimes(mix, rng, t0, span, count, pitches, gain, send=0.55, stem="chimes",
               t60=(0.7, 1.3)):
    for i in range(count):
        t = t0 + rng.random() * span
        m = pitches[rng.randrange(len(pitches))]
        buf = bell_note(hz(m), "glass", t60=rng.uniform(*t60), seed=rng.randrange(1, 9999))
        g = gain * rng.uniform(0.55, 1.0)
        mix.add(S(t), buf, gain=g, pan=rng.uniform(-0.85, 0.85), send=send, stem=stem)


# ---------------------------------------------------------------------------
# TRACK 1 — title: "The Mirror Hall / Blood Moon"
#   80 BPM, 14 bars = 42.0 s, D hirajoshi / D minor (D E F A Bb + C colour)
#   koto arpeggios + warm string pad + distant shrine bell + low drone
# ---------------------------------------------------------------------------


def build_title():
    BPM = 80.0
    beat = 60.0 / BPM
    bar = 4.0 * beat
    bars = 14
    L = int(round(bars * bar * SR))
    mix = Mix(L)
    rng = random.Random(101)

    # --- harmony: 4-bar modal cycle repeated over A / B / A' ---
    Dm9 = [P("D3"), P("A3"), P("D4"), P("F4"), P("E5")]
    Bbmaj7 = [P("Bb2"), P("F3"), P("D4"), P("F4"), P("A4")]
    Gm9 = [P("G2"), P("G3"), P("Bb3"), P("D4"), P("A4")]
    Asus4 = [P("A2"), P("E3"), P("A3"), P("D4"), P("E4")]
    prog = [Dm9, Bbmaj7, Gm9, Asus4]
    chord_seq = [Dm9, Dm9] + prog * 3  # bars 0-1 intro, 2-5 A, 6-9 B, 10-13 A'

    # --- warm string pad ---
    for b, chord in enumerate(chord_seq):
        if b < 2:
            g, atk, kind = 0.0195, 0.9, "saw"
        elif b < 6:
            g, atk, kind = 0.027, 0.45, "saw"
        elif b < 10:
            g, atk, kind = 0.0316, 0.42, "saw_rich"
        else:
            g, atk, kind = 0.0298, 0.40, "saw_rich"
        add_pad(mix, S(b * bar), bar + 0.25, chord, kind=kind, gain=g, send=0.5,
                atk=atk, rel=1.15, detunes=(-7.0, 0.0, 7.0), pans=(-0.7, 0.0, 0.7),
                stem="pad", rng=rng)
    # gentle high air layer in B and A'
    add_pad(mix, S(6 * bar), 4 * bar + 0.4, [P("A5"), P("D6")], kind="pad_air",
            gain=0.016, send=0.65, atk=1.4, rel=1.6, detunes=(-5.0, 5.0),
            pans=(-0.5, 0.5), stem="air", rng=rng)
    add_pad(mix, S(10 * bar), 4 * bar + 0.2, [P("A5"), P("F6")], kind="pad_air",
            gain=0.0143, send=0.65, atk=1.2, rel=1.8, detunes=(-5.0, 5.0),
            pans=(-0.5, 0.5), stem="air", rng=rng)

    # --- low drone (D2 + A2) breathing under everything ---
    for k in range(7):
        t0 = k * 2 * bar - 0.3
        add_pad(mix, S(t0), 2 * bar + 0.8, [P("D2"), P("A2")], kind="pad_air",
                gain=0.031, send=0.35, atk=1.3, rel=2.0, detunes=(-5.0, 5.0),
                pans=(-0.35, 0.35), trem=(0.21, 0.22), stem="drone", rng=rng)
        add_pad(mix, S(t0), 2 * bar + 0.8, [P("D3")], kind="pad_air",
                gain=0.0186, send=0.45, atk=1.5, rel=2.0, detunes=(-4.0, 4.0),
                pans=(-0.5, 0.5), stem="drone", rng=rng)

    # --- koto arpeggio patterns (16 steps per bar) ---
    d4, e4, f4, g4, a4, bb4, c5, d5, e5, f5, g5, a5 = (P(x) for x in
        ("D4", "E4", "F4", "G4", "A4", "Bb4", "C5", "D5", "E5", "F5", "G5", "A5"))
    g3, a3, bb3, c4, d3 = P("G3"), P("A3"), P("Bb3"), P("C4"), P("D3")
    arp_A = {
        "Dm": [d4, None, a4, d5, f5, None, e5, d5, a4, None, d5, e5, a5, None, f5, e5],
        "Bb": [bb3, None, f4, bb4, d5, None, a4, f4, bb4, None, d5, f5, a5, None, f5, d5],
        "Gm": [g3, None, d4, g4, bb4, None, a4, g4, d4, None, g4, a4, d5, None, bb4, a4],
        "As": [a3, None, e4, a4, d5, None, e5, d5, a4, None, d5, e5, a5, None, e5, d5],
    }
    arp_A2 = {
        "Dm": [d4, None, a4, d5, e5, f5, e5, d5, a4, a4, d5, e5, a5, f5, e5, d5],
        "Bb": [bb3, None, f4, bb4, d5, e5, f5, d5, a4, f4, bb4, d5, f5, a5, f5, d5],
        "Gm": [g3, None, d4, g4, bb4, a4, bb4, a4, g4, d4, g4, a4, d5, e5, bb4, a4],
        "As": [a3, None, e4, a4, d5, e5, f5, e5, d5, a4, d5, e5, a5, e5, d5, a4],
    }
    names = ["Dm", "Bb", "Gm", "As"]
    thin = [0, 3, 4, 7, 8, 11, 12, 15]
    ks_arp = dict(t60=2.4, bright=0.58, pick=0.23, click=0.16, damp=0.26)
    arp_acc = [1.0, 0.0, 0.72, 0.86, 0.95, 0.0, 0.72, 0.82, 0.80, 0.0, 0.74, 0.88,
               0.98, 0.0, 0.74, 0.84]
    arp_acc2 = [1.0, 0.0, 0.68, 0.80, 0.75, 0.85, 0.72, 0.82, 0.78, 0.66, 0.76, 0.86,
                0.98, 0.82, 0.76, 0.86]

    # A (bars 2-5): base arpeggio
    for k in range(4):
        pat = [None if v is None else v for v in arp_A[names[k]]]
        schedule_arp(mix, rng, (2 + k) * bar, beat / 4.0, pat, ks_arp, gain=1.21,
                     pan=0.0, pan_alt=0.26, send=0.34, stem="koto",
                     accents=arp_acc, ring=1.6)
    # B (bars 6-9): thinned arp underneath lead koto melody
    for k in range(4):
        base = arp_A[names[k]]
        pat = [base[i] if i in thin else None for i in range(16)]
        schedule_arp(mix, rng, (6 + k) * bar, beat / 4.0, pat, ks_arp, gain=0.61,
                     pan=-0.12, pan_alt=0.2, send=0.36, stem="koto_arp",
                     accents=arp_acc, ring=1.5)
    # B lead melody (bars 6-9), slightly freer than the grid
    lead = [
        (0.0, 0.75, P("D5"), 0.95), (0.75, 0.25, P("F5"), 0.85),
        (1.0, 0.5, P("E5"), 0.9), (1.5, 0.5, P("D5"), 0.85),
        (2.0, 1.0, P("A4"), 0.95), (3.0, 0.5, P("D5"), 0.85),
        (3.5, 0.5, P("E5"), 0.9),
        (4.0, 1.0, P("F5"), 1.0), (5.0, 0.5, P("D5"), 0.86),
        (5.5, 0.5, P("Bb4"), 0.85), (6.0, 1.5, P("A4"), 0.95),
        (7.5, 0.5, P("D5"), 0.86),
        (8.0, 0.5, P("G4"), 0.88), (8.5, 0.5, P("Bb4"), 0.86),
        (9.0, 1.0, P("D5"), 1.0), (10.0, 0.5, P("E5"), 0.9),
        (10.5, 0.5, P("D5"), 0.86), (11.0, 0.5, P("Bb4"), 0.84),
        (11.5, 0.5, P("A4"), 0.86),
        (12.0, 1.0, P("A4"), 0.95), (13.0, 0.5, P("D5"), 0.88),
        (13.5, 0.5, P("E5"), 0.9), (14.0, 1.5, P("A5"), 1.0),
        (15.5, 0.5, P("F5"), 0.88),
    ]
    schedule_melody_pluck(mix, rng, 6 * bar, beat, lead,
                          dict(t60=2.8, bright=0.68, pick=0.20, click=0.2, damp=0.24),
                          gain=1.43, pan=0.14, send=0.38, stem="koto_lead",
                          max_ring=2.2, tail_beats=1.2)
    # A' (bars 10-13): ornamented arpeggio with octave-up sparkle notes
    for k in range(4):
        pat = arp_A2[names[k]]
        schedule_arp(mix, rng, (10 + k) * bar, beat / 4.0, pat, ks_arp, gain=1.21,
                     pan=0.0, pan_alt=0.28, send=0.34, stem="koto",
                     accents=arp_acc2, ring=1.6)
    # sparse intro koto gestures (bars 0-1)
    intro_notes = [(0.0, 2.0, P("D5"), 0.9), (1.5, 1.0, P("A5"), 0.7),
                   (2.5, 1.0, P("F5"), 0.75),
                   (4.0, 1.5, P("E5"), 0.85), (5.5, 1.0, P("D5"), 0.75),
                   (6.5, 0.5, P("A4"), 0.7), (7.0, 1.0, P("D4"), 0.85)]
    schedule_melody_pluck(mix, rng, 0.0, beat, intro_notes,
                          dict(t60=3.0, bright=0.55, pick=0.22, click=0.14, damp=0.27),
                          gain=1.16, pan=0.05, send=0.45, stem="koto_lead",
                          max_ring=2.8, tail_beats=1.5)

    # --- distant shrine bell (temple / bonsho) + glass sparkles ---
    add_temple_bell(mix, 0.0, P("D3"), 0.50, t60=6.2, send=0.55, pan=0.18)
    add_temple_bell(mix, 6 * bar, P("D3"), 0.56, t60=6.2, send=0.55, pan=-0.12)
    add_temple_bell(mix, 12 * bar, P("A2"), 0.42, t60=5.5, send=0.55, pan=0.2)
    gl = [(0.5, "A5", -0.35), (1.9, "D6", 0.4), (4.2, "A5", -0.3),
          (6.2, "D6", 0.35), (8.0, "F6", -0.4), (9.6, "A5", 0.3),
          (10.3, "F6", 0.4), (11.7, "D6", -0.35), (13.1, "A5", 0.3)]
    for b, nm, pn in gl:
        add_glass_bell(mix, b * bar, P(nm), 0.27, t60=2.8, send=0.6, pan=pn,
                       stem="glock", kind="glass")

    return mix, dict(bpm=BPM, bars=bars, key="D hirajoshi / D minor", beat=beat,
                     bar=bar, target_rms=-15.8, wet_ratio=0.50, rt60=2.9, damp=0.30,
                     title="The Mirror Hall / Blood Moon")


# ---------------------------------------------------------------------------
# Shared scheduling helpers for the remaining tracks
# ---------------------------------------------------------------------------


def schedule_bells(mix, t0, beat, events, gain, kind="glass", t60=2.6, send=0.55,
                   pan_alt=0.35, stem="bell", rng=None, seed_base=300):
    """events: list of (beat_offset, midi, vel?) relative to t0 (seconds)."""
    for i, ev in enumerate(events):
        sb = ev[0]
        m = ev[1]
        vel = ev[2] if len(ev) > 2 else 1.0
        pan = rng.uniform(-0.5, 0.5) if rng is not None else (pan_alt if i % 2 == 0 else -pan_alt)
        buf = bell_note(hz(m), kind, t60=t60, seed=seed_base + i)
        mix.add(S(t0 + sb * beat), buf, gain=gain * vel, pan=pan, send=send, stem=stem)


def schedule_bass_line(mix, t0, step_s, notes, gain, send=0.08, stem="bass",
                       pan=0.0, **skw):
    """notes: list of (step_index, midi, dur_s, vel)."""
    for i, (st, m, dur, vel) in enumerate(notes):
        buf = sine_bass(hz(m), dur, **skw)
        mix.add(S(t0 + st * step_s), buf, gain=gain * vel, pan=pan, send=send, stem=stem)


def play_bank(mix, t, bank, t_s, gain, vel=1.0, pan=0.0, send=0.2, stem="perc", idx=0):
    buf = bank[idx % len(bank)]
    mix.add(S(t_s), buf, gain=gain * vel, pan=pan, send=send, stem=stem)


# ---------------------------------------------------------------------------
# TRACK 2 — shrine: "Vermilion Shrine"
#   108 BPM, 20 bars = 44.44 s, E hirajoshi (E F# G B C) over Em / Cmaj7 vamp
#   taiko + shime-daiko groove, koto ostinato, shakuhachi flute lead, bells
# ---------------------------------------------------------------------------


def build_shrine():
    BPM = 108.0
    beat = 60.0 / BPM
    six = beat / 4.0
    bar = 4.0 * beat
    bars = 20
    L = int(round(bars * bar * SR))
    mix = Mix(L)
    rng = random.Random(202)

    Em9 = [P("E3"), P("B3"), P("E4"), P("G4"), P("F#5")]
    Cm7 = [P("C3"), P("G3"), P("E4"), P("B4"), P("E5")]
    chords = [Em9 if b % 2 == 0 else Cm7 for b in range(bars)]

    # --- shakuhachi-style flute lead ---
    E5, Fs5, G5, B5, C6 = P("E5"), P("F#5"), P("G5"), P("B5"), P("C6")
    B4, C5 = P("B4"), P("C5")
    fl_rows = []  # (bar, beat, dur, midi, vel, opts)
    # A section: bars 2-5
    fl_rows += [(2, 0, 1.25, E5, 0.9, {"grace": (Fs5, 0.14)}), (2, 1.5, 0.5, G5, 0.95, None),
                (2, 2.0, 0.75, Fs5, 0.9, None), (2, 2.75, 0.25, E5, 0.8, None),
                (2, 3.0, 1.0, B4, 0.85, None),
                (3, 4.0, 0.5, C5, 0.85, None), (3, 4.5, 0.5, E5, 0.9, None),
                (3, 5.0, 1.0, G5, 1.0, None), (3, 6.0, 0.5, Fs5, 0.9, None),
                (3, 6.5, 0.5, E5, 0.88, None), (3, 7.0, 0.9, C5, 0.86, None),
                (4, 8.0, 0.75, E5, 0.9, None), (4, 8.75, 0.25, Fs5, 0.82, None),
                (4, 9.0, 0.5, G5, 0.92, None), (4, 9.5, 0.5, B5, 1.0, None),
                (4, 10.0, 1.0, G5, 0.95, None), (4, 11.0, 0.5, Fs5, 0.88, None),
                (4, 11.5, 0.5, E5, 0.86, None),
                (5, 12.0, 0.5, Fs5, 0.86, None), (5, 12.5, 0.5, G5, 0.92, None),
                (5, 13.0, 0.5, Fs5, 0.86, None), (5, 13.5, 0.5, E5, 0.84, None),
                (5, 14.0, 0.5, C5, 0.84, None), (5, 14.5, 0.5, E5, 0.88, None),
                (5, 15.0, 0.9, E5, 0.9, None)]
    # A2: bars 6-9
    fl_rows += [(6, 0, 1.0, G5, 0.95, None), (6, 1.0, 0.5, Fs5, 0.86, None),
                (6, 1.5, 0.5, E5, 0.86, None), (6, 2.0, 1.0, B5, 1.0, {"grace": (G5, 0.14)}),
                (6, 3.0, 0.5, G5, 0.9, None), (6, 3.5, 0.5, Fs5, 0.88, None),
                (7, 4.0, 1.5, E5, 0.92, None), (7, 5.5, 0.5, C5, 0.84, None),
                (7, 6.0, 1.0, Fs5, 0.9, None), (7, 7.0, 1.0, E5, 0.9, None),
                (8, 8.0, 0.5, G5, 0.92, None), (8, 8.5, 0.5, B5, 1.0, None),
                (8, 9.0, 1.0, G5, 0.95, None), (8, 10.0, 0.5, Fs5, 0.88, None),
                (8, 10.5, 0.5, E5, 0.86, None), (8, 11.0, 1.0, Fs5, 0.9, None),
                (9, 12.0, 1.0, G5, 0.95, None), (9, 13.0, 0.5, Fs5, 0.88, None),
                (9, 13.5, 0.5, E5, 0.86, None), (9, 14.0, 1.0, C5, 0.86, None),
                (9, 15.0, 1.0, B4, 0.88, None)]
    # B section: bars 10-15
    fl_rows += [(10, 0, 2.0, B5, 1.0, {"grace": (G5, 0.14)}), (10, 2.0, 0.5, G5, 0.92, None),
                (10, 2.5, 0.5, Fs5, 0.88, None), (10, 3.0, 1.0, G5, 0.94, None),
                (11, 4.0, 1.5, E5, 0.92, None), (11, 5.5, 0.5, G5, 0.9, None),
                (11, 6.0, 1.0, Fs5, 0.92, None), (11, 7.0, 1.0, E5, 0.9, None),
                (12, 8.0, 1.0, E5, 0.92, None), (12, 9.0, 1.0, Fs5, 0.94, None),
                (12, 10.0, 1.0, G5, 0.98, None), (12, 11.0, 1.0, B5, 1.02, None),
                (13, 12.0, 1.5, C6, 1.02, None), (13, 13.5, 0.5, B5, 0.95, None),
                (13, 14.0, 1.9, G5, 0.98, None),
                (14, 16.0, 1.0, G5, 0.95, None), (14, 17.0, 0.5, Fs5, 0.88, None),
                (14, 17.5, 0.5, E5, 0.86, None), (14, 18.0, 1.0, Fs5, 0.92, None),
                (14, 19.0, 1.0, E5, 0.9, None),
                (15, 20.0, 0.5, C5, 0.86, None), (15, 20.5, 0.5, E5, 0.9, None),
                (15, 21.0, 0.5, Fs5, 0.92, None), (15, 21.5, 0.5, G5, 0.95, None),
                (15, 22.0, 0.5, E5, 0.9, None), (15, 22.5, 0.5, Fs5, 0.92, None),
                (15, 23.0, 0.5, G5, 0.96, None), (15, 23.5, 0.5, B5, 1.0, None)]
    # A' section: bars 16-19 (A2 theme again)
    base16 = [r for r in fl_rows if r[0] in (6, 7, 8, 9)]
    for r in base16:
        nb = r[0] + 10
        fl_rows.append((nb, r[1], r[2], r[3], r[4], r[5]))
    fl_rows.sort(key=lambda r: (r[0], r[1]))
    flute_events = [(r[0] * 4 + r[1], r[2], r[3], r[4], r[5]) for r in fl_rows]
    schedule_flute(mix, 0.0, beat, flute_events, gain=0.34, pan=0.04, send=0.36,
                   stem="flute", seed_base=2, legato=0.95, vib=0.22, breath=0.30,
                   atk=0.05, rel=0.085, scoop=-0.5, bright=0.58, swell=0.14)

    # --- shinobue-like pad / warm strings under the flute ---
    for b, chord in enumerate(chords):
        if b < 2:
            g, kind = 0.0166, "saw"
        elif b < 10:
            g, kind = 0.020, "saw"
        elif b < 16:
            g, kind = 0.025, "saw_rich"
        else:
            g, kind = 0.0233, "saw_rich"
        add_pad(mix, S(b * bar), bar + 0.12, chord, kind=kind, gain=g, send=0.42,
                atk=0.22, rel=0.55, detunes=(-6.0, 6.0), pans=(-0.62, 0.62),
                stem="pad", rng=rng)

    # --- koto ostinato (16th notes, two alternating patterns per chord) ---
    E4, Fs4 = P("E4"), P("F#4")
    C4, G4, C5 = P("C4"), P("G4"), P("C5")
    emA = [E4, B4, E5, B4, Fs5, E5, B4, E5, G5, E5, B4, E5, Fs5, E5, B4, E5]
    emB = [E4, B4, Fs5, B4, G5, Fs5, B4, E5, G5, Fs5, B4, Fs5, E5, B4, Fs4, B4]
    cA = [C4, G4, C5, G4, E5, C5, G4, C5, B4, G4, E5, C5, B4, G4, E4, G4]
    cB = [C4, G4, E5, G4, B4, G4, E5, C5, E5, C5, G4, E5, C5, G4, E4, G4]
    ks_ost = dict(t60=0.9, bright=0.74, pick=0.20, click=0.22, damp=0.30)
    ost_acc = [1.0, 0.58, 0.72, 0.58, 0.86, 0.6, 0.72, 0.62, 0.82, 0.58, 0.72, 0.6,
               0.86, 0.64, 0.74, 0.66]
    for b in range(bars):
        if b == 0:
            continue
        if b % 2 == 0:
            pat = emA if (b // 2) % 2 == 0 else emB
        else:
            pat = cA if (b // 2) % 2 == 0 else cB
        if b == 1:
            g, acc = 0.75, ost_acc
        elif b < 10:
            g, acc = 1.32, ost_acc
        elif b < 16:
            g, acc = 1.32, ost_acc
        else:
            g, acc = 1.38, ost_acc
        schedule_arp(mix, rng, b * bar, six, pat, ks_ost, gain=g, pan=-0.18,
                     pan_alt=0.24, send=0.26, stem="koto", accents=acc, ring=0.55)

    # --- bass ---
    roots = [P("E2") if b % 2 == 0 else P("C2") for b in range(bars)]
    bass_gain = 0.175
    for b in range(bars):
        if b == 0:
            continue
        r = roots[b]
        steps = [(0, r, 1.8, 1.0), (2, r, 1.6, 0.8), (4, r + 12, 1.5, 0.9),
                 (6, r, 1.8, 0.82), (8, r, 1.9, 0.96), (10, r, 1.6, 0.82),
                 (11, r + 12, 1.2, 0.7), (12, r + 7, 1.6, 0.86),
                 (14, r, 1.8, 0.9), (15, r + 7, 1.0, 0.66)]
        notes = [(st, m, du * six, vel) for (st, m, du, vel) in steps]
        schedule_bass_line(mix, b * bar, six, notes, bass_gain * (0.65 if b == 1 else 1.0),
                           send=0.06, stem="bass", h2=0.38, h3=0.16, h4=0.05,
                           atk=0.008, rel=0.05, sustain=0.62, decay=0.5)

    # --- taiko ensemble banks ---
    big = [taiko_hit(f0=67.0, dur=0.85, drop=0.6, noise=0.30, t60=0.5, snap=0.5,
                     drive=1.6, seed=s) for s in range(4)]
    low = [taiko_hit(f0=56.0, dur=0.95, drop=0.5, noise=0.22, t60=0.65, snap=0.35,
                     drive=1.5, seed=10 + s) for s in range(2)]
    shime = [shime_hit(f0=340.0, dur=0.2, seed=s) for s in range(3)]
    rim = [rim_hit(freq=1180.0, dur=0.08, seed=s) for s in range(2)]
    wblk = [woodblock_hit(freq=820.0, dur=0.12, seed=s) for s in range(2)]

    shime_base = [0.0, 0.32, 0.56, 0.30, 0.78, 0.32, 0.56, 0.34,
                  0.48, 0.30, 0.66, 0.32, 0.80, 0.34, 0.58, 0.40]
    shime_B = [0.34, 0.30, 0.58, 0.32, 0.80, 0.34, 0.58, 0.38,
               0.50, 0.30, 0.68, 0.32, 0.82, 0.36, 0.62, 0.44]
    patA = [(0, 1.0), (6, 0.45), (8, 0.92), (11, 0.4), (14, 0.56)]
    patB = [(0, 1.0), (3, 0.44), (6, 0.70), (8, 0.95), (11, 0.48), (14, 0.66)]
    patC = [(0, 1.0), (3, 0.40), (6, 0.68), (8, 0.95), (11, 0.46), (13, 0.42),
            (14, 0.64), (15, 0.4)]
    for b in range(bars):
        t_bar = b * bar
        sec = "intro" if b < 2 else ("A" if b < 10 else ("B" if b < 16 else "A2"))
        # shime 16ths
        if b == 0:
            sh_pat = shime_base
            sh_gain = 0.0
        elif b == 1:
            sh_pat = shime_base
            sh_gain = 0.65
        elif sec == "B":
            sh_pat = shime_B
            sh_gain = 1.0
        else:
            sh_pat = shime_base
            sh_gain = 0.92 if sec == "A" else 1.0
        if sh_gain > 0:
            for st in range(16):
                v = sh_pat[st]
                if v > 0:
                    play_bank(mix, 0, shime, t_bar + st * six, 0.62 * sh_gain, v,
                              pan=-0.12, send=0.16, stem="shime", idx=st + b)
        # big taiko
        if b == 0:
            tp = []
        elif b == 1:
            tp = [(12, 0.45), (13, 0.58), (14, 0.72), (15, 0.86)]
        elif b == 9:
            tp = patA + [(12, 0.5), (13, 0.62), (14, 0.76), (15, 0.9)]
        elif b == 15:
            tp = patB + [(12, 0.55), (13, 0.68), (14, 0.82), (15, 0.96)]
        elif b == 19:
            tp = patC + [(12, 0.52), (13, 0.64), (14, 0.78), (15, 0.92)]
        elif sec == "A":
            tp = patA if b % 2 == 0 else patA[:-1] + [(14, 0.62)]
        elif sec == "B":
            tp = patB
        else:
            tp = patC
        for k, (st, v) in enumerate(tp):
            play_bank(mix, 0, big, t_bar + st * six, 0.388, v, pan=0.0, send=0.2,
                      stem="taiko", idx=k + b)
            if v >= 0.82:
                play_bank(mix, 0, low, t_bar + st * six, 0.21, v, pan=0.0, send=0.22,
                          stem="taiko_low", idx=k + b)
        # rim / woodblock accents
        if sec == "B":
            rp = [(4, 0.72), (7, 0.4), (12, 0.8), (15, 0.44)]
        elif sec == "A2":
            rp = [(4, 0.74), (10, 0.4), (12, 0.82), (15, 0.44)]
        elif sec == "A":
            rp = [(4, 0.7), (12, 0.8)]
        else:
            rp = [(4, 0.6), (12, 0.7)]
        for k, (st, v) in enumerate(rp):
            bank = rim if k % 2 == 0 else wblk
            play_bank(mix, 0, bank, t_bar + st * six, 0.55, v, pan=0.32,
                      send=0.22, stem="rim", idx=k + b)
        # 32nd shime flurries at fill endings
        if b in (9, 15, 19):
            for k in range(8):
                st = 12 + k * 0.5
                v = 0.35 + 0.07 * k
                play_bank(mix, 0, shime, t_bar + st * six, 0.45, v, pan=0.18,
                          send=0.18, stem="shime", idx=k)

    # --- bells ---
    add_temple_bell(mix, 0.0, P("E3"), 0.51, t60=4.2, send=0.55, pan=0.18)
    add_temple_bell(mix, 10 * bar, P("E3"), 0.60, t60=4.4, send=0.55, pan=-0.15)
    for b, m, g in [(0, E5, 0.24), (6, G5, 0.20), (10, B5, 0.23), (14, E5, 0.18),
                    (16, G5, 0.23), (19, E5, 0.20)]:
        add_glass_bell(mix, b * bar, m, g, t60=2.4, send=0.55, pan=0.3 if b % 4 == 0 else -0.3,
                       stem="bell", kind="rin")

    return mix, dict(bpm=BPM, bars=bars, key="E hirajoshi (Em / Cmaj7 vamp)", beat=beat,
                     bar=bar, target_rms=-15.2, wet_ratio=0.36, rt60=1.9, damp=0.33,
                     title="Vermilion Shrine")


# ---------------------------------------------------------------------------
# TRACK 3 — bamboo: "Bamboo Sea of Clouds"
#   96 BPM, 18 bars = 45.0 s, D major pentatonic (D E F# A B)
#   breathy flute melody, plucked shamisen/biwa, woodblock/rim clicks, soft bass,
#   wind chimes, airy pad
# ---------------------------------------------------------------------------


def build_bamboo():
    BPM = 96.0
    beat = 60.0 / BPM
    six = beat / 4.0
    bar = 4.0 * beat
    bars = 18
    L = int(round(bars * bar * SR))
    mix = Mix(L)
    rng = random.Random(303)

    D3, E3, Fs3, G3, A3, B3 = (P(x) for x in ("D3", "E3", "F#3", "G3", "A3", "B3"))
    D4, E4, Fs4, G4, A4, B4 = (P(x) for x in ("D4", "E4", "F#4", "G4", "A4", "B4"))
    D5, E5, Fs5, G5, A5, B5 = (P(x) for x in ("D5", "E5", "F#5", "G5", "A5", "B5"))
    D6 = P("D6")

    chords_pad = {
        "D": [D3, A3, E4, Fs4, A4],
        "Bm": [B3 - 12, Fs3, A3, D4, Fs4],
        "G": [G3 - 12, G3, A3, D4, B4],
        "As": [A3 - 12, E3, A3, D4, E4],
    }
    chord_slots = (["D", "D"] + ["D", "Bm", "G", "As"] + ["D", "Bm", "G", "As"]
                   + ["D", "G", "Bm", "As"] + ["D", "Bm", "G", "As"])
    roots = {"D": P("D2"), "Bm": P("B1"), "G": P("G1"), "As": P("A1")}

    # --- airy pad (warm saw + soft "cloud" choir in the second half) ---
    for b, cn in enumerate(chord_slots):
        sec = ("intro" if b < 2 else "A" if b < 6 else "A2" if b < 10 else
               "B" if b < 14 else "A2")
        if sec == "intro":
            g, kind = 0.0151, "saw"
        elif sec == "A":
            g, kind = 0.0180, "saw"
        elif sec == "A2":
            g, kind = 0.0204, "saw"
        else:
            g, kind = 0.0226, "saw_rich"
        add_pad(mix, S(b * bar), bar + 0.15, chords_pad[cn], kind=kind, gain=g,
                send=0.48, atk=0.35, rel=0.9, detunes=(-7.0, 0.0, 7.0),
                pans=(-0.65, 0.0, 0.65), stem="pad", rng=rng)
        if sec in ("B", "A2") and b >= 6:
            add_pad(mix, S(b * bar), bar + 0.2, chords_pad[cn][-3:], kind="choir",
                    gain=g * 1.5, send=0.55, atk=0.5, rel=1.0,
                    detunes=(-8.0, 8.0), pans=(-0.55, 0.55), stem="choir_pad", rng=rng)

    # --- biwa / shamisen pluck patterns ---
    D_A = [D4, None, Fs4, None, A4, None, D5, None, E5, None, Fs5, None, A5, None, Fs5, E5]
    D_B = [D4, Fs4, A4, D5, E5, D5, A4, Fs4, A4, D5, Fs5, A5, Fs5, D5, A4, Fs4]
    Bm_A = [B3, None, Fs4, None, B4, None, D5, None, E5, None, Fs5, None, D5, None, B4, None]
    Bm_B = [B3, Fs4, B4, D5, Fs5, D5, B4, Fs4, B4, D5, Fs5, A5, Fs5, D5, B4, Fs4]
    G_A = [G3, None, D4, None, G4, None, B4, None, D5, None, E5, None, D5, None, B4, A4]
    G_B = [G3, D4, G4, B4, D5, E5, D5, B4, G4, B4, D5, E5, Fs5, E5, D5, B4]
    As_A = [A3, None, E4, None, A4, None, D5, None, E5, None, Fs5, None, E5, None, D5, A4]
    As_B = [A3, E4, A4, D5, E5, Fs5, E5, D5, A4, D5, E5, Fs5, A5, Fs5, E5, D5]
    PAT = {
        "D": {"A": D_A, "B": D_B}, "Bm": {"A": Bm_A, "B": Bm_B},
        "G": {"A": G_A, "B": G_B}, "As": {"A": As_A, "B": As_B},
    }
    ks_biwa_A = dict(t60=0.85, bright=0.86, pick=0.15, click=0.30, damp=0.22)
    ks_biwa_B = dict(t60=0.55, bright=0.88, pick=0.15, click=0.28, damp=0.20)
    for b in range(bars):
        cn = chord_slots[b]
        if b == 0:
            continue
        if b == 1:
            # sparse intro plucks
            intro = [(0.0, D4), (2.0, A4), (3.0, Fs5), (3.5, E5)]
            schedule_melody_pluck(mix, rng, bar, beat, [(s, 1.0, m, 0.8 if i else 0.95)
                                  for i, (s, m) in enumerate(intro)], ks_biwa_A,
                                  gain=2.05, pan=-0.25, send=0.38, stem="biwa",
                                  max_ring=1.4, tail_beats=1.0)
            continue
        if b < 6:
            g = 1.60
            pat = PAT[cn]["A"]
            kw, ring = ks_biwa_A, 0.72
        elif b < 10:
            g = 1.72
            pat = PAT[cn]["A"]
            kw, ring = ks_biwa_A, 0.72
        elif b < 14:
            g = 2.00
            pat = PAT[cn]["B"]
            kw, ring = ks_biwa_B, 0.5
        else:
            g = 1.85
            pat = PAT[cn]["A"]
            kw, ring = ks_biwa_A, 0.72
        schedule_arp(mix, rng, b * bar, six, pat, kw, gain=g, pan=-0.26,
                     pan_alt=0.18, send=0.30, stem="biwa",
                     accents=[1.0, 0.6, 0.7, 0.62, 0.86, 0.6, 0.72, 0.64,
                              0.82, 0.6, 0.72, 0.64, 0.88, 0.64, 0.74, 0.68],
                     ring=ring)

    # --- breathy flute lead (shinobue-like, lighter than shrine) ---
    rows = []
    # A (bars 2-5)
    rows += [(2, 0, 1.0, Fs5, .9, None), (2, 1, 0.5, A5, .92, None), (2, 1.5, 0.5, B5, .96, None),
             (2, 2, 1.5, A5, .95, None), (2, 3.5, 0.5, Fs5, .86, None),
             (3, 4, 1.0, E5, .9, None), (3, 5, 0.5, Fs5, .86, None), (3, 5.5, 0.5, A5, .92, None),
             (3, 6, 1.0, Fs5, .92, None), (3, 7, 1.0, E5, .86, None),
             (4, 8, 0.5, D5, .86, None), (4, 8.5, 0.5, E5, .86, None), (4, 9, 1.0, Fs5, .92, None),
             (4, 10, 0.5, A5, .94, None), (4, 10.5, 0.5, B5, .98, None), (4, 11, 1.0, A5, .92, None),
             (5, 12, 0.5, Fs5, .86, None), (5, 12.5, 0.5, E5, .84, None),
             (5, 13, 1.5, D5, .9, None), (5, 14.5, 1.0, E5, .86, None)]
    # A2 (bars 6-9)
    rows += [(6, 0, 1.0, B5, .96, {"grace": (A5, 0.12)}), (6, 1, 0.5, A5, .88, None),
             (6, 1.5, 0.5, Fs5, .86, None), (6, 2, 1.0, A5, .92, None),
             (6, 3, 0.5, B5, .96, None), (6, 3.5, 0.5, A5, .88, None),
             (7, 4, 1.0, Fs5, .9, None), (7, 5, 0.5, E5, .86, None), (7, 5.5, 0.5, D5, .84, None),
             (7, 6, 1.0, E5, .88, None), (7, 7, 1.0, Fs5, .92, None),
             (8, 8, 1.0, B5, .98, None), (8, 9, 0.5, A5, .88, None), (8, 9.5, 0.5, B5, .96, None),
             (8, 10, 1.0, D6, 1.02, None), (8, 11, 0.5, B5, .92, None), (8, 11.5, 0.5, A5, .88, None),
             (9, 12, 1.0, Fs5, .92, None), (9, 13, 0.5, E5, .86, None),
             (9, 13.5, 0.5, Fs5, .88, None), (9, 14, 1.5, A5, .96, None)]
    # B (bars 10-13)
    rows += [(10, 0, 1.5, D6, 1.0, {"grace": (B5, 0.12)}), (10, 1.5, 0.5, B5, .92, None),
             (10, 2, 1.0, A5, .94, None), (10, 3, 1.0, Fs5, .9, None),
             (11, 4, 1.0, Fs5, .9, None), (11, 5, 1.0, A5, .94, None),
             (11, 6, 1.0, B5, .98, None), (11, 7, 1.0, A5, .92, None),
             (12, 8, 1.5, Fs5, .94, None), (12, 9.5, 0.5, E5, .86, None),
             (12, 10, 1.0, D5, .88, None), (12, 11, 1.0, E5, .9, None),
             (13, 12, 1.0, Fs5, .92, None), (13, 13, 1.0, A5, .95, None),
             (13, 14, 1.5, B5, .98, None)]
    # A' (bars 14-17)
    rows += [(14, 0, 1.0, Fs5, .92, {"grace": (E5, 0.12)}), (14, 1, 0.5, A5, .92, None),
             (14, 1.5, 0.5, B5, .98, None), (14, 2, 1.5, A5, .95, None),
             (14, 3.5, 0.5, Fs5, .88, None),
             (15, 4, 1.0, E5, .9, None), (15, 5, 0.5, Fs5, .88, None),
             (15, 5.5, 0.5, A5, .92, None), (15, 6, 1.0, Fs5, .92, None),
             (15, 7, 1.0, E5, .88, None),
             (16, 8, 0.5, D5, .86, None), (16, 8.5, 0.5, E5, .88, None),
             (16, 9, 1.0, Fs5, .92, None), (16, 10, 0.5, A5, .95, None),
             (16, 10.5, 0.5, B5, .98, None), (16, 11, 1.0, D6, 1.02, None),
             (17, 12, 1.0, B5, .96, None), (17, 13, 1.0, A5, .92, None),
             (17, 14, 1.5, D5, .9, None)]
    rows.sort(key=lambda r: (r[0], r[1]))
    flute_events = [(r[0] * 4 + r[1], r[2], r[3], r[4], r[5]) for r in rows]
    schedule_flute(mix, 0.0, beat, flute_events, gain=0.36, pan=0.05, send=0.40,
                   stem="flute", seed_base=3, legato=0.95, vib=0.20, breath=0.25,
                   atk=0.05, rel=0.10, scoop=-0.32, bright=0.62, swell=0.18)

    # --- soft bass ---
    for b in range(bars):
        if b == 0:
            continue
        cn = chord_slots[b]
        r = roots[cn]
        t_bar = b * bar
        ev = [(0.0, 1.8, r, 0.95), (2.0, 1.0, r, 0.72), (3.0, 0.9, r + 7, 0.78)]
        if b >= 10:
            ev.append((3.5, 0.45, r + 12, 0.6))
        if b == 1:
            ev = [(0.0, 2.0, r, 0.7)]
        for (bt, db_, m, v) in ev:
            buf = sine_bass(hz(m), db_ * beat * 0.96, atk=0.025, rel=0.09, h2=0.24,
                            h3=0.07, sustain=0.68, decay=0.8)
            mix.add(S(t_bar + bt * beat), buf, gain=0.27 * v, pan=0.0, send=0.08,
                    stem="bass")

    # --- light percussion ---
    rim_hi = [rim_hit(freq=1320.0, dur=0.07, seed=s, noise=0.45) for s in range(2)]
    rim_lo = [rim_hit(freq=980.0, dur=0.08, seed=10 + s, noise=0.4) for s in range(2)]
    wblk_hi = [woodblock_hit(freq=880.0, dur=0.12, seed=s) for s in range(2)]
    shak = [shaker_hit(dur=0.08, seed=s, decay=0.03, hp_cut=0.56) for s in range(3)]
    for b in range(bars):
        t_bar = b * bar
        if b == 0:
            rp = []
            sh_steps = []
        elif b == 1:
            rp = [(8, 0.45), (12, 0.5)]
            sh_steps = [0, 2, 4, 6, 8, 10, 12, 14]
        elif b < 6:  # A
            rp = [(4, 0.68), (12, 0.8)]
            if b % 2 == 1:
                rp.append((14, 0.34))
            sh_steps = [0, 2, 4, 6, 8, 10, 12, 14]
        elif b < 10:  # A2
            rp = [(4, 0.7), (12, 0.82), (15, 0.38)]
            sh_steps = [0, 2, 4, 6, 8, 10, 12, 14]
        elif b < 14:  # B
            rp = [(4, 0.82), (7, 0.48), (12, 0.86), (14, 0.54)]
            sh_steps = list(range(16))
        else:  # A'
            rp = [(4, 0.76), (10, 0.4), (12, 0.84), (15, 0.42)]
            sh_steps = [0, 2, 4, 6, 8, 10, 12, 14]
        for k, (st, v) in enumerate(rp):
            bank = rim_hi if k % 2 == 0 else rim_lo
            play_bank(mix, 0, bank, t_bar + st * six, 0.52, v, pan=0.30,
                      send=0.25, stem="rim", idx=k + b)
        if b >= 2 and b % 2 == 1:
            play_bank(mix, 0, wblk_hi, t_bar, 0.44, 0.6, pan=-0.34, send=0.26,
                      stem="wood", idx=b)
        for k, st in enumerate(sh_steps):
            if b < 10:
                v = 0.55 if st % 4 == 0 else 0.36
                g = 0.40
            else:
                v = 0.62 if st % 4 == 0 else (0.42 if st % 2 == 0 else 0.3)
                g = 0.45
            play_bank(mix, 0, shak, t_bar + st * six, g, v, pan=-0.38 if st % 2 else 0.38,
                      send=0.2, stem="shaker", idx=k + b)

    # --- wind chimes ---
    chime_p = [P("D6"), P("E6"), P("F#6"), P("A6"), P("B6"), P("D7")]
    add_chimes(mix, rng, 0.15, 2 * bar - 0.3, 10, chime_p, gain=0.675, send=0.6,
               stem="chimes", t60=(0.6, 1.15))
    add_chimes(mix, rng, 5 * bar + 1.5, 1.2, 3, chime_p, gain=0.45, send=0.6,
               stem="chimes", t60=(0.6, 1.1))
    add_chimes(mix, rng, 9 * bar + 1.4, 1.4, 4, chime_p, gain=0.50, send=0.6,
               stem="chimes", t60=(0.6, 1.1))
    add_chimes(mix, rng, 13 * bar + 1.2, 1.6, 5, chime_p, gain=0.54, send=0.6,
               stem="chimes", t60=(0.6, 1.1))
    add_chimes(mix, rng, 17 * bar + 1.6, 1.6, 4, chime_p, gain=0.50, send=0.6,
               stem="chimes", t60=(0.6, 1.1))

    return mix, dict(bpm=BPM, bars=bars, key="D major pentatonic", beat=beat, bar=bar,
                     target_rms=-15.8, wet_ratio=0.48, rt60=2.3, damp=0.30,
                     title="Bamboo Sea of Clouds")


# ---------------------------------------------------------------------------
# TRACK 4 — sanctum: "Moonmirror Sanctum"
#   92 BPM, 16 bars = 41.74 s, C# minor
#   low choir / pad, glassy bell motif, arpeggiated koto, sub pulse, sparse taiko
# ---------------------------------------------------------------------------


def build_sanctum():
    BPM = 92.0
    beat = 60.0 / BPM
    six = beat / 4.0
    bar = 4.0 * beat
    bars = 16
    L = int(round(bars * bar * SR))
    mix = Mix(L)
    rng = random.Random(404)

    CH = {
        "C#m": dict(low=[P("C#2"), P("G#2")], upper=[P("E4"), P("G#4"), P("C#5")],
                    choir=[P("C#3"), P("G#3"), P("C#4"), P("E4"), P("G#4")],
                    root=P("C#2"), shimmer=[P("G#5"), P("C#6")]),
        "A": dict(low=[P("A1"), P("E2")], upper=[P("C#4"), P("E4"), P("A4")],
                  choir=[P("A2"), P("E3"), P("A3"), P("C#4"), P("E4")],
                  root=P("A1"), shimmer=[P("E5"), P("A5")]),
        "F#m": dict(low=[P("F#1"), P("C#2")], upper=[P("F#4"), P("A4"), P("C#5")],
                    choir=[P("F#2"), P("C#3"), P("F#3"), P("A3"), P("C#4")],
                    root=P("F#1"), shimmer=[P("C#5"), P("F#5")]),
        "G#": dict(low=[P("G#1"), P("D#2")], upper=[P("D#4"), P("G#4"), P("C#5")],
                   choir=[P("G#2"), P("D#3"), P("G#3"), P("C#4"), P("D#4")],
                   root=P("G#1"), shimmer=[P("D#5"), P("G#5")]),
    }
    seq = ["C#m", "A", "F#m", "G#"] * 4
    # section by bar (zero-indexed): intro 0-1, A 2-5, B 6-9, A' 10-13, outro 14-15

    # --- low + upper choir pad ---
    for b, cn in enumerate(seq):
        c = CH[cn]
        if b < 2:
            gl, gu, gu_kind = 0.75, 0.50, "choir"
        elif b < 6:
            gl, gu, gu_kind = 1.0, 0.82, "choir"
        elif b < 10:
            gl, gu, gu_kind = 1.1, 1.02, "choir"
        elif b < 14:
            gl, gu, gu_kind = 1.22, 1.16, "choir"
        else:
            gl, gu, gu_kind = 0.85, 0.55, "choir"
        add_pad(mix, S(b * bar), bar + 0.12, c["low"], kind="choir_oh",
                gain=0.081 * gl, send=0.52, atk=0.36, rel=0.9,
                detunes=(-8.0, 8.0), pans=(-0.35, 0.35), stem="choir_low", rng=rng)
        add_pad(mix, S(b * bar), bar + 0.10, c["choir"], kind=gu_kind,
                gain=0.0432 * gu, send=0.55, atk=0.42, rel=0.95,
                detunes=(-9.0, 0.0, 9.0), pans=(-0.7, 0.0, 0.7),
                vib=(4.6, 0.085), stem="choir", rng=rng)
        if 6 <= b < 14:
            add_pad(mix, S(b * bar), bar + 0.15, c["shimmer"], kind="pad_air",
                    gain=0.029 * (0.85 if b < 10 else 1.0), send=0.65, atk=0.8,
                    rel=1.2, detunes=(-6.0, 6.0), pans=(-0.5, 0.5),
                    stem="shimmer", rng=rng)

    # --- glassy bell motif ---
    Gs5, C6s, E6, D6s = P("G#5"), P("C#6"), P("E6"), P("D#6")
    A5, Fs5 = P("A5"), P("F#5")
    M1 = [(0, Gs5, .95), (1, C6s, 1.0), (1.5, E6, .95), (2.5, D6s, .9), (3, C6s, .9),
          (4, E6, 1.0), (4.75, C6s, .85), (5.5, A5, .95), (6.5, C6s, .9), (7, E6, 1.0),
          (8, Fs5, .95), (8.5, A5, .85), (9, C6s, 1.0), (10, E6, .95), (10.5, D6s, .9),
          (11, C6s, .9), (12, D6s, .95), (13, C6s, .86), (13.5, Gs5, .86), (14.5, Gs5, .85)]
    M2 = [(0, C6s, 1.0), (1, E6, .98), (1.5, D6s, .9), (2, C6s, .95), (3, Gs5, .9),
          (4, A5, .95), (5, C6s, 1.0), (5.5, E6, .96), (6, D6s, .9), (6.5, C6s, .88),
          (7, A5, .92), (8, Fs5, .95), (9, A5, .9), (9.5, C6s, .98), (10, E6, 1.0),
          (11, D6s, .92), (12, Gs5, .92), (12.5, C6s, .95), (13, D6s, .95),
          (14, C6s, .95), (15, Gs5, .9)]
    schedule_bells(mix, 0.0 * bar, beat, [(1.5, Gs5, .7), (2.5, E6, .8), (3.5, C6s, .7)],
                   0.22, kind="glass", t60=2.8, send=0.58, rng=rng, seed_base=410)
    schedule_bells(mix, 1.0 * bar, beat, [(1, A5, .7), (2, C6s, .75), (3.5, E6, .8)],
                   0.22, kind="glass", t60=2.8, send=0.58, rng=rng, seed_base=420)
    schedule_bells(mix, 2 * bar, beat, M1, 0.30, kind="glass", t60=2.8, send=0.58,
                   rng=rng, seed_base=430)
    schedule_bells(mix, 6 * bar, beat, M2, 0.31, kind="glass", t60=2.8, send=0.58,
                   rng=rng, seed_base=460)
    schedule_bells(mix, 10 * bar, beat, M1, 0.32, kind="glass", t60=2.8, send=0.58,
                   rng=rng, seed_base=490)
    schedule_bells(mix, 14 * bar, beat, [(0, Gs5, .8), (1.5, C6s, .8), (3, E6, .85)],
                   0.22, kind="glass", t60=2.8, send=0.58, rng=rng, seed_base=520)
    schedule_bells(mix, 15 * bar, beat, [(0, A5, .8), (1.5, C6s, .8), (3, E6, .85),
                                         (3.5, D6s, .75)],
                   0.22, kind="glass", t60=2.8, send=0.58, rng=rng, seed_base=530)

    # --- arpeggiated koto ---
    c4s, d4s, e4, fs4, gs4, a3, a4, b4, c5s, d5s, e5, fs5, gs5 = (P(x) for x in
        ("C#4", "D#4", "E4", "F#4", "G#4", "A3", "A4", "B4", "C#5", "D#5", "E5", "F#5", "G#5"))
    gs3, fs3, a4 = P("G#3"), P("F#3"), P("A4")
    KP = {
        "C#m": [c4s, None, gs4, c5s, e5, None, d5s, c5s, gs4, None, c5s, d5s, e5, None, d5s, c5s],
        "A": [a3, None, e4, a4, c5s, None, b4, a4, e4, None, a4, c5s, e5, None, c5s, b4],
        "F#m": [fs3, None, c4s, fs4, a4, None, gs4, fs4, c4s, None, fs4, gs4, a4, None, gs4, fs4],
        "G#": [gs3, None, d4s, gs4, c5s, None, d5s, c5s, gs4, None, c5s, d5s, gs5, None, d5s, c5s],
    }
    ks_san = dict(t60=2.0, bright=0.55, pick=0.22, click=0.16, damp=0.27)
    acc_san = [1.0, 0.0, 0.64, 0.78, 0.88, 0.0, 0.64, 0.76, 0.78, 0.0, 0.66, 0.8,
               0.92, 0.0, 0.7, 0.8]
    sparse_steps = [0, 4, 8, 12]
    for b, cn in enumerate(seq):
        pat = KP[cn]
        if b < 2:
            p2 = [pat[i] if i in sparse_steps else None for i in range(16)]
            schedule_arp(mix, rng, b * bar, six, p2, ks_san, gain=0.68, pan=0.0,
                         pan_alt=0.28, send=0.4, stem="koto", accents=acc_san, ring=1.4)
        elif b < 10:
            g = 0.96 if b < 6 else 1.10
            schedule_arp(mix, rng, b * bar, six, pat, ks_san, gain=g, pan=0.0,
                         pan_alt=0.28, send=0.36, stem="koto", accents=acc_san, ring=1.15)
        else:
            schedule_arp(mix, rng, b * bar, six, pat, ks_san, gain=1.16, pan=0.0,
                         pan_alt=0.3, send=0.36, stem="koto", accents=acc_san, ring=1.15)
            if b >= 12:
                p_hi = [pat[i] + 12 if i in (0, 8) else None for i in range(16)]
                schedule_arp(mix, rng, b * bar, six, p_hi, ks_san, gain=0.85,
                             pan=0.32, send=0.42, stem="koto_hi", accents=acc_san, ring=1.1)

    # --- sub pulse ---
    for b, cn in enumerate(seq):
        c = CH[cn]
        root = c["root"]
        if b < 2:
            pulses = [(0, 0.68), (2, 0.5)]
        elif b < 6:
            pulses = [(0, 0.95), (2, 0.78)]
        elif b < 10:
            pulses = [(0, 1.0), (1, 0.52), (2, 0.84), (3, 0.58)]
        elif b < 14:
            pulses = [(0, 1.0), (1, 0.58), (2, 0.9), (3, 0.62), (3.5, 0.48)]
        else:
            pulses = [(0, 0.7), (2, 0.52)]
        for bt, v in pulses:
            buf = sine_bass(hz(root), beat * 0.82, atk=0.028, rel=0.12, h2=0.32,
                            h3=0.1, sustain=0.62, decay=0.6)
            mix.add(S(b * bar + bt * beat), buf, gain=0.306 * v, pan=0.0, send=0.05,
                    stem="sub")

    # --- sparse deep taiko ---
    deep = [taiko_hit(f0=56.0, dur=1.25, drop=0.45, noise=0.26, t60=0.8, snap=0.35,
                      drive=1.4, band=0.2, seed=s) for s in range(3)]
    tk_plan = {
        0: [(0, .55)], 1: [(2.5, .38)],
        2: [(0, .72), (2.5, .42)], 3: [(0, .7), (2.5, .4)],
        4: [(0, .78), (2.0, .36), (2.5, .46)],
        5: [(0, .82), (2.5, .48), (3.0, .42), (3.5, .55)],
        6: [(0, .9), (1.5, .38), (2.0, .52), (3.5, .46)],
        7: [(0, .88), (1.5, .38), (2.0, .52), (3.5, .46)],
        8: [(0, .9), (1.5, .4), (2.0, .54), (3.5, .48)],
        9: [(0, .92), (1.5, .4), (2.0, .55), (3.0, .5), (3.25, .6), (3.5, .72), (3.75, .85)],
        10: [(0, 1.0), (1.5, .42), (2.0, .72), (3.5, .5)],
        11: [(0, .96), (1.5, .42), (2.0, .7), (3.5, .5)],
        12: [(0, 1.0), (1.5, .44), (2.0, .74), (3.5, .52)],
        13: [(0, 1.0), (1.5, .45), (2.0, .75), (3.0, .55), (3.25, .68), (3.5, .82), (3.75, .94)],
        14: [(0, .8), (2.5, .4)], 15: [(0, .58), (2.5, .34)],
    }
    for b, hits in tk_plan.items():
        for k, (bt, v) in enumerate(hits):
            play_bank(mix, 0, deep, b * bar + bt * beat, 0.47, v, pan=0.0, send=0.3,
                      stem="taiko", idx=k + b)

    # --- distant temple bell ---
    add_temple_bell(mix, 0.0, P("C#3"), 0.40, t60=6.0, send=0.55, pan=0.15)
    add_temple_bell(mix, 6 * bar, P("C#3"), 0.46, t60=6.0, send=0.55, pan=-0.15)
    add_temple_bell(mix, 10 * bar, P("C#3"), 0.50, t60=6.0, send=0.55, pan=0.1)

    return mix, dict(bpm=BPM, bars=bars, key="C# minor", beat=beat, bar=bar,
                     target_rms=-15.4, wet_ratio=0.50, rt60=3.2, damp=0.27,
                     title="Moonmirror Sanctum")


# ---------------------------------------------------------------------------
# TRACK 5 — boss: "Guardian"
#   138 BPM, 24 bars = 41.74 s, D harmonic minor (D E F G A Bb C#)
#   big taiko pattern, shredded koto ostinato, low brass saw stabs, choir pad,
#   driving bass, bell accents
# ---------------------------------------------------------------------------


def build_boss():
    BPM = 138.0
    beat = 60.0 / BPM
    six = beat / 4.0
    bar = 4.0 * beat
    bars = 24
    L = int(round(bars * bar * SR))
    mix = Mix(L)
    rng = random.Random(505)

    CH = {
        "Dm": dict(brass=[P("D2"), P("A2"), P("D3"), P("F3")],
                   choir=[P("D3"), P("A3"), P("D4"), P("F4"), P("A4")],
                   root=P("D2")),
        "Bb": dict(brass=[P("Bb1"), P("F2"), P("Bb2"), P("D3")],
                   choir=[P("Bb2"), P("F3"), P("Bb3"), P("D4"), P("F4")],
                   root=P("Bb1")),
        "Gm": dict(brass=[P("G1"), P("D2"), P("G2"), P("Bb2")],
                   choir=[P("G2"), P("D3"), P("G3"), P("Bb3"), P("D4")],
                   root=P("G1")),
        "A": dict(brass=[P("A1"), P("E2"), P("A2"), P("C#3")],
                  choir=[P("A2"), P("E3"), P("A3"), P("C#4"), P("E4")],
                  root=P("A1")),
    }
    seq_names = ["Dm", "Bb"] + ["Dm", "Bb", "Gm", "A"] * 5 + ["Dm", "Bb"]
    assert len(seq_names) == bars

    # --- choir pad ---
    for b, cn in enumerate(seq_names):
        if b < 2:
            g = 0.62
        elif b < 10:
            g = 0.82
        elif b < 18:
            g = 0.98
        else:
            g = 1.04
        add_pad(mix, S(b * bar), bar + 0.06, CH[cn]["choir"], kind="choir",
                gain=0.021 * g, send=0.42, atk=0.10, rel=0.48,
                detunes=(-8.0, 0.0, 8.0), pans=(-0.7, 0.0, 0.7),
                vib=(4.8, 0.07), stem="choir", rng=rng)

    # --- shredded koto ostinato (16ths) ---
    D4, E4, F4, G4, A4, Bb4 = (P(x) for x in ("D4", "E4", "F4", "G4", "A4", "Bb4"))
    D5, G3, A3, Bb3, C4s = (P(x) for x in ("D5", "G3", "A3", "Bb3", "C#4"))
    Fs4 = P("F#4")
    K16 = {
        "Dm": [D4, D4, A4, D4, F4, D4, A4, D4, D5, D4, A4, D4, F4, D4, A4, E4],
        "Bb": [Bb3, Bb3, F4, Bb3, D4, Bb3, F4, Bb3, P("Bb4"), Bb3, F4, Bb3, D4,
               Bb3, F4, A3],
        "Gm": [G3, G3, D4, G3, Bb3, G3, D4, G3, G4, G3, D4, G3, Bb3, G3, D4, A3],
        "A": [A3, A3, E4, A3, C4s, A3, E4, A3, A4, A3, E4, A3, C4s, A3, E4, P("B3")],
    }
    ks_ost = dict(t60=0.52, bright=0.84, pick=0.14, click=0.26, damp=0.22)
    acc_ost = [1.0, 0.66, 0.80, 0.70, 0.9, 0.68, 0.8, 0.7,
               0.98, 0.68, 0.8, 0.7, 0.92, 0.7, 0.82, 0.76]
    for b, cn in enumerate(seq_names):
        pat = K16[cn]
        if b < 2:
            g, dbl, dg = 0.49, False, 0.0
        elif b < 10:
            g, dbl, dg = 0.72, False, 0.0
        elif b < 18:
            g, dbl, dg = 0.72, True, 0.53
        else:
            g, dbl, dg = 0.755, True, 0.65
        schedule_arp(mix, rng, b * bar, six, pat, ks_ost, gain=g, pan=-0.16,
                     pan_alt=0.22, send=0.22, stem="koto", accents=acc_ost, ring=0.48)
        if dbl:
            p_hi = [m + 12 for m in pat]
            schedule_arp(mix, rng, b * bar, six, p_hi, ks_ost, gain=g * dg, pan=0.34,
                         pan_alt=0.1, send=0.26, stem="koto_hi", accents=acc_ost, ring=0.42)

    # --- koto lead in B and A' ---
    p_d5, p_e5, p_f5, p_g5, p_a5 = D5, P("E5"), P("F5"), P("G5"), P("A5")
    b4m, bb4m, a4m, g4m, c5s = P("B4"), Bb4, A4, G4, P("C#5")
    ph1 = [(0.0, 0.75, p_d5, .95), (0.75, 0.25, p_f5, .85), (1.0, 0.5, p_e5, .9),
           (1.5, 0.5, p_d5, .86), (2.0, 1.0, a4m, .95), (3.0, 0.5, p_d5, .86),
           (3.5, 0.5, p_e5, .9),
           (4.0, 1.0, p_f5, 1.0), (5.0, 0.5, p_d5, .86), (5.5, 0.5, bb4m, .86),
           (6.0, 1.5, a4m, .95), (7.5, 0.5, p_d5, .86)]
    ph2 = [(0.0, 0.5, g4m, .9), (0.5, 0.5, bb4m, .86), (1.0, 1.0, p_d5, 1.0),
           (2.0, 0.5, p_e5, .9), (2.5, 0.5, p_d5, .86), (3.0, 0.5, bb4m, .86),
           (3.5, 0.5, a4m, .88),
           (4.0, 1.0, a4m, .95), (5.0, 0.5, c5s, .88), (5.5, 0.5, p_e5, .92),
           (6.0, 1.5, p_a5, 1.0), (7.5, 0.5, p_e5, .88)]
    ph3 = [(0.0, 1.0, p_a5, 1.0), (1.0, 0.5, p_g5, .9), (1.5, 0.5, p_f5, .88),
           (2.0, 1.0, p_e5, .95), (3.0, 0.5, p_f5, .88), (3.5, 0.5, p_g5, .92),
           (4.0, 1.0, p_a5, 1.0), (5.0, 0.5, p_a5, .86), (5.5, 0.5, p_g5, .88),
           (6.0, 1.0, p_f5, .94), (7.0, 1.0, p_d5, .95)]
    lead_B = ph1 + [(x[0] + 8, x[1], x[2], x[3]) for x in ph2] + \
        [(x[0] + 16, x[1], x[2], x[3]) for x in ph1] + \
        [(x[0] + 24, x[1], x[2], x[3]) for x in ph2]
    lead_A2 = ph1 + [(x[0] + 8, x[1], x[2], x[3]) for x in ph2] + \
        [(x[0] + 16, x[1], x[2], x[3]) for x in ph3]
    ks_lead = dict(t60=1.9, bright=0.66, pick=0.20, click=0.2, damp=0.25)
    schedule_melody_pluck(mix, rng, 10 * bar, beat, lead_B, ks_lead, gain=0.72,
                          pan=0.16, send=0.32, stem="koto_lead", max_ring=1.6,
                          tail_beats=1.0)
    schedule_melody_pluck(mix, rng, 18 * bar, beat, lead_A2, ks_lead, gain=0.745,
                          pan=0.16, send=0.32, stem="koto_lead", max_ring=1.6,
                          tail_beats=1.0)

    # --- driving bass (8th notes with octave / fifth jumps) ---
    bass_off = [0, 0, 12, 0, 0, 7, 12, 0]
    bass_vel = [1.0, 0.78, 0.92, 0.78, 0.96, 0.82, 0.94, 0.82]
    for b, cn in enumerate(seq_names):
        root = CH[cn]["root"]
        g_sec = 0.72 if b < 2 else (0.94 if b < 10 else 1.0)
        t_bar = b * bar
        for k in range(8):
            st = k * 2
            m = root + bass_off[k]
            v = bass_vel[k] * g_sec
            buf = wt_voice(hz(m), 0.165, 0.005, 0.035, kind="bass_saw", amp=1.0)
            mix.add(S(t_bar + st * six), buf, gain=0.062 * v, pan=0.0, send=0.03,
                    stem="bass")
            sb = sine_bass(hz(root if bass_off[k] >= 12 else m), 0.23, atk=0.006,
                           rel=0.04, h2=0.36, h3=0.12, sustain=0.78, drive=1.0)
            mix.add(S(t_bar + st * six), sb, gain=0.044 * v, pan=0.0, send=0.03,
                    stem="bass_sub")

    # --- low brass saw stabs ---
    rng_brass = random.Random(515)
    stab_plans = {
        "intro": [(0, 0.95, 4)],
        "A": [(0, 1.0, 2.4), (6, 0.85, 1.4), (8, 0.95, 2.4), (11, 0.8, 1.1), (14, 0.86, 1.4)],
        "B": [(0, 1.0, 3.0), (3, 0.76, 1.0), (6, 0.9, 1.5), (8, 0.96, 2.8),
              (11, 0.8, 1.1), (14, 0.86, 1.2), (15, 0.7, 0.8)],
        "A2": [(0, 1.0, 2.0), (2, 0.8, 0.9), (4, 0.9, 2.1), (6, 0.86, 1.2),
               (8, 1.0, 2.4), (11, 0.84, 1.1), (14, 0.9, 1.4)],
    }
    for b, cn in enumerate(seq_names):
        sec = "intro" if b < 2 else ("A" if b < 10 else "B" if b < 18 else "A2")
        c = CH[cn]
        t_bar = b * bar
        for k, (st, v, ln) in enumerate(stab_plans[sec]):
            if sec == "intro" and b == 1:
                v *= 0.75
            hold = max(0.03, ln * six * 0.78)
            add_pad(mix, S(t_bar + st * six), hold, c["brass"], kind="brass",
                    gain=0.060 * v, send=0.2, atk=0.009, rel=0.16,
                    detunes=(-8.0, 8.0), pans=(-0.42, 0.42), stem="brass",
                    rng=rng_brass)
            sb = sine_bass(hz(c["root"]), hold + 0.13, atk=0.006, rel=0.08,
                           h2=0.4, h3=0.16, sustain=0.8, drive=1.4)
            mix.add(S(t_bar + st * six), sb, gain=0.050 * v, pan=0.0, send=0.05,
                    stem="brass_sub")

    # --- taiko ensemble, shime, rim, shaker ---
    big = [taiko_hit(f0=62.0, dur=0.85, drop=0.62, noise=0.34, t60=0.55, snap=0.6,
                     drive=1.7, seed=s) for s in range(4)]
    low = [taiko_hit(f0=52.0, dur=0.95, drop=0.5, noise=0.24, t60=0.7, snap=0.38,
                     drive=1.6, seed=20 + s) for s in range(2)]
    shime = [shime_hit(f0=335.0, dur=0.18, t60=0.08, snap=0.85, seed=s) for s in range(3)]
    rim = [rim_hit(freq=1180.0, dur=0.075, seed=s, noise=0.55, t60=0.03) for s in range(2)]
    shak = [shaker_hit(dur=0.07, seed=s, decay=0.022, hp_cut=0.62) for s in range(3)]

    tk_A = [(0, 1.0), (3, 0.5), (6, 0.85), (8, 0.95), (11, 0.55), (14, 0.7)]
    tk_B = [(0, 1.0), (2, 0.38), (3, 0.5), (6, 0.85), (8, 0.95), (10, 0.42),
            (11, 0.55), (13, 0.45), (14, 0.72)]
    tk_A2 = [(0, 1.0), (2, 0.4), (3, 0.52), (6, 0.88), (8, 0.98), (10, 0.45),
             (11, 0.58), (14, 0.75), (15, 0.5)]
    sh_base = [0.55, 0.24, 0.45, 0.24, 0.80, 0.28, 0.50, 0.28,
               0.55, 0.24, 0.50, 0.26, 0.85, 0.30, 0.55, 0.36]
    sh_B = [0.60, 0.28, 0.50, 0.28, 0.85, 0.30, 0.55, 0.32,
            0.60, 0.28, 0.55, 0.30, 0.88, 0.34, 0.60, 0.45]
    for b in range(bars):
        sec = "intro" if b < 2 else ("A" if b < 10 else "B" if b < 18 else "A2")
        t_bar = b * bar
        # taiko
        if b < 2:
            tp = tk_A if b == 0 else tk_A[:-1] + [(14, 0.78), (15, 0.9)]
            tg = 0.82
            if b == 1:
                tp = tk_A
        elif b == 9 or b == 17 or b == 23:
            tp = (tk_A if b == 9 else tk_B if b == 17 else tk_A2)
            tg = 1.0
        else:
            tp = tk_A if sec == "A" else tk_B if sec == "B" else tk_A2
            tg = 0.94 if sec == "A" else 1.0
        for k, (st, v) in enumerate(tp):
            if b in (9, 17, 23) and st >= 12:
                continue
            play_bank(mix, 0, big, t_bar + st * six, 0.177 * tg, v, pan=0.0, send=0.2,
                      stem="taiko", idx=k + b)
            if v >= 0.8:
                play_bank(mix, 0, low, t_bar + st * six, 0.090 * tg, v, pan=0.0,
                          send=0.22, stem="taiko_low", idx=k + b)
        if b in (9, 17, 23):
            for k in range(4):
                st = 12 + k
                v = 0.55 + 0.13 * k
                play_bank(mix, 0, big, t_bar + st * six, 0.177, v, pan=0.0, send=0.2,
                          stem="taiko", idx=k)
                play_bank(mix, 0, low, t_bar + st * six, 0.090, v, pan=0.0, send=0.22,
                          stem="taiko_low", idx=k)
            for k in range(8):
                st = 12 + k * 0.5
                v = 0.35 + 0.07 * k
                play_bank(mix, 0, shime, t_bar + st * six, 0.28, v, pan=0.18, send=0.18,
                          stem="shime", idx=k)
            if b == 23:
                # extra taiko 32nds at the very end into the loop
                for k in range(4):
                    st = 14 + k * 0.5
                    play_bank(mix, 0, big, t_bar + st * six, 0.177, 0.6 + 0.1 * k,
                              pan=0.0, send=0.2, stem="taiko", idx=k + 2)
        # shime
        if sec == "intro":
            shp, shg = sh_base, (0.0 if b == 0 else 0.7)
        else:
            shp = sh_B if sec == "B" else sh_base
            shg = (0.9 if sec == "A" else 1.0)
        if shg > 0:
            for st in range(16):
                v = shp[st]
                if b in (9, 17, 23) and st >= 12:
                    continue
                if v > 0:
                    play_bank(mix, 0, shime, t_bar + st * six, 0.28 * shg, v,
                              pan=-0.14, send=0.16, stem="shime", idx=st + b)
        # rim / shaker
        if sec == "B":
            rp = [(4, 0.78), (7, 0.42), (12, 0.84), (15, 0.46)]
        elif sec == "A2":
            rp = [(4, 0.8), (7, 0.44), (10, 0.38), (12, 0.86), (14, 0.42), (15, 0.48)]
        elif sec == "A":
            rp = [(4, 0.76), (12, 0.82)]
        else:
            rp = [] if b == 0 else [(4, 0.62), (12, 0.7)]
        for k, (st, v) in enumerate(rp):
            play_bank(mix, 0, rim, t_bar + st * six, 0.42, v, pan=0.3, send=0.22,
                      stem="rim", idx=k + b)
        if sec in ("B", "A2") or (b == 1):
            hg = 0.30 if sec in ("B", "A2") else 0.28
            for k in range(8):
                v = 0.52 if k % 2 == 0 else 0.34
                play_bank(mix, 0, shak, t_bar + k * 2 * six, hg, v,
                          pan=0.38 if k % 2 else -0.38, send=0.18, stem="shaker",
                          idx=k + b)

    # --- bell accents ---
    add_temple_bell(mix, 0.0, P("D3"), 0.195, t60=4.6, send=0.5, pan=0.15)
    add_temple_bell(mix, 10 * bar, P("D3"), 0.228, t60=4.8, send=0.5, pan=-0.12)
    add_temple_bell(mix, 18 * bar, P("D3"), 0.217, t60=4.8, send=0.5, pan=0.12)
    for b, nm, g, kind in [(2, "D6", 0.087, "glass"), (6, "A5", 0.071, "glass"),
                           (10, "D6", 0.092, "glass"), (14, "D6", 0.076, "glass"),
                           (18, "A5", 0.087, "glass"), (22, "D6", 0.081, "glass")]:
        add_glass_bell(mix, b * bar, P(nm), g, t60=2.0, send=0.5,
                       pan=0.35 if (b // 4) % 2 else -0.35, stem="bell", kind=kind)
    for b in (10, 18):
        add_glass_bell(mix, b * bar, P("A5"), 0.35, t60=0.7, send=0.45, pan=-0.2,
                       stem="anvil", kind="anvil", seed=b)

    # --- risers into section changes (the last one wraps into the loop start) ---
    for (t_end, dur, g) in [(2 * bar, 0.75, 0.30), (10 * bar, 0.85, 0.28),
                            (18 * bar, 0.85, 0.30), (24 * bar, 0.9, 0.32)]:
        rb = noise_riser(dur, seed=int(t_end * 10))
        mix.add(S(t_end - dur), rb, gain=g, pan=0.0, send=0.35, stem="riser")

    return mix, dict(bpm=BPM, bars=bars, key="D harmonic minor", beat=beat, bar=bar,
                     target_rms=-14.4, wet_ratio=0.32, rt60=1.7, damp=0.30,
                     title="Guardian")


# ---------------------------------------------------------------------------
# TRACK 6 — boss_p2: "Enraged"
#   156 BPM, 26 bars = 40.0 s, C# harmonic minor (semitone down from boss)
#   double-time taiko / shime, urgent rising koto ostinato, dissonant high
#   strings, heavier sub, sharper brass stabs & metallic hits, risers
# ---------------------------------------------------------------------------


def build_boss_p2():
    BPM = 156.0
    beat = 60.0 / BPM
    six = beat / 4.0
    bar = 4.0 * beat
    bars = 26
    L = int(round(bars * bar * SR))
    mix = Mix(L)
    rng = random.Random(606)

    C3s, D3s, E3, F3s, G3s, A3, C4, D4s, E4, F4s, G4s, A4 = (P(x) for x in
        ("C#3", "D#3", "E3", "F#3", "G#3", "A3", "C4", "D#4", "E4", "F#4", "G#4", "A4"))
    C4s, C5, C5s, D5, D5s, E5, F5s, G5s, A5, B5, C6 = (P(x) for x in
        ("C#4", "C5", "C#5", "D5", "D#5", "E5", "F#5", "G#5", "A5", "B5", "C6"))
    G1s, F1s, A1, C2s = P("G#1"), P("F#1"), P("A1"), P("C#2")

    CH = {
        "C#m": dict(brass=[P("C#2"), P("G#2"), P("C#3"), P("E3")],
                    choir=[P("C#3"), P("G#3"), P("C#4"), P("E4"), P("G#4")],
                    low=[P("C#2"), P("G#2")], root=P("C#2"),
                    cluster=[P("C#5"), P("G#5"), P("D6")]),
        "A": dict(brass=[P("A1"), P("E2"), P("A2"), P("C#3")],
                  choir=[P("A2"), P("E3"), P("A3"), P("C#4"), P("E4")],
                  low=[P("A1"), P("E2")], root=P("A1"),
                  cluster=[P("A4"), P("E5"), P("A#5")]),
        "F#m": dict(brass=[P("F#1"), P("C#2"), P("F#2"), P("A2")],
                    choir=[P("F#2"), P("C#3"), P("F#3"), P("A3"), P("C#4")],
                    low=[P("F#1"), P("C#2")], root=P("F#1"),
                    cluster=[P("F#4"), P("C#5"), P("G5")]),
        "G#": dict(brass=[P("G#1"), P("D#2"), P("G#2"), P("C3")],
                   choir=[P("G#2"), P("D#3"), P("G#3"), P("C4"), P("D#4")],
                   low=[P("G#1"), P("D#2")], root=P("G#1"),
                   cluster=[P("G#4"), P("D#5"), P("A5")]),
    }
    seq_names = ["C#m", "A"] + ["C#m", "A", "F#m", "G#"] * 6
    assert len(seq_names) == bars

    # --- choir pads (full + low "oh") ---
    for b, cn in enumerate(seq_names):
        c = CH[cn]
        if b < 2:
            gu, gl = 0.66, 0.7
        elif b < 10:
            gu, gl = 0.9, 0.92
        elif b < 18:
            gu, gl = 1.0, 1.02
        else:
            gu, gl = 1.06, 1.08
        add_pad(mix, S(b * bar), bar + 0.05, c["choir"], kind="choir",
                gain=0.0237 * gu, send=0.40, atk=0.08, rel=0.42,
                detunes=(-9.0, 0.0, 9.0), pans=(-0.7, 0.0, 0.7),
                vib=(5.0, 0.075), stem="choir", rng=rng)
        add_pad(mix, S(b * bar), bar + 0.05, c["low"], kind="choir_oh",
                gain=0.042 * gl, send=0.35, atk=0.12, rel=0.45,
                detunes=(-7.0, 7.0), pans=(-0.35, 0.35), stem="choir_low", rng=rng)

    # --- dissonant high strings cluster (tremolo) ---
    for b, cn in enumerate(seq_names):
        if b < 2:
            continue
        c = CH[cn]
        g = 0.42 if b < 10 else (0.85 if b < 18 else 1.0)
        add_pad(mix, S(b * bar), bar + 0.02, c["cluster"], kind="strings_hi",
                gain=0.0525 * g, send=0.42, atk=0.10, rel=0.26,
                detunes=(-10.0, 10.0), pans=(-0.6, 0.6),
                trem=(11.5 + (b % 4) * 0.5, 0.55), stem="strings_hi", rng=rng)

    # --- urgent rising koto ostinato ---
    K16 = {
        "C#m": [C4s, E4, G4s, C5s, D5s, E5, G5s, C5s, E4, G4s, C5s, E5, F5s, G5s, B5, G5s],
        "A": [A3, C4s, E4, A4, P("B4"), C5s, E5, A5, C4s, E4, A4, C5s, E5, A5, B5, A5],
        "F#m": [F3s, A3, C4s, F4s, A4, C5s, E5, F5s, A3, C4s, F4s, A4, C5s, E5, F5s, A5],
        "G#": [G3s, C4, D4s, G4s, A4, C5, D5s, G5s, C4, D4s, G4s, C5, D5s, G5s, C6, G5s],
    }
    ks_ost = dict(t60=0.46, bright=0.86, pick=0.13, click=0.30, damp=0.20)
    acc_ost = [1.0, 0.66, 0.78, 0.82, 0.9, 0.68, 0.8, 0.88,
               0.98, 0.68, 0.8, 0.84, 0.92, 0.7, 0.84, 0.96]
    for b, cn in enumerate(seq_names):
        pat = K16[cn]
        if b < 2:
            g, dg = 0.74, 0.0
        elif b < 10:
            g, dg = 1.0, 0.0
        elif b < 18:
            g, dg = 1.0, 0.57
        else:
            g, dg = 1.06, 0.73
        schedule_arp(mix, rng, b * bar, six, pat, ks_ost, gain=g, pan=-0.22,
                     pan_alt=0.24, send=0.2, stem="koto", accents=acc_ost, ring=0.40)
        if dg > 0:
            p_hi = [m + 12 for m in pat]
            schedule_arp(mix, rng, b * bar, six, p_hi, ks_ost, gain=g * dg, pan=0.34,
                         pan_alt=0.1, send=0.24, stem="koto_hi", accents=acc_ost,
                         ring=0.36)

    # --- heavy sub / bass 8ths ---
    sub_off = [0, 0, 0, 12, 0, 0, 7, 0]
    sub_vel = [1.0, 0.72, 0.86, 0.8, 0.94, 0.74, 0.88, 0.78]
    for b, cn in enumerate(seq_names):
        c = CH[cn]
        root = c["root"]
        g_sec = 0.8 if b < 2 else (0.96 if b < 10 else 1.0)
        t_bar = b * bar
        for k in range(8):
            st = k * 2
            off = sub_off[k]
            m = root + off
            v = sub_vel[k] * g_sec
            sb = sine_bass(hz(m), 0.19, atk=0.005, rel=0.035, h2=0.5, h3=0.22,
                           h4=0.1, sustain=0.62, decay=0.34, drive=1.9)
            mix.add(S(t_bar + st * six), sb, gain=0.14 * v, pan=0.0, send=0.03,
                    stem="sub")
            if off >= 12:
                # keep weight underneath octave jumps
                sb2 = sine_bass(hz(root), 0.19, atk=0.005, rel=0.035, h2=0.3,
                                h3=0.1, sustain=0.7, drive=1.4)
                mix.add(S(t_bar + st * six), sb2, gain=0.066 * v, pan=0.0, send=0.03,
                        stem="sub")

    # --- sharper brass stabs ---
    rng_brass = random.Random(616)
    stabs = {
        "A": [(0, 1.0, 1.6), (3, 0.74, 0.9), (4, 0.9, 1.0), (6, 0.88, 1.4),
              (8, 1.0, 1.6), (11, 0.76, 0.9), (12, 0.92, 1.0), (14, 0.9, 1.4)],
        "B": [(0, 1.0, 1.4), (2, 0.8, 0.7), (4, 0.92, 1.0), (6, 0.9, 1.4),
              (8, 1.0, 1.4), (10, 0.82, 0.7), (12, 0.95, 1.0), (14, 0.92, 1.4),
              (15, 0.7, 0.6)],
        "A2": [(0, 1.0, 1.2), (1, 0.74, 0.6), (2, 0.85, 0.7), (4, 0.95, 1.0),
               (6, 0.92, 1.4), (8, 1.0, 1.2), (9, 0.74, 0.6), (10, 0.85, 0.7),
               (12, 0.95, 1.0), (14, 0.95, 1.4), (15, 0.75, 0.6)],
        "intro": [(0, 1.0, 2.2), (8, 0.85, 1.4)],
    }
    for b, cn in enumerate(seq_names):
        sec = "intro" if b < 2 else ("A" if b < 10 else "B" if b < 18 else "A2")
        c = CH[cn]
        t_bar = b * bar
        for k, (st, v, ln) in enumerate(stabs[sec]):
            if sec == "intro" and b == 1:
                v *= 0.8
            hold = max(0.022, ln * six * 0.7)
            add_pad(mix, S(t_bar + st * six), hold, c["brass"], kind="brass",
                    gain=0.070 * v, send=0.18, atk=0.006, rel=0.125,
                    detunes=(-10.0, 10.0), pans=(-0.45, 0.45), stem="brass",
                    rng=rng_brass)
            sb = sine_bass(hz(c["root"]), hold + 0.11, atk=0.005, rel=0.06,
                           h2=0.45, h3=0.2, sustain=0.8, drive=1.7)
            mix.add(S(t_bar + st * six), sb, gain=0.060 * v, pan=0.0, send=0.05,
                    stem="brass_sub")

    # --- double-time percussion ---
    big = [taiko_hit(f0=66.0, dur=0.72, drop=0.64, noise=0.36, t60=0.46, snap=0.72,
                     drive=1.9, seed=s) for s in range(4)]
    low = [taiko_hit(f0=55.0, dur=0.85, drop=0.5, noise=0.26, t60=0.6, snap=0.45,
                     drive=1.8, seed=30 + s) for s in range(2)]
    shime = [shime_hit(f0=365.0, dur=0.16, t60=0.068, snap=0.95, noise=0.62, seed=s)
             for s in range(3)]
    rim = [rim_hit(freq=1280.0, dur=0.06, t60=0.026, noise=0.62, seed=s) for s in range(2)]
    shak = [shaker_hit(dur=0.06, seed=s, decay=0.02, hp_cut=0.66) for s in range(3)]

    tk_A = [(0, 1.0), (2, 0.56), (4, 0.78), (6, 0.9), (8, 1.0), (10, 0.56), (12, 0.78),
            (14, 0.95), (15, 0.5)]
    tk_B = [(0, 1.0), (1, 0.4), (2, 0.58), (4, 0.8), (6, 0.92), (7, 0.45), (8, 1.0),
            (10, 0.58), (12, 0.82), (14, 0.95), (15, 0.56)]
    tk_A2 = [(0, 1.0), (1, 0.42), (2, 0.6), (3, 0.4), (4, 0.82), (6, 0.95), (7, 0.46),
             (8, 1.0), (9, 0.42), (10, 0.6), (11, 0.42), (12, 0.84), (14, 0.98), (15, 0.6)]
    sh_16 = [0.62, 0.30, 0.48, 0.30, 0.85, 0.30, 0.52, 0.32,
             0.62, 0.30, 0.50, 0.30, 0.88, 0.34, 0.56, 0.42]

    for b in range(bars):
        sec = "intro" if b < 2 else ("A" if b < 10 else "B" if b < 18 else "A2")
        t_bar = b * bar
        fill = b in (9, 17, 25)
        if b < 2:
            tp, tg = tk_A, 0.74
        elif sec == "A":
            tp, tg = tk_A, 0.94
        elif sec == "B":
            tp, tg = tk_B, 1.0
        else:
            tp, tg = tk_A2, 1.0
        # taiko 8th-heavy pattern
        for k, (st, v) in enumerate(tp):
            if fill and st >= 12:
                continue
            play_bank(mix, 0, big, t_bar + st * six, 0.178 * tg, v, pan=0.0, send=0.19,
                      stem="taiko", idx=k + b)
            if v >= 0.82:
                play_bank(mix, 0, low, t_bar + st * six, 0.099 * tg, v, pan=0.0,
                          send=0.2, stem="taiko_low", idx=k + b)
        if fill:
            for k in range(4):
                st = 12 + k
                v = 0.62 + 0.12 * k
                play_bank(mix, 0, big, t_bar + st * six, 0.178, v, pan=0.0, send=0.19,
                          stem="taiko", idx=k)
                play_bank(mix, 0, low, t_bar + st * six, 0.10, v, pan=0.0, send=0.2,
                          stem="taiko_low", idx=k)
            for k in range(8):
                st = 12 + k * 0.5
                v = 0.38 + 0.07 * k
                play_bank(mix, 0, shime, t_bar + st * six, 0.43, v, pan=0.18,
                          send=0.17, stem="shime", idx=k)
            if b == 25:
                for k in range(4):
                    st = 14 + k * 0.5
                    play_bank(mix, 0, big, t_bar + st * six, 0.178, 0.66 + 0.1 * k,
                              pan=0.0, send=0.19, stem="taiko", idx=k + 2)
        # shime 16ths (+ 32nd ghosts in B / A')
        shg = (0.0 if b == 0 else 0.62) if sec == "intro" else (0.92 if sec == "A" else 1.0)
        if shg > 0:
            for st in range(16):
                if fill and st >= 12:
                    continue
                v = sh_16[st]
                play_bank(mix, 0, shime, t_bar + st * six, 0.43 * shg, v,
                          pan=-0.14, send=0.15, stem="shime", idx=st + b)
                if sec in ("B", "A2") and st % 4 == 3 and not (fill and st >= 12):
                    play_bank(mix, 0, shime, t_bar + (st + 0.5) * six, 0.43 * shg,
                              v * 0.5, pan=0.12, send=0.15, stem="shime", idx=st + b + 1)
        # rim / sharp "ka"
        if sec == "B":
            rp = [(4, 0.82), (7, 0.5), (12, 0.86), (15, 0.56)]
        elif sec == "A2":
            rp = [(2, 0.46), (4, 0.84), (7, 0.52), (10, 0.5), (12, 0.88), (15, 0.58)]
        elif sec == "A":
            rp = [(4, 0.8), (12, 0.86)]
        else:
            rp = [] if b == 0 else [(4, 0.66), (12, 0.74)]
        for k, (st, v) in enumerate(rp):
            play_bank(mix, 0, rim, t_bar + st * six, 0.42, v, pan=0.3, send=0.22,
                      stem="rim", idx=k + b)
        # closed hat / shaker
        if sec in ("B", "A2") or b == 1:
            if sec == "A2":
                steps_h = [(k * 0.5, 0.5 if k % 4 == 0 else 0.3) for k in range(16)]
                hg = 0.30
            elif sec == "B":
                steps_h = [(k * 1.0, 0.52 if k % 2 == 0 else 0.34) for k in range(8)]
                hg = 0.33
            else:
                steps_h = [(k * 1.0, 0.5) for k in range(0, 16, 2)]
                hg = 0.28
            for k, (st, v) in enumerate(steps_h):
                play_bank(mix, 0, shak, t_bar + st * six, hg, v,
                          pan=0.38 if k % 2 else -0.38, send=0.16, stem="hat",
                          idx=k + b)

    # --- sharp hits & bells ---
    add_temple_bell(mix, 0.0, P("C#3"), 0.34, t60=4.4, send=0.45, pan=0.14)
    add_temple_bell(mix, 10 * bar, P("C#3"), 0.4, t60=4.4, send=0.45, pan=-0.12)
    add_temple_bell(mix, 18 * bar, P("C#3"), 0.42, t60=4.6, send=0.45, pan=0.12)
    for b, nm, kind, g in [(0, "C#6", "glass", 0.14), (2, "G#5", "glass", 0.15),
                           (10, "C#6", "glass", 0.17), (14, "G#5", "glass", 0.14),
                           (18, "C#6", "glass", 0.18), (22, "G#5", "glass", 0.15),
                           (2, "C#6", "anvil", 0.10), (10, "G#5", "anvil", 0.11),
                           (18, "C#6", "anvil", 0.12), (25, "G#5", "anvil", 0.10)]:
        add_glass_bell(mix, b * bar, P(nm), g, t60=1.6 if kind == "glass" else 0.55,
                       send=0.42, pan=0.34 if (b // 4) % 2 else -0.34, stem="bell",
                       kind=kind, seed=b)

    # --- risers at every section turn (and into the loop point) ---
    for (t_end, dur, g) in [(2 * bar, 0.7, 0.45), (10 * bar, 0.75, 0.42),
                            (18 * bar, 0.8, 0.475), (26 * bar, 0.8, 0.50)]:
        rb = noise_riser(dur, seed=int(t_end * 10) + 1)
        mix.add(S(t_end - dur), rb, gain=g, pan=0.0, send=0.35, stem="riser")

    return mix, dict(bpm=BPM, bars=bars, key="C# harmonic minor", beat=beat, bar=bar,
                     target_rms=-13.9, wet_ratio=0.30, rt60=1.5, damp=0.28,
                     title="Enraged")


# ---------------------------------------------------------------------------
# TRACK 7 — ending: "The Moon Remembers"
#   75 BPM, 14 bars = 44.8 s, D major
#   lush string pad, gentle koto arpeggio, bell melody, soft choir, warm bass
# ---------------------------------------------------------------------------


def build_ending():
    BPM = 75.0
    beat = 60.0 / BPM
    six = beat / 4.0
    bar = 4.0 * beat
    bars = 14
    L = int(round(bars * bar * SR))
    mix = Mix(L)
    rng = random.Random(707)

    CH = {
        "D": dict(pad=[P("D3"), P("A3"), P("E4"), P("F#4"), P("A4")],
                  choir=[P("A3"), P("D4"), P("F#4")],
                  root=P("D2"), shim=[P("A5"), P("D6")]),
        "Bm": dict(pad=[P("B2"), P("F#3"), P("A3"), P("D4"), P("F#4")],
                   choir=[P("B3"), P("D4"), P("F#4")],
                   root=P("B1"), shim=[P("F#5"), P("B5")]),
        "G": dict(pad=[P("G2"), P("D3"), P("F#3"), P("B3"), P("D4")],
                  choir=[P("B3"), P("D4"), P("F#4")],
                  root=P("G1"), shim=[P("B5"), P("D6")]),
        "As": dict(pad=[P("A2"), P("E3"), P("A3"), P("D4"), P("E4")],
                   choir=[P("A3"), P("D4"), P("E4")],
                   root=P("A1"), shim=[P("A5"), P("E6")]),
    }
    cycle = ["D", "Bm", "G", "As"]
    seq_names = ["D", "Bm"] + cycle * 3  # bars 0-1 intro, 2-5 A, 6-9 B, 10-13 A'
    assert len(seq_names) == bars

    # --- lush string pad ---
    for b, cn in enumerate(seq_names):
        if b < 2:
            g = 0.66
        elif b < 6:
            g = 1.0
        elif b < 10:
            g = 1.12
        else:
            g = 1.08
        add_pad(mix, S(b * bar), bar + 0.22, CH[cn]["pad"], kind="saw_rich",
                gain=0.029 * g, send=0.55, atk=0.72, rel=1.15,
                detunes=(-8.0, 0.0, 8.0), pans=(-0.7, 0.0, 0.7), stem="pad", rng=rng)
        if 6 <= b < 14:
            add_pad(mix, S(b * bar), bar + 0.25, CH[cn]["shim"], kind="pad_air",
                    gain=0.0285 * (0.9 if b < 10 else 1.0), send=0.65, atk=0.9,
                    rel=1.3, detunes=(-6.0, 6.0), pans=(-0.5, 0.5),
                    stem="shimmer", rng=rng)

    # --- soft choir (enters in A, opens up in B / A') ---
    for b, cn in enumerate(seq_names):
        if b < 2:
            continue
        g = 0.55 if b < 6 else (1.0 if b < 10 else 1.05)
        add_pad(mix, S(b * bar), bar + 0.18, CH[cn]["choir"], kind="choir",
                gain=0.0365 * g, send=0.55, atk=0.55, rel=1.0,
                detunes=(-8.0, 0.0, 8.0), pans=(-0.6, 0.0, 0.6),
                vib=(4.6, 0.08), stem="choir", rng=rng)

    # --- gentle koto arpeggio ---
    D4, E4, Fs4, G4, A4, B4 = (P(x) for x in ("D4", "E4", "F#4", "G4", "A4", "B4"))
    D5, E5, Fs5, G5, A5, B5 = (P(x) for x in ("D5", "E5", "F#5", "G5", "A5", "B5"))
    C5s, G3, B3, A3 = P("C#5"), P("G3"), P("B3"), P("A3")
    KP = {
        "D": [D4, None, A4, D5, Fs5, None, E5, D5, A4, None, D5, E5, A5, None, Fs5, E5],
        "Bm": [B3, None, Fs4, B4, D5, None, C5s, B4, Fs4, None, B4, C5s, D5, None, Fs5, D5],
        "G": [G3, None, D4, G4, B4, None, A4, G4, D4, None, G4, A4, B4, None, D5, B4],
        "As": [A3, None, E4, A4, D5, None, E5, D5, A4, None, D5, E5, A5, None, E5, D5],
    }
    ks_koto = dict(t60=2.6, bright=0.54, pick=0.23, click=0.13, damp=0.28)
    acc_k = [1.0, 0.0, 0.64, 0.8, 0.86, 0.0, 0.64, 0.78, 0.8, 0.0, 0.66, 0.8, 0.9, 0.0,
             0.68, 0.8]
    thin = [0, 3, 4, 7, 8, 11, 12, 15]
    for b, cn in enumerate(seq_names):
        pat = KP[cn]
        if b < 2:
            p2 = [pat[i] if i in thin else None for i in range(16)]
            schedule_arp(mix, rng, b * bar, six, p2, ks_koto, gain=0.66, pan=0.0,
                         pan_alt=0.28, send=0.42, stem="koto", accents=acc_k, ring=2.0)
        elif b < 6:
            schedule_arp(mix, rng, b * bar, six, pat, ks_koto, gain=1.02, pan=0.0,
                         pan_alt=0.28, send=0.38, stem="koto", accents=acc_k, ring=1.8)
        elif b < 10:
            schedule_arp(mix, rng, b * bar, six, pat, ks_koto, gain=0.96, pan=0.0,
                         pan_alt=0.28, send=0.4, stem="koto", accents=acc_k, ring=1.8)
        else:
            schedule_arp(mix, rng, b * bar, six, pat, ks_koto, gain=1.05, pan=0.0,
                         pan_alt=0.3, send=0.38, stem="koto", accents=acc_k, ring=1.8)
            p_hi = [pat[i] + 12 if i in (4, 12) else None for i in range(16)]
            schedule_arp(mix, rng, b * bar, six, p_hi, ks_koto, gain=0.90, pan=0.3,
                         send=0.45, stem="koto_hi", accents=acc_k, ring=1.6)

    # --- bell melody (celesta + soft glass halo) ---
    D6 = P("D6")
    mel = [
        # A (bars 2-5, beats 0..15)
        (0, 1.0, Fs5, .95), (1, 1.0, A5, .92), (2, 1.5, B5, 1.0), (3.5, 0.5, A5, .86),
        (4, 1.0, Fs5, .92), (5, 1.0, E5, .88), (6, 1.5, D5, .95), (7.5, 0.5, E5, .84),
        (8, 1.0, E5, .88), (9, 1.0, Fs5, .92), (10, 1.0, A5, .96), (11, 1.0, B5, 1.0),
        (12, 1.5, A5, .96), (13.5, 0.5, Fs5, .86), (14, 1.0, E5, .88),
        # B (bars 6-9, beats 16..31)
        (16, 1.0, A5, .94), (17, 1.0, B5, .98), (18, 1.5, D6, 1.02), (19.5, 0.5, B5, .9),
        (20, 1.0, A5, .94), (21, 1.0, Fs5, .9), (22, 1.0, E5, .88), (23, 1.0, D5, .9),
        (24, 1.0, G5, .92), (25, 1.0, B5, .96), (26, 1.0, A5, .94), (27, 1.0, Fs5, .9),
        (28, 1.0, E5, .9), (29, 1.0, Fs5, .92), (30, 2.0, A5, .98),
        # A' (bars 10-13, beats 32..47)
        (32, 1.0, Fs5, .95), (33, 1.0, A5, .92), (34, 1.5, B5, 1.0), (35.5, 0.5, A5, .86),
        (36, 1.0, Fs5, .92), (37, 1.0, E5, .88), (38, 1.5, D5, .95), (39.5, 0.5, E5, .84),
        (40, 1.0, E5, .88), (41, 1.0, Fs5, .92), (42, 1.0, A5, .96), (43, 1.0, B5, 1.0),
        (44, 1.5, A5, .96), (45.5, 0.5, Fs5, .86), (46, 0.75, E5, .86), (46.75, 1.25, D5, .92),
    ]
    schedule_bells(mix, 0.0, beat, [(x[0], x[2], x[3]) for x in mel], 0.304,
                   kind="celesta", t60=2.5, send=0.55, rng=rng, seed_base=710)
    # soft glass bell halo accents on B and A'
    schedule_bells(mix, 0.0, beat, [(18, D6, .7), (30, A5, .7), (34, B5, .6), (42, A5, .6),
                                    (44, A5, .65), (46.75, D5, .5)], 0.101,
                   kind="glass", t60=2.2, send=0.6, rng=rng, seed_base=740)

    # --- warm soft bass ---
    for b, cn in enumerate(seq_names):
        c = CH[cn]
        r = c["root"]
        t_bar = b * bar
        if b == 0:
            continue
        if b == 1:
            ev = [(0.0, 2.2, r, 0.62)]
        else:
            ev = [(0.0, 2.3, r, 0.92), (2.5, 1.3, r + 7, 0.7)]
            if b >= 6:
                ev.append((1.5, 0.9, r, 0.55))
        for (bt, db_, m, v) in ev:
            buf = sine_bass(hz(m), db_ * beat * 0.97, atk=0.035, rel=0.14, h2=0.26,
                            h3=0.08, sustain=0.7, decay=0.9)
            mix.add(S(t_bar + bt * beat), buf, gain=0.195 * v, pan=0.0, send=0.1,
                    stem="bass")

    # --- very soft low drum ---
    drum = [taiko_hit(f0=55.0, dur=1.1, drop=0.42, noise=0.2, t60=0.75, snap=0.25,
                      drive=1.2, band=0.2, seed=s) for s in range(2)]
    for (b, bt, v) in [(2, 0.0, 0.6), (6, 0.0, 0.66), (6, 2.5, 0.32), (10, 0.0, 0.7),
                       (10, 2.5, 0.34), (13, 2.5, 0.3)]:
        play_bank(mix, 0, drum, b * bar + bt * beat, 0.445, v, pan=0.0, send=0.3,
                  stem="drum", idx=b)

    # --- temple bell + wind chimes ---
    add_temple_bell(mix, 0.0, P("D3"), 0.405, t60=5.8, send=0.55, pan=0.15)
    add_temple_bell(mix, 10 * bar, P("D3"), 0.432, t60=5.8, send=0.55, pan=-0.15)
    chime_p = [P("D6"), P("E6"), P("F#6"), P("A6"), P("B6"), P("D7")]
    add_chimes(mix, rng, 0.2, 2 * bar - 0.4, 9, chime_p, gain=0.56, send=0.6,
               stem="chimes", t60=(0.6, 1.2))
    add_chimes(mix, rng, 5 * bar + 1.5, 1.5, 3, chime_p, gain=0.42, send=0.6,
               stem="chimes", t60=(0.6, 1.1))
    add_chimes(mix, rng, 9 * bar + 1.2, 1.6, 4, chime_p, gain=0.47, send=0.6,
               stem="chimes", t60=(0.6, 1.1))
    add_chimes(mix, rng, 13 * bar + 1.4, 1.6, 4, chime_p, gain=0.47, send=0.6,
               stem="chimes", t60=(0.6, 1.1))

    return mix, dict(bpm=BPM, bars=bars, key="D major", beat=beat, bar=bar,
                     target_rms=-15.8, wet_ratio=0.52, rt60=2.8, damp=0.29,
                     title="The Moon Remembers")


# ---------------------------------------------------------------------------
# Registry / driver
# ---------------------------------------------------------------------------

TRACKS = {
    "title": build_title,
    "shrine": build_shrine,
    "bamboo": build_bamboo,
    "sanctum": build_sanctum,
    "boss": build_boss,
    "boss_p2": build_boss_p2,
    "ending": build_ending,
}


def _render_one(name):
    t0 = time.time()
    builder = TRACKS[name]
    mix, info = builder()
    L = mix.n
    dl, dr, minfo = master_finish(
        mix, info, target_rms_db=info["target_rms"],
        wet_ratio=info["wet_ratio"], rt60=info["rt60"], damp=info["damp"])
    out_path = os.path.join(OUT_DIR, name + ".wav")
    write_wav(out_path, dl, dr)
    an = analyze_wav(out_path)
    # stem levels relative to total dry bus RMS (both channels)
    dry_rms = math.sqrt(sum(mix.energy.values()) / (2.0 * L))
    stems = {}
    for k, e in sorted(mix.energy.items(), key=lambda kv: -kv[1]):
        stems[k] = round(db(math.sqrt(e / (2.0 * L))) - db(dry_rms), 2)
    an.update({
        "name": name, "title": info["title"], "bpm": info["bpm"],
        "bars": info["bars"], "key": info["key"],
        "target_rms_dbfs": info["target_rms"],
        "master": {k: (round(v, 4) if isinstance(v, float) else v)
                   for k, v in minfo.items()},
        "stems_db_rel_dry": stems,
        "render_s": round(time.time() - t0, 1),
    })
    return name, an


def main(argv):
    args = argv[1:]
    jobs = None
    report_path = None
    names = []
    i = 0
    while i < len(args):
        a = args[i]
        if a == "--jobs":
            jobs = int(args[i + 1])
            i += 2
        elif a == "--report":
            report_path = args[i + 1]
            i += 2
        elif a in ("-h", "--help"):
            print(__doc__)
            return 0
        else:
            names.append(a)
            i += 1
    if not names:
        names = list(TRACKS.keys())
    for n in names:
        if n not in TRACKS:
            print("unknown track:", n, file=sys.stderr)
            return 2
    os.makedirs(OUT_DIR, exist_ok=True)
    t0 = time.time()
    results = {}
    if jobs == 1 or len(names) == 1:
        for n in names:
            _, an = _render_one(n)
            results[n] = an
            _print_row(an)
    else:
        procs = jobs if jobs else min(len(names), os.cpu_count() or 1)
        with mp.get_context("spawn").Pool(processes=procs) as pool:
            for n, an in pool.imap_unordered(_render_one, names):
                results[n] = an
                _print_row(an)
    print("\nDone in %.1fs" % (time.time() - t0))
    order = [n for n in TRACKS if n in results]
    if report_path:
        with open(report_path, "w") as f:
            json.dump({n: results[n] for n in order}, f, indent=2)
        print("report written:", report_path)
    return 0


def _print_row(an):
    b = an["band_pct"]
    bands = " ".join("%s=%.0f" % (k.split("<")[0].split(">")[0][:5], b[k])
                     for k in b)
    print("[%-7s] %6.2fs  peak %6.2f  rms %6.2f  seam/local %.2f  lim %4.1f%%  "
          "bands %s  (%.1fs)"
          % (an["name"], an["duration"], an["peak_dbfs"], an["rms_dbfs"],
             an["seam_jump_vs_local_median"], an["master"].get("limited_pct", 0.0),
             bands, an["render_s"]))


if __name__ == "__main__":
    sys.exit(main(sys.argv))
