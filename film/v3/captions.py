"""Karaoke captions for the new sections, in the film's style: white bold words, the spoken word in haldi."""
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from edl3 import out_time
F='/home/claude/vid/stage/fonts/'
def font(sz):
    f=ImageFont.truetype(F+'sans.ttf',sz)
    try: f.set_variation_by_axes([650])
    except Exception: pass
    return f
FONT=font(34); DEVA=ImageFont.truetype(F+'deva.ttf',34)
FIX={'Whisperflow,':'With Wispr Flow,','nest':'next','research':'research'}
def words():
    W=[]
    for l in open('/home/claude/vid/asr/words.txt'):
        a,b,w=l.split(None,2); W.append((float(a),w.strip()))
    for l in open('/home/claude/vid/asr/rest.txt'):
        a,w=l.split(None,1); W.append((float(a),w.strip()))
    out=[]
    for t,w in W:
        if 63.58<=t<69.62 or 97.6<=t<108.2: continue
        w=FIX.get(w,w)
        if w=='that' and abs(t-44.9)<0.05: w='agent that'
        out.append((out_time(t),w))
    return out
WORDS=words()
def phrases():
    P=[];cur=[]
    for t,w in WORDS:
        cur.append((t,w))
        if w[-1] in '.?' or (w[-1]==',' and len(cur)>=4) or len(cur)>=8: P.append(cur);cur=[]
    if cur: P.append(cur)
    return P
PH=phrases()
GOLD=(255,194,51); WHITE=(255,255,255)
def render(t,W=1920,H=1080,y=990):
    """RGBA overlay for output time t, or None."""
    for i,p in enumerate(PH):
        t0=p[0][0]-0.12; t1=(PH[i+1][0][0]-0.12) if i+1<len(PH) else p[-1][0]+0.8
        t1=min(t1,p[-1][0]+1.0)
        if t0<=t<t1: break
    else: return None
    img=Image.new('RGBA',(W,H),(0,0,0,0)); d=ImageDraw.Draw(img)
    toks=[w for _,w in p]; widths=[d.textlength(w+' ',font=FONT) for w in toks]
    tw=sum(widths)-d.textlength(' ',font=FONT); x=(W-tw)/2
    a=min(1,(t-t0)/0.12,(t1-t)/0.12)
    pad=22; d.rounded_rectangle((x-pad,y-30,x+tw+pad,y+30),radius=18,fill=(18,18,20,int(178*a)))
    cur=max([j for j,(tt,_) in enumerate(p) if tt<=t+0.02] or [0])
    for j,(w,wd) in enumerate(zip(toks,widths)):
        col=GOLD if j==cur else WHITE
        d.text((x,y),w,font=FONT,fill=col+(int(255*a),),anchor='lm'); x+=wd
    return img
