import numpy as np, soundfile as sf, librosa, json
from edl3 import *
A='/home/claude/vid/audio/'
voice,sr=sf.read(A+'voice.wav'); bed,_=sf.read(A+'bed.wav')
S=lambda t:int(round(t*sr))

# --- 1. de-whoosh the BED only (source whooshes sat on old transitions) ---
W=[(2.67,3.21),(9.13,9.56),(16.78,17.18),(22.53,22.93),(28.34,28.74),(33.32,33.78),(38.03,38.43),(40.3,42.80),
   (45.04,45.42),(51.70,52.01),(58.13,58.53),(61.37,61.72),(69.76,70.11),(76.54,76.98),(83.73,84.14),(109.89,110.23),(110.58,110.83),(112.73,113.11),(113.3,115.0)]
n_fft,hop=2048,256
f=librosa.fft_frequencies(sr=sr,n_fft=n_fft); tw=np.clip((f-900)/600,0,1)[:,None]
fr=lambda t:int(t*sr/hop)
out=[]
for c in range(2):
    X=librosa.stft(bed[:,c],n_fft=n_fft,hop_length=hop); M,P=np.abs(X),np.angle(X); G=np.ones_like(M)
    for a,b in W:
        a0,b0=fr(a-0.06),fr(b+0.10)
        ctx=np.concatenate([M[:,fr(a-0.7):fr(a-0.12)],M[:,fr(b+0.12):fr(b+0.7)]],1)
        ref=np.percentile(ctx,75,axis=1)[:,None]*1.4+1e-9
        seg=M[:,a0:b0]; g=1-tw*(1-np.minimum(1,ref/(seg+1e-12)))
        n=seg.shape[1]; r=max(2,int(0.04*sr/hop)); ramp=np.ones(n); ramp[:r]=np.linspace(0,1,r); ramp[-r:]=np.linspace(1,0,r)
        G[:,a0:b0]=np.minimum(G[:,a0:b0],1-ramp*(1-g))
    out.append(librosa.istft(M*G*np.exp(1j*P),hop_length=hop,length=len(bed)))
bed=np.stack(out,1)

def splice(x,pieces,xf):
    """concatenate source pieces with equal-power crossfades of xf seconds."""
    n=S(xf); res=np.zeros((0,2))
    for a,b in pieces:
        seg=x[S(a):S(b)+n].copy()
        if len(res) and n:
            w=np.sin(np.linspace(0,np.pi/2,n))[:,None]
            res[-n:]=res[-n:]*w[::-1]+seg[:n]*w; seg=seg[n:]
        res=np.concatenate([res,seg])
    return res[:len(res)-n] if n else res

# --- 2. voice: free cuts + silence for the new section ---
vp=vpieces()
parts=[]
for a,b in vp:
    for at,nb in INSERTS:
        if a<at<b:   # split the piece at the insert
            parts.append((a,at)); parts.append(('gap',nb*BEAT)); a=at
        elif abs(a-at)<1e-9: parts.append(('gap',nb*BEAT))
    parts.append((a,b))
v=np.zeros((0,2)); n=S(0.012)
for p in parts:
    if p[0]=='gap': v=np.concatenate([v,np.zeros((S(p[1]),2))]); continue
    v=np.concatenate([v[:-n] if len(v) else v, splice(voice,[p],0)[:]]) if False else np.concatenate([v,splice(voice,[p],0)])
# re-do with crossfades within contiguous runs
runs=[];cur=[]
for p in parts:
    if p[0]=='gap': runs.append(cur); runs.append(p); cur=[]
    else: cur.append(p)
runs.append(cur)
v=np.concatenate([splice(voice,r,0.012) if r and r[0]!='gap' else np.zeros((S(r[1]),2)) for r in runs if r])

# --- 3. bed: same free cuts in the un-beated intro, whole-beat cuts after ---
intro_cuts=[c for c in VCUTS if c[1]<17.6]
beat_cuts=[];debt=0.0
for a,b in VCUTS:
    if b<17.6 or a>=NEW_AT-0.01: continue
    debt+=b-a
    while debt>BEAT/2:
        g=snap((a+b)/2)
        while any(abs(g-x)<1e-6 for x in beat_cuts): g+=BEAT
        beat_cuts.append(g); debt-=BEAT
bp=[];t=0.0
ev=[]   # (position, kind, data): cuts remove [x,y); inserts add loop beats in front of x
for c0,c1 in intro_cuts: ev.append((c0,'cut',c1))
for g in sorted(beat_cuts): ev.append((g-0.03,'cut',g+BEAT-0.03))
loop0=snap(52.2)-0.03
for at,nb in INSERTS: ev.append((snap(at)-0.03,'ins',nb))
for x,k,d in sorted(ev):
    if k=='cut': bp.append((t,x)); t=d
    else:
        x=max(x,t); bp.append((t,x)); bp.append((loop0,loop0+d*BEAT)); t=x
bp.append((t,SRC_END)); bp=[p for p in bp if p[1]-p[0]>0.02]; extra=sum(n for _,n in INSERTS)
bd=splice(bed,bp,0.015)
for m0,m1 in MUTES:
    i0,i1=S(out_time(m0)),S(out_time(m1)); f=S(0.08)
    v[i0:i1]*=0; v[max(0,i0-f):i0]*=np.linspace(1,0,min(f,i0))[:,None]
L=max(len(v),len(bd)); pad=lambda x:np.pad(x,((0,L-len(x)),(0,0)))
v,bd=pad(v),pad(bd)
sf.write(A+'v3_voice_edit.wav',v,sr,subtype='FLOAT'); sf.write(A+'v3_bed_edit.wav',bd,sr,subtype='FLOAT')
json.dump({'beat_cuts':sorted(beat_cuts),'bed_pieces':bp,'extra_beats':extra,'len':L/sr},open('bed_edl.json','w'),indent=1)
print('voice',len(v)/sr,'bed',len(bd)/sr,'beat cuts',len(beat_cuts),'extra',extra,'expected',duration())
