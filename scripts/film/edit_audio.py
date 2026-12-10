import numpy as np, soundfile as sf, sys
from scipy.signal import butter, sosfilt
sys.path.insert(0, 'build'); import edl
x, sr = sf.read('audio/mix_clean.wav')
xf = int(0.012 * sr)
def seg(a, b): return x[int(round(a * sr)):int(round(b * sr))].copy()
def fade(s):
    r = np.linspace(0, 1, xf)[:, None]; s[:xf] *= r; s[-xf:] *= r[::-1]; return s
q = seg(*edl.Q)
qn = int(round(edl.BEAT * sr)); q = q[:qn] if len(q) >= qn else np.pad(q, ((0, qn - len(q)), (0, 0)))
parts = []
for p in edl.pieces():
    if p[0] == 'src':
        parts.append(seg(p[1], p[2] + xf / sr))   # carries an xf tail of real continuation for the crossfade
    else:
        n = p[1]
        ins = np.concatenate([q] * n + [q[:xf]])
        # breakdown: low-pass that opens across the insert (600 Hz -> 8 kHz), in blocks
        L = len(ins); blk = int(0.02 * sr); y = np.zeros_like(ins)
        zi = None
        for i in range(0, L, blk):
            fc = 600 * (8000 / 600) ** (i / L)
            sos = butter(2, fc, 'low', fs=sr, output='sos')
            if zi is None: zi = np.zeros((sos.shape[0], 2, 2))
            y[i:i + blk], zi = sosfilt(sos, ins[i:i + blk], axis=0, zi=zi)
        parts.append(y * 0.92)
# overlap-add with short crossfades so joints never click
out = parts[0]
for p in parts[1:]:
    a, b = out[-xf:].copy(), p[:xf].copy()
    r = np.linspace(0, 1, xf)[:, None]
    out = np.concatenate([out[:-xf], a * (1 - r) + b * r, p[xf:]])
out = out[:-xf]
sf.write('audio/mix_edit.wav', out, sr, subtype='FLOAT')
print('length', round(len(out) / sr, 4), 'expected', round(edl.duration(), 4))
