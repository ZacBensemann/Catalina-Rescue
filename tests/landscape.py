from playwright.sync_api import sync_playwright,expect
from flight_menu import choose_sortie
import os
from contextlib import nullcontext
from volcano_flow import local_game
target=os.getenv('LANDSCAPE_URL') or os.getenv('GAME_URL')
name=os.getenv('LANDSCAPE_NAME','wild')
with (nullcontext(target) if target else local_game()) as url, sync_playwright() as p:
 b=p.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader'])
 touch=os.getenv('LANDSCAPE_TOUCH')=='1'
 page=b.new_page(is_mobile=touch,has_touch=touch,viewport=dict(width=915,height=412) if touch else dict(width=1440,height=810))
 press=page.tap if touch else page.click
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('console',lambda m:errors.append(m.text[:300]) if 'Shader Error' in m.text or 'INVALID_OPERATION' in m.text else None)
 page.goto(url,wait_until='domcontentloaded',timeout=90000)
 expect.set_options(timeout=45000)
 for item in os.getenv('LANDSCAPE_MODES','canyon-rift canyon-fjord hurricane-reach canyon-spires').split():
  mode,region=item.split('-')
  choose_sortie(page,mode,touch)
  page.select_option('#pacific-map',region)
  page.select_option('#nature-cloud','350')
  press('#btn-run')
  expect(page.locator('#nature-hud')).to_be_visible()
  if not touch:page.mouse.move(720,405)
  page.wait_for_timeout(1700)
  page.screenshot(path=f'screenshots/{name}-{item}.jpg',quality=96)
  print(item,page.locator('#nature-hud').inner_text()[:80],page.evaluate("""async()=>{
   const start=performance.now();let n=0;while(performance.now()-start<2100){await new Promise(requestAnimationFrame);n++}
   return (n*1000/(performance.now()-start)).toFixed(1)
  }"""),errors,flush=True)
  expect(page.locator('#hud-end-modal')).to_be_hidden()
  assert not errors,errors
  if mode=='canyon' and region=='rift':
   press('#btn-hud-cam')
   page.wait_for_timeout(1200)
   page.screenshot(path=f'screenshots/{name}-pilot.jpg',quality=96)
   press('#btn-hud-cam')
  press('#btn-hud-lobby')
  press('#pause-leave-match')
  expect(page.locator('#group-solo')).to_be_visible()
 b.close()
