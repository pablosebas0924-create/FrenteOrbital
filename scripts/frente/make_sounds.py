#!/usr/bin/env python3
"""Synthesise the Frente Orbital sound effects into resources/sounds/effects:
one civil-defence siren per weapon (atom, hydrogen, MIRV, railgun), railgun
charge / shot / impact, the MIRV warhead explosion, the pulse shield and
storm thunder. All original. Needs numpy and ffmpeg.

Usage: python3 scripts/frente/make_sounds.py
"""
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "resources" / "sounds" / "effects"
TMP = Path(tempfile.mkdtemp())
SR = 44100
rng = np.random.default_rng(7)


def save(name, x, peak=0.85):
    x = x / max(1e-9, np.max(np.abs(x))) * peak
    st = np.stack([x, x], axis=1)
    data = (st * 32767).astype(np.int16)
    with wave.open(str(TMP / f"{name}.wav"), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())


def times(seconds):
    return np.arange(int(SR * seconds)) / SR


def tone(freq):
    return np.sin(2 * np.pi * np.cumsum(freq) / SR)


def lowpass(x, taps):
    k = np.exp(-np.arange(taps * 5) / taps)
    k /= k.sum()
    return np.convolve(x, k, "same")


def room(s, taps=((0.043, 0.35), (0.071, 0.25), (0.113, 0.18), (0.17, 0.12))):
    out = s.copy()
    for d, g in taps:
        n = int(d * SR)
        out[n:] += g * s[:-n]
    return out


def boom(seconds, f0, decay, rumble_decay, crack_decay, rumble_taps):
    """A blast: noise crack, pitched-down thump and low-passed rumble."""
    t = times(seconds)
    noise = rng.standard_normal(len(t))
    crack = noise * np.exp(-t / crack_decay)
    thump = tone(f0 * np.exp(-t / 0.4) + 25) * np.exp(-t / decay)
    rumble = lowpass(noise, rumble_taps) * np.exp(-t / rumble_decay) * 6
    env = np.minimum(1, (seconds - t) / 0.4)
    return (0.8 * crack + 1.4 * thump + rumble) * env


def siren(t, f, rotors=((1.0, 0.0), (1.006, 0.3)), harmonics=(1, 0.45, 0.25, 0.12)):
    """A mechanical siren: a rotor chopping air gives odd harmonics; two
    slightly detuned rotors beat against each other."""
    out = np.zeros_like(t)
    for ratio, off in rotors:
        phase = 2 * np.pi * np.cumsum(f * ratio) / SR + off
        for k, g in enumerate(harmonics):
            out += g * np.sin((2 * k + 1) * phase)
    return out


def fade(t, total, attack=0.2, release=0.5):
    return np.minimum(1, t / attack) * np.minimum(1, (total - t) / release)


# Civil-defence sirens, one per weapon so players hear what is coming.
# All original syntheses, inspired by how real warning sirens sound.

# --- Atom bomb: one short wail, moderate pitch (the mildest) ---
T = 3.2
t = times(T)
ph = t / T
f = 300 + 420 * np.where(ph < 0.5, (ph / 0.5) ** 0.7, (1 - (ph - 0.5) / 0.5) ** 1.4)
save("siren-atom", room(siren(t, f, harmonics=(1, 0.3, 0.12))) * fade(t, T), 0.6)

# --- Hydrogen bomb: long, deep, slow wail with a heavy rotor beat ---
T = 6.5
t = times(T)
ph = (t % 3.25) / 3.25
f = 170 + 300 * np.where(ph < 0.6, (ph / 0.6) ** 0.6, (1 - (ph - 0.6) / 0.4) ** 1.2)
s = siren(t, f, rotors=((1.0, 0.0), (1.012, 0.7), (0.5, 0.2)))
rumble = lowpass(rng.standard_normal(len(t)), 300) * 3
save("siren-hydrogen", room(s + rumble) * fade(t, T, 0.4, 0.8), 0.8)

# --- MIRV: the most urgent — fast high "whoops", harsh and doubled ---
T = 5.0
t = times(T)
ph = (t % 0.42) / 0.42
f = 520 + 900 * ph ** 0.8
s = siren(t, f, rotors=((1.0, 0.0), (1.5, 0.4)), harmonics=(1, 0.6, 0.4, 0.3))
s *= 0.6 + 0.4 * (np.sin(2 * np.pi * 9 * t) > 0)
save("siren-mirv", room(s) * fade(t, T, 0.05, 0.4), 0.95)

# --- Railgun: electronic alert — two-tone pulses over a rising sweep ---
T = 3.6
t = times(T)
two_tone = np.where((t * 4) % 2 < 1, 880, 660)
beeps = np.sign(np.sin(2 * np.pi * np.cumsum(two_tone) / SR)) * 0.5
beeps *= (t * 8) % 2 < 1.5
sweep = tone(200 + 1800 * (t / T) ** 2) * 0.5
save("siren-railgun", room(beeps + sweep) * fade(t, T, 0.05, 0.3), 0.75)

# --- Railgun charge (10 s), in the style of the big naval railgun in the
# films: a turbine spinning up, a throbbing electric "wub" that speeds up,
# a capacitor whine climbing into a scream, crackles, and a lock-on
# chirp at the very end before the shot.
T = 10.0
t = times(T)
p = t / T
spin = 60 + 1400 * p ** 1.8
turbine = (tone(spin) + 0.5 * tone(spin * 2.02) + 0.3 * tone(spin * 3.01)) * 0.35
wub_rate = 1.5 + 26 * p ** 2
wub = 0.55 + 0.45 * np.sin(2 * np.pi * np.cumsum(wub_rate) / SR)
cap = tone(2200 + 4200 * p ** 2.5) * (p ** 2.2) * 0.45
sub = tone(38 + 40 * p) * (0.4 + 0.6 * p)
noise = rng.standard_normal(len(t))
sparks = (rng.random(len(t)) < (0.0003 + 0.006 * p ** 2.5)).astype(float)
crackle = np.convolve(sparks, np.exp(-np.arange(260) / 30), "same") * noise
lock = np.zeros_like(t)
for start in (9.15, 9.35, 9.55):
    m = (t >= start) & (t < start + 0.09)
    lock[m] = np.sign(np.sin(2 * np.pi * 1760 * t[m])) * 0.5
s = (turbine * wub + cap + sub * 0.8 + crackle * (0.25 + 1.3 * p)) * (0.2 + 0.8 * p ** 1.2)
s += lock
save("railgun-charge", room(s) * fade(t, T, 0.5, 0.04), 0.75)

# --- Pulse shield: energy "whoomp" with a shimmering ring ---
T = 1.8
t = times(T)
whoomp = tone(700 * np.exp(-t / 0.18) + 90) * np.exp(-t / 0.5)
shimmer = tone(1400 + 300 * np.sin(2 * np.pi * 11 * t)) * np.exp(-t / 0.7) * 0.35
ring = tone(np.full_like(t, 523.25)) * np.exp(-t / 0.9) * 0.25
save("pulse-shield", room(whoomp + shimmer + ring) * fade(t, T, 0.01, 0.3), 0.8)

# --- Storm: rolling thunder ---
T = 4.0
t = times(T)
noise = rng.standard_normal(len(t))
rolls = sum(np.exp(-np.maximum(0, t - d) / 0.6) * (t >= d) for d in (0.0, 0.7, 1.6))
thunder = lowpass(noise, 140) * rolls * 6 + noise * np.exp(-t / 0.05) * 0.6
save("storm-thunder", room(thunder) * fade(t, T, 0.01, 0.8), 0.8)

# --- Railgun shot: hard electric crack + zap + boom (no charge) ---
t = times(1.6)
noise = rng.standard_normal(len(t))
crack = noise * np.exp(-t / 0.02)
fz = 2600 * np.exp(-t / 0.08) + 90
zap = np.sign(np.sin(2 * np.pi * np.cumsum(fz) / SR)) * np.exp(-t / 0.18) * 0.6
thump = tone(55 * np.exp(-t / 0.6) + 30) * np.exp(-t / 0.45) * 1.3
rumble = lowpass(noise, 80) * np.exp(-t / 0.6) * 4
s = 1.3 * crack + zap + thump + rumble
save("railgun-shot", room(s) * np.minimum(1, (1.6 - t) / 0.3))

# --- Railgun impact: big electric blast with buzzing aftershocks ---
t = times(3.5)
b = boom(3.5, 70, 0.9, 1.1, 0.05, 120)
buzz = np.sign(np.sin(2 * np.pi * np.cumsum(60 + 40 * np.sin(2 * np.pi * 7 * t)) / SR))
buzz *= np.exp(-t / 0.9) * (0.5 + 0.5 * np.sin(2 * np.pi * 13 * t) ** 2) * 0.35
save("railgun-impact", room(b + buzz))

# --- MIRV warhead: short, sharp blast (many of these land in a row) ---
save("mirv-hit", room(boom(1.4, 110, 0.25, 0.35, 0.03, 40)))

for name in [
    "siren-atom",
    "siren-hydrogen",
    "siren-mirv",
    "siren-railgun",
    "railgun-charge",
    "railgun-shot",
    "railgun-impact",
    "mirv-hit",
    "pulse-shield",
    "storm-thunder",
]:
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", str(TMP / f"{name}.wav"),
         "-codec:a", "libmp3lame", "-b:a", "128k", str(OUT / f"{name}.mp3")],
        check=True,
    )
    print("wrote", OUT / f"{name}.mp3")
