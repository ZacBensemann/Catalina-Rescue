"""Squall — 44 bars in D minor, 4/4, 83.81 seconds.

An uneven 3+3+2 cello figure pitches against the square march. The horn call
starts on the last eighth of the introduction, returns above the trumpets'
answer and dissolves into the bass pedal when the loop turns over.
"""

BPM = 126
BEATS = 44 * 4

# Bass, divided cellos, high string pedal. E flat and B flat over the D pedal
# colour the opening without giving away the third until the horns enter.
VOICING = {
    'd': (38, (50, 57, 62), 69),
    'n': (38, (51, 58, 63), 67),
    'b': (38, (50, 58, 65), 70),
    'D': (38, (50, 57, 65), 69),
    'G': (31, (43, 50, 58), 67),
    'B': (34, (46, 53, 62), 65),
    'F': (41, (48, 53, 57), 72),
    'C': (36, (48, 55, 64), 67),
    'E': (40, (48, 55, 60), 64),
    'N': (39, (46, 55, 63), 70),
    'S': (33, (45, 52, 62), 69),
    'A': (33, (45, 52, 61), 69),
}

HARMONY = (
    'dnbd'
    'DBGC' 'DEBA'
    'GBCF' 'NGSA'
    'BFCd' 'bGnA'
    'DBGC' 'FECB' 'DGSA'
    'DbnA'
)
ENERGY = (
    85, 78, 84, 94,
    102, 94, 91, 96, 101, 93, 99, 107,
    96, 100, 103, 107, 105, 99, 103, 93,
    66, 62, 69, 64, 72, 76, 82, 95,
    110, 100, 104, 108, 111, 105, 103, 107, 112, 106, 109, 115,
    105, 91, 83, 76,
)

# (bar, eighth, [(concert pitch, duration in eighths), ...]). Long lines
# have a breath before the next pickup. Trumpets take over at the apex.
CALLS = {
    'horn': [
        (0, 0, [(50, 5)]),
        (1, 3, [(51, 3), (50, 2), (46, 5)]),
        (3, 7, [(57, 1), (62, 5), (57, 2), (60, 1), (58, 6)]),
        (6, 0, [(55, 3), (62, 3), (58, 2), (60, 5)]),
        (7, 7, [(55, 1), (57, 3), (62, 2), (65, 3), (64, 6)]),
        (10, 0, [(62, 3), (58, 3), (62, 2), (61, 5)]),
        (12, 0, [(50, 3), (55, 4)]),
        (14, 0, [(55, 3), (60, 4)]),
        (16, 0, [(58, 6), (55, 2), (50, 6)]),
        (18, 0, [(57, 3), (62, 5), (61, 6)]),
        (24, 3, [(53, 3), (58, 2), (55, 6), (50, 2), (51, 7)]),
        (27, 7, [(57, 1), (62, 5), (57, 2), (60, 1), (58, 6)]),
        (30, 0, [(55, 3), (62, 3), (58, 2), (60, 6)]),
        (32, 0, [(57, 6), (60, 2), (55, 6)]),
        (34, 0, [(52, 3), (55, 3), (60, 2), (58, 6)]),
        (36, 0, [(62, 5), (57, 3), (55, 5), (58, 3), (57, 7)]),
        (39, 0, [(61, 6), (57, 2), (62, 7)]),
        (42, 0, [(51, 5), (46, 3), (45, 6)]),
    ],
    'strings': [
        (4, 3, [(65, 5), (70, 6), (69, 2), (67, 8), (64, 6)]),
        (12, 0, [(67, 3), (70, 3), (74, 2), (77, 6), (74, 2), (76, 7)]),
        (15, 0, [(72, 5), (69, 3), (70, 8), (74, 6)]),
        (18, 0, [(76, 5), (74, 3), (73, 6)]),
        (20, 0, [(70, 10), (69, 6), (67, 5), (64, 3), (65, 7)]),
        (24, 0, [(62, 6), (65, 2), (67, 8), (70, 7), (69, 6)]),
        (28, 3, [(65, 5), (70, 6), (69, 2), (67, 8), (72, 6)]),
        (36, 0, [(77, 6), (74, 2), (79, 6), (77, 2), (76, 5), (74, 3), (73, 8)]),
        (40, 0, [(74, 7), (70, 8), (67, 6), (65, 2), (64, 6)]),
    ],
    'trumpet': [
        (10, 6, [(65, 2), (64, 5)]),
        (13, 5, [(65, 2), (70, 1), (67, 4)]),
        (15, 5, [(69, 2), (72, 1), (70, 4)]),
        (27, 7, [(69, 1), (74, 5), (69, 2), (72, 1), (70, 6)]),
        (31, 7, [(67, 1), (69, 3), (72, 3), (77, 2), (76, 5)]),
        (34, 0, [(72, 6), (67, 2), (70, 6), (72, 2), (74, 7)]),
        (38, 3, [(69, 3), (74, 2), (73, 5), (69, 3), (74, 6)]),
    ],
}


def events():
    score = []

    def note(part, t, duration, pitch, velocity, pan):
        score.append((part, t / 2, duration / 2, pitch, velocity, pan))

    for bar, key in enumerate(HARMONY):
        t = 8 * bar
        bass, bows, top = VOICING[key]
        level = ENERGY[bar]
        lull = 20 <= bar < 25
        surge = 12 <= bar < 19 or 28 <= bar < 40
        lift = bar in (3, 11, 19, 27, 35, 39)
        note('bass', t, 7.9 if lull else 5.89, bass, level, .19)
        if not lull:
            note('bass', t+6, 1.83, bass+7 if bar % 2 else bass, level-13, .19)
        if bar not in (19, 43):
            note('viola', t+.06, 7.83, top, level-28, -.06)
        if bar in (0, 1, 4, 6, 8, 10, 12, 14, 16, 17, 18, 28, 30, 32, 34, 36, 37, 38, 39, 40):
            # Downbeat and answering low brass stagger the horn's breath.
            note('trombone', t+.04, 4.8, bows[0], level-19, .30)
            if surge:
                note('trombone', t+6, 1.63, bows[1], level-24, .30)

        pattern = (0, 1, 0, 2, 1, 0, 1, 2) if surge else (0, None, 1, 0, 2, None, 1, 0)
        if lull or bar >= 42:
            pattern = (0, None, None, 1, None, None, 2, None)
        if lift:
            pattern = (0, 1, 2, 0, 1, 2, None, None)
        for i, voice in enumerate(pattern):
            if voice is None:
                continue
            accent = (1, -24, -17, -3, -21, -16, -6, -21)[i]
            note('short', t+i+(0, .042, .016)[i % 3], .82, bows[voice],
                 level+accent, .25 if voice == 0 else -.32)
        if surge:
            for i, degree in ((1.5, 1), (4.5, 2), (6.5, 1)):
                note('short', t+i, .42, bows[degree]+12, level-30, -.47)

        if not lull:
            note('drum', t, 2, None, level-11, .04)
            if bar < 42:
                note('drum', t+3.02, 2, None, level-28, .04)
                note('drum', t+6, 1, None, level-20, .04)
        if 4 <= bar < 19 or 26 <= bar < 40:
            note('snare', t+2.02, 1, None, level-34, .23)
            if not lift:
                note('snare', t+6.04, 1, None, level-26, .23)
        if lift:
            for i in range(6):
                note('snare', t+6+i/3, .3, None, level-50+i*6, .23)
            for i in range(4):
                note('timpani', t+4+i, .9, 45, level-42+i*8, -.10)
        elif bar in (0, 2, 4, 8, 12, 16, 28, 32, 36, 40):
            note('timpani', t, 3, bass if bass >= 38 else bass+12, level-17, -.10)
        if bar in (4, 12, 20, 28, 36, 40):
            note('cymbal', t, 6, None, level-28, -.23)

    for part, lines in CALLS.items():
        trim, pan = {'horn': (-3, -.14), 'strings': (-13, -.35), 'trumpet': (-22, .25)}[part]
        for bar, offset, phrase in lines:
            t = bar*8+offset
            for pitch, duration in phrase:
                velocity = ENERGY[t//8]+trim-(7 if duration <= 2 else 0)
                note(part, t+.025, duration-.06, pitch, velocity, pan)
                t += duration
    return sorted(score, key=lambda e: e[1])
