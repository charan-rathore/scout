"""Record the real Scout web app in slow motion via CDP screencast, then retime to real speed.
Animations run at 1/SLOW speed (CDP Animation.setPlaybackRate) and every scripted wait is scaled, so
screencast frames (~10-20/s) become 40-80 real frames/s: smooth at 30 fps after retiming."""
import base64, json, os, sys, time, subprocess, shutil
from playwright.sync_api import sync_playwright
SLOW = 4.0

class Rec:
    def __init__(s, pg, cdp, out):
        s.pg, s.cdp, s.out = pg, cdp, out; s.frames = []; s.t0 = None
        os.makedirs(out, exist_ok=True)
        cdp.on("Page.screencastFrame", s._frame)
    def _frame(s, ev):
        now = time.monotonic()
        if s.t0 is None: s.t0 = now
        fn = f"{s.out}/{len(s.frames):05d}.jpg"
        open(fn, "wb").write(base64.b64decode(ev["data"]))
        s.frames.append(((now - s.t0) / SLOW, fn))
        try: s.cdp.send("Page.screencastFrameAck", {"sessionId": ev["sessionId"]})
        except Exception: pass
    def start(s):
        s.cdp.send("Animation.enable"); s.cdp.send("Animation.setPlaybackRate", {"playbackRate": 1 / SLOW})
        s.cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 92, "maxWidth": 3840, "maxHeight": 2160, "everyNthFrame": 1})
    def wait(s, sec):          # real-time seconds in the film
        end = time.monotonic() + sec * SLOW
        while time.monotonic() < end: s.pg.wait_for_timeout(20)
    def stop(s):
        s.cdp.send("Page.stopScreencast")
    def marks(s): return s.frames

def type_slow(r, loc, text, cps=18, chunk=1):
    loc.click()
    for i in range(0, len(text), chunk):
        loc.press_sequentially(text[i:i+chunk]); r.wait(chunk / cps)

def smooth_scroll(r, y, dur=0.8):
    r.pg.evaluate("""([y,d])=>{const s=scrollY,t0=performance.now();return new Promise(res=>{function f(){const k=Math.min(1,(performance.now()-t0)/d);const e=k<.5?16*k**5:1-(-2*k+2)**5/2;scrollTo(0,s+(y-s)*e);k<1?requestAnimationFrame(f):res()}f()})}""", [y, dur * 1000 * SLOW])

def assemble(frames, out_mp4, fps=30, start=0.0, end=None):
    """Pick, for each output frame time, the latest screencast frame at or before it."""
    tmp = out_mp4 + ".d"; shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
    end = end or frames[-1][0]
    j = 0; n = int((end - start) * fps)
    for i in range(n):
        t = start + i / fps
        while j + 1 < len(frames) and frames[j + 1][0] <= t: j += 1
        os.link(frames[j][1], f"{tmp}/{i:05d}.jpg")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(fps), "-i", f"{tmp}/%05d.jpg",
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "14", "-pix_fmt", "yuv420p", out_mp4], check=True)
    shutil.rmtree(tmp)
