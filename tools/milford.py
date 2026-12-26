"""Milford Sound 80 m simulation grid. See public/terrain-credits.txt."""
from collections import deque
from io import BytesIO
from pathlib import Path
import math
import urllib.request

import numpy as np
from PIL import Image

from queenstown import X, Z, elevations

LAT, LON = -44.673333333, 167.923333333
OUTPUT = Path(__file__).resolve().parents[1] / "public" / "milford.bin"


def correct_sound(heights):
    # Terrarium has a false 240 m plateau across the head of the sound.
    # Feather in the Copernicus 1 arc-second grid containing the whole fjord.
    tile = "Copernicus_DSM_COG_10_S45_00_E167_00_DEM"
    url = f"https://copernicus-dem-30m.s3.amazonaws.com/{tile}/{tile}.tif"
    with urllib.request.urlopen(url, timeout=60) as response:
        with Image.open(BytesIO(response.read())) as image:
            dem = np.asarray(image)
    if dem.shape != (3600, 3600):
        raise ValueError("Check Copernicus raster spacing")
    u = (LON - 167 + X / (111320 * math.cos(math.radians(LAT)))) * 3600
    v = (-44 - LAT + Z / 111120) * 3600
    weight = np.minimum(np.clip((3599-u)/28, 0, 1), np.clip(v[:, None]/28, 0, 1))
    u, v = u.clip(0, 3598), v.clip(0, 3598)
    i, j = u.astype(int), v.astype(int)
    a, b = u-i, (v-j)[:, None]
    rows = dem[:, i]*(1-a) + dem[:, i+1]*a
    sound = rows[j]*(1-b) + rows[j+1]*b
    return heights*(1-weight) + sound*weight


def prepare_grid(heights):
    # Grow from the Tasman Sea and the separate inlet crossing the west
    # boundary. Inland DEM artefacts at zero must not create pools.
    eligible = heights < .5
    sea = np.zeros_like(eligible)
    queue = deque((int(i), 0) for i in np.flatnonzero(eligible[:, 0]))
    sea[:, 0] = eligible[:, 0]
    while queue:
        i, j = queue.popleft()
        for a, b in ((i-1, j), (i+1, j), (i, j-1), (i, j+1)):
            if 0 <= a < len(Z) and 0 <= b < len(X) and eligible[a, b] and not sea[a, b]:
                sea[a, b] = True
                queue.append((a, b))
    grid = np.maximum(1, np.rint(heights)).astype("<i2")
    grid[sea] = -4
    if grid.shape != (801, 601) or not 1 <= grid[500, 300] <= 7:
        raise ValueError("Check NZMF position and elevation")
    if not 700 < sea.sum()*.0064 < 760 or not 2500 < grid.max() < 2800:
        raise ValueError("Unexpected terrain or sea coverage")
    if not sea[486:491, 286:291].all():
        raise ValueError("Inner sound disconnected from the sea")
    return grid


def main():
    grid = prepare_grid(correct_sound(elevations(LAT, LON)))
    print(grid.shape, "airport", grid[500, 300], "peak", grid.max(),
          "sea km2", round((grid == -4).sum() * .0064, 1))
    OUTPUT.write_bytes(grid.tobytes())


if __name__ == "__main__":
    main()
