import numpy as np, soundfile as sf, librosa
x, sr = sf.read('audio/mix_voice.wav')
W = [(2.67,3.21),(9.13,9.56),(16.78,17.18),(22.53,22.93),(28.34,28.74),(33.32,33.78),(38.03,38.43),(40.3,43.06),
     (45.04,45.42),(51.70,52.01),(58.13,58.53),(61.37,61.72),(69.76,70.11),(76.54,76.98),(83.73,84.14),(97.66,98.12),
     (99.12,99.29),(100.47,100.62),(101.61,101.80),(102.99,103.13),(104.11,104.29),(105.49,105.62),(106.60,106.79),
     (107.99,108.31),(109.89,110.23),(110.58,110.83),(112.73,113.11),(113.3,115.0)]
n_fft, hop = 2048, 256
f = librosa.fft_frequencies(sr=sr, n_fft=n_fft)
hi = f > 900
tw = np.clip((f - 900) / 600, 0, 1)[:, None]          # fade the clamp in from 0.9 to 1.5 kHz
out = []
for c in range(2):
    S = librosa.stft(x[:, c], n_fft=n_fft, hop_length=hop)
    M, P = np.abs(S), np.angle(S)
    fr = lambda t: int(t * sr / hop)
    G = np.ones_like(M)
    for a, b in W:
        a0, b0 = fr(a - 0.06), fr(b + 0.10)
        ctx = np.concatenate([M[:, fr(a - 0.7):fr(a - 0.12)], M[:, fr(b + 0.12):fr(b + 0.7)]], 1)
        ref = np.percentile(ctx, 75, axis=1)[:, None] * 1.4 + 1e-9
        seg = M[:, a0:b0]
        g = np.minimum(1, ref / (seg + 1e-12))
        g = 1 - tw * (1 - g)
        # taper in/out over 40 ms
        n = seg.shape[1]; r = max(2, int(0.04 * sr / hop))
        ramp = np.ones(n); ramp[:r] = np.linspace(0, 1, r); ramp[-r:] = np.linspace(1, 0, r)
        G[:, a0:b0] = np.minimum(G[:, a0:b0], 1 - ramp * (1 - g))
    # the cold chirp at 117.0-117.4: remove 2.4-5.6 kHz
    a0, b0 = fr(116.98), fr(117.42)
    band = ((f > 2400) & (f < 5600))[:, None]
    nb = b0 - a0; tap = np.minimum(1, np.minimum(np.arange(nb), np.arange(nb)[::-1]) / 6.0)
    G[:, a0:b0] = np.where(band, 1 - 0.8 * tap[None, :], G[:, a0:b0])
    out.append(librosa.istft(M * G * np.exp(1j * P), hop_length=hop, length=len(x)))
y = np.stack(out, 1)
sf.write('audio/mix_clean.wav', y, sr, subtype='FLOAT')
d = lambda v: 20 * np.log10(np.sqrt((v ** 2).mean()) + 1e-12)
print('removed energy', round(d(x - y), 1), 'dB; mix', round(d(y), 1))
