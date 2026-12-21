"""Pursuit — 52 bars in 4/4. Horn theme in G minor, turning to B flat.

Offsets and lengths below are eighths. Each phrase ends independently, so
the answering voice can enter over its last note or breathe before a reply.
"""

BPM = 144
BEATS = 52 * 4

# Bass, divided cello register, high common tone.
VOICING = {
    "g": (31, (43, 50, 55, 58), 62),  # G minor
    "e": (39, (43, 51, 55, 58), 63),  # E flat
    "b": (34, (46, 53, 58, 62), 65),  # B flat
    "f": (41, (48, 53, 57, 60), 65),  # F
    "a": (33, (45, 53, 57, 60), 65),  # F/A
    "c": (36, (43, 48, 55, 63), 67),  # C minor
    "s": (38, (45, 50, 55, 62), 67),  # D suspended
    "d": (38, (45, 50, 54, 57), 66),  # D major
    "p": (38, (46, 50, 55, 58), 62),  # G minor/D
    "r": (35, (43, 50, 55, 59), 62),  # G/B leads to C minor
}
BARS = (
    "gesd"          # 0   wheels up
    "gefacpsd"      # 4   chase
    "bagecfbf"      # 12  sun on the wing
    "gpecbrcs"      # 20  beneath the cloud
    "ggefce sd"     # 28  rising sequences
    "gebfcpsd"      # 36  full brass
    "begf"          # 44  climb away
    "ce sd"         # 48  pedal and pickup
).replace(" ", "")
LEVEL = (
    89, 79, 85, 94,
    98, 94, 88, 84, 91, 86, 89, 94,
    99, 89, 94, 86, 93, 96, 98, 79,
    65, 61, 68, 70, 77, 77, 80, 84,
    82, 87, 90, 92, 94, 97, 100, 107,
    109, 102, 99, 98, 101, 95, 99, 102,
    105, 101, 98, 91,
    87, 80, 78, 82,
)

# Concert pitch, independent breath lengths and accent weights. The leaping
# fourth and falling second pass from horns to high strings to solo trumpet.
HORN = (
    (0, 0, [(43, 3), (50, 2), (55, 2)]),
    (2, 3, [(57, 3), (55, 2), (54, 5)]),
    (3, 6, [(50, 2), (55, 5), (58, 1), (62, 2), (63, 4), (62, 2), (58, 2)]),
    (6, 0, [(60, 6), (57, 2), (53, 5)]),
    (7, 7, [(55, 1), (60, 4), (63, 3), (62, 1), (58, 5), (55, 2)]),
    (10, 1, [(57, 3), (62, 2), (55, 2), (54, 5)]),
    (12, 0, [(53, 5), (58, 3), (57, 4), (53, 3)]),
    (14, 3, [(55, 3), (50, 2), (51, 6)]),
    (16, 0, [(55, 4), (60, 3), (58, 1), (57, 5), (60, 2)]),
    (18, 0, [(62, 6), (58, 1), (57, 1), (53, 4)]),
    (23, 3, [(48, 3), (51, 2), (53, 4), (50, 4), (55, 6)]),
    (26, 0, [(51, 3), (55, 2), (60, 3), (57, 5)]),
    (28, 0, [(50, 3), (55, 2), (58, 3), (62, 5)]),
    (30, 0, [(51, 3), (55, 2), (58, 3), (60, 5)]),
    (32, 0, [(55, 3), (60, 2), (63, 3), (62, 4), (58, 3)]),
    (34, 0, [(57, 4), (55, 4), (54, 4), (50, 3)]),
    (36, 0, [(55, 5), (58, 1), (62, 2), (63, 4), (62, 2), (58, 2)]),
    (38, 0, [(65, 5), (62, 2), (58, 1), (60, 6)]),
    (40, 0, [(60, 4), (63, 4), (62, 3), (58, 3), (55, 2)]),
    (42, 0, [(57, 5), (55, 3), (54, 6)]),
    (44, 0, [(58, 6), (62, 2), (63, 4), (58, 3)]),
    (46, 0, [(55, 4), (50, 4), (53, 5)]),
    (49, 3, [(51, 3), (55, 2), (50, 9)]),
)

TRUMPET = (
    (5, 5, [(67, 1), (70, 2), (69, 5)]),
    (9, 4, [(62, 2), (67, 2), (69, 4)]),
    (11, 6, [(69, 2), (70, 4), (74, 2), (77, 2), (76, 1), (72, 5)]),
    (14, 0, [(74, 3), (70, 3), (67, 2), (63, 4)]),
    (16, 3, [(67, 2), (72, 3), (69, 4), (65, 2), (67, 2), (70, 7)]),
    (29, 5, [(62, 1), (65, 2), (67, 4)]),
    (31, 5, [(65, 1), (69, 2), (72, 5)]),
    (33, 5, [(67, 1), (70, 2), (69, 6), (67, 2), (66, 4)]),
    (35, 6, [(62, 2), (67, 5), (70, 1), (74, 2), (75, 4), (74, 2), (70, 2)]),
    (38, 0, [(77, 4), (74, 4), (72, 5)]),
    (40, 3, [(67, 2), (72, 3), (70, 5), (67, 3)]),
    (42, 0, [(69, 4), (74, 4), (78, 4), (76, 2), (74, 2)]),
    (44, 0, [(77, 7), (75, 1), (70, 5)]),
    (46, 3, [(67, 3), (70, 2), (69, 4)]),
)

STRINGS = (
    (0, 4, [(70, 3), (69, 1), (67, 6), (63, 2), (62, 7), (66, 6)]),
    (4, 0, [(74, 4), (70, 4), (67, 6), (70, 2), (69, 7), (72, 4)]),
    (8, 0, [(67, 6), (72, 2), (74, 4), (70, 4), (69, 6), (67, 2), (66, 6)]),
    (12, 4, [(62, 4), (65, 5), (69, 3), (67, 7), (63, 6)]),
    (16, 0, [(63, 4), (67, 4), (69, 5), (72, 3), (74, 6), (70, 2), (69, 5)]),
    (20, 2, [(62, 2), (67, 4), (70, 4), (69, 2), (67, 2), (63, 6)]),
    (23, 0, [(60, 5), (63, 3), (65, 6), (62, 2), (67, 6), (71, 2), (72, 8), (69, 5)]),
    (28, 4, [(67, 4), (70, 6), (69, 2), (67, 5), (70, 3), (69, 4), (65, 2)]),
    (32, 0, [(67, 5), (72, 3), (75, 5), (74, 3), (69, 7), (66, 6)]),
    (36, 0, [(74, 3), (70, 2), (67, 3), (63, 6), (67, 2), (70, 6), (74, 2), (77, 6)]),
    (40, 0, [(75, 4), (72, 2), (67, 2), (70, 6), (74, 2), (79, 4), (74, 4), (69, 7)]),
    (44, 0, [(70, 4), (74, 4), (75, 7), (74, 1), (70, 5), (67, 3), (65, 6)]),
    (48, 0, [(63, 8), (62, 5), (63, 3), (67, 8), (66, 5)]),
)

# The reeds fly by in the gaps between the brass statements.
WINDS = (
    (1, 3, [(67, 2), (70, 1), (75, 2), (74, 3), (69, 2)]),
    (6, 4, [(72, 2), (69, 1), (67, 1), (65, 3), (60, 2)]),
    (10, 3, [(67, 2), (69, 1), (72, 2), (74, 5)]),
    (15, 2, [(70, 2), (67, 2), (63, 2), (60, 4)]),
    (19, 4, [(65, 2), (69, 1), (72, 1), (74, 6)]),
    (21, 3, [(62, 2), (67, 2), (69, 1), (70, 4), (67, 3)]),
    (23, 2, [(63, 3), (67, 2), (72, 1), (74, 5), (70, 2), (71, 5)]),
    (26, 1, [(72, 4), (67, 2), (63, 1), (62, 6)]),
    (30, 4, [(75, 2), (74, 1), (70, 1), (69, 3)]),
    (34, 4, [(74, 2), (79, 2), (78, 3), (74, 2)]),
    (39, 3, [(72, 2), (77, 1), (81, 2), (79, 4)]),
    (45, 3, [(75, 2), (74, 1), (70, 2), (67, 5)]),
    (48, 4, [(67, 2), (63, 2), (58, 4)]),
)

# Offbeat bow changes vary with the breathing of the long lines.
BOWS = (
    ((0, 0), (2, 1), (3, 2), (5, 1), (6, 3)),
    ((0, 1), (1, 2), (3, 3), (4, 2), (6, 1), (7, 0)),
    ((0, 0), (3, 2), (4, 1), (6, 3)),
    ((0, 2), (2, 0), (3, 1), (5, 2), (7, 1)),
    ((0, 0), (1, 1), (2, 2), (4, 3), (5, 2), (6, 1)),
    ((0, 0), (3, 1), (6, 2)),
)


def events():
    score = []

    def play(part, t, length, pitch, level, pan):
        score.append((part, t / 2, length / 2, pitch, level, pan))

    for bar, chord in enumerate(BARS):
        t, level = bar * 8, LEVEL[bar]
        bass, cellos, high = VOICING[chord]
        quiet = 20 <= bar < 27 or bar >= 49
        peak = 34 <= bar < 45
        turn = bar in (3, 11, 19, 27, 35, 43, 47)
        pitch = bass + 12 if bass < 38 else bass
        # Cellos carry the upbeat while the lowest desks stay on the root.
        play("bass", t, 7.86 if quiet else 6.6, bass, level - 5, .08)
        play("viola", t + .045, 7.72, high, level - 29, -.09)
        if not quiet:
            drive = 5 if bar % 3 == 1 else 6
            play("cello", t + drive, 7.92 - drive, cellos[1], level - 17, .24)
            shape = 5 if turn else (bar * 3 + bar // 4) % 5
            for offset, voice in BOWS[shape]:
                accent = (0, -21, -11, -8, -4, -17, -8, -15)[offset]
                play("short", t + offset + .027 * (offset % 2), .91, cellos[voice],
                     level + accent - 5, -.27 if voice >= 2 else .21)
        elif bar % 2 == 0:
            play("cello", t + 2, 5.7, cellos[2], level - 11, .31)
        if peak or bar in (0, 3, 4, 12, 16, 18, 28, 32, 46):
            play("trombone", t, 4.2 if turn else 2.8, cellos[0], level - 18, .24)
        if not quiet or bar in (20, 50):
            play("timpani", t, 3, pitch, level - 10, .04)
            if bar in (1, 5, 9, 14, 17, 29, 30, 33, 37, 38, 41, 45):
                play("timpani", t + 5, 2, pitch, level - 22, .04)
        if turn:
            for i, offset in enumerate((4, 6, 7)):
                play("timpani", t + offset, 1, pitch, level - 31 + i * 8, .04)
        if bar in (0, 4, 8, 12, 18, 28, 32, 36, 40, 44, 48):
            play("drum", t, 4, None, level - 12, -.04)
        if bar in (4, 12, 20, 36, 44):
            play("cymbal", t, 8, None, level - 29, -.19)
        if (4 <= bar < 19 or 28 <= bar < 47) and bar % 4 != 2:
            play("snare", t + (3 if bar % 3 else 4), 1, None, level - 29, .16)
            if turn:
                play("snare", t + 6.65, .3, None, level - 46, .16)
                play("snare", t + 7, .8, None, level - 22, .16)

    for instrument, lines, trim, pan in (
        ("horn", HORN, -5, -.17),
        ("trumpet", TRUMPET, -19, .16),
        ("strings", STRINGS, -19, -.32),
        ("clarinet", WINDS, -16, .32),
    ):
        for bar, offset, phrase in lines:
            t = bar * 8 + offset
            for j, (pitch, duration) in enumerate(phrase):
                shape = 3 if j == 0 else -5 if j == len(phrase)-1 else 0
                strength = LEVEL[t // 8] + trim + shape - (8 if duration == 1 else 0)
                color = "flute" if instrument == "clarinet" and 28 <= bar <= 45 else instrument
                play(color, t + .024, duration - .07, pitch, strength, pan)
                t += duration
    return sorted(score, key=lambda event: event[1])
