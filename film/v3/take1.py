import json, re, sys
from playwright.sync_api import sync_playwright
from cap import Rec, type_slow, smooth_scroll, assemble, SLOW
L=json.load(open('/home/claude/vid/live/ajanta.json'))
Q1="दिवाली पर family gifting वाले sweets के ads ढूंढो, और देखो customers mithai boxes के बारे में क्या कहते हैं"
Q2="Actually, focus on gift boxes under ₹999, but keep the customer research."
marks={}
def mark(r,name,sel=None):
    t=(r.frames[-1][0] if r.frames else 0)
    box=r.pg.locator(sel).first.bounding_box() if sel else None
    marks[name]={'t':t,'box':box}
def words(r,loc,text,wps=7):
    loc.click()
    for w in re.findall(r'\S+\s*',text):
        loc.press_sequentially(w); r.wait(1/wps)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=[])
    ctx=b.new_context(viewport={"width":3840,"height":2160},device_scale_factor=1)
    pg=ctx.new_page(); cdp=ctx.new_cdp_session(pg)
    prof=dict(L['profile'])
    pg.route(re.compile(r".*/v1/business/profile(\?.*)?$"), lambda rt: rt.fulfill(json=prof) if rt.request.method=="GET" else rt.continue_())
    def slow_post(rt):
        if rt.request.method=="POST" or rt.request.method=="PATCH":
            pg.wait_for_timeout(int(1100*SLOW))
        rt.continue_()
    pg.route(re.compile(r".*/v1/investigations(/[^/]+/revisions)?$"), slow_post)
    def sb(rt):
        if rt.request.method!="GET": return rt.continue_()
        m=re.search(r"/v1/investigations/([^/]+)/storyboard",rt.request.url)
        s=dict(L['storyboard']); s['investigationId']=m.group(1)
        q=re.search(r'revision=(\d+)',rt.request.url); s['revision']=int(q.group(1)) if q else 2
        rt.fulfill(json=s)
    pg.route(re.compile(r".*/v1/investigations/[^/]+/storyboard(\?.*)?$"), sb)
    pg.route(re.compile(r".*/storyboards/[^/]+/images$"), lambda rt: rt.fulfill(json={"available":False,"ready":[]}))
    pg.add_init_script("document.addEventListener('DOMContentLoaded',()=>{document.documentElement.style.zoom='2'})")
    pg.goto("http://localhost:5173/app"); pg.wait_for_timeout(1500)
    r=Rec(pg,cdp,'frames1'); r.start(); r.wait(0.8)
    box=pg.locator("textarea").first
    mark(r,'composer','textarea')
    words(r,box,Q1,wps=6.5); mark(r,'typed1'); r.wait(0.35)
    mark(r,'investigate','button:has-text("Investigate")')
    pg.get_by_role("button",name="Investigate").click(); mark(r,'click1')
    pg.wait_for_selector(".ledger",timeout=60000); mark(r,'ledger','.ledger')
    r.wait(1.6); mark(r,'cards','.cards'); smooth_scroll(r,330,1.3); r.wait(1.8)
    smooth_scroll(r,0,0.9); r.wait(0.3)
    box=pg.locator("textarea").first; mark(r,'composer2','textarea')
    words(r,box,Q2,wps=6.5); r.wait(0.3)
    mark(r,'update','button:has-text("Update")')
    pg.get_by_role("button",name="Update").click(); mark(r,'click2')
    pg.wait_for_selector(".ledger-diff",timeout=60000); mark(r,'diff','.ledger-diff'); mark(r,'rail','.history')
    r.wait(3.2)
    mark(r,'next','.next-campaign')
    r.wait(1.2)
    mark(r,'sblink','.next-campaign a')
    pg.locator('.next-campaign a').click(); mark(r,'sbclick')
    try: pg.wait_for_selector('.shot-frame',timeout=15000)
    except Exception: pg.screenshot(path='fail.png'); print('URL',pg.url); raise
    r.wait(0.4); mark(r,'sb','.creative-shots')
    smooth_scroll(r,520,1.6); r.wait(1.0); mark(r,'shots','.creative-shots')
    smooth_scroll(r,1500,2.2); r.wait(1.2); mark(r,'claim','.creative-claims')
    r.wait(0.5); r.stop()
    json.dump({'frames':r.frames,'marks':marks},open('take1.json','w'))
    b.close()
fr=json.load(open('take1.json'))['frames']
assemble([tuple(x) for x in fr],'take1.mp4')
print(json.dumps(marks)[:1500]); print('len',fr[-1][0],'n',len(fr))
