"""Loopback-only menu scene checks with real launch and pause transitions."""
import os,re
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from flight_menu import choose_sortie

url=os.environ['GAME_URL'].rstrip('/')
assert re.fullmatch(r'http://127\.0\.0\.1:[0-9]+',url)
shots=Path('screenshots')
shots.mkdir(exist_ok=True)
with sync_playwright() as driver:
    browser=driver.chromium.launch(channel='msedge',args=['--mute-audio','--use-angle=d3d11'])
    page=browser.new_page(viewport=dict(width=1440,height=900))
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    page.on('console',lambda msg:errors.append(msg.text[:260]) if 'Shader Error' in msg.text or 'preview unavailable' in msg.text else None)
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    scene=page.locator('#dispatch-scene')
    def shot(name,sortie,**attrs):
        for k,v in {'preview-sortie':sortie,**attrs}.items():
            expect(scene).to_have_attribute('data-'+k,v,timeout=18000)
        expect(page.locator('#lobby-root.scene-ready')).to_be_visible()
        page.wait_for_timeout(380)
        page.screenshot(path=shots/f'menu-{name}.jpg',quality=90)
        print('Checked',name)
    def mode(name):
        choose_sortie(page, name)
    try:
        page.goto(url)
        shot('rescue','run')
        mode('free')
        page.select_option('#pacific-map','fjord')
        page.select_option('#pacific-plane','corsair')
        page.select_option('#pacific-start','carrier')
        shot('deck','free',map='fjord',model='corsair',start='carrier')
        page.select_option('#pacific-start','air')
        page.select_option('#pacific-plane','mitchell')
        page.select_option('#naval-count','breakwater')
        shot('strike','free',model='mitchell')
        mode('tasman')
        page.select_option('#nz-plane','cessna')
        page.select_option('#nz-start','cold')
        shot('tasman','tasman',model='cessna')
        mode('circuit')
        shot('gates','circuit')
        mode('dogfight')
        page.select_option('#fight-rules','quick')
        page.select_option('#pacific-map','rift')
        shot('quick','dogfight',rules='quick',map='rift')
        for w,h in [(390,844),(844,390)]:
            page.set_viewport_size(dict(width=w,height=h))
            shot(str(w),'dogfight')
        page.set_viewport_size(dict(width=1440,height=900))
        mode('free')
        page.click('#btn-run')
        expect(page.locator('#btn-hud-cam')).to_be_visible(timeout=30000)
        expect(scene).to_have_count(0)
        page.click('#btn-hud-lobby')
        pause=page.locator('#pause-screen')
        expect(pause).to_be_visible()
        expect(page.locator('#mode-library')).to_be_hidden()
        expect(page.locator('#btn-run')).to_be_hidden()
        expect(scene).to_be_hidden()
        page.screenshot(path=shots/'menu-pause.jpg',quality=90)
        pause.locator('.resume-note').click()
        expect(pause).to_be_hidden()
        expect(page.locator('#btn-hud-cam')).to_be_visible()
        assert not errors,errors
    finally:
        print('Errors',errors)
        browser.close()
