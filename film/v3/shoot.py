import sys
from playwright.sync_api import sync_playwright
page,times,prefix=sys.argv[1],[float(x) for x in sys.argv[2].split(',')],sys.argv[3]
with sync_playwright() as p:
  b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--allow-file-access-from-files'])
  pg=b.new_page(viewport={'width':1920,'height':1080});pg.on('pageerror',lambda e:print('ERR',e))
  pg.goto('file:///home/claude/vid/stage/'+page);pg.wait_for_function('window.ready===true',timeout=60000)
  for t in times:
    pg.evaluate(f'seek({t})');pg.screenshot(path=f'{prefix}_{t}.png')
  b.close()
