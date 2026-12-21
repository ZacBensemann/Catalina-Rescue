"""First Light — an original overture for the Pacific squadron.

32 bars in common time. The opening fourth rises out of a D minor suspension,
passes from the horn to the first violins and finally returns in D major.
On the last page the fourth descends into the mist again.
"""
from random import Random

BPM = 76
BEATS = 32 * 4

# Root, cello, lower and upper divisi. The bass moves down by step while the
# upper parts hold common tones. Keep the third out of the final A pedal.
HARMONY = [
    (38,45,53,64), (40,48,55,62), (34,41,53,62), (31,43,58,65),
    (33,45,53,62), (34,41,53,62), (40,43,58,62), (33,45,55,64),
    (29,48,57,65), (28,43,55,60), (38,45,53,62), (36,45,52,60),
    (34,41,53,62), (33,48,53,60), (31,46,53,62), (36,43,52,58),
    (31,43,58,62), (29,45,57,62), (39,46,55,63), (38,46,53,62),
    (31,43,58,65), (33,45,53,62), (33,40,55,62), (33,45,55,61),
    (38,45,54,62), (37,45,52,64), (35,42,54,62), (31,43,59,62),
    (40,47,55,64), (33,45,54,62), (31,43,58,64), (33,45,52,64),
]
ARC = [
    59, 67, 61, 50, 63, 73, 67, 57,
    71, 78, 72, 63, 81, 84, 76, 57,
    57, 65, 74, 71, 80, 87, 93, 99,
    100, 93, 89, 91, 79, 69, 59, 43,
]

# Each pair is (concert MIDI pitch, eighth notes). Zero marks a breath.
HORN = [
    (0,1, 57,3, 62,3, 65,1), (64,5, 62,1, 60,2),
    (58,6, 0,2), (0,5, 50,1, 55,2),
    (57,3, 62,1, 65,3, 64,1), (62,4, 58,3, 57,1),
    (55,3, 58,1, 62,3, 64,1), (61,5, 0,3),
]
VIOLINS = [
    (69,3, 72,1, 77,3, 79,1), (76,5, 74,1, 72,2),
    (69,3, 65,1, 69,2, 74,2), (72,5, 0,1, 69,2),
    (70,3, 74,1, 77,2, 82,2), (81,3, 79,1, 77,2, 72,2),
    (74,2, 70,2, 67,3, 65,1), (64,4, 0,2, 65,1, 67,1),
]
STORM = [
    (67,4, 70,3, 69,1), (65,3, 62,1, 65,2, 69,2),
    (70,5, 67,1, 63,2), (65,4, 62,2, 0,2),
    (0,1, 55,1, 58,1, 62,1, 67,3, 69,1), (69,3, 65,1, 62,2, 65,2),
    (64,2, 67,2, 69,3, 74,1), (73,5, 0,1, 69,2),
]
SALUTE = [
    (69,3, 74,1, 78,3, 76,1), (76,4, 73,2, 69,2),
    (71,3, 74,1, 78,2, 81,2), (79,4, 74,3, 71,1),
    (67,2, 71,2, 76,3, 74,1), (74,5, 69,2, 0,1),
    (0,2, 67,3, 65,1, 64,2), (64,3, 0,5),
]


def events():
    rng = Random(1947)

    def note(part, at, length, pitch, velocity, pan):
        return (part, at + rng.uniform(-.017, .017), length, pitch,
                min(124, round(velocity + rng.uniform(-2, 2))), pan)

    def line(part, first, music, gain, pan, transpose=0):
        # Place three-eighth pickups slightly behind the strings. Broaden
        # arrivals at cadences and give the horns time to draw breath.
        for i, bar in enumerate(music, first):
            assert sum(bar[1::2]) == 8, (i, bar)
            t = 4*i
            for j in range(0, len(bar), 2):
                pitch, ticks = bar[j:j+2]
                if pitch:
                    rest = j+2 < len(bar) and not bar[j+2]
                    length = ticks*.5 + (-.09 if rest else .042 if part == 'strings' else -.027)
                    stress = .80 if ticks == 1 else .95 if j else 1
                    yield note(part, t + (.03 if ticks == 3 else 0), length,
                               pitch+transpose, gain*stress*ARC[i], pan)
                t += ticks*.5

    # Solo horn, a distant answer and a violin pickup into the relative major.
    yield from line('horn', 0, HORN, 1.22, -.16)
    yield from line('strings', 2, [(0,4, 65,2, 69,2), (70,3, 69,1, 67,3, 0,1)], 1.04, -.41)
    yield from line('strings', 5, [(0,4, 70,4), (67,3, 65,1, 64,4), (64,5, 65,1, 67,2)], .87, -.35)
    yield from line('strings', 8, VIOLINS, 1.22, -.42)
    yield from line('horn', 9, [(0,4, 55,3, 52,1), (53,6, 57,2), (60,4, 0,4)], .82, -.13)
    yield from line('horn', 12, [(53,4, 58,4), (57,5, 0,3), (58,5, 55,3), (52,5, 0,3)], .91, -.13)
    # The cello takes the tune alone before the desks gradually join it.
    yield from line('cello', 16, STORM[:4], 1.18, .38, -12)
    yield from line('strings', 18, STORM[2:], 1.02, -.38)
    yield from line('horn', 20, STORM[4:], .76, -.13, -12)
    yield from line('clarinet', 22, [(0,4, 69,3, 74,1), (73,3, 69,1, 64,2, 0,2)], .79, .23)
    # Sun breaks through. The trumpets stop early, revealing the strings.
    yield from line('trumpet', 24, SALUTE[:2], .73, .21)
    yield from line('strings', 24, SALUTE, 1.04, -.41)
    yield from line('horn', 24, SALUTE[:6], .85, -.17, -12)
    yield from line('horn', 30, [(50,3, 55,1, 58,3, 57,1), (57,5, 0,3)], 1.02, -.17)

    # Woodwind solos emerge from the held chords. The last reed response
    # hands the opening A back to the horn as the loop turns.
    yield from line('oboe', 3, [(62,4, 58,2, 0,2), (0,5, 65,1, 64,2),
                                (62,6, 0,2)], .78, -.05)
    yield from line('flute', 10, [(0,4, 77,3, 76,1), (76,4, 72,3, 0,1),
                                  (74,5, 0,3)], .69, -.27)
    yield from line('clarinet', 15, [(0,4, 64,2, 60,2), (62,5, 58,3),
                                     (57,6, 0,2)], .74, .14)
    yield from line('oboe', 17, [(0,6, 69,1, 70,1), (70,4, 67,2, 63,2),
                                (62,6, 0,2)], .75, -.05)
    yield from line('trombone', 22, [(40,6, 0,2), (45,4, 40,2, 0,2),
                                     (38,7, 0,1), (45,5, 0,3)], .65, .25)
    yield from line('flute', 26, [(78,4, 74,2, 78,2), (79,5, 74,2, 0,1),
                                  (71,4, 76,3, 0,1)], .64, -.27)
    yield from line('clarinet', 29, [(0,4, 62,3, 60,1), (58,4, 55,3, 0,1),
                                     (52,3, 57,4, 0,1)], .83, .14)

    # Sustain common tones through changes of harmony instead of attacking a
    # block chord on every downbeat. Stagger bow changes between sections.
    for desk, (part, gain, pan) in enumerate([
        ('bass', .81, .3), ('cello', .60, .14),
        ('viola', .63, .10), ('strings', .61, -.23),
    ]):
        i = 0
        while i < len(HARMONY):
            end = i+1
            pitch = HARMONY[i][desk]
            if end < 32 and HARMONY[end][desk] == pitch:
                end += 1
            level = max(ARC[i:end])*gain
            if i < 4 and desk == 3:
                level *= .64
            yield note(part, i*4+.027*desk, (end-i)*4-.055, pitch, level, pan)
            i = end

    # Short answering bow strokes in the build only.
    for i, rhythm in [(18,[2.5,3]), (19,[1.5,3.5]), (20,[0,1,2.5,3]),
                      (21,[0,.75,1,2,3.5]), (22,[0,1.5,2,3,3.5]), (23,[0,1,2])]:
        for j, beat in enumerate(rhythm):
            yield note('short', i*4+beat, .4, HARMONY[i][1+j%2],
                       ARC[i]*(.69 if beat%2==0 else .52), .08)
    # A distant muster heard across the water. Leave the return to the
    # strings, without a drum cadence under the last horn response.
    for bar, level in [(8,45), (18,46), (24,68)]:
        yield note('drum', bar*4, 2, None, level, .02)
    for bar, beat, pitch, level in [(4,0,45,46), (12,0,46,51), (18,0,39,47),
                                    (20,0,43,53), (21,2,45,41), (22,0,45,50),
                                    (23,2,45,55), (24,0,38,72), (28,0,40,46)]:
        yield note('timpani', bar*4+beat, 2, pitch, level, .19)
    for bar, beats in [(19,[2,2.75,3]), (20,[0,2]), (21,[1,3,3.5]), (22,[0,1.75,2,3])]:
        for beat in beats:
            yield note('snare', bar*4+beat, .28, None, ARC[bar]*(.44 if beat%2==0 else .31), .32)
    for i in range(8):
        yield note('snare', 92+i*.25, .16, None, 24+3*i, .32)
    for bar, strength in [(8,31),(18,34),(24,53)]:
        yield note('cymbal', bar*4, 2.8, None, strength, -.27)
