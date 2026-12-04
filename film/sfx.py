"""New sound design, placed on the output timeline. Everything is synthesized here (no samples, no licences).
Warm = energy below 3 kHz, slow attacks, no hiss on top."""
import sys, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve
sys.path.insert(0, '/home/claude/vid/build'); import edl
SR = 48000
mix, _ = sf.read('/home/claude/vid/audio/mix_edit.wav')
N = len(mix); bus = np.zeros((N, 2))
rng = np.random.default_rng(7)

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

WHOOSH_SRC = [2.9, 9.35, 17.0, 22.7, 28.5, 33.5, 38.2, 58.3, 61.5, 70.0, 76.8, 84.0, 97.9, 113.0]
STEP_SRC = [99.2, 100.55, 101.7, 103.05, 104.2, 105.55, 106.7, 108.1, 110.0, 110.7]          # the step-by-step strip: lighter
seq0 = edl.out_time(edl.SEQ[0]); seq1 = seq0 + 9.403
for i, w in enumerate(WHOOSH_SRC):
    s, pre = whoosh(); place(s, edl.out_time(w) - pre, -21, pan=(-0.25 if i % 2 else 0.25))
for i, w in enumerate(STEP_SRC):
    s, pre = whoosh(0.18, 0.26, 380, 1300); place(s, edl.out_time(w) - pre, -27, pan=(-0.3 if i % 2 else 0.3))
for t in (seq0, seq1):
    s, pre = whoosh(0.30, 0.5, 220, 1700); place(s, t - pre + 0.05, -19)

# ---------------------------------------------------------------- warm chirp: rounded, lower, with body
def chirp_note(f_a, f_b, dur, vib=6.0):
    n = int(dur * SR); t = np.arange(n) / SR
    f = f_a * (f_b / f_a) ** ((t / dur) ** 0.8) * (1 + 0.012 * np.sin(2 * np.pi * vib * t))
    ph = 2 * np.pi * np.cumsum(f) / SR
    env = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 1.6
    s = np.sin(ph) + 0.32 * np.sin(2 * ph + 0.3) + 0.12 * np.sin(3 * ph) + 0.18 * np.sin(0.5 * ph)   # a sub-octave gives it chest
    return s * env
def chirp(kind='hello'):
    gap = lambda d: np.zeros(int(d * SR))
    if kind == 'hello':      # "pi-pee-yu": three rising-falling notes, 1.1-1.9 kHz (the old one sat at 3-5 kHz)
        s = np.concatenate([chirp_note(1150, 1650, 0.085), gap(0.045), chirp_note(1250, 1850, 0.095), gap(0.05), chirp_note(1750, 1300, 0.16, 7)])
    else:                    # a single soft "pip" for a landing
        s = chirp_note(1250, 1700, 0.09)
    s = sosfilt(butter(2, 4200, 'low', fs=SR, output='sos'), s)
    return room(s / np.abs(s).max(), 0.7, 0.26)
place(chirp('hello'), edl.out_time(117.03), -11)            # the closing logo: the chirp that was cold
place(chirp('hello'), edl.out_time(42.95), -16)             # Scout's name appears
place(chirp('pip'), seq0 + 0.40, -17, pan=-0.2)             # lands on the dock
place(chirp('hello'), seq0 + 8.62, -16, pan=0.2)            # waves at the end of the dock

# ---------------------------------------------------------------- the dock: marimba plucks on every landing, in G (the bed drones on G)
def marimba(f, dur=0.55):
    n = int(dur * SR); t = np.arange(n) / SR
    s = np.sin(2 * np.pi * f * t) * np.exp(-t * 7) + 0.25 * np.sin(2 * np.pi * f * 4 * t) * np.exp(-t * 30) + 0.06 * np.sin(2 * np.pi * f * 9.2 * t) * np.exp(-t * 60)
    s *= np.minimum(1, t / 0.003)
    thump = rng.standard_normal(n) * np.exp(-t * 90); thump = sosfilt(butter(2, 600, 'low', fs=SR, output='sos'), thump) * 0.4
    s = s + thump
    return room(s / np.abs(s).max(), 0.45, 0.2)
NOTE = {'G4': 392.0, 'Bb4': 466.16, 'C5': 523.25, 'D5': 587.33, 'F5': 698.46, 'G5': 783.99}
LAND = [(0.385, 'G4'), (1.382, 'Bb4'), (2.349, 'C5'), (2.833, 'D5'), (4.256, 'F5'), (4.740, 'G5'), (5.707, 'D5'), (6.670, 'F5'), (7.643, 'G5')]
for i, (t, nme) in enumerate(LAND):
    place(marimba(NOTE[nme]), seq0 + t, -15, pan=np.interp(t, [0, 9.4], [-0.45, 0.45]))
# soft pops as each card rises, ticks while Scout types, a click on "Research it", a two-note chime when the reel posts
def pop(f=700):
    n = int(0.07 * SR); t = np.arange(n) / SR
    return np.sin(2 * np.pi * np.cumsum(f + 500 * t / 0.07) / SR) * np.exp(-t * 45) * np.minimum(1, t / 0.002)
for t in [0.40, 1.40, 2.37, 2.85, 3.20, 3.34, 3.48, 5.72, 6.69, 7.66]: place(pop(), seq0 + t, -27)
def tick():
    n = int(0.018 * SR); t = np.arange(n) / SR; s = rng.standard_normal(n) * np.exp(-t * 400)
    return sosfilt(butter(2, [1200, 4000], 'band', fs=SR, output='sos'), s)
for k in range(13): place(tick(), seq0 + 4.30 + k * 0.028 + rng.uniform(-0.004, 0.004), -24, pan=0.15)
place(tick() * 2.5, seq0 + 4.745, -16)
def bell(f, dur=1.2):
    n = int(dur * SR); t = np.arange(n) / SR
    s = np.sin(2 * np.pi * f * t) * np.exp(-t * 4) + 0.35 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 9)
    return room(s * np.minimum(1, t / 0.004), 0.8, 0.3)
place(bell(1046.5), seq0 + 7.95, -24, 0.3); place(bell(1567.98), seq0 + 8.10, -26, 0.3)
# Treg's beams: a soft rising shimmer
n = int(0.6 * SR); t = np.arange(n) / SR
sh = sum(np.sin(2 * np.pi * f * (1 + 0.4 * t) * t) for f in (784, 1175, 1568)) * np.sin(np.pi * t / 0.6) ** 2
place(room(sh / np.abs(sh).max(), 0.6, 0.3), seq0 + 2.95, -27)

sf.write('/home/claude/vid/audio/sfx.wav', bus, SR, subtype='FLOAT')
print('sfx peak dBFS', round(20 * np.log10(np.abs(bus).max()), 1))
