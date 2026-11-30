"""Draws docs/images/architecture.svg: how something you noticed becomes a reel that brings customers.

Hand-drawn style (jittered double outlines, Poppins), the same visual language as the Kaam Ki Baat
diagram, built around Scout's own flow. Run: python3 scripts/architecture-diagram.py
Then render a PNG with any headless browser (scripts write only the SVG).
"""
import base64, json, math, random, html

random.seed(11)
W, H = 2480, 1990
out: list[str] = []
E = html.escape


def j(v, a=1.6):
    return v + random.uniform(-a, a)


def rough_rect(x, y, w, h, fill, r=26, sw=3.2, dash=False):
    def one(a):
        pts = f"M{j(x+r,a):.1f} {j(y,a):.1f} L{j(x+w-r,a):.1f} {j(y,a):.1f} Q{j(x+w,a):.1f} {j(y,a):.1f} {j(x+w,a):.1f} {j(y+r,a):.1f} L{j(x+w,a):.1f} {j(y+h-r,a):.1f} Q{j(x+w,a):.1f} {j(y+h,a):.1f} {j(x+w-r,a):.1f} {j(y+h,a):.1f} L{j(x+r,a):.1f} {j(y+h,a):.1f} Q{j(x,a):.1f} {j(y+h,a):.1f} {j(x,a):.1f} {j(y+h-r,a):.1f} L{j(x,a):.1f} {j(y+r,a):.1f} Q{j(x,a):.1f} {j(y,a):.1f} {j(x+r,a):.1f} {j(y,a):.1f}Z"
        return pts
    d = ' stroke-dasharray="14 10"' if dash else ""
    out.append(f'<path d="{one(1.6)}" fill="{fill}" stroke="#111" stroke-width="{sw}" stroke-linejoin="round"{d}/>')
    if not dash:
        out.append(f'<path d="{one(2.2)}" fill="none" stroke="#111" stroke-width="{sw*0.55:.2f}" stroke-linejoin="round" opacity=".55"/>')


def text(x, y, s, cls, anchor="start"):
    out.append(f'<text x="{x}" y="{y}" class="{cls}" text-anchor="{anchor}">{E(s)}</text>')


def lines(x, y, rows, cls, lh, anchor="start"):
    for i, r in enumerate(rows):
        text(x, y + i * lh, r, cls, anchor)


def arrow(pts, bend=0.0, dash=False, color="#111"):
    """A slightly bent hand-drawn arrow through two points, with an open head at the end."""
    (x1, y1), (x2, y2) = pts
    mx, my = (x1 + x2) / 2, (y1 + y2) / 2
    nx, ny = -(y2 - y1), (x2 - x1)
    L = math.hypot(nx, ny) or 1
    cx, cy = mx + nx / L * bend, my + ny / L * bend
    d = ' stroke-dasharray="12 9"' if dash else ""
    out.append(f'<path d="M{j(x1):.1f} {j(y1):.1f} Q{cx:.1f} {cy:.1f} {x2:.1f} {y2:.1f}" fill="none" stroke="{color}" stroke-width="3" stroke-linecap="round"{d}/>')
    a = math.atan2(y2 - cy, x2 - cx)
    for s in (0.45, -0.45):
        out.append(f'<path d="M{x2:.1f} {y2:.1f} L{x2 - 20*math.cos(a+s):.1f} {y2 - 20*math.sin(a+s):.1f}" stroke="{color}" stroke-width="3" stroke-linecap="round"/>')


def route(pts, dash=False):
    """A hand-drawn elbow arrow through several points with rounded corners."""
    d = f"M{pts[0][0]} {pts[0][1]}"
    for k in range(1, len(pts) - 1):
        (ax, ay), (bx, by), (cx, cy) = pts[k - 1], pts[k], pts[k + 1]
        r = 26
        ux, uy = (bx - ax), (by - ay); L1 = math.hypot(ux, uy); ux, uy = ux / L1, uy / L1
        vx, vy = (cx - bx), (cy - by); L2 = math.hypot(vx, vy); vx, vy = vx / L2, vy / L2
        d += f" L{bx - ux*r:.1f} {by - uy*r:.1f} Q{bx} {by} {bx + vx*r:.1f} {by + vy*r:.1f}"
    x2, y2 = pts[-1]
    d += f" L{x2} {y2}"
    dd = ' stroke-dasharray="12 9"' if dash else ""
    out.append(f'<path d="{d}" fill="none" stroke="#111" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"{dd}/>')
    (x1, y1) = pts[-2]
    a = math.atan2(y2 - y1, x2 - x1)
    for sgn in (0.45, -0.45):
        out.append(f'<path d="M{x2} {y2} L{x2 - 20*math.cos(a+sgn):.1f} {y2 - 20*math.sin(a+sgn):.1f}" stroke="#111" stroke-width="3" stroke-linecap="round"/>')


LOGOS = json.load(open("/tmp/logos.json"))  # simple-icons paths (24x24), real brand marks
SHOTS = json.load(open("/tmp/shots.json"))  # real Scout screens, captured on the recorded replay


def logo(name, x, y, size=30, color=None):
    L = LOGOS[name]
    out.append(f'<g transform="translate({x} {y}) scale({size/24:.3f})"><path d="{L["path"]}" fill="{color or L["hex"]}"/></g>')


def amazon(x, y, size=1.0):
    """A plain amazon.in wordmark with the smile, set in type (no logo file available)."""
    out.append(f'<g transform="translate({x} {y}) scale({size})"><text x="0" y="0" style="font:700 26px Arial,Helvetica,sans-serif;fill:#111;letter-spacing:-.5px">amazon</text>'
               '<text x="96" y="0" style="font:500 18px Arial,Helvetica,sans-serif;fill:#111">.in</text>'
               '<path d="M6 8q38 16 76 -2" fill="none" stroke="#ff9900" stroke-width="3.6" stroke-linecap="round"/><path d="M76 2l7 4-6 5" fill="none" stroke="#ff9900" stroke-width="3" stroke-linecap="round"/></g>')


def badge(x, y, label, filled=True, wide=False):
    r = 19
    if wide:
        out.append(f'<rect x="{x-30}" y="{y-18}" width="60" height="36" rx="18" fill="{"#111" if filled else "#fff"}" stroke="#111" stroke-width="2.5"/>')
    else:
        out.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{"#111" if filled else "#fff"}" stroke="#111" stroke-width="2.5"/>')
    out.append(f'<text x="{x}" y="{y+7}" class="num" text-anchor="middle" fill="{"#fff" if filled else "#111"}">{E(label)}</text>')


def step(x, y, n, label, filled=True):
    badge(x, y, n, filled)
    text(x + 28, y + 8, label, "lab")


def icon_circle(cx, cy, inner):
    out.append(f'<circle cx="{cx}" cy="{cy}" r="30" fill="#fff" stroke="#111" stroke-width="3"/>{inner}')


def bird(cx, cy, s=1.0):
    """Scout's robin, simplified for line art."""
    g = f'<g transform="translate({cx} {cy}) scale({s})">'
    g += '<ellipse cx="0" cy="40" rx="34" ry="6" fill="#111" opacity=".12"/>'
    g += '<path d="M-6 30v9M6 30v9M-11 40h9M1 40h9" stroke="#111" stroke-width="3.5" stroke-linecap="round"/>'
    # flame-licked fur ring
    for i in range(36):
        a = i / 36 * 6.283
        r0, r1 = 30, 37 + (i % 3) * 3
        lean = 0.32
        p0 = (math.cos(a - 0.08) * r0, math.sin(a - 0.08) * r0)
        p1 = (math.cos(a + lean) * r1, math.sin(a + lean) * r1)
        p2 = (math.cos(a + 0.08) * r0, math.sin(a + 0.08) * r0)
        g += f'<path d="M{p0[0]:.1f} {p0[1]:.1f} Q{(p0[0]+p1[0])/2:.1f} {(p0[1]+p1[1])/2:.1f} {p1[0]:.1f} {p1[1]:.1f} L{p2[0]:.1f} {p2[1]:.1f}Z" fill="#5d6270"/>'
    g += '<circle r="32" fill="#5d6270" stroke="#111" stroke-width="2.5"/>'
    g += '<circle cy="4" r="23" fill="#ff8a3a"/>'
    g += '<ellipse cx="-9" cy="-1" rx="5" ry="5.4" fill="#111"/><ellipse cx="9" cy="-1" rx="5" ry="5.4" fill="#111"/>'
    g += '<circle cx="-7.4" cy="-2.8" r="1.7" fill="#fff"/><circle cx="10.6" cy="-2.8" r="1.7" fill="#fff"/>'
    g += '<path d="M-3 4 0 1 3 4 0 8z" fill="#2b2420"/></g>'
    out.append(g)


def phone(x, y, w, h, inner):
    out.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="18" fill="#fff" stroke="#111" stroke-width="3"/>'
               f'<rect x="{x+w/2-18}" y="{y+8}" width="36" height="7" rx="3.5" fill="#111"/>{inner}')


# ------------------------------------------------------------------ canvas
out.append(f'<rect width="{W}" height="{H}" fill="#fff"/>')
_mark = base64.b64encode(open("docs/images/scout-mark.png", "rb").read()).decode()
out.append(f'<image href="data:image/png;base64,{_mark}" x="40" y="34" width="128" height="128"/>')
text(200, 108, "Scout", "title")
text(204, 152, "How something you noticed becomes a reel that brings you customers", "sub")

# ------------------------------------------------------------------ YOU
rough_rect(60, 470, 300, 380, "#f3c9d6")
icon_circle(210, 530, '<path d="M192 522h36l-4-12h-28z" fill="#ffc233" stroke="#111" stroke-width="2.6" stroke-linejoin="round"/><path d="M194 522v22h32v-22M206 544v-12h8v12" fill="none" stroke="#111" stroke-width="2.6" stroke-linejoin="round"/>')
text(210, 606, "You", "h", "middle")
lines(210, 646, ["a shop, a café, a studio", "phone · voice · no jargon"], "bs", 30, "middle")
lines(210, 730, ["see a reel you like;", "say what caught your eye,", "the way you'd tell a friend"], "bs", 30, "middle")

# ------------------------------------------------------------------ CAPTURE
rough_rect(450, 250, 400, 420, "#c9ddf7")
text(650, 300, "Notice & say", "h", "middle")
text(650, 336, "web app · share sheet · Wispr Flow", "s", "middle")
phone(500, 360, 120, 210, '<rect x="512" y="384" width="96" height="120" rx="8" fill="#f6e3c3"/>'
      '<text x="560" y="430" class="tiny" text-anchor="middle">Reel</text>'
      '<path d="M528 470h64M528 484h44" stroke="#111" stroke-width="3" stroke-linecap="round"/>'
      '<rect x="512" y="516" width="96" height="30" rx="15" fill="#111"/><text x="560" y="537" class="tinyw" text-anchor="middle">paused 0:03</text>')
out.append('<rect x="650" y="390" width="170" height="130" rx="16" fill="#fff" stroke="#111" stroke-width="3"/>')
_w = base64.b64encode(open("apps/web/public/brand/wispr-flow.png", "rb").read()).decode()
out.append(f'<image href="data:image/png;base64,{_w}" x="666" y="402" width="48" height="48" clip-path="inset(0 round 12px)"/>')
lines(668, 470, ["“Yeh opening", "interesting hai…”"], "q", 26)
lines(650, 612, ["Hindi · English · Hinglish", "speech to text: Wispr Flow / Sarvam"], "s", 28, "middle")

# ------------------------------------------------------------------ RUNTIME
rough_rect(940, 200, 760, 1110, "#cdeccb")
text(1320, 254, "Scout runtime", "h", "middle")
logo("vercel", 1100, 270, 20, "#111"); text(1128, 288, "Vercel functions · Fastify API ·", "s")
logo("supabase", 1428, 269, 22); text(1456, 288, "Supabase", "s")


def module(y, h, title, sub, icon, fill="#fff"):
    rough_rect(980, y, 680, h, fill, r=20, sw=2.8)
    icon_circle(1030, y + h / 2, icon)
    text(1080, y + 46, title, "h3")
    lines(1080, y + 82, sub, "bs", 28)


module(320, 120, "understand", ["model proposes the plan · fixed rules decide", "what to search, in which market, at what cost"],
       '<path d="M1016 1500" />'.replace("1500", "") + '<path d="M1018 372h24M1018 382h24M1018 392h16" stroke="#111" stroke-width="3" stroke-linecap="round"/>')
# research agents
out.append('<rect x="980" y="470" width="680" height="300" rx="22" fill="none" stroke="#111" stroke-width="2.6" stroke-dasharray="14 10"/>')
text(1320, 504, "two research agents, each with a search budget", "s2", "middle")
rough_rect(1004, 522, 632, 108, "#fff", r=18, sw=2.6)
logo("meta", 1030, 562, 34)
text(1096, 566, "Market scout", "h3")
text(1096, 602, "comparable ads · competitors · prices", "bs")
rough_rect(1004, 646, 632, 108, "#fff", r=18, sw=2.6)
logo("reddit", 1030, 684, 36)
text(1096, 690, "Customer ear", "h3")
text(1096, 726, "what buyers say, ask and complain about", "bs")

module(800, 120, "evidence board", ["every card links to its source · counts, not guesses", "change your mind: only what changed re-runs"],
       '<rect x="1016" y="844" width="28" height="32" rx="4" fill="none" stroke="#111" stroke-width="3"/><path d="M1022 854h16M1022 862h16M1022 870h10" stroke="#111" stroke-width="2.5"/>')
logo("gemini", 1560, 966, 30); logo("ffmpeg", 1600, 966, 30)
module(946, 160, "creative studio", ["brief → storyboard → reel", "Lyria music on the beat · Gemini Omni shots · ffmpeg", "hook from your strongest verified claim"],
       '<path d="M1018 1014l26 12-26 12z" fill="#111"/>')
module(1128, 140, "memory & receipts", ["append-only revisions · cost and source per search", "your business profile · what worked last time"],
       '<ellipse cx="1030" cy="1184" rx="14" ry="6" fill="none" stroke="#111" stroke-width="3"/><path d="M1016 1184v18q14 8 28 0v-18" fill="none" stroke="#111" stroke-width="3"/>')

# ------------------------------------------------------------------ RIGHT: sources
rough_rect(1800, 200, 620, 300, "#f8d9b4")
text(2110, 252, "Public market", "h", "middle")
text(2110, 288, "fetched through Treg, pinned with time & cost", "s", "middle")
for i in range(3):
    x = 1836 + i * 194
    out.append(f'<rect x="{x}" y="316" width="176" height="64" rx="32" fill="#fff" stroke="#111" stroke-width="2.6"/>')
logo("meta", 1856, 334, 28); text(1892, 356, "Ad Library", "s")
logo("reddit", 2052, 332, 30); text(2090, 357, "Reddit", "s")
amazon(2240, 352, 0.74)
lines(2110, 420, ["19 comparable ads · 25 customer posts", "$0.016 for all three searches"], "bs", 30, "middle")

rough_rect(1800, 560, 620, 230, "#ddd0f6")
text(2110, 612, "Your business", "h", "middle")
logo("maps", 1840, 584, 34)
lines(2110, 656, ["website or Google Maps link → a profile", "you confirm: offerings, tone, reviews", "every field says where it came from"], "bs", 30, "middle")

rough_rect(1800, 850, 620, 360, "#fbe6a6", dash=True)
text(2130, 902, "Instagram", "h", "middle")
logo("instagram", 1930, 872, 40)
out.append('<rect x="2032" y="918" width="156" height="34" rx="17" fill="#111"/>')
text(2110, 942, "building now", "tinyw2", "middle")
phone(1840, 970, 150, 220, '<rect x="1852" y="994" width="126" height="120" rx="8" fill="#c7275f"/>'
      '<path d="M1902 1036l30 18-30 18z" fill="#fff"/>'
      '<path d="M1856 1132h60M1856 1148h90M1856 1164h40" stroke="#111" stroke-width="3" stroke-linecap="round"/>')
lines(2016, 1000, ["connect your account once", "post the reel for you", "read comments and DMs", "what people keep asking for", "problems near yours, early"], "bs", 34)

# ------------------------------------------------------------------ DELIVERABLE
rough_rect(450, 960, 400, 330, "#fde0e8")
text(650, 1010, "Your reel", "h", "middle")
phone(486, 1040, 128, 222, '<rect x="497" y="1064" width="106" height="140" rx="8" fill="#1c1c1e"/>'
      '<text x="550" y="1110" class="tinyw" text-anchor="middle">“Still seeing</text><text x="550" y="1130" class="tinyw" text-anchor="middle">white cast?”</text>'
      '<path d="M512 1176h76" stroke="#ffc233" stroke-width="5" stroke-linecap="round"/>'
      '<rect x="497" y="1214" width="106" height="30" rx="15" fill="#ffc233"/><text x="550" y="1235" class="tiny" text-anchor="middle">30 s · 9:16</text>')
lines(626, 1090, ["hook in 2 seconds", "proof on the drop", "every claim sourced", "brief + storyboard"], "s", 36)

# ------------------------------------------------------------------ arrows + steps
arrow([(360, 600), (450, 470)], bend=-10); step(330, 502, "1", "notice")
arrow([(850, 420), (980, 380)], bend=-8); step(842, 358, "2", "say it")
arrow([(1636, 560), (1800, 352)], bend=14); step(1660, 418, "3", "search")
arrow([(1800, 448), (1638, 690)], bend=14); step(1740, 556, "4", "results")
arrow([(1320, 770), (1320, 800)]); step(1336, 788, "5", "check")
arrow([(980, 1030), (852, 1090)], bend=10); step(844, 1010, "6", "make")
arrow([(362, 740), (980, 860)], bend=30); step(560, 770, "↺", "“actually, under ₹500”")
arrow([(980, 905), (362, 820)], bend=-24, dash=True); step(388, 930, "9", "what to make next")
route([(650, 1290), (650, 1440), (1760, 1440), (1760, 1150), (1798, 1150)], dash=True); step(1180, 1440, "7", "post")
arrow([(1800, 960), (1638, 740)], bend=-16, dash=True); step(1708, 880, "8", "replies")
arrow([(1800, 690), (1702, 690)]); badge(1752, 652, "A", filled=False)
# ------------------------------------------------------------------ legend
rough_rect(1800, 1262, 620, 300, "#fafaf7")
text(1836, 1312, "How to read it", "h3")
rows = [("1–6", True, "notice something → a sourced reel"), ("↺", True, "change your mind; only that part re-runs"), ("7–9", True, "post it, hear replies, know what's next"), ("A", False, "your profile, known before you ask")]
for i, (k, f, t) in enumerate(rows):
    y = 1360 + i * 42
    badge(1872, y, k, filled=f, wide=True)
    text(1918, y + 8, t, "leg")
text(1836, 1540, "dashed lines and boxes: building now", "s")

# ------------------------------------------------------------------ real screens
text(60, 1660, "What you see in Scout today", "h3")
text(560, 1660, "real screens, recorded replay of a live run on 30 Nov 2026", "s")
frames = [("ask", "1 · notice & say", 560), ("evidence", "5 · every card has a source", 560), ("profile", "A · your business profile", 560), ("brief", "6 · the brief behind the reel", 560)]
fx = 60
for k, cap, fw in frames:
    fh = 230
    out.append(f'<clipPath id="c-{k}"><rect x="{fx}" y="1686" width="{fw}" height="{fh}" rx="16"/></clipPath>')
    out.append(f'<image href="data:image/jpeg;base64,{SHOTS[k]}" x="{fx}" y="1686" width="{fw}" height="{fh}" preserveAspectRatio="xMidYMin slice" clip-path="url(#c-{k})"/>')
    out.append(f'<rect x="{fx}" y="1686" width="{fw}" height="{fh}" rx="16" fill="none" stroke="#111" stroke-width="3"/>')
    text(fx + 4, 1952, cap, "s")
    fx += fw + 40

style = """<style>
.title{font:600 86px Poppins;fill:#111;letter-spacing:-.5px}.sub{font:400 32px Poppins;fill:#333}
.h{font:600 40px Poppins;fill:#111}.h3{font:600 30px Poppins;fill:#111}.bs{font:400 22px Poppins;fill:#222}
.s{font:500 20px Poppins;fill:#333}.s2{font:500 23px Poppins;fill:#2d6a3a}.q{font:italic 500 20px Poppins;fill:#111}
.tiny{font:600 16px Poppins;fill:#111}.tinyw{font:600 14px Poppins;fill:#fff}.tinyw2{font:600 18px Poppins;fill:#fff}
.lab{font:600 21px Poppins;fill:#111;paint-order:stroke;stroke:#fff;stroke-width:8px;stroke-linejoin:round}
.num{font:700 19px Poppins}.leg{font:500 23px Poppins;fill:#222}</style>"""
svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">{style}' + "".join(out) + "</svg>"
open("docs/images/architecture.svg", "w").write(svg)
print("wrote docs/images/architecture.svg")
