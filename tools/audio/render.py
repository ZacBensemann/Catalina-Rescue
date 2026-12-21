"""Render the two game cues with NumPy, SciPy and a local VSCO sample bank.

Run python tools/audio/render.py [overture|action] from the repository root.
events() yields (part, quarter beat, duration in beats, MIDI pitch or None,
MIDI velocity, optional pan from -1 to 1). Reverb and note tails wrap to zero.
"""
import importlib
import json
from functools import lru_cache
from pathlib import Path
import sys

import numpy as np
from scipy import signal
from scipy.io import wavfile

RATE = 44100
OUT = Path(__file__).resolve().parents[2] / "screenshots"
BANK = OUT / "orchestra"
TITLES = {"overture": "FirstLight", "action": "Soundings"}
# Relative section balance and stage placement.
SECTIONS = {
    "strings": (.76, -.30), "short": (.77, -.15),
    "horn": (1.16, -.20), "trumpet": (.92, .24),
    "bass": (1.04, .27), "drum": (1.48, .05),
    "snare": (.72, .15), "cymbal": (.45, -.28),
}
DRUMS = {"drum", "snare", "cymbal"}


def rolloff(wave, hz, kind="lowpass"):
    sos = signal.butter(2, hz, kind, fs=RATE, output="sos")
    return signal.sosfilt(sos.astype("f"), wave, axis=0)


@lru_cache(maxsize=64)
def read_sample(path):
    sr, raw = wavfile.read(BANK / path)
    x = raw.astype("f")
    if raw.dtype == np.uint8:
        x -= 128
    if x.ndim > 1:
        x = x.mean(axis=1)
    if sr != RATE:
        x = signal.resample_poly(x, RATE, sr)
    x = rolloff(x, 30, "highpass")
    # Trim leading silence but keep the bow noise and brass breath.
    onset = np.flatnonzero(np.abs(x) > .012 * np.max(np.abs(x)))[0]
    x = x[max(0, onset - 350):].copy()
    # Equalise the loudest 100 ms so long decays do not skew drum levels.
    blocks = x[:len(x)//4410*4410].reshape(-1, 4410)
    rms = np.sqrt(np.max(np.mean(blocks**2, axis=1))) if len(blocks) else x.std()
    x /= max(rms, 1e-9)
    return x, np.argmax(np.abs(x) > .2*np.max(np.abs(x))) / RATE


def sustain(x, length):
    """Extend the stable middle of a held note with equal-power crossfades."""
    if len(x) >= length:
        return x[:length].copy()
    a, b = int(len(x)*.22), int(len(x)*.73)
    n = min(6000, (b-a)//3)
    fade = np.linspace(0, np.pi/2, n, dtype="f")
    loop = np.concatenate((x[a+n:b-n], x[b-n:b]*np.cos(fade)+x[a:a+n]*np.sin(fade)))
    return np.concatenate((x[:a+n], np.resize(loop, length-a-n)))


def mix_wrapped(track, x, start, pan):
    left, right = np.sqrt([(1-pan)/2, (1+pan)/2])
    start %= len(track)
    while len(x):
        size = min(len(x), len(track)-start)
        track[start:start+size, 0] += x[:size]*left
        track[start:start+size, 1] += x[:size]*right
        start, x = 0, x[size:]


def voice(track, part, source, start, duration, pitch, velocity, pan, gain, cents):
    x, onset = read_sample(source["file"])
    ratio = 2**(((pitch-source["midi"]) if pitch is not None else 0)/12+cents/1200)
    # Align each take's attack, especially bowed strings with slow onsets.
    advance = min(.26, onset/ratio)
    start -= advance
    duration += advance
    held = part not in DRUMS and part != "short"
    release = min(.22, duration*.32)
    length = round(RATE*(duration+release))
    if ratio > 1.15:
        x = rolloff(x, 18500/ratio)
    if held:
        x = sustain(x, int(length*ratio)+2)
    # Read the sample at a fractional rate, including tiny tuning differences
    # within a section. Never truncate the natural release of percussion.
    samples = np.arange(0, len(x)-1, ratio)
    if held:
        samples = samples[:length]
    elif part == "short":
        samples = samples[:round(RATE * min(.70, duration+.18))]
    idx = samples.astype(np.int32)
    y = x[idx]+(x[idx+1]-x[idx])*(samples-idx).astype("f")
    attack = min(len(y), round(RATE*(.025 if held else .002)))
    y[:attack] *= np.linspace(0, 1, attack, dtype="f")
    if held:
        # A small mid-note lift and breath before the next downbeat.
        y *= 1+.19*np.sin(np.linspace(0, np.pi, len(y), dtype="f"))
    tail = min(len(y), round(RATE*(release if held else .06)))
    y[-tail:] *= np.linspace(1, 0, tail, dtype="f")**1.5
    if part not in DRUMS:
        y = rolloff(y, 1400+10500*(velocity/127)**2)
    y *= gain*(velocity/100)**1.55
    mix_wrapped(track, y, round(start*RATE), np.clip(pan, -1, 1))


def hall(track, rng):
    # Independent left/right reflections, shared early energy. The tail loses
    # high frequencies faster than low frequencies as in a scoring stage.
    t = np.arange(round(2.8*RATE), dtype="f")/RATE
    send = rolloff(track.mean(axis=1), 135, "highpass")
    for channel in range(2):
        noise = rng.standard_normal(len(t)).astype("f")
        impulse = rolloff(noise, 2900)*np.exp(-3.3*t)+.32*noise*np.exp(-6.1*t)
        impulse *= np.clip((t-.033)*28, 0, 1)
        impulse *= .26/np.linalg.norm(impulse)
        for delay, gain in [(.019,.15),(.035,-.11),(.047,.11),(.069,.09),(.084,-.06)]:
            impulse[round((delay+rng.uniform(-.003,.003))*RATE)] += gain
        wet = signal.oaconvolve(send, impulse)
        for i in range(0, len(wet), len(track)):
            block = wet[i:i+len(track)]
            track[:len(block), channel] += block


def render(name, bank):
    score = importlib.import_module(name)
    beat = 60/score.BPM
    track = np.zeros((round(RATE*score.BEATS*beat), 2), dtype="f")
    rng = np.random.default_rng(1951)
    for event in score.events():
        part, at, beats, pitch, velocity, *placement = event
        if not beats or velocity <= 0:
            continue
        gain, pan = SECTIONS[part]
        pan = placement[0] if placement and placement[0] is not None else pan
        start = at*beat+rng.normal(0, .004 if part in DRUMS else .009)
        velocity = min(127, velocity*rng.uniform(.964, 1.036))
        sources = bank[part]
        if pitch is not None:
            distance = min(abs(s["midi"]-pitch) for s in sources)
            sources = [s for s in sources if abs(s["midi"]-pitch)==distance]
        source = sources[rng.integers(len(sources))]
        doubled = part == "strings"
        for side in (-1, 1) if doubled else (0,):
            voice(track, part, source, start+.008*side, beats*beat, pitch, velocity,
                  pan+.32*side+rng.uniform(-.04,.04), gain*(.69 if doubled else 1),
                  side*4+rng.normal(0, 2 if part != "snare" else 13))
    hall(track, rng)
    # Smooth crest control avoids a single snare reducing the entire cue.
    rms = np.sqrt(np.mean(track**2))
    assert rms > 0 and np.isfinite(rms)
    track = np.tanh(track*(.155/rms))
    track *= .87/np.max(np.abs(track))
    dest = OUT / (TITLES[name]+".wav")
    wavfile.write(dest, RATE, np.round(track*32767).astype("<i2"))
    print(dest, len(track)/RATE, "seconds", round(20*np.log10(track.std()), 2), "dBFS RMS")


if __name__ == "__main__":
    samples = json.loads((BANK/"samples.json").read_text(encoding="utf-8-sig"))
    for cue in sys.argv[1:] or TITLES:
        render(cue, samples)
