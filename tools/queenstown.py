"""Generate the 80 m Queenstown height grid. Requires NumPy and Pillow.

Source and licence information in public/terrain-credits.txt.
"""
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from itertools import product
from pathlib import Path
import math
import urllib.request

import numpy as np
from PIL import Image

LAT, LON = -45.0211, 168.7392
LAKE = 310
X = np.arange(-24000, 24001, 80)
Z = np.arange(-40000, 24001, 80)
OUTPUT = Path(__file__).resolve().parents[1] / "public" / "queenstown.bin"


def tile(coord):
    a, b = coord
    url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/11/{a}/{b}.png"
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=18) as response:
                raw = response.read()
            break
        except OSError:
            if attempt == 2:
                raise
    with Image.open(BytesIO(raw)) as image:
        rgb = np.asarray(image.convert("RGB"), dtype=np.float64)
    return rgb[:, :, 0] * 256 + rgb[:, :, 1] + rgb[:, :, 2] / 256 - 32768


def elevations(origin_lat=LAT, origin_lon=LON):
    # Same local tangent plane as Tasman. Sample between pixel centres
    # across tile seams to avoid duplicated rows on the mountain faces.
    lon = origin_lon + X / (111320 * math.cos(math.radians(origin_lat)))
    lat = origin_lat - Z / 111120
    u = (lon + 180) / 360 * 524288 - .5
    v = (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * 524288 - .5
    cols = range(int(u[0]) // 256, int(u[-1] + 1) // 256 + 1)
    rows = range(int(v[0]) // 256, int(v[-1] + 1) // 256 + 1)
    mosaic = np.empty((len(rows) * 256, len(cols) * 256))
    coords = list(product(cols, rows))
    with ThreadPoolExecutor(5) as pool:
        for (a, b), data in zip(coords, pool.map(tile, coords)):
            x, y = (a - cols.start) * 256, (b - rows.start) * 256
            mosaic[y:y+256, x:x+256] = data
    u -= cols.start * 256
    v -= rows.start * 256
    i, j = u.astype(int), v.astype(int)
    blend = mosaic[:, i] * (1 - (u-i)) + mosaic[:, i+1] * (u-i)
    t = (v-j)[:, None]
    return blend[j] * (1-t) + blend[j+1] * t


def lake_mask(heights):
    # The northwestern arm re-enters the grid beyond a headland. Seed that
    # fragment separately so disconnected low valleys stay above water.
    eligible = heights <= LAKE + 1
    mask = np.zeros_like(eligible)
    queue = deque()
    for x, z in [(-3200, 1200), (-12000, 6400), (-800, 14400), (-24000, -6800)]:
        i, j = (z + 40000) // 80, (x + 24000) // 80
        if not eligible[i, j]:
            raise ValueError(f"Unexpected Wakatipu elevation at {x}, {z}")
        queue.append((i, j))
        mask[i, j] = True
    while queue:
        y, x = queue.popleft()
        for i, j in ((y-1, x), (y+1, x), (y, x-1), (y, x+1)):
            if 0 <= i < len(Z) and 0 <= j < len(X) and eligible[i, j] and not mask[i, j]:
                mask[i, j] = True
                queue.append((i, j))
    return mask


def main():
    heights = elevations()
    mask = lake_mask(heights)
    grid = np.maximum(1, np.rint(heights - LAKE)).astype("<i2")
    grid[mask] = -4
    if grid.shape != (801, 601) or not 25 <= grid[500, 300] <= 50:
        raise ValueError("Check the grid origin and runway height")
    if not 150 <= mask.sum() * .0064 <= 185 or mask[:, X > 2000].any():
        raise ValueError("Unexpected Wakatipu coverage")
    if grid[500:650, 350:440].max() < 1800 or not 1900 < grid.max() < 2500:
        raise ValueError("Missing mountain relief or invalid elevation")
    print(grid.shape, grid.min(), grid.max(), "airport", grid[500, 300],
          "lake km²", round(mask.sum() * .0064, 1))
    OUTPUT.write_bytes(grid.tobytes())


if __name__ == "__main__":
    main()
