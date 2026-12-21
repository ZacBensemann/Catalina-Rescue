"""Soundings — original dogfight score, 48 bars in 6/8, 72 seconds.

The renderer counts quarters. The score below counts eighths, two groups of
three to a bar. The last dominant releases into the opening D pedal.
"""

BPM = 120
BEATS = 48 * 3

# Sounding bass, three notes for divided low strings, sustained inner voice.
# First inversion is deliberate: keep the bass moving under the call.
CHORDS = {
    'D':  (38, (50, 57, 62), 65),  # D minor
    'F':  (41, (53, 60, 65), 69),
    'E':  (40, (52, 55, 62), 60),  # C add9 / E
    'C':  (36, (48, 55, 60), 64),
    'B':  (34, (50, 58, 62), 65),  # B flat
    'G':  (31, (50, 55, 58), 62),
    'S':  (33, (52, 57, 62), 64),  # A sus4
    'A':  (33, (52, 57, 61), 64),
    'P':  (38, (50, 55, 58), 67),  # G minor / D
}
HARMONY = (
    'DPDEBGSA'   # First contact
    'DBFCGBSA'   # Climbing turn
    'DBCGFEBA'   # Pursuit
    'DPBBGESA'   # In the cloud
    'DEBFCGSA'   # Break through
    'DBGFEDSA'   # Peel off
)
LEVELS = (
    73, 76, 81, 79, 76, 78, 79, 85,
    90, 84, 89, 83, 85, 91, 89, 94,
    99, 91, 92, 89, 95, 92, 95, 86,
    61, 58, 63, 62, 66, 71, 77, 86,
    105, 97, 100, 95, 99, 97, 98, 103,
    92, 85, 83, 81, 76, 71, 69, 72,
)

# Each phrase is a bar number, eighth offset, and (concert pitch, duration)
# pairs. Rests between phrases leave room for the crew radio.
HORNS = (
    (2, 0, [(57, 3), (62, 2), (65, 1), (64, 4), (62, 1), (60, 1), (58, 5)]),
    (6, 0, [(57, 3), (62, 3), (61, 4)]),
    (9, 3, [(58, 2), (62, 1), (65, 6), (64, 3), (60, 2)]),
    (12, 0, [(55, 3), (58, 2), (62, 1), (65, 4)]),
    (14, 0, [(64, 2), (62, 4), (61, 3), (57, 2)]),
    (16, 0, [(62, 2), (57, 1), (62, 2), (65, 1), (62, 5)]),
    (18, 0, [(60, 2), (55, 1), (60, 2), (64, 1), (62, 5)]),
    (20, 0, [(65, 6), (64, 5)]),
    (22, 0, [(65, 3), (62, 3), (61, 5)]),
    (28, 0, [(55, 5)]),
    (29, 0, [(60, 4), (59, 1), (60, 1), (62, 6), (61, 5)]),
    (32, 0, [(57, 3), (62, 2), (65, 1), (64, 4), (62, 1), (60, 1), (58, 6)]),
    (35, 0, [(57, 3), (60, 3), (64, 4), (60, 2), (62, 5)]),
    (38, 0, [(57, 3), (62, 3), (61, 4), (57, 2), (62, 7)]),
    (43, 0, [(60, 3), (65, 3), (64, 5)]),
    (45, 0, [(62, 5)]),
)
TRUMPETS = (
    (17, 3, [(70, 2), (69, 1), (67, 4)]),
    (19, 3, [(67, 2), (70, 1), (72, 5)]),
    (22, 0, [(70, 2), (69, 1), (65, 2), (62, 1), (64, 4)]),
    (32, 0, [(69, 3), (74, 2), (77, 1), (76, 4), (74, 1), (72, 1), (70, 5)]),
    (35, 0, [(69, 3), (72, 3), (76, 4), (72, 2), (74, 5)]),
    (38, 0, [(76, 3), (74, 3), (73, 4), (69, 2), (74, 5)]),
)
VIOLINS = (
    (8, 0, [(69, 5), (65, 1), (70, 6), (69, 5)]),
    (12, 0, [(67, 6), (70, 4), (69, 2), (69, 8)]),
    (24, 0, [(69, 9), (67, 3), (65, 8)]),
    (27, 0, [(62, 5), (65, 1), (67, 8), (64, 4), (69, 6), (73, 5)]),
    (33, 0, [(67, 5), (69, 1), (70, 6), (72, 5)]),
    (36, 0, [(67, 6), (70, 5), (69, 8)]),
    (41, 0, [(70, 6), (67, 6), (65, 5)]),
    (46, 0, [(62, 6), (61, 5)]),
)


def events():
    score = []

    def add(instrument, at, length, pitch, level, pan):
        score.append((instrument, at / 2, length / 2, pitch, level, pan))

    for bar, chord in enumerate(HARMONY):
        t, level = 6 * bar, LEVELS[bar]
        bass, notes, inner = CHORDS[chord]
        # Bows lead the beat. The accent flips to three pairs at the cadence.
        add('bass', t, 5.85, bass, level - 8, .12)
        add('strings', t + .05, 5.91, inner, level - 23, -.18)
        if bar in (7, 15, 23, 31, 39):
            pattern = (0, None, 1, None, 2, None)
            accents = (0, 0, -5, 0, 0, 0)
        elif 16 <= bar < 23 or 32 <= bar < 39:
            pattern = (0, 1, 2, 1, 0, 1)
            accents = (0, -22, -14, -5, -24, -17)
        elif 24 <= bar < 28 or bar >= 46:
            pattern = (0, None, None, None, None, None)
            accents = (-15, 0, 0, 0, 0, 0)
        else:
            pattern = (0, None, 1, 2, None, 1)
            accents = (-3, 0, -20, -9, 0, -17)
        for i, n in enumerate(pattern):
            if n is not None:
                add('short', t + i + (0, .035, .015)[i % 3], .9, notes[n],
                    level + accents[i], .24 if n == 0 else -.27)
        if bar < 24 or 28 <= bar < 45:
            add('drum', t, 3, None, level - 15, 0)
            if bar in (7, 15, 23, 31, 39):
                add('drum', t + 4, 2, None, level - 21, 0)
        if 6 <= bar < 23 or 30 <= bar < 42:
            add('snare', t + 3.02, 1, None, level - 28, .18)
            if bar % 2 and bar not in (7, 15, 31, 39):
                add('snare', t + 5, .75, None, level - 39, .18)
        if bar in (7, 15, 31, 39):
            for i in range(4):
                add('snare', t + 4 + i * .5, .48, None, level - 43 + i * 8, .18)
        if bar in (8, 16, 32, 40):
            add('cymbal', t, 6, None, level - 34, -.2)

    for part, lines, trim, pan in [('horn', HORNS, -4, -.12),
                                   ('trumpet', TRUMPETS, -23, .14),
                                   ('strings', VIOLINS, -16, -.31)]:
        for bar, offset, phrase in lines:
            t = bar * 6 + offset
            for pitch, length in phrase:
                level = LEVELS[t // 6] + trim - (7 if length == 1 else 0)
                add(part, t + .025, length - .04, pitch, level, pan)
                t += length
    return sorted(score, key=lambda event: event[1])
