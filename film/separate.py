import numpy as np, librosa, soundfile as sf
y, sr = librosa.load('src/demo.wav', sr=48000, mono=False)
n_fft, hop = 4096, 1024
S = [librosa.stft(c, n_fft=n_fft, hop_length=hop) for c in y]
mag = (np.abs(S[0]) + np.abs(S[1]))/2
filt = librosa.decompose.nn_filter(mag, aggregate=np.median, metric='cosine', width=int(librosa.time_to_frames(2.5, sr=sr, hop_length=hop)))
filt = np.minimum(mag, filt)
mi = librosa.util.softmask(filt, 2*(mag-filt), power=2)
mv = librosa.util.softmask(mag-filt, 3*filt, power=2)
mv = mv/(mv+mi+1e-9)
f = librosa.fft_frequencies(sr=sr, n_fft=n_fft)
# voice lives in 80 Hz - 9 kHz; keep the rest in the bed
band = ((f>80)&(f<9000)).astype(float)[:,None]
mv = mv*band
for name, m in (('voice', mv), ('bed', 1-mv)):
    out = np.stack([librosa.istft(s*m, hop_length=hop, length=y.shape[1]) for s in S], 1)
    sf.write(f'audio/{name}.wav', out, sr, subtype='FLOAT')
x,_=sf.read('src/demo.wav'); v,_=sf.read('audio/voice.wav'); b,_=sf.read('audio/bed.wav')
db=lambda a:20*np.log10(np.sqrt((a**2).mean())+1e-12)
print('voice',round(db(v),1),'bed',round(db(b),1),'recon err',round(db(x-v-b),1))
