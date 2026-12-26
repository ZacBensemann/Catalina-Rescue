"""Follow the deck glide path with the normal assist key in a public build."""
import os
import re
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

url=os.environ['GAME_URL'].rstrip('/')
assert re.fullmatch(r'http://127\.0\.0\.1:\d+',url)
shots=Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=45000)
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader'])
    p=b.new_page(viewport=dict(width=1440,height=900))
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    deck=p.locator('#deck-display')
    def phase(name):
        expect(deck).to_have_attribute('data-phase',name)
        print(deck.inner_text(),flush=True)
        p.screenshot(path=shots/('qualification-'+name+'.jpg'),quality=94)
    try:
        p.goto(url)
        choose_sortie(p,'qualification')
        p.select_option('#pacific-map','lagoon')
        p.select_option('#deck-assist','guided')
        p.click('#btn-run')
        expect(deck).to_be_visible()
        expect(p.locator('#hud-mission-pill')).to_contain_text('GLIDE ASSIST')
        phase('approach')
        phase('arrest')
        phase('service')
        phase('ready')
        p.keyboard.down('Shift')
        phase('launch')
        p.wait_for_function("""()=>parseInt(document.querySelector('#hud-alt').textContent)>25""",timeout=18000)
        p.keyboard.press('g')
        p.keyboard.down('s')
        try:
            expect(p.locator('#end-title')).to_have_text('Carrier qualified',timeout=15000)
        finally:
            p.keyboard.up('s')
            p.keyboard.up('Shift')
        print(p.locator('#end-summary').inner_text())
        p.screenshot(path=shots/'qualification-pass.jpg')
        assert not errors,errors
    except Exception:
        print(errors,deck.inner_text(),p.locator('#end-summary').inner_text(),flush=True)
        p.screenshot(path=shots/'qualification-error.jpg')
        raise
    finally:
        b.close()
