"""v3 picture pass: the source film follows the cleaned voice edit; the dock, the real-app section and the
'Scout at work' section are cut in; new sections get karaoke captions in the film's style."""
import sys, subprocess, numpy as np, cv2
OUT=sys.argv[1]; ONLY=[float(v) for v in sys.argv[2].split(',')] if len(sys.argv)>2 else None
sys.argv=[sys.argv[0],'/tmp/unused.mp4']
sys.path.insert(0,'/home/claude/vid/build'); import render_video as R
sys.path.insert(0,'/home/claude/vid/v3'); from edl3 import *; import captions
FPS,W,H=30,1920,1080
CLIPS=[(39.60,'/home/claude/vid/stage/flow.mp4',out_time(51.27)-39.60,True),
       (out_time(61.6),'/home/claude/vid/v3/ui.mp4',27.34,True),
       (out_time(97.60),'/home/claude/vid/stage/reel.mp4',out_time(108.2)-out_time(97.60),False),
       (out_time(114.5),'/home/claude/vid/stage/end.mp4',duration()-out_time(114.5),False)]
XF=0.35
TOTAL=duration()
# output -> source map for the voice/picture pieces
SEG=[];o=0.0
for a,b in vpieces():
    SEG.append((o,a,b)); o+=b-a
def out2src(t):
    for o,a,b in SEG:
        if o<=t<o+(b-a)+1e-9: return a+(t-o), o
    return SEG[-1][2]-1/FPS, SEG[-1][0]
def clip_at(t):
    for t0,p,L,cap in CLIPS:
        if t0<=t<t0+L: return t0,p,L,cap
    return None
def overlay(img,ov):
    a=np.asarray(ov)[...,3:4]/255.0; rgb=np.asarray(ov)[...,2::-1]
    return (img*(1-a)+rgb*a).astype(np.uint8)
def main():
    n0,n1=0,int(TOTAL*FPS)
    if ONLY: n0,n1=int(ONLY[0]*FPS),int(ONLY[1]*FPS)
    src=R.Reader(R.SRC,max(0,out2src(n0/FPS)[0]-0.5)); readers={}
    enc=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{W}x{H}','-r',str(FPS),'-i','-',
        '-c:v','libx264','-preset','medium','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',OUT],stdin=subprocess.PIPE)
    prev=None; prev_seg=None; last_src=None; last_clip=None; prev_cam=None
    def src_frame(tt):
        nonlocal src, prev_cam
        if tt<src.i/FPS-0.05: src=R.Reader(R.SRC,max(0,tt-0.2))
        orig=src.at(tt)
        box=R.caption_box(orig); clean=R.erase_caption(orig,box)
        cx,cy,s=R.camera(tt); M=R.affine(cx,cy,s)
        img=cv2.warpAffine(clean,M,(W,H),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REFLECT)
        img=R.sharpen(img,np.clip((s-1.1)*0.9,0,0.45)); R.draw_highlights(img,tt,M,orig)
        R.paste_caption(img,orig,box); R.paste_bar(img,orig); return img
    for n in range(n0,n1):
        t=n/FPS; c=clip_at(t)
        if c:
            t0,p,L,cap=c
            if p not in readers: readers[p]=R.Reader(p,max(0,t-t0))
            img=readers[p].at(t-t0).copy()
            if cap:
                ov=captions.render(t)
                if ov is not None: img=overlay(img,ov)
            if t-t0<XF and last_src is not None:        # dissolve in from the film
                k=R.quint((t-t0)/XF); img=cv2.addWeighted(last_src,1-k,img,k,0)
            last_clip=img; seg=('clip',t0)
        else:
            tt,o=out2src(t); img=src_frame(tt); last_src=img; seg=('src',o)
            # dissolve out of a clip that just ended
            for t0,p,L,cap in CLIPS:
                if 0<=t-(t0+L)<XF and last_clip is not None:
                    k=R.quint((t-(t0+L))/XF); img=cv2.addWeighted(last_clip,1-k,img,k,0)
            # soften the voice-edit jump cuts inside the film: 3 frames
            if prev is not None and prev_seg is not None and prev_seg!=seg and prev_seg[0]=='src':
                blend=prev.copy(); jc=0
            if prev_seg is not None and prev_seg!=seg and prev_seg[0]=='src': jump=(prev.copy(),0)
        if 'jump' in dir() and jump is not None and seg[0]=='src':
            j,k=jump
            if k<3: img=cv2.addWeighted(j,(3-k)/4,img,1-(3-k)/4,0); jump=(j,k+1)
            else: jump=None
        prev=img; prev_seg=seg
        enc.stdin.write(img.tobytes())
        if n%300==0: print(f'{t:6.1f}/{TOTAL:.1f}',flush=True)
    enc.stdin.close(); enc.wait()
if __name__=='__main__': main()
