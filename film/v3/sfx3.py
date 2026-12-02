"""v3 sound design on the output timeline: warm whooshes on cuts, marimba on the bird's landings and checks, clicks and
typing for the real-app section. The bird's chirp is the original one from the film (it lives in the music bed)."""
import sys, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve
sys.path.insert(0,'/home/claude/vid/v3'); from edl3 import out_time
SR=48000
pre_,_=sf.read('/home/claude/vid/audio/v3_premaster.wav'); N=len(pre_); bus=np.zeros((N,2)); rng=np.random.default_rng(7)
def db(x): return 10 ** (x / 20)
def place(sig, t, gain_db=0, pan=0.0):
    i = int(round(t * SR)); s = sig * db(gain_db)
    if s.ndim == 1: s = np.stack([s * np.sqrt(0.5 * (1 - pan)), s * np.sqrt(0.5 * (1 + pan))], 1) * np.sqrt(2)
    j = min(N, i + len(s)); bus[i:j] += s[:j - i]
def room(sig, decay=0.55, wet=0.22):
    n = int(decay * SR); ir = rng.standard_normal(n) * np.exp(-np.linspace(0, 7, n))
    ir = sosfilt(butter(2, 3000, 'low', fs=SR, output='sos'), ir); ir /= np.abs(ir).sum() ** 0.5 * 6
    out = np.concatenate([sig, np.zeros(n)]); return out * (1 - wet) + fftconvolve(out, ir)[:len(out)] * wet

# ---------------------------------------------------------------- warm whoosh: filtered pink-ish noise with a rising band and a soft low body
def whoosh(pre=0.32, post=0.42, f0=260, f1=1500):
    n = int((pre + post) * SR); t = np.arange(n) / SR
    w = rng.standard_normal(n); w = np.cumsum(w); w -= np.convolve(w, np.ones(400) / 400, 'same')   # brownish, no fizz
    out = np.zeros(n); blk = 480; zi = None
    for i in range(0, n, blk):
        k = t[i] / pre if t[i] < pre else 1 - (t[i] - pre) / post * 0.6
        fc = f0 + (f1 - f0) * np.clip(k, 0, 1) ** 1.5
        sos = butter(2, [fc * 0.55, fc * 1.6], 'band', fs=SR, output='sos')
        if zi is None: zi = np.zeros((sos.shape[0], 2))
        out[i:i + blk], zi = sosfilt(sos, w[i:i + blk], zi=zi)
    env = np.where(t < pre, (t / pre) ** 2.2, np.exp(-(t - pre) / (post / 3.2)))
    body = np.sin(2 * np.pi * np.cumsum(np.where(t < pre, 95, 75 - 10 * (t - pre)) / SR)) * env * 0.35
    s = out / (np.abs(out).max() + 1e-9) * env + body
    s = sosfilt(butter(2, 3200, 'low', fs=SR, output='sos'), s)
    return room(s / np.abs(s).max(), 0.5, 0.18), pre

def marimba(f, dur=0.55):
    n = int(dur * SR); t = np.arange(n) / SR
    s = np.sin(2 * np.pi * f * t) * np.exp(-t * 7) + 0.25 * np.sin(2 * np.pi * f * 4 * t) * np.exp(-t * 30) + 0.06 * np.sin(2 * np.pi * f * 9.2 * t) * np.exp(-t * 60)
    s *= np.minimum(1, t / 0.003)
    thump = rng.standard_normal(n) * np.exp(-t * 90); thump = sosfilt(butter(2, 600, 'low', fs=SR, output='sos'), thump) * 0.4
    s = s + thump
    return room(s / np.abs(s).max(), 0.45, 0.2)
def pop(f=700):
    n = int(0.07 * SR); t = np.arange(n) / SR
    return np.sin(2 * np.pi * np.cumsum(f + 500 * t / 0.07) / SR) * np.exp(-t * 45) * np.minimum(1, t / 0.002)
def tick():
    n = int(0.018 * SR); t = np.arange(n) / SR; s = rng.standard_normal(n) * np.exp(-t * 400)
    return sosfilt(butter(2, [1200, 4000], 'band', fs=SR, output='sos'), s)
def bell(f, dur=1.2):
    n = int(dur * SR); t = np.arange(n) / SR
    s = np.sin(2 * np.pi * f * t) * np.exp(-t * 4) + 0.35 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 9)
    return room(s * np.minimum(1, t / 0.004), 0.8, 0.3)

NOTE={'G4':392.0,'Bb4':466.16,'C5':523.25,'D5':587.33,'F5':698.46,'G5':783.99,'Bb5':932.33}
for i,w in enumerate([2.9,9.35,17.0,22.7,28.5,33.5,38.2,51.9,113.0]):
    s,pre=whoosh(); place(s,out_time(w)-pre,-21,pan=(-0.25 if i%2 else 0.25))
U=out_time(61.6); R=out_time(97.6); E=out_time(114.5)
for t in (39.6,out_time(51.27),U,R,out_time(108.2),E):
    s,pre=whoosh(0.30,0.5,220,1700); place(s,t-pre+0.05,-20)
D=39.6
for k,t in enumerate([1.15,1.35,1.55,2.0,2.25,2.45,2.65,3.25,3.45,3.65,5.9,6.5]):
    place(marimba(list(NOTE.values())[k%6]),D+t,-19,np.interp(k,[0,11],[-0.4,0.4]))
for k in range(40): place(tick(),U+0.3+k*0.05+rng.uniform(-0.01,0.01),-30,0.1)
for k in range(30): place(tick(),U+8.0+k*0.08+rng.uniform(-0.01,0.01),-30,0.1)
for t in (2.9,10.6,19.84): place(tick()*3,U+t,-15)
for t in (10.75,10.9,11.05): place(pop(820),U+t,-27)
for k in range(1,6):
    s,pre=whoosh(0.12,0.22,500,1800); place(s,R+k*4*0.4838-pre,-27,pan=(-0.2 if k%2 else 0.2))
for t in (0.3,3.9,7.0): place(pop(660),R+t,-24)
sf.write('/home/claude/vid/audio/v3_sfx.wav',bus,SR,subtype='FLOAT')
print('ok',np.abs(bus).max())
