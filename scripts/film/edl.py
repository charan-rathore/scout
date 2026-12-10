"""One edit list for picture and sound. Times in source seconds unless noted.
Cuts remove whole beats (124 BPM, beat 0.4838 s), starting 30 ms before a kick, so the groove never stumbles.
The 3D workflow scene replaces the network diagram (source 45.45-51.95) and gets 6 extra beats
(4 after "that listens", 2 after "investigates"), built from a music-only beat at source 63.709."""
BEAT = 0.4838
SRC_END = 119.74
Q = (63.709, 64.192)            # one clean beat of the bed (no voice)
CUTS = [(1.75, 2.10), (63.709, 64.192), (77.90, 78.869), (83.38, 83.864), (98.41, 98.894)]
SEQ = (45.45, 51.95)            # replaced picture
INSERTS = [(46.318, 4), (47.741, 2)]   # (source time, beats) inserted into the sound at kick-aligned points

def pieces():
    """Ordered list of ('src', a, b) or ('ins', beats, at_src) for the SOUND."""
    marks = sorted([(a, 'cut', b) for a, b in CUTS] + [(t, 'ins', n) for t, n in INSERTS])
    out, cur = [], 0.0
    for t, kind, v in marks:
        out.append(('src', cur, t))
        if kind == 'cut':
            cur = v
        else:
            out.append(('ins', v, t)); cur = t
    out.append(('src', cur, SRC_END))
    return [p for p in out if p[0] == 'ins' or p[2] - p[1] > 1e-6]

def out_time(src_t):
    """Output time of a source time (not inside a cut)."""
    t = 0.0
    for p in pieces():
        if p[0] == 'ins':
            t += p[1] * BEAT; continue
        a, b = p[1], p[2]
        if src_t < a: break
        if src_t <= b: return t + (src_t - a)
        t += b - a
    return t

def duration():
    return sum(p[1] * BEAT if p[0] == 'ins' else p[2] - p[1] for p in pieces())

SEQ_OUT = (None, None)
if __name__ == '__main__':
    for p in pieces(): print(p)
    print('duration', round(duration(), 3))
    print('seq out', round(out_time(SEQ[0]), 3), round(out_time(SEQ[1]), 3), 'len', round(out_time(SEQ[1]) - out_time(SEQ[0]), 3))
    for s in [17.0, 22.7, 28.4, 38.2, 42.13, 117.03]: print(s, '->', round(out_time(s), 3))
