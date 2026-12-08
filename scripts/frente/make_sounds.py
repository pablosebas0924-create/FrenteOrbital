#!/usr/bin/env python3
"""Synthesise the Frente Orbital sound effects (nuclear alarm siren and the
railgun shot) into resources/sounds/effects/*.mp3. Needs numpy and ffmpeg.

Usage: python3 scripts/frente/make_sounds.py
"""
import subprocess
import tempfile
from pathlib import Path

import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "resources" / "sounds" / "effects"
TMP = Path(tempfile.mkdtemp())
SR=44100
def save(name, x):
    x = x / max(1e-9, np.max(np.abs(x))) * 0.85
    st = np.stack([x, x], axis=1)
    data = (st * 32767).astype(np.int16)
    with wave.open(str(TMP / name), 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(data.tobytes())
rng = np.random.default_rng(7)

# --- Nuclear alarm: classic air-raid siren, two rise/fall cycles, ~4 s ---
T=4.2; t=np.arange(int(SR*T))/SR
# pitch sweeps 300 -> 900 Hz and back, twice
cycle = 2.1
ph = (t % cycle)/cycle
f = 320 + 600*np.where(ph<0.55, (ph/0.55)**0.7, (1-(ph-0.55)/0.45)**1.3)
phase = 2*np.pi*np.cumsum(f)/SR
# siren timbre: odd harmonics (rotor) + slight chorus
sig = (np.sin(phase) + 0.45*np.sin(3*phase) + 0.25*np.sin(5*phase) + 0.12*np.sin(7*phase))
sig2 = np.sin(phase*1.006 + 0.3)
s = sig + 0.5*sig2
env = np.minimum(1, t/0.25) * np.minimum(1, (T-t)/0.5)
# a bit of room
rev = np.zeros_like(s)
for d,g in [(0.043,0.35),(0.071,0.25),(0.113,0.18),(0.17,0.12)]:
    n=int(d*SR); rev[n:] += g*s[:-n]
save('nuclear-alarm.wav', (s+rev)*env)

# --- Railgun shot: capacitor charge whine, then a hard electric crack + boom ---
T=2.2; t=np.arange(int(SR*T))/SR
charge_end=0.75
fc = 400 + 3800*(np.clip(t/charge_end,0,1)**2)
ch = np.sin(2*np.pi*np.cumsum(fc)/SR) * np.clip(t/charge_end,0,1)**1.5 * (t<charge_end)
ch += 0.3*np.sin(2*np.pi*np.cumsum(fc*1.5)/SR) * (t<charge_end) * np.clip(t/charge_end,0,1)**2
tt = t-charge_end
after = tt>=0
noise = rng.standard_normal(len(t))
crack = noise*np.exp(-np.maximum(tt,0)/0.025)*after
# electric zap: fast descending tone with buzz
fz = 2500*np.exp(-np.maximum(tt,0)/0.08)+90
zap = np.sign(np.sin(2*np.pi*np.cumsum(fz)/SR))*np.exp(-np.maximum(tt,0)/0.18)*after*0.6
# low boom
boom = np.sin(2*np.pi*np.cumsum(55*np.exp(-np.maximum(tt,0)/0.6)+30)/SR)*np.exp(-np.maximum(tt,0)/0.45)*after*1.3
# lowpassed rumble
k = np.exp(-np.arange(400)/80.0); k/=k.sum()
rumble = np.convolve(noise, k, 'same')*np.exp(-np.maximum(tt,0)/0.7)*after*4
s = 0.5*ch + 1.2*crack + zap + boom + rumble
env = np.minimum(1, (T-t)/0.3)
save('railgun-shot.wav', s*env)

for name in ["nuclear-alarm", "railgun-shot"]:
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", str(TMP / f"{name}.wav"),
         "-codec:a", "libmp3lame", "-b:a", "128k", str(OUT / f"{name}.mp3")],
        check=True,
    )
    print("wrote", OUT / f"{name}.mp3")
