"""Fetch the compact CC0 recording set for the offline score renderer.

Source: Versilian Studios Community Orchestra 2, Community Edition
https://github.com/sgossner/VSCO-2-CE (CC0-1.0).
Run with Python 3 from the project root. No samples ship in the web bundle.
"""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
from subprocess import run
from urllib.parse import quote

REV = "440300901dfe9275fd84e0b7763af1f8443ae62e"
BASE = f"https://raw.githubusercontent.com/sgossner/VSCO-2-CE/{REV}/"
ROOT = Path(__file__).resolve().parents[2] / "screenshots" / "orchestra"

def pitches(pattern, notes):
    # VSCO labels middle C as C3.
    return {24 + 12*int(note[-1]) + "C D EF G A B".index(note[0]) + note.count("#"):
            pattern.format(note) for note in notes.split()}

percussion = "VSCO 1 Percussion/"
samples = {
    "strings": pitches("Strings/Violin Section/susVib/VlnEns_susVib_{}_v2.wav", "G2 A2 B2 D3 F#3 A3 C4 E4 G4 B4 D5"),
    "short": {**pitches("Strings/Cello Section/spic/spic_{}_v2_RR1.wav", "C1 E1 G1 B1 D2 F2 A2"),
              **pitches("Strings/Violin Section/Spic/VlnEns_Spic_{}_v2_rr1.wav", "B2 D3 F#3 A3 C4 E4 G4")},
    "bass": {**pitches("Strings/Solo Contrabass/SusVib/BKCtbss_SusVib_{}_v3_rr1.wav", "F#0 G0 A#0"),
             **pitches("Strings/Cello Section/susvib/susvib_{}_v3_1.wav", "C1 E1 G1 B1 D2 F2 A2 C3")},
    "cello": pitches("Strings/Cello Section/susvib/susvib_{}_v1_1.wav", "C1 E1 G1 B1 D2 F2 A2 C3 E3 G3"),
    "viola": pitches("Strings/Viola Section/susvib/ViolaEns_susvib_{}_v2_1.wav", "C2 D2 E2 G2 B2 D3 F3 A3 C4 E4 G4"),
    "horn": pitches("Brass/F Horn/sus/MOHorn_sus_{}_v2_1.wav", "C1 D#1 G1 A#1 D2 F2 A2 C3"),
    "trumpet": pitches("Brass/Trumpet/susvib/Sum_SHTrumpet_susvib_{}_v2_rr1.wav", "F2 A2 C3 D#3 F3 G3 A#3 D4 F4 A4 C5"),
    "trombone": pitches("Brass/Tenor Trombone/sus/tenortbn_sus_{}_v2_1.wav", "A#0 C#1 D#1 F1 A#1 D2 F2 C3 C#3 D#3 F3"),
    "clarinet": pitches("Woodwinds/Clarinet/susLong/DCClar_susLong_{}_v2_rr1_sum.wav", "D2 F2 A#2 D3 F3 A#3 D4 F4 A#4"),
    "flute": pitches("Woodwinds/Flute/susvib/LDFlute_susvib_{}_v1_1.wav", "C3 E3 A3 C4 E4 A4 C5"),
    "oboe": pitches("Woodwinds/Oboe/Sus/Oboe_Sus_{}_v1_Main.wav", "A#2 D3 F3 A#3 D4 F4 A#4"),
    # The kettle filenames carry no pitch. Use the measured main resonance,
    # a fifth below the bright overtone, retaining fractional MIDI tuning.
    "timpani": {pitch: f"Percussion/Timpani/Timpani{i}_Hit_v3_rr1_Sum.wav"
                for i,pitch in enumerate((41.4,46.9,49.5,52.4,54.6),1)},
    "drum": {60: percussion + "drums/bass/bdrum_ff_1.wav"},
    "snare": {60: percussion + "drums/snare/drum3_marching/snare3_f_1.wav"},
    "cymbal": {60: percussion + "varMetal/Cymbals/susp/susp_hit_softmall_f.wav"},
}

def fetch(entry):
    name, midi, source = entry
    path = ROOT / f"{name}-{midi}.wav"
    if not path.exists():
        part = path.with_suffix(".tmp")
        run(["curl", "-fsSL", "--retry", "2", "--max-time", "60",
             BASE + quote(source), "-o", str(part)], check=True)
        with part.open("rb") as f:
            head = f.read(12)
            if head[:4] != b"RIFF" or head[8:] != b"WAVE":
                raise ValueError(source)
        part.replace(path)
    return name, {"file":path.name, "midi":midi}

if __name__ == "__main__":
    ROOT.mkdir(parents=True, exist_ok=True)
    manifest = {key:[] for key in samples}
    with ThreadPoolExecutor(6) as pool:
        for key, record in pool.map(fetch, [(k,m,p) for k,s in samples.items() for m,p in s.items()]):
            manifest[key].append(record)
    (ROOT / "samples.json").write_text(json.dumps(manifest, indent=2))
