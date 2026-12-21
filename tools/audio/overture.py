"""First Light. Original music for the Mayday: Pacific flight room.

Two dotted beats to a bar. A solitary horn calls across the water, strings
answer in F major, a side drum musters the flight and the trumpets take up
the call. The last four bars return to the opening without a final cutoff.
"""

from random import Random

BPM = 90
BEATS = 40 * 3

# Bass, lower desks, upper desks. Inner voices move by step under the calls.
# The last A7 resolves on the loop. Dynamics breathe in two-bar arcs.
CHORDS = [
    (38, 50, 53, 69), (40, 48, 55, 67), (34, 50, 53, 69), (31, 50, 58, 65),
    (33, 50, 53, 65), (34, 50, 57, 65), (31, 50, 58, 64), (33, 49, 55, 64),
    (29, 48, 57, 65), (28, 48, 55, 67), (38, 50, 53, 69), (36, 52, 57, 69),
    (34, 50, 53, 70), (33, 48, 53, 69), (31, 50, 58, 67), (33, 49, 55, 64),
    (31, 50, 58, 65), (34, 50, 53, 69), (38, 50, 57, 65), (36, 52, 55, 67),
    (31, 50, 58, 67), (34, 50, 53, 65), (33, 50, 55, 64), (33, 49, 55, 64),
    (38, 50, 53, 69), (40, 48, 55, 67), (34, 50, 53, 70), (33, 48, 53, 69),
    (31, 50, 58, 67), (29, 50, 57, 65), (40, 50, 55, 70), (33, 49, 55, 69),
    (34, 50, 53, 69), (36, 48, 55, 67), (38, 50, 53, 65), (36, 50, 57, 65),
    (34, 50, 53, 65), (31, 50, 58, 64), (33, 50, 55, 64), (33, 49, 55, 64),
]
DYNAMIC = [
    54, 60, 57, 50, 63, 71, 64, 52,
    55, 62, 68, 59, 65, 69, 72, 59,
    63, 72, 79, 68, 74, 80, 84, 91,
    99, 93, 90, 83, 94, 88, 83, 75,
    69, 60, 57, 50, 51, 49, 42, 40,
]

# (pitch, number of eighths) pairs in each bar. Zero is a breath.
CALL = [
    (57,3, 62,2, 65,1), (64,4, 62,1, 60,1), (58,5, 0,1), (),
    (57,2, 62,1, 65,3), (65,2, 64,1, 62,3), (58,3, 60,1, 62,2), (61,4, 0,2),
]
REPLY = [
    (0,2, 69,1, 72,3), (76,4, 74,1, 72,1), (69,3, 65,2, 67,1), (69,5, 0,1),
    (70,3, 74,2, 77,1), (76,2, 72,1, 69,3), (67,2, 69,1, 70,1, 74,2), (73,4, 0,2),
]
MUSTER = [
    (55,2, 58,1, 62,2, 0,1), (0,1, 62,2, 65,2, 64,1),
    (62,4, 57,2), (60,3, 55,2, 0,1),
    (55,3, 62,2, 65,1), (65,2, 62,1, 58,3),
    (57,2, 62,1, 64,3), (61,3, 0,3),
]
CREST = CALL[:3] + [
    (60,3, 65,2, 69,1), (67,4, 65,1, 62,1), (65,2, 64,1, 62,3),
    (58,2, 62,1, 67,3), (64,4, 61,1, 0,1),
]
HOME = [
    (62,3, 65,2, 64,1), (60,4, 55,2), (57,5, 0,1), (),
    (0,3, 53,2, 57,1), (58,4, 55,2), (57,5, 0,1), (),
]


def events():
    rng = Random(47)

    def note(inst, at, length, pitch, level, pan, advance=0):
        # Tiny offsets between sections keep attacks from locking together.
        return (inst, at + rng.uniform(-.014,.014) - advance, length, pitch,
                round(level + rng.uniform(-2,2)), pan)

    def line(inst, first, bars, gain, pan, transpose=0):
        for i, bar in enumerate(bars, first):
            t = i*3
            for j in range(0,len(bar),2):
                key,n = bar[j:j+2]
                if key:
                    phrasing = .90 if n == 1 else 1 if not j else .96
                    length = n*.5 + (.085 if j+2 < len(bar) and bar[j+2] else -.035)
                    yield note(inst,t,length,key+transpose,DYNAMIC[i]*gain*phrasing,pan,.048)
                t += n*.5

    yield from line('horn',0,CALL,1.26,-.16)
    yield from line('strings',8,REPLY,1.16,-.32)
    yield from line('horn',16,MUSTER,1.09,-.16)
    yield from line('trumpet',24,CREST,.93,.12,12)
    yield from line('horn',32,HOME,1.11,-.16)

    # Short answers across the ensemble. Leave room between the last calls.
    yield from line('strings',2,[(0,3, 74,2, 72,1),(70,3, 69,2, 67,1)],1,-.32)
    yield from line('horn',10,[(0,3, 57,2, 60,1),(64,3, 60,2, 0,1)],1,-.16)
    yield from line('horn',14,[(58,3, 62,3),(61,4, 0,2)],1,-.16)
    yield from line('strings',18,[(0,2,69,1,74,3),(72,3,67,3),(70,4,69,1,67,1),
                                 (65,3,70,3),(69,3,74,3),(73,5,0,1)],.86,-.32)
    yield from line('horn',24,[(50,4,53,2),(55,4,52,2),(53,4,50,2),(53,5,0,1),
                              (58,4,55,2),(57,4,53,2),(55,3,58,3),(57,5,0,1)],.86,-.13)
    yield from line('strings',32,[(74,3,72,3),(67,3,64,3),(65,5,0,1)],.91,-.28)

    for i,(root,tenor,alto,high) in enumerate(CHORDS):
        t = i*3
        v = DYNAMIC[i]
        yield note('bass',t,2.89,root,.84*v,.18,.022)
        yield note('strings',t,3.08,tenor,.72*v,.28,.063)
        yield note('strings',t,3.09,alto,.66*v,.05,.042)
        if i not in (0,1,38,39):
            yield note('strings',t,3.05,high,.53*v,-.19,.07)
        if 12 <= i < 32:
            # A bowed pulse develops into a running figure before the crest.
            for slot in ([0,3,5] if i<16 else [0,2,3,4,5] if i<24 else [0,2,3,5]):
                key = [tenor,alto,alto,tenor,alto,tenor+12][slot]
                yield note('short',t+slot*.5,.33,key,v*(.76 if slot%3==0 else .50),.19)
        if i in (0,4,8,12,14,32) or 16<=i<32:
            yield note('drum',t,1.25,None,.85*v,0)
        if i in (17,19,21,22,23,25,27,29,30):
            yield note('drum',t+1.5,.86,None,.62*v,0)
        if 16<=i<32:
            for beat,accent in [(0,.63),(1,.34),(1.5,.52),(2.5,.39)]:
                if beat==2.5 and i in (19,23,27,31):
                    continue
                yield note('snare',t+beat,.27,None,v*accent,.24)
        if i in (7,15,19,23,27,31):
            # A pickup roll into each new section.
            for j in range(6):
                yield note('snare',t+2+j/6,.14,None,v*(.26+.064*j),.24)
        if i in (8,16,24,28,32):
            yield note('cymbal',t,2.75,None,v*(.69 if i==24 else .43),-.28)
