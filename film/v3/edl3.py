"""v3 edit decision list. Voice is cut freely (fillers, stutter, dead air);
the music bed is cut only in whole beats so it stays in groove."""
import numpy as np
BEAT, OFF = 0.4838, 0.33
SRC_END = 119.74
# (start, end) in source seconds removed from the VOICE (and picture)
VCUTS = [(1.75,2.13),(9.90,10.98),(12.10,12.30),(14.98,15.20),
         (27.85,28.15),(29.86,30.16),(33.20,33.84),(35.40,35.71),(36.64,36.84),(37.40,37.96),(39.45,40.13),
         (46.22,46.58),(50.95,51.27),(52.66,52.95),(57.86,58.10),(60.92,61.14),
         (63.58,69.62),            # the sunscreen sentence: the UI it described is gone
         (72.25,72.45),(75.68,76.18),(77.98,78.88),(83.02,83.72),(86.70,86.92)]
# v3.1: the step-by-step flow montage (97.6-108.2) stays, with its own audio
# music-only inserts (source time they go in front of, beats): the flow map breathes, then the reel plays
INSERTS = [(51.27, 8)]
# the old Masala & Co montage keeps its music but loses its voice; the Ajanta reel plays over it
MUTES = [(97.60, 108.20)]
NEW_AT, NEW_LEN = 1e9, 0.0        # legacy

def vpieces():
    out=[];t=0.0
    for a,b in VCUTS:
        out.append((t,a)); t=b
    out.append((t,SRC_END)); return out

def out_time(s):
    """source time -> output time (voice/picture timeline)."""
    o=s
    for a,b in VCUTS:
        if s>=b: o-=(b-a)
        elif s>a: o-=(s-a)
    for at,nb in INSERTS:
        if s>=at: o+=nb*BEAT
    return o

def duration(): return out_time(SRC_END)

def beat(k): return OFF+k*BEAT
def snap(t): return OFF+round((t-OFF)/BEAT)*BEAT

if __name__=='__main__':
    print('duration',round(duration(),2))
    for s in [17.3,43.1,63.1,70.0,76.4,84.1,94.3,97.6,108.4,113.1]: print(s,'->',round(out_time(s),2))
