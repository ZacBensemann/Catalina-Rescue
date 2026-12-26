"""Generate Wānaka's 80 m flight grid. See public/terrain-credits.txt."""
from collections import deque
from pathlib import Path
import numpy as np
from queenstown import X, Z, elevations

LAT, LON = -44.7222222, 169.2455556
DATUM = 277
OUTPUT = Path(__file__).resolve().parents[1] / "public" / "wanaka.bin"


def lake(heights, x, z, level):
    # The source's two large flat water surfaces are at 279 and 348 m.
    # Grow only through the connected lake, never every cell below a level:
    # the Clutha valley downstream of the airport is lower than both lakes.
    valid = np.abs(heights - level) <= 1.5
    mask = np.zeros_like(valid)
    seed = ((z + 40000) // 80, (x + 24000) // 80)
    if not valid[seed]:
        raise ValueError(f"Unexpected lake height at {seed}: {heights[seed]}")
    queue = deque([seed])
    mask[seed] = True
    while queue:
        i, j = queue.popleft()
        for a, b in ((i-1, j), (i+1, j), (i, j-1), (i, j+1)):
            if 0 <= a < len(Z) and 0 <= b < len(X) and valid[a, b] and not mask[a, b]:
                mask[a, b] = True
                queue.append((a, b))
    # Remove isolated one-sample spikes within the lake without bridging
    # channels or filling holes large enough to represent actual islands.
    return mask | ((neighbours(mask) == 8) & (np.abs(heights - level) <= 4))


def neighbours(mask):
    pad = np.pad(mask.astype(np.uint8), 1)
    return sum(pad[i:i+len(Z), j:j+len(X)]
               for i in range(3) for j in range(3) if (i, j) != (1, 1))


def main():
    heights = elevations(LAT, LON)
    wanaka = lake(heights, -8000, -25600, 279)
    hawea = lake(heights, 2400, -24000, 348)
    # Compress only the downstream Clutha valley below 312 m. Its floor
    # descends to 194 m, so simple clipping would erase over 100 km² of
    # valley relief. Feather back to the lake datum near the outlet.
    blend = np.minimum(np.clip((X + 4640) / 880, 0, 1),
                       np.clip((Z[:, None] + 6400) / 2000, 0, 1))
    valley = 1 + (heights - 194) * 34 / 118
    land = np.maximum(1, heights - DATUM)
    grid = np.rint(land + blend * np.maximum(0, valley - land)).astype("<i2")
    # Prevent an elevated lake edge from overtopping the adjacent land.
    shore = (neighbours(hawea) > 0) & ~hawea
    grid[shore] = np.maximum(66, grid[shore])
    grid[wanaka] = -4
    grid[hawea] = -65
    if grid.shape != (801, 601) or not 65 <= grid[500, 300] <= 78:
        raise ValueError("Check the airport origin and elevation")
    if not 175 < wanaka.sum() * .0064 < 190 or not 120 < hawea.sum() * .0064 < 136:
        raise ValueError("Unexpected lake area")
    if wanaka[:, X > -4000].any() or hawea[Z > -12000].any() or (grid[Z >= 0] < 1).any():
        raise ValueError("Water outside the lake basins")
    if not 1900 < grid.max() < 2150 or (grid == 1).sum() > 1800:
        raise ValueError("Check peak elevation and low valley clipping")
    for mask in (wanaka, hawea):
        i, j = np.where(mask)
        print("Lake area km2", round(mask.sum() * .0064, 1),
              "x", X[j].min(), X[j].max(), "z", Z[i].min(), Z[i].max())
    print("Airport", grid[500, 300], "peak", grid.max())
    OUTPUT.write_bytes(grid.tobytes())


if __name__ == "__main__":
    main()
