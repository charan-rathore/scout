"""Picture pass: re-frames the original scripts/film with a directed camera, highlights, a spotlight and smooth transitions,
and drops in the 3D workflow scene. Captions and the top progress bar are pasted back unmoved, so they stay readable.
Times in the source unless they say out."""
import subprocess, sys, json
import numpy as np, cv2
sys.path.insert(0, '/home/claude/vid/build'); import edl

FPS, W, H = 30, 1920, 1080
SRC, SEQV = '/home/claude/vid/src/demo.mov', '/home/claude/vid/scene/scout-dock.mp4'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/vid/build/picture.mp4'
ONLY = [float(v) for v in sys.argv[2].split(',')] if len(sys.argv) > 2 else None   # out-time window for previews

# ------------------------------------------------------------------ output timeline (picture)
SEQ_OUT0 = edl.out_time(edl.SEQ[0]); SEQ_LEN = 9.403
VPIECES = [('src', 0.0, 1.75), ('src', 2.10, edl.SEQ[0]), ('seq', 0, SEQ_LEN), ('src', edl.SEQ[1], 63.709),
           ('src', 64.192, 77.90), ('src', 78.869, 83.38), ('src', 83.864, 98.41), ('src', 98.894, edl.SRC_END)]
def where(tout):
    t = 0.0
    for k, a, b in VPIECES:
        L = b - a
        if tout < t + L - 1e-9: return (k, a + (tout - t))
        t += L
    return ('src', VPIECES[-1][2] - 1 / FPS)
TOTAL = sum(b - a for _, a, b in VPIECES)

def seq_caption_src(tl):
    """Source time whose caption belongs under the 3D scene at local time tl (inserted beats hold the caption)."""
    B = edl.BEAT
    if tl < 0.868: return 45.45 + tl
    if tl < 0.868 + 4 * B: return 46.318
    tl2 = tl - 4 * B
    if tl2 < 47.741 - 45.45: return 45.45 + tl2
    if tl2 < 47.741 - 45.45 + 2 * B: return 47.741
    return 45.45 + tl2 - 2 * B

# ------------------------------------------------------------------ camera
def quint(x): return 16 * x ** 5 if x < 0.5 else 1 - (-2 * x + 2) ** 5 / 2
def keyed(keys, t):
    if t <= keys[0][0]: return keys[0][1:]
    for (t0, *a), (t1, *b) in zip(keys, keys[1:]):
        if t <= t1:
            k = quint((t - t0) / (t1 - t0))
            return tuple(x + (y - x) * k for x, y in zip(a, b))
    return keys[-1][1:]
SHOTS = {   # directed moves: (t, cx, cy, scale), first and last keys are the resting frame
    'news':     [(18.75, 960, 540, 1.0), (20.15, 1390, 762, 1.36), (22.00, 1384, 758, 1.42), (22.48, 960, 540, 1.0)],
    'reddit':   [(23.25, 960, 540, 1.0), (24.15, 560, 420, 1.72), (25.42, 575, 415, 1.75), (25.74, 960, 430, 1.32), (26.08, 1360, 390, 1.72), (27.25, 1350, 388, 1.75), (27.95, 960, 540, 1.0)],
    'articles': [(38.50, 960, 540, 1.0), (39.00, 600, 322, 1.60), (39.55, 612, 326, 1.63), (39.83, 960, 360, 1.28), (40.12, 1320, 330, 1.60), (40.58, 1318, 332, 1.63), (41.05, 960, 540, 1.0)],
}
WHOOSH = [2.9, 9.35, 17.0, 22.7, 28.5, 33.5, 38.2, 51.9, 58.3, 61.5, 70.0, 76.8, 84.0, 97.9, 99.2, 100.55, 101.7, 103.05, 104.2,
          105.55, 106.7, 108.1, 110.0, 110.7, 112.9]
def drift(t):
    return (960 + 10 * np.sin(t * 0.37), 540 + 7 * np.sin(t * 0.29 + 1), 1.025 + 0.012 * np.sin(t * 0.21))
def camera(t):
    cx, cy, s = drift(t)
    for keys in SHOTS.values():
        a, b = keys[0][0], keys[-1][0]
        if a - 0.4 <= t <= b + 0.4:
            w = quint(np.clip((t - (a - 0.4)) / 0.4, 0, 1)) * quint(np.clip(((b + 0.4) - t) / 0.4, 0, 1))
            kx, ky, ks = keyed(keys, t)
            cx, cy, s = cx + (kx - cx) * w, cy + (ky - cy) * w, s + (ks - s) * w
    for wt in WHOOSH:   # lean into each transition, in time with the new whoosh
        s *= 1 + 0.028 * np.exp(-((t - wt) / 0.13) ** 2)
    hw, hh = W / 2 / s, H / 2 / s
    cx, cy = np.clip(cx, hw, W - hw), np.clip(cy, hh, H - hh)
    return cx, cy, s
def affine(cx, cy, s):
    return np.float32([[s, 0, W / 2 - s * cx], [0, s, H / 2 - s * cy]])

# ------------------------------------------------------------------ highlights, tracked on their card
HL = [
    dict(name='news', ref=21.6, roi=(930, 612, 1850, 895), style='marker', on=(20.30, 21.25), off=22.30,
         quads=[[(1380, 688), (1732, 682), (1732, 730), (1380, 736)], [(958, 757), (1218, 753), (1218, 796), (958, 800)]]),
    dict(name='redditL', ref=25.5, roi=(30, 215, 675, 650), style='underline', on=(24.25, 24.85), off=25.55,
         quads=[[(62, 280), (588, 295), (588, 322), (62, 307)]]),
    dict(name='redditR', ref=25.5, roi=(1240, 150, 1905, 585), style='underline', on=(26.05, 26.80), off=27.45,
         quads=[[(1258, 240), (1842, 216), (1842, 244), (1258, 268)], [(1258, 260), (1470, 254), (1470, 284), (1258, 290)]]),
    dict(name='outlook', ref=40.6, roi=(77, 100, 893, 480), style='marker', on=(38.95, 39.50), off=39.95,
         quads=[[(498, 312), (876, 310), (876, 352), (498, 354)], [(118, 360), (450, 358), (450, 400), (118, 402)]]),
    dict(name='fpj', ref=40.6, roi=(1018, 165, 1876, 500), style='marker', on=(40.05, 40.45), off=40.95,
         quads=[[(1316, 281), (1552, 278), (1552, 306), (1316, 309)]]),
]
orb = cv2.ORB_create(3000)
def grab(t):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{t:.3f}', '-i', SRC, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], capture_output=True)
    return np.frombuffer(r.stdout, np.uint8).reshape(H, W, 3)
for h in HL:
    ref = grab(h['ref']); g = cv2.cvtColor(ref, cv2.COLOR_BGR2GRAY)
    m = np.zeros_like(g); x0, y0, x1, y1 = h['roi']; m[y0:y1, x0:x1] = 255
    h['kp'], h['des'] = orb.detectAndCompute(g, m); h['last'] = np.eye(3)
bf = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True)
def track(h, frame):
    g = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    x0, y0, x1, y1 = h['roi']; pad = 80
    m = np.zeros_like(g); m[max(0, y0 - pad):y1 + pad, max(0, x0 - pad):x1 + pad] = 255
    kp, des = orb.detectAndCompute(g, m)
    if des is not None and len(kp) > 20:
        ms = sorted(bf.match(h['des'], des), key=lambda x: x.distance)[:400]
        if len(ms) > 25:
            a = np.float32([h['kp'][x.queryIdx].pt for x in ms]); b = np.float32([kp[x.trainIdx].pt for x in ms])
            Hm, inl = cv2.findHomography(a, b, cv2.RANSAC, 3.0)
            if Hm is not None and inl.sum() > 20:
                h['last'] = 0.6 * Hm / Hm[2, 2] + 0.4 * h['last']    # light smoothing so marks never jitter
    return h['last']

def lerp_poly(q, k):
    """The part of quad q revealed left to right by k in [0,1]."""
    q = np.float32(q); tl, tr, br, bl = q
    return np.float32([tl, tl + (tr - tl) * k, bl + (br - bl) * k, bl])

def draw_highlights(img, t, M, frame):
    dim = None
    for h in HL:
        a, b = h['on']
        if not (a - 0.35 <= t <= h['off'] + 0.25): continue
        Hm = track(h, frame)
        n = len(h['quads']); span = (b - a) / n
        fade = 1 - np.clip((t - h['off']) / 0.25, 0, 1)
        # spotlight: dim the frame around the card
        x0, y0, x1, y1 = h['roi']
        roi = cv2.perspectiveTransform(np.float32([[(x0, y0), (x1, y0), (x1, y1), (x0, y1)]]), Hm)[0]
        roi = cv2.transform(roi[None], M)[0]
        sw = quint(np.clip((t - (a - 0.35)) / 0.35, 0, 1)) * fade
        if sw > 0:
            mk = np.zeros((H // 4, W // 4), np.float32); cv2.fillConvexPoly(mk, np.int32(roi / 4), 1.0)
            mk = cv2.GaussianBlur(mk, (0, 0), 14); mk = cv2.resize(mk, (W, H))
            d = 1 - 0.42 * sw * (1 - mk)
            dim = d if dim is None else np.minimum(dim, d)
        for i, q in enumerate(h['quads']):
            k = np.clip((t - (a + i * span)) / span, 0, 1)
            if k <= 0: continue
            k = 1 - (1 - k) ** 3
            pq = cv2.perspectiveTransform(lerp_poly(q, k)[None], Hm)[0]
            pq = cv2.transform(pq[None], M)[0]
            if h['style'] == 'marker':
                # haldi marker under the words: multiply, with a slightly ragged pen edge
                mk = np.zeros((H, W), np.float32); cv2.fillConvexPoly(mk, np.int32(pq), 1.0, cv2.LINE_AA)
                mk = cv2.GaussianBlur(mk, (0, 0), 1.6) * 0.62 * fade
                col = np.float32([51, 194, 255]) / 255   # BGR of #ffc233
                img[:] = (img * (1 - mk[..., None] + mk[..., None] * col)).astype(np.uint8)
            else:
                # glowing haldi underline under the title on the dark posts
                p0 = (pq[3] + (pq[3] - pq[0]) * 0.18); p1 = (pq[2] + (pq[2] - pq[1]) * 0.18)
                glow = np.zeros((H, W), np.float32)
                cv2.line(glow, tuple(np.int32(p0)), tuple(np.int32(p1)), 1.0, 5, cv2.LINE_AA)
                halo = cv2.GaussianBlur(glow, (0, 0), 7) * 1.4
                a_ = np.clip(glow + halo, 0, 1) * fade
                col = np.float32([51, 194, 255])
                img[:] = (img * (1 - a_[..., None]) + col * a_[..., None]).astype(np.uint8)
    if dim is not None:
        img[:] = (img * dim[..., None]).astype(np.uint8)

# ------------------------------------------------------------------ captions and the progress bar stay put
def caption_box(orig):
    band = cv2.cvtColor(orig[900:1050, 600:1320], cv2.COLOR_BGR2GRAY)
    rows = np.where((band > 95).sum(1) > 6)[0]
    if len(rows) == 0: return None
    return (470, 900 + rows[0] - 30, 1450, min(1056, 900 + rows[-1] + 32))
FEATHER = 12
def paste_caption(img, orig, box):
    if box is None: return
    x0, y0, x1, y1 = box
    m = np.zeros((H, W), np.float32); m[y0:y1, x0:x1] = 1
    m = cv2.GaussianBlur(m, (0, 0), FEATHER / 2)[..., None]
    sl = (slice(max(0, y0 - 30), min(H, y1 + 30)), slice(x0 - 30, x1 + 30))
    img[sl] = (img[sl] * (1 - m[sl]) + orig[sl] * m[sl]).astype(np.uint8)
def erase_caption(orig, box):
    """A copy of the frame with the caption box filled from the picture just above it, so the camera move never shows a second caption."""
    if box is None: return orig
    x0, y0, x1, y1 = box; x0 -= 20; x1 += 20; y0 = max(0, y0 - 12); y1 = min(H, y1 + 8)
    hh = y1 - y0; src_ = orig[max(0, y0 - hh):y0, x0:x1][::-1]
    if src_.shape[0] < hh: src_ = np.concatenate([src_, np.repeat(src_[-1:], hh - src_.shape[0], 0)])
    fill = cv2.GaussianBlur(src_, (0, 0), 9)
    out = orig.copy(); m = np.ones((hh, x1 - x0), np.float32)
    m = cv2.GaussianBlur(np.pad(m, 12), (0, 0), 5)[12:-12, 12:-12][..., None]
    out[y0:y1, x0:x1] = (out[y0:y1, x0:x1] * (1 - m) + fill * m).astype(np.uint8)
    return out
def paste_bar(img, orig):
    img[0:7] = orig[0:7]

# ------------------------------------------------------------------ readers
class Reader:
    def __init__(self, path, start=0.0):
        self.p = subprocess.Popen(['ffmpeg', '-v', 'error', '-ss', f'{start:.3f}', '-i', path, '-vf', f'fps={FPS},scale={W}:{H}', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], stdout=subprocess.PIPE, bufsize=10 ** 8)
        self.i = int(round(start * FPS)) - 1; self.f = None
    def at(self, t):
        want = int(round(t * FPS))
        while self.i < want:
            raw = self.p.stdout.read(W * H * 3)
            if len(raw) < W * H * 3: break
            self.f = np.frombuffer(raw, np.uint8).reshape(H, W, 3).copy(); self.i += 1
            if hasattr(self, 'hook'): self.hook(self.i / FPS, self.f)
        return self.f

def sharpen(img, amt):
    if amt <= 0: return img
    bl = cv2.GaussianBlur(img, (0, 0), 1.1)
    return cv2.addWeighted(img, 1 + amt, bl, -amt, 0)

def main():
    n0, n1 = 0, int(round(TOTAL * FPS))
    if ONLY: n0, n1 = int(ONLY[0] * FPS), int(ONLY[1] * FPS)
    first = where(n0 / FPS)
    src = Reader(SRC, max(0, (first[1] if first[0] == 'src' else edl.SEQ[0]) - 0.5))
    seqr = Reader(SEQV, 0)
    capcache = {}
    def hook(t, f):   # keep the captions and progress bar of the replaced source span for the 3D scene
        if edl.SEQ[0] - 0.05 <= t <= edl.SEQ[1] + 0.05:
            capcache[int(round(t * FPS))] = (f[0:7].copy(), f[860:1080].copy())
    src.hook = hook
    enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                            '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', OUT], stdin=subprocess.PIPE)
    prev_cam = None; last_src = None; last_seq = None
    for n in range(n0, n1):
        tout = n / FPS
        kind, tt = where(tout)
        if kind == 'src':
            orig = src.at(tt); last_src = orig
            box = caption_box(orig); clean = erase_caption(orig, box)
            cx, cy, s = camera(tt)
            vel = 0 if prev_cam is None else np.hypot(cx - prev_cam[0], cy - prev_cam[1]) * s + abs(s - prev_cam[2]) * 900
            prev_cam = (cx, cy, s)
            M = affine(cx, cy, s)
            if vel > 14:     # motion blur on fast glides: average sub-frame camera positions
                acc = np.zeros((H, W, 3), np.float32)
                for d in (-0.4, -0.2, 0, 0.2, 0.4):
                    c2 = camera(tt + d / FPS); acc += cv2.warpAffine(clean, affine(*c2), (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
                img = (acc / 5).astype(np.uint8)
            else:
                img = cv2.warpAffine(clean, M, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
            img = sharpen(img, np.clip((s - 1.1) * 0.9, 0, 0.45))
            draw_highlights(img, tt, M, orig)
            paste_caption(img, orig, box); paste_bar(img, orig)
            # leaving the source for the 3D scene: push in and hand over
            if 0 <= SEQ_OUT0 - tout < 0.001: pass
        else:
            # make sure the source reader has passed the replaced span (captions are cached on the way)
            src.at(edl.SEQ[1] - 1 / FPS)
            frame = seqr.at(tt); last_seq = frame
            img = frame.copy()
            ci = int(round(seq_caption_src(tt) * FPS))
            ci = min(capcache, key=lambda k: abs(k - ci))
            bar, band = capcache[ci]
            band_full = np.zeros((H, W, 3), np.uint8); band_full[860:1080] = band
            paste_caption(img, band_full, caption_box(band_full)); img[0:7] = bar
            # in: the Scout logo pushes forward and dissolves into the dock world
            if tt < 0.36:
                k = quint(tt / 0.36)
                M2 = affine(960, 540, 1 + 0.22 * k)
                out = cv2.warpAffine(last_src, M2, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
                img = cv2.addWeighted(out, 1 - k, img, k, 0)
        # out: the dock world hands back to the scripts/film
        if kind == 'src' and last_seq is not None:
            since = tout - (SEQ_OUT0 + SEQ_LEN)
            if 0 <= since < 0.3:
                k = quint(since / 0.3)
                held = cv2.warpAffine(last_seq, affine(960, 540, 1 + 0.12 * k), (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
                img = cv2.addWeighted(held, 1 - k, img, k, 0)
        enc.stdin.write(img.tobytes())
        if n % 150 == 0: print(f'{tout:6.2f}s / {TOTAL:.2f}', flush=True)
    enc.stdin.close(); enc.wait()

if __name__ == '__main__':
    main()
