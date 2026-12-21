"""Render the four game cues with NumPy, SciPy and a local VSCO sample bank.

Run python tools/audio/render.py [overture|action|pursuit|squall] from the repository root.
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
TITLES = {"overture": "FirstLight", "action": "Soundings",
          "pursuit": "Pursuit", "squall": "Squall"}
# Relative section balance and stage placement.
SECTIONS = {
    "strings": (.76, -.30), "short": (.77, -.15),
    "horn": (1.16, -.20), "trumpet": (.92, .24),
    "bass": (1.12, .22), "drum": (1.63, .05),
    "snare": (.73, .15), "cymbal": (.45, -.28),
    "cello": (.92, .29), "viola": (.81, .11),
    "flute": (.75, -.13), "clarinet": (.83, .18), "oboe": (.79, .08),
    "trombone": (.99, .32), "timpani": (1.29, -.11),
}
DRUMS = {"drum", "snare", "cymbal", "timpani"}
BOWED = {"strings", "viola", "cello", "bass"}


def rolloff(wave, hz, kind="lowpass"):
    sos = signal.butter(2, hz, kind, fs=RATE, output="sos")
    return signal.sosfilt(sos.astype("f"), wave, axis=0)


@lru_cache(maxsize=64)
def read_sample(path):
    sr, raw = wavfile.read(BANK / path)
    x = raw.astype("f")
    if raw.dtype == np.uint8:
        x -= 128
    # Preserve the players' natural stereo spread within each sampled desk.
    if x.ndim == 1:
        x = np.column_stack((x, x))
    else:
        x = x[:, :2]
    if x.shape[1] == 1:
        x = np.repeat(x, 2, axis=1)
    if sr != RATE:
        x = signal.resample_poly(x, RATE, sr)
    x = rolloff(x, 30, "highpass")
    # Trim leading silence but keep the bow noise and brass breath.
    onset = np.flatnonzero(np.max(np.abs(x), axis=1) > .012 * np.max(np.abs(x)))[0]
    x = x[max(0, onset - 350):].copy()
    # Equalise the loudest 100 ms so long decays do not skew drum levels.
    blocks = x[:len(x)//4410*4410].reshape(-1, 8820)
    rms = np.sqrt(np.max(np.mean(blocks**2, axis=1))) if len(blocks) else x.std()
    x /= max(rms, 1e-9)
    return x, np.argmax(np.max(np.abs(x), axis=1) > .2*np.max(np.abs(x))) / RATE


def sustain(x, length):
    """Keep the recorded attack and as much of its natural sustain as possible."""
    if len(x) >= length:
        return x
    # Alternate crossfade lengths to avoid a repeating pulse in long notes.
    end = int(len(x)*.78)
    pieces = [x[:end]]
    count = end
    while count < length:
        start = int(len(x)*(.25 if len(pieces)%2 else .36))
        n = min(7400, (end-start)//3)
        fade = np.linspace(0, np.pi/2, n, dtype="f")[:, None]
        pieces[-1] = np.concatenate((pieces[-1][:-n],
                                     x[end-n:end]*np.cos(fade)+x[start:start+n]*np.sin(fade)))
        pieces.append(x[start+n:end])
        count += len(pieces[-1])
    return np.concatenate(pieces)


def mix_wrapped(track, x, start, pan, width):
    left, right = np.sqrt([(1-pan)/2, (1+pan)/2])
    mid, side = .5*(x[:, 0]+x[:, 1]), .5*width*(x[:, 0]-x[:, 1])
    x[:, 0], x[:, 1] = (mid+side)*left, (mid-side)*right
    start %= len(track)
    while len(x):
        size = min(len(x), len(track)-start)
        track[start:start+size] += x[:size]
        start, x = 0, x[size:]


def voice(track, part, source, start, duration, pitch, velocity, pan, gain, cents,
          legato=False, swell=.15):
    x, onset = read_sample(source["file"])
    ratio = 2**(((pitch-source["midi"]) if pitch is not None else 0)/12+cents/1200)
    held = part not in DRUMS and part != "short"
    # Tied pitches overlap with an already sounding bow or breath. Skip the
    # second initial consonant but preserve the attack on a new phrase.
    if legato:
        offset = min(int((onset+.085)*RATE), len(x)//4)
        x = x[offset:]
        onset = .042
    advance = min(.24, onset/ratio)
    start -= advance
    duration += advance
    release = min(.18 if part in BOWED else .125, duration*.36)
    length = round(RATE*(duration+release))
    if ratio > 1.15:
        x = rolloff(x, 18500/ratio)
    if held:
        x = sustain(x, int(length*ratio)+2)
    elif part == "short":
        length = round(RATE*min(.75, duration+.19))
    end = len(x)-1 if part in DRUMS else min(len(x)-1, length*ratio)
    samples = np.arange(0, end, ratio)
    idx = samples.astype(np.int32)
    y = x[idx]+(x[idx+1]-x[idx])*(samples-idx).astype("f")[:, None]
    ramp = .084 if legato else .016 if held else .001
    attack = min(len(y), round(RATE*ramp))
    y[:attack] *= np.linspace(0, 1, attack, dtype="f")[:, None]
    if held:
        # A phrase breathes into its central tone, easing into the release.
        arc = np.linspace(0, np.pi, len(y), dtype="f")
        y *= (1+swell*np.sin(arc)-.045*np.sin(2*arc))[:, None]
    tail = min(len(y), round(RATE*(release if held else .055)))
    y[-tail:] *= np.linspace(1, 0, tail, dtype="f")[:, None]**1.4
    if part not in DRUMS:
        # Darker soft attacks, more upper partials as the section digs in.
        cutoff = (1800 if part in BOWED else 2200) + 10500*(velocity/127)**2
        y = rolloff(y, cutoff)
    elif part == "snare":
        y = rolloff(y, 3800+11000*(velocity/127))
    y *= gain*(velocity/100)**1.39
    width = .93 if part in BOWED or part == "short" else .58 if part in DRUMS else .39
    mix_wrapped(track, y, round(start*RATE), np.clip(pan, -1, 1), width)


def hall(track, rng):
    # Stage reflections preserve some source direction, while the diffuse
    # tail is fed from the whole ensemble. Only the dry sound carries sub-bass.
    t = np.arange(round(3.2*RATE), dtype="f")/RATE
    dry = rolloff(np.concatenate((track[-8192:], track)), 120, "highpass")[-len(track):]
    for channel in range(2):
        noise = rng.standard_normal(len(t)).astype("f")
        impulse = rolloff(noise, 3500)*np.exp(-2.84*t)+.24*noise*np.exp(-5.7*t)
        impulse *= np.clip((t-.041)*24, 0, 1)
        impulse *= .31/np.linalg.norm(impulse)
        for delay, gain in [(.016,.14),(.032,-.105),(.046,.10),(.063,.08),(.091,-.055),(.118,.041)]:
            impulse[round((delay+rng.uniform(-.003,.003))*RATE)] += gain
        send = .65*dry[:, channel]+.35*dry[:, 1-channel]
        wet = signal.oaconvolve(send, impulse)
        for i in range(0, len(wet), len(track)):
            block = wet[i:i+len(track)]
            track[:len(block), channel] += block


def choose(sources, pitch, last, rng):
    """Rotate real takes first, then neighbouring samples on repeated strokes."""
    if pitch is not None:
        nearest = min(abs(s["midi"]-pitch) for s in sources)
        candidates = [s for s in sources if abs(s["midi"]-pitch)==nearest]
        if len(candidates)==1 and candidates[0]["file"]==last:
            candidates += [s for s in sources if abs(s["midi"]-pitch)<=3]
    else:
        candidates = sources
    alternate = [s for s in candidates if s["file"]!=last]
    pool = alternate or candidates
    return pool[rng.integers(len(pool))]


def render(name, bank):
    score = importlib.import_module(name)
    beat = 60/score.BPM
    track = np.zeros((round(RATE*score.BEATS*beat), 2), dtype="f")
    rng = np.random.default_rng(1951)
    previous, phrases = {}, {}
    for event in sorted(score.events(),key=lambda note:note[1]):
        part, at, beats, pitch, velocity, *placement = event
        if not beats or velocity <= 0:
            continue
        gain, pan = SECTIONS[part]
        pan = placement[0] if placement and placement[0] is not None else pan
        start = at*beat+rng.normal(0, .004 if part in DRUMS else .009)
        velocity = min(127, velocity*rng.uniform(.955, 1.045))
        # Use the lower desk for notes below the violin recording range.
        desk = "viola" if part=="strings" and pitch<55 and bank.get("viola") else part
        lane = part, round(pan, 1)
        connected = False
        if part not in DRUMS and part != "short":
            if lane in phrases:
                stop, last_pitch = phrases[lane]
                connected = -.16 <= (at-stop)*beat <= .08 and 0<abs(pitch-last_pitch)<=7
            phrases[lane] = at+beats, pitch
        key = desk, pitch
        source = choose(bank[desk],pitch,previous.get(key),rng)
        previous[key] = source["file"]
        # The recorded strings are already a section. For broad tuttis,
        # spread a quieter second take across the stage, never an exact clone.
        desks = [(source,0,1)]
        if part in ("strings","viola") and velocity>=60:
            partner = choose(bank[desk],pitch,source["file"],rng)
            if partner["file"] != source["file"]:
                desks = [(source,-.17,.81),(partner,.29,.49)]
        for take, side, weight in desks:
            cents = rng.normal(0, 22 if part=="snare" else 13 if part=="drum" else 2.8)
            voice(track, part, take, start+side*.034, beats*beat, pitch, velocity,
                  pan+side+rng.uniform(-.035,.035), gain*weight, cents+side*9,
                  connected, rng.uniform(.10,.27))
    hall(track, rng)
    # Prime the mastering filters from the loop end to avoid a seam.
    track = rolloff(np.concatenate((track[-8192:], track)), 28, "highpass")
    track += .19*rolloff(track, 132)
    track = track[8192:]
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
