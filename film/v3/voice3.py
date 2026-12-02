import numpy as np, soundfile as sf, librosa, scipy.ndimage as nd
from edl3 import out_time
A='/home/claude/vid/audio/'
v,sr=sf.read(A+'v3_voice_edit.wav')
d0,d1=out_time(44.95),out_time(97.45)
n_fft,hop=4096,1024
f=librosa.fft_frequencies(sr=sr,n_fft=n_fft)
mono=v.mean(1)
X=librosa.stft(mono,n_fft=n_fft,hop_length=hop); M=np.abs(X)
fr=lambda t:int(t*sr/hop)
E=20*np.log10(M+1e-9)
act=E.max(0)>np.percentile(E.max(0),40)      # voiced frames only
def ltas(a,b):
    idx=np.arange(fr(a),fr(b)); idx=idx[act[idx]]
    return 10*np.log10((M[:,idx]**2).mean(1)+1e-12)
ch=ltas(0.2,out_time(42.5)); dh=ltas(d0,d1)
diff=nd.gaussian_filter1d(ch-dh,8)
band=(f>90)&(f<9000)
diff-=np.average(diff[band],weights=(M.mean(1)[band]))   # match tone, not level
g=np.clip(0.8*diff,-6,6); g[f<90]=0; g[f>12000]=np.clip(g[f>12000],-6,0)
for fq in [100,200,400,800,1600,3200,6400,10000]:
    print(fq, round(float(np.interp(fq,f,g)),1))
G=10**(g/20)
out=[]
for c in range(2):
    Xc=librosa.stft(v[:,c],n_fft=n_fft,hop_length=hop)
    w=np.zeros(Xc.shape[1]); a,b=fr(d0),fr(d1); w[a:b]=1
    w=nd.uniform_filter1d(w,9)                      # ~0.2 s ramps at the speaker change
    Gm=1+(G[:,None]-1)*w[None,:]
    # light denoise on Dhruv: gate bins below the noise floor
    Mc=np.abs(Xc); floor=np.percentile(Mc[:,a:b],20,axis=1)[:,None]
    gate=np.clip((Mc-1.5*floor)/(Mc+1e-12),0.25,1); Gm*=1+(gate-1)*w[None,:]
    out.append(librosa.istft(Xc*Gm,hop_length=hop,length=len(v)))
sf.write(A+'v3_voice_match.wav',np.stack(out,1),sr,subtype='FLOAT')
