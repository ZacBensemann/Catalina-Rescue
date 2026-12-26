"""Check both drill outcomes with player controls, through the public build."""
from pathlib import Path
import os, re
from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

url=os.environ['GAME_URL'].rstrip('/')
assert re.fullmatch(r'http://127\.0\.0\.1:\d+',url)
expect.set_options(timeout=45000)
shots=Path('screenshots')
shots.mkdir(exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport=dict(width=1024,height=640))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    try:
        page.goto(url)
        choose_sortie(page,'free')
        page.select_option('#pacific-plane','catalina')
        page.select_option('#hull-drill','on')
        page.click('#btn-run')
        panel=page.locator('#crew-flood')
        expect(panel).to_have_attribute('data-phase','ready')
        expect(page.locator('#duel-fate')).to_contain_text('SINKING',timeout=105000)
        page.wait_for_timeout(1200)
        page.screenshot(path=shots/'flood-sinking.jpg')
        expect(page.locator('#end-title')).to_have_text('Catalina sank')
        page.click('#btn-end-restart')
        expect(panel).to_have_attribute('data-phase','ready')
        page.keyboard.press('r',delay=250)
        expect(panel).to_have_attribute('data-phase','pumping')
        expect(panel).to_have_attribute('data-phase','sealed',timeout=75000)
        page.keyboard.press(']',delay=200)
        page.keyboard.down('Shift')
        page.wait_for_function("parseFloat(document.querySelector('#hud-speed').textContent)>60",timeout=100000)
        page.keyboard.up('Shift')
        # Rotate, then raise the nose gently as needed until over 55 m.
        for tick in range(80):
            if page.locator('#hud-end-modal').is_visible():break
            rate=page.locator('#hud-mission-pill').inner_text()
            climb=float(re.search(r'(-?\d+) M/S',rate.upper())[1])
            if tick%6==0:print(rate,page.locator('#hud-alt').inner_text(),flush=True)
            if climb<4:page.keyboard.press('s',delay=180)
            elif climb>13:page.keyboard.press('w',delay=90)
            page.wait_for_timeout(180)
        expect(page.locator('#end-title')).to_have_text('Catalina recovered',timeout=5000)
        page.screenshot(path=shots/'flood-recovered.jpg')
        assert not errors,errors
        print('Flooded, sank, restarted, sealed with R and climbed past 55 m')
    except Exception:
        print(errors,page.locator('#hud-root').inner_text()[-700:])
        page.screenshot(path=shots/'flood-outcome-failure.jpg')
        raise
    finally:
        browser.close()
