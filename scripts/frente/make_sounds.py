#!/usr/bin/env python3
"""Synthesise the Frente Orbital sound effects into resources/sounds/effects:
nuclear alarm siren, railgun charge / shot / impact and the MIRV warhead
explosion. Needs numpy and ffmpeg.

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


# --- Nuclear alarm: air-raid siren, two rise/fall cycles ---
t = times(4.2)
ph = (t % 2.1) / 2.1
f = 320 + 600 * np.where(ph < 0.55, (ph / 0.55) ** 0.7, (1 - (ph - 0.55) / 0.45) ** 1.3)
phase = 2 * np.pi * np.cumsum(f) / SR
s = (np.sin(phase) + 0.45 * np.sin(3 * phase) + 0.25 * np.sin(5 * phase)
     + 0.12 * np.sin(7 * phase)) + 0.5 * np.sin(phase * 1.006 + 0.3)
env = np.minimum(1, t / 0.25) * np.minimum(1, (4.2 - t) / 0.5)
save("nuclear-alarm", room(s) * env)

# --- Railgun charge: 10 s capacitor whine rising in pitch, with crackles ---
T = 10.0
t = times(T)
p = t / T
f = 120 + 2600 * p ** 2.2
whine = tone(f) + 0.35 * tone(f * 1.5) + 0.2 * tone(f * 2.01)
hum = tone(np.full_like(t, 50)) * 0.6 + tone(np.full_like(t, 100)) * 0.3
pulse = 0.6 + 0.4 * np.sign(np.sin(2 * np.pi * np.cumsum(2 + 14 * p) / SR))
noise = rng.standard_normal(len(t))
sparks = (rng.random(len(t)) < (0.0004 + 0.004 * p ** 2)).astype(float)
crackle = np.convolve(sparks, np.exp(-np.arange(300) / 40), "same") * noise
s = (whine * (0.15 + 0.85 * p ** 1.5) * pulse + hum * (0.5 + 0.5 * p)
     + crackle * (0.3 + 1.2 * p))
env = np.minimum(1, t / 0.4) * np.minimum(1, (T - t) / 0.05)
save("railgun-charge", s * env, 0.7)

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

for name in ["nuclear-alarm", "railgun-charge", "railgun-shot", "railgun-impact", "mirv-hit"]:
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", str(TMP / f"{name}.wav"),
         "-codec:a", "libmp3lame", "-b:a", "128k", str(OUT / f"{name}.mp3")],
        check=True,
    )
    print("wrote", OUT / f"{name}.mp3")
