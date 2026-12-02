"""Section D-F: the real Scout app (recorded at 2x) in a browser window on the robin wallpaper, with a directed camera,
a cursor, and the Wispr Flow dictation pill. Output: ui.mp4, film-local time 0 = out 55.40."""
import subprocess, sys, numpy as np, cv2
FPS,W,H=30,1920,1080; DUR=27.34
TAKE='/home/claude/vid/rec/take1.mp4'
def quint(x): x=min(1,max(0,x)); return 16*x**5 if x<.5 else 1-(-2*x+2)**5/2
def pw(knots,t):
    for (a,x),(b,y) in zip(knots,knots[1:]):
        if t<=b: return x+(y-x)*(t-a)/(b-a)
    return knots[-1][1]
REMAP=[(0,0.6),(2.26,5.0),(2.9,5.39),(4.1,6.63),(5.9,8.25),(7.96,12.4),(10.5,15.65),(10.6,15.70),(16.84,19.0),(19.84,20.25),(22.34,21.05),(24.04,23.66),(27.34,27.4)]
CAM=[(0,960,560,0.84),(0.9,1090,205,1.55),(2.26,1110,205,1.55),(2.9,1640,250,1.45),(3.6,1090,390,1.2),(4.6,1480,385,1.55),
     (5.9,960,600,1.15),(7.4,960,620,1.15),(7.96,1090,195,1.5),(10.3,1110,195,1.5),(10.6,1300,300,1.25),(11.6,720,445,1.7),
     (13.6,730,445,1.75),(14.06,150,500,2.1),(16.3,150,505,2.15),(16.84,1480,390,1.6),(19.3,1100,690,1.35),(19.84,1150,690,1.35),
     (22.34,960,560,1.0),(24.04,1130,700,1.15),(26.5,1130,660,1.25),(27.34,1130,655,1.26)]
def cam(t):
    for (a,*p),(b,*q) in zip(CAM,CAM[1:]):
        if t<=b:
            k=quint((t-a)/(b-a)); return [x+(y-x)*k for x,y in zip(p,q)]
    return CAM[-1][1:]
# window geometry in "stage" units (UI css px); chrome sits above the UI
CH=52
def stage_bg():
    """Wallpaper + window chrome at 2x, in stage coords (-200..2120, -260..1240)."""
    X0,Y0,SW,SH=-260,-330,2440,1680; s=2
    img=np.zeros((SH*s,SW*s,3),np.float32)
    yy=np.linspace(0,1,SH*s)[:,None]
    top=np.array([241,232,207])[::-1]; bot=np.array([208,188,134])[::-1]   # BGR of #cfe8f1 -> #86bcd0
    img[:]=(top*(1-yy)+bot*yy)[:,None,:] if False else 0
    c0=np.array([0xf1,0xe8,0xcf],np.float32); c1=np.array([0xd0,0xbc,0x86],np.float32)
    img[:]=(c0[None,None,:]*(1-yy[...,None])+c1[None,None,:]*yy[...,None])
    img=img.astype(np.uint8)
    rng=np.random.default_rng(3)
    for _ in range(260):
        x,y=int(rng.random()*SW*s),int(rng.random()*SH*s); r=int(1+rng.random()*4); a=0.3+rng.random()*0.5
        cv2.circle(img,(x,y),r,(255,255,255),-1,cv2.LINE_AA)
    # window shadow
    sh=np.zeros((SH*s,SW*s),np.float32)
    cv2.rectangle(sh,((0-X0)*s,(-CH-Y0+30)*s),((1920-X0)*s,(1080-Y0+40)*s),1,-1)
    sh=cv2.GaussianBlur(sh,(0,0),60)*0.35
    img=(img*(1-sh[...,None])).astype(np.uint8)
    # chrome bar
    x0,y0=(0-X0)*s,(-CH-Y0)*s; x1=(1920-X0)*s; y1=(0-Y0)*s
    cv2.rectangle(img,(x0,y0),(x1,y1),(236,238,240),-1)
    cv2.line(img,(x0,y1-1),(x1,y1-1),(214,216,220),2)
    for i,col in enumerate([(94,95,255),(46,189,254),(65,200,40)]):
        cv2.circle(img,(x0+(26+i*22)*s,y0+26*s),7*s,col,-1,cv2.LINE_AA)
    # address field
    ax0,ax1=x0+640*s,x0+1280*s
    cv2.rectangle(img,(ax0,y0+11*s),(ax1,y0+41*s),(250,250,250),-1,cv2.LINE_AA)
    cv2.putText(img,'scout-cloud.vercel.app/app',(ax0+240*s,y0+32*s),cv2.FONT_HERSHEY_SIMPLEX,0.62*s,(90,90,90),2*s//2+1,cv2.LINE_AA)
    return img,X0,Y0,s
BG,X0,Y0,BS=stage_bg()
def M_stage_to_out(cx,cy,s):   # stage(ui css px) -> output px
    return np.float64([[s,0,W/2-s*cx],[0,s,H/2-s*cy]])
CUR=np.array([[0,0],[0,34],[8,26],[14,40],[20,37],[14,24],[25,24]],np.float32)
def cursor(img,x,y,press):
    sc=1.0-0.12*press
    pts=(CUR*sc+np.float32([x,y])).astype(np.int32)
    cv2.fillPoly(img,[pts+np.int32([2,3])],(60,60,60),cv2.LINE_AA)
    cv2.fillPoly(img,[pts],(255,255,255),cv2.LINE_AA)
    inner=(CUR*sc*0.78+np.float32([x+2.2,y+5])).astype(np.int32); cv2.fillPoly(img,[inner],(20,20,20),cv2.LINE_AA)
CURK=[(2.3,1300,520,0),(2.85,1814,266,0),(2.95,1814,266,1),(3.3,1760,320,0),(9.9,1500,330,0),(10.5,1827,228,0),(10.62,1827,228,1),(11.0,1760,300,0),
      (19.0,1400,760,0),(19.7,1618,690,0),(19.86,1618,690,1),(20.4,1618,690,0)]
def cursor_at(t):
    if t<2.3 or t>20.4: return None
    for (a,*p),(b,*q) in zip(CURK,CURK[1:]):
        if t<=b:
            k=quint((t-a)/(b-a)); return [x+(y-x)*k for x,y in zip(p,q)]
    return CURK[-1][1:]
WISPR=cv2.imread('/home/claude/vid/logos/wispr.png',cv2.IMREAD_UNCHANGED)
def pill(img,M,t,t0,t1):
    a=min(quint((t-t0)/0.25),quint((t1-t)/0.25))
    if a<=0: return
    cx,cy=W/2,862; s=1.0
    w,h=int(230*s),int(54*s); x0,y0=int(cx-w/2),int(cy-h/2)
    ov=img.copy()
    cv2.rectangle(ov,(x0+h//2,y0),(x0+w-h//2,y0+h),(24,24,24),-1,cv2.LINE_AA)
    cv2.circle(ov,(x0+h//2,y0+h//2),h//2,(24,24,24),-1,cv2.LINE_AA); cv2.circle(ov,(x0+w-h//2,y0+h//2),h//2,(24,24,24),-1,cv2.LINE_AA)
    for i in range(22):
        amp=abs(np.sin(t*11+i*0.8))*(0.35+0.65*abs(np.sin(i*1.9+t*3)))
        bx=x0+int((70+i*6.6)*s); bh=int((6+amp*30)*s/2)
        cv2.line(ov,(bx,y0+h//2-bh),(bx,y0+h//2+bh),(255,255,255),max(1,int(2.6*s)),cv2.LINE_AA)
    lg=cv2.resize(WISPR,(int(34*s),int(34*s)),interpolation=cv2.INTER_AREA)
    lx,ly=x0+int(18*s),y0+int(10*s); al=lg[...,3:4]/255.0
    if lx<0 or ly<0 or ly+lg.shape[0]>H or lx+lg.shape[1]>W: cv2.addWeighted(ov,a,img,1-a,0,img); return
    ov[ly:ly+lg.shape[0],lx:lx+lg.shape[1]]=(ov[ly:ly+lg.shape[0],lx:lx+lg.shape[1]]*(1-al)+lg[...,:3]*al).astype(np.uint8)
    cv2.addWeighted(ov,a,img,1-a,0,img)
def main(out):
    rd=subprocess.Popen(['ffmpeg','-v','error','-i',TAKE,'-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE,bufsize=10**8)
    TW,TH=3840,2160; tfps=30; cache={}; ti=-1; frame=None
    enc=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-c:v','libx264','-crf','14','-preset','medium','-pix_fmt','yuv420p',out],stdin=subprocess.PIPE)
    for n in range(int(DUR*FPS)):
        t=n/FPS; tt=pw(REMAP,t); want=int(round(tt*tfps))
        while ti<want:
            raw=rd.stdout.read(TW*TH*3)
            if len(raw)<TW*TH*3: break
            frame=np.frombuffer(raw,np.uint8).reshape(TH,TW,3); ti+=1
        cx,cy,s=cam(t); M=M_stage_to_out(cx,cy,s)
        # background: stage px -> bg px is (x-X0)*BS
        Mb=M@np.float64([[1/BS,0,X0],[0,1/BS,Y0],[0,0,1]])
        img=cv2.warpAffine(BG,Mb,(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
        # UI: take px (2x) -> stage px
        Mu=M@np.float64([[0.5,0,0],[0,0.5,0],[0,0,1]])
        ratio=2/s; src=frame
        if ratio>1.05: src=cv2.GaussianBlur(frame,(0,0),0.45*(ratio-1))
        ui=cv2.warpAffine(src,Mu,(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT)
        mask=cv2.warpAffine(np.ones((TH//8,TW//8),np.float32),Mu@np.float64([[8,0,0],[0,8,0],[0,0,1]]),(W,H),flags=cv2.INTER_LINEAR)
        img=(img*(1-mask[...,None])+ui*mask[...,None]).astype(np.uint8)
        pill(img,M,t,0.15,2.5); pill(img,M,t,7.9,10.45)
        c=cursor_at(t)
        if c:
            x,y=M@np.array([c[0],c[1],1.0]); cursor(img,x,y,c[2])
        enc.stdin.write(img.tobytes())
        if n%150==0: print(round(t,1),flush=True)
    enc.stdin.close(); enc.wait()
if __name__=='__main__': main(sys.argv[1] if len(sys.argv)>1 else 'ui.mp4')
