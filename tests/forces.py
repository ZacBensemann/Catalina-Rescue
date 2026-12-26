"""Fly Forces of Nature and flight contracts on a local public build."""
import os
from pathlib import Path
import re
from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

url=os.environ['GAME_URL'].rstrip('/')
assert re.fullmatch(r'http://127\.0\.0\.1:[0-9]+',url)
shots=Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)

def sample(page):
    # Measure browser frame callbacks after scene warm-up. This includes
    # the renderer and the real simulation and requires no game hooks.
    return page.evaluate("""()=>new Promise(resolve=>{
      const frames=[],start=performance.now();
      let last=0;
      function tick(t){
        if(last)frames.push(t-last);
        last=t;
        if(t-start<5500)return requestAnimationFrame(tick);
        frames.sort((a,b)=>a-b);
        const total=frames.reduce((a,b)=>a+b,0);
        resolve({fps:+(1000*frames.length/total).toFixed(1),
          p95:frames[Math.floor(frames.length*.95)],count:frames.length});
      }
      requestAnimationFrame(tick);
    })""")


def fly(browser,touch):
    device='mobile' if touch else 'desktop'
    page=browser.new_page(is_mobile=touch,has_touch=touch,viewport=dict(width=915,height=412) if touch else dict(width=1440,height=900))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda msg:errors.append(msg.text) if 'Shader Error' in msg.text else None)
    press=page.tap if touch else page.click
    try:
        page.goto(url)
        for mode,region in [('fire','coral'),('emergency','lagoon'),('search','spires'),('hurricane','reach'),('canyon','fjord'),('tag','rift'),('cargo','coral'),('precision','lagoon')]:
            choose_sortie(page,mode,touch)
            page.select_option('#pacific-map',region)
            page.select_option('#nature-cloud','350')
            expect(page.locator('#nature-options')).to_be_visible()
            expect(page.locator('#btn-run')).to_be_enabled()
            if mode=='fire':
                page.screenshot(path=shots/f'forces-{device}-menu.jpg',scale='css')
            press('#btn-run')
            expect(page.locator('#hud-root')).to_be_visible()
            hud=page.locator('#nature-hud')
            if mode!='tag':
                expect(hud).to_be_visible()
                expect(hud).to_be_in_viewport(ratio=.95)
                expect(hud.locator('time')).to_have_text(re.compile(r'\d+:\d\d'))
            if mode=='fire':
                expect(page.locator('#fire-tank')).to_be_visible()
            else:
                expect(page.locator('#fire-tank')).to_be_hidden()
            page.wait_for_timeout(2000)
            if os.environ.get('FORCES_FRAMES')=='1':
                print('Performance',device,mode,sample(page),flush=True)
            page.screenshot(path=shots/f'forces-{device}-{mode}.jpg',scale='css')
            expect(page.locator('#hud-end-modal')).to_be_hidden()
            assert not errors,errors
            print(device,mode,hud.inner_text() if mode!='tag' else 'Air Tag',flush=True)
            press('#btn-hud-lobby')
            expect(page.locator('#pause-screen')).to_be_visible()
            press('#pause-leave-match')
            expect(page.locator('#group-solo')).to_be_visible()
        choose_sortie(page,'run',touch)
        expect(page.locator('#nature-options')).to_be_hidden()
        press('#btn-run')
        expect(page.locator('#hud-root')).to_be_visible()
        expect(page.locator('#nature-hud')).to_be_hidden()
        expect(page.locator('#hud-mission-pill')).to_contain_text('ORANGE SMOKE')
        assert not errors,errors
    except Exception:
        print(errors,flush=True)
        page.screenshot(path=shots/f'forces-{device}-failure.jpg',scale='css')
        raise
    finally:
        page.close()

if __name__=='__main__':
    with sync_playwright() as driver:
        browser=driver.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader'])
        try:
            for touch in [False,True]:
                fly(browser,touch)
        finally:
            browser.close()
