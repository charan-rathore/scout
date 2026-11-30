"""Adds the receipt ribbon (one continuous curve across all slides) and the skater with his line to deck.base.html -> deck.html."""
import json, math, re, html
import os
D = os.path.dirname(os.path.abspath(__file__))
poses = json.load(open(f'{D}/poses.json'))
W, N = 1920, 10
def y(X): return 1040 + 13 * math.sin(X / 720) + 7 * math.sin(X / 270 + 1.3)
pts = [(X, y(X)) for X in range(-200, W * N + 240, 24)]
d = 'M' + ' L'.join(f'{x:.0f},{v:.1f}' for x, v in pts)
TXT = ' ✶ '.join(['NOTICED 0:03 · REEL', 'HEARD · HINGLISH · 1 SENTENCE', 'SEARCH 1 · AD LIBRARY ····· $0.0011', 'SEARCH 2 · REDDIT ····· $0.0019', 'SEARCH 3 · AMAZON.IN ····· $0.0135', '21 OF 25 POSTS · WHITE CAST', 'REVISION 2 · ≤ ₹500', '1 REUSED · 2 RE-RUN', 'EVERY LINE SOURCED', 'BRIEF READY', 'SHOOT AT 11']) + ' ✶ '
TXT = (TXT * 9)
# per slide: x on slide, pose, line, kind ('say'|'think'), side of bubble (1 right, -1 left), scale
CAST = json.load(open(f'{D}/cast.json'))
css = '''
  .s { padding-bottom: 128px !important; padding-right: 330px !important; }
  .s.cover { padding-right: 104px !important; }
  .journey { margin-top: 26px !important; }
  .journey .dot { width: 64px !important; height: 64px !important; font-size: 24px !important; }
  .journey b { font-size: 22px !important; }
  .voices { margin-top: 26px !important; gap: 14px !important; } .posts { gap: 12px !important; }
  .post { padding: 14px 20px 12px !important; } .post q { font-size: 22px !important; } .post .ttl { font-size: 19px !important; margin: 8px 0 4px !important; }
  .post header { font-size: 16px !important; } .post header i { width: 28px !important; height: 28px !important; font-size: 13px !important; }
  .post footer { margin-top: 8px !important; font-size: 13px !important; }
  .voices .take p { font-size: 24px !important; }
  .foot { bottom: 104px !important; right: 330px !important; }
  .cover .meta { right: 330px !important; bottom: 120px !important; }
  .cover .shot { top: 150px !important; width: 980px !important; }
  .rib { position: absolute; left: 0; bottom: 0; width: 1920px; height: 150px; pointer-events: none; z-index: 1; }
  .rib .sh { fill: none; stroke: rgba(60,40,10,.16); stroke-width: 40; transform: translateY(5px); }
  .rib .teeth { fill: none; stroke: #efe8d8; stroke-width: 40; stroke-dasharray: 2.2 3; }
  .rib .band { fill: none; stroke: #fffaf0; stroke-width: 33; }
  .rib .rule { fill: none; stroke: rgba(28,28,30,.07); stroke-width: 26; stroke-dasharray: 1 11; }
  .rib text { font: 600 13.5px/1 "IBM Plex Mono", ui-monospace, monospace; letter-spacing: .14em; fill: #1c1c1e; }
  .end .rib .sh { stroke: rgba(0,0,0,.5); }
  .skr { position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; pointer-events: none; z-index: 2; overflow: visible; }
  .sb { position: absolute; z-index: 3; max-width: 290px; width: max-content; padding: 12px 20px 13px; border-radius: 22px; background: #fffdf6; color: #1c1c1e; border: 2.5px solid #1c1c1e; box-shadow: 4px 5px 0 #1c1c1e; font: 600 italic 23px/1.2 var(--serif); letter-spacing: -.01em; }
  .sb::after { content: ""; position: absolute; bottom: -15px; left: 50%; width: 20px; height: 16px; background: #fffdf6; border: 2.5px solid #1c1c1e; border-top: 0; border-left: 0; transform: skewX(-35deg); box-shadow: 4px 3px 0 #1c1c1e; }
  .sb.l::after { left: auto; right: 22px; transform: skewX(35deg); border-right: 0; border-left: 2.5px solid #1c1c1e; box-shadow: -4px 3px 0 #1c1c1e; }
  .sb.think { font-weight: 500; color: #3a2a30; border-radius: 40px; border-width: 2px; box-shadow: 3px 4px 0 rgba(28,28,30,.85); }
  .sb.think::after { width: 14px; height: 14px; border: 2px solid #1c1c1e; border-radius: 50%; transform: none; bottom: -21px; left: 46%; box-shadow: -11px 13px 0 -3px #fffdf6, -11px 13px 0 -1px #1c1c1e; }
  .sb.think.l::after { left: auto; right: -2px; box-shadow: 11px 13px 0 -3px #fffdf6, 11px 13px 0 -1px #1c1c1e; }
  .sb small { display: block; font: 600 12px/1 var(--mono, monospace); letter-spacing: .12em; color: #c7275f; font-style: normal; margin-bottom: 6px; text-transform: uppercase; }
'''
base = open(f'{D}/deck.base.html').read()
base = base.replace('</style>', css + '</style>', 1)
parts = base.split('</section>')
out = []
for i, part in enumerate(parts[:-1]):
    c = CAST[i]
    X = i * W + c['x']
    yy = y(X) - 15
    ang = math.degrees(math.atan2(y(X + 6) - y(X - 6), 12))
    dark = 'end' in part[part.rfind('<section'):part.rfind('<section') + 40]
    pose = poses[c['pose'] + ('-dark' if dark else '')]
    sc = c.get('scale', 1.0)
    rib = f'''
  <svg class="rib" viewBox="{i*W} 930 {W} 150" aria-hidden="true">
    <defs><path id="rp{i}" d="{d}"/></defs>
    <use href="#rp{i}" class="sh"/><use href="#rp{i}" class="teeth"/><use href="#rp{i}" class="band"/><use href="#rp{i}" class="rule"/>
    <text dy="5"><textPath href="#rp{i}" startOffset="{-i*W*0 + 40}">{html.escape(TXT)}</textPath></text>
  </svg>
  <svg class="skr" viewBox="0 0 1920 1080" aria-hidden="true"><g transform="translate({c['x']} {yy:.1f}) rotate({ang:.2f}) scale({sc})">{pose}</g></svg>'''
    side = c.get('side', 1)
    head_y = yy - 190 * sc + c.get('dy', 0)
    pos = f'right:{c.get("r", 40)}px; bottom:{1080 - head_y + 34:.0f}px'
    kind = c['kind']
    rib += f'\n  <div class="sb {"think" if kind=="think" else ""} " style="{pos}">{c["line"]}</div>\n'
    out.append(part + rib)
out.append(parts[-1])
open(f'{D}/deck.html', 'w').write('</section>'.join(out))
print('ok')
