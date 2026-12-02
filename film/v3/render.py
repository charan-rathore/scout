import sys, subprocess, os, shutil
from playwright.sync_api import sync_playwright
page,dur,out=sys.argv[1],float(sys.argv[2]),sys.argv[3]; fps=30
d=out+'.d'; shutil.rmtree(d,ignore_errors=True); os.makedirs(d)
with sync_playwright() as p:
  b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--allow-file-access-from-files'])
  pg=b.new_page(viewport={'width':1920,'height':1080});pg.on('pageerror',lambda e:print('ERR',e))
  pg.goto('file:///home/claude/vid/stage/'+page);pg.wait_for_function('window.ready===true',timeout=60000)
  for i in range(int(dur*fps)):
    pg.evaluate(f'seek({i/fps})');pg.screenshot(path=f'{d}/{i:05d}.png')
  b.close()
subprocess.run(['ffmpeg','-v','error','-y','-framerate',str(fps),'-i',f'{d}/%05d.png','-c:v','libx264','-crf','14','-preset','medium','-pix_fmt','yuv420p',out],check=True)
shutil.rmtree(d)
