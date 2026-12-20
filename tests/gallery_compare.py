"""Compare two graphics_gallery runs saved as screenshots/LABEL-gallery.log."""
import argparse
import json
import math
from pathlib import Path
import re
import struct


SHOTS = Path("screenshots")
MAPS = {"lagoon": "Island Fury", "coral": "Coral Crown", "reach": "Storm Reach", "spires": "Twin Spires"}


def label(value):
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", value):
        raise argparse.ArgumentTypeError("Use a gallery label of up to 64 letters, digits, underscores or hyphens")
    return value


def read_run(name):
    samples = {}
    log = SHOTS / f"{name}-gallery.log"
    raw = log.read_bytes()
    encoding = "utf-16" if raw.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
    for line in raw.decode(encoding).splitlines():
        scene, sep, data = line.partition(" WebGL ")
        if not sep or not scene.startswith(name + "-"):
            continue
        key = label(scene[len(name)+1:])
        record = json.loads(data)
        counts = [record[k]["mean"] for k in ("calls", "triangles")]
        if (key in samples or record["buffer"] != [1280, 720] or record["frames"] != 30
                or not all(math.isfinite(n) and n > 0 for n in counts)):
            raise ValueError(f"Expected one 30-frame 720p sample for {scene}")
        with (SHOTS / f"{scene}.png").open("rb") as image:
            header = image.read(24)
        if header[:8] != b"\x89PNG\r\n\x1a\n" or header[16:] != struct.pack(">II", 1280, 720):
            raise ValueError(f"Expected a 1280 × 720 PNG for {scene}")
        samples[key] = counts
    if not samples:
        raise ValueError(f"No WebGL samples in {log}")
    return samples


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before", type=label)
    parser.add_argument("after", type=label)
    parser.add_argument("--release", type=label, help="Display name for the second build")
    args = parser.parse_args()
    a, b = read_run(args.before), read_run(args.after)
    if a.keys() != b.keys():
        parser.error(f"Unmatched scenes: {sorted(a.keys() ^ b.keys())}")
    scenes = []
    for key in sorted(a, key=lambda k: (not k.startswith("lagoon-"), k)):
        island, aircraft, view = key.split("-")
        camera = "Cockpit" if view == "fpv" else view.title()
        scenes.append([key, f"{MAPS.get(island, island.title())} · {aircraft.title()} · {camera}"])
    data = dict(version=args.after, release=args.release or args.after, scenes=scenes, samples=[a, b])
    template = Path(__file__).with_suffix(".html").read_text(encoding="utf-8")
    html = template.replace("__BASE__", args.before).replace("__GALLERY_DATA__", json.dumps(data))
    output = SHOTS / "compare.html"
    output.write_text(html, encoding="utf-8")
    print(f"{len(scenes)} matched scenes in {output}")


if __name__ == "__main__":
    main()
