"""Play the fuel-first route using only public menu and HUD controls."""
import argparse
import os
from pathlib import Path
import re
from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

parser = argparse.ArgumentParser()
parser.add_argument('--live', action='store_true')
parser.add_argument('--touch', action='store_true')
args = parser.parse_args()
url = 'https://mayday-pacific.fly.dev/' if args.live else os.environ['GAME_URL']
label = ('live-' if args.live else '') + 'blackout-' + ('touch' if args.touch else 'solo')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=45000)
with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge', args=['--mute-audio','--enable-unsafe-swiftshader'])
    page = browser.new_page(has_touch=args.touch, viewport=dict(width=915,height=360)
                            if args.touch else dict(width=1440,height=900))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    press = page.tap if args.touch else page.click
    try:
        page.goto(url, wait_until='domcontentloaded', timeout=120000)
        choose_sortie(page,'blackout',args.touch)
        for field,value in [('naval-count','blackout'),('naval-entry','high'),('pacific-plane','mitchell')]:
            expect(page.locator('#'+field)).to_have_value(value)
        page.wait_for_timeout(750)
        page.screenshot(path=shots/f'{label}-setup.jpg',quality=94)
        press('#btn-run')
        guide = page.locator('#run-guide')
        pill = page.locator('#hud-mission-pill')
        expect(pill).to_contain_text('BLACKOUT')
        expect(guide).to_contain_text('Fuel first')
        print(guide.inner_text(), flush=True)
        page.wait_for_function("document.querySelector('#run-guide').innerText.includes('DROP NOW · Coastal radar')",
                               timeout=60000)
        page.screenshot(path=shots/f'{label}-choice.jpg',quality=94)
        page.wait_for_function("document.querySelector('#run-guide').innerText.includes('DROP NOW · Fuel depot')",
                               timeout=25000)
        press('#btn-hud-bomb')
        print('Released at fuel depot',flush=True)
        expect(pill).to_contain_text('SCOUT',timeout=18000)
        expect(guide).to_contain_text('Launches stopped')
        expect(guide).to_contain_text(re.compile('Recon.*60–450 m'))
        print(guide.inner_text(), flush=True)
        page.screenshot(path=shots/f'{label}-recon.jpg',quality=94)
        assert not errors, errors
    except Exception:
        page.screenshot(path=shots/f'{label}-error.jpg')
        print(errors,flush=True)
        raise
    finally:
        browser.close()
