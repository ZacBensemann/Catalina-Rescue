"""Fly the actual opening leg, change to rear view and inspect the live chase."""
from pathlib import Path
import argparse
import os
from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie
from queenstown import sample_fps, verify_image, graphics_error

parser = argparse.ArgumentParser()
parser.add_argument('--live', action='store_true')
parser.add_argument('--touch', action='store_true')
parser.add_argument('--route', choices=['0', '1', '2'], default='0')
parser.add_argument('--hold', action='store_true', help='Continue the Sound to Sea course straight to test a tag')
parser.add_argument('--storm', action='store_true')
parser.add_argument('--fpv', action='store_true')
args = parser.parse_args()
url = 'https://mayday-pacific.fly.dev/' if args.live else os.environ['GAME_URL']
prefix = 'fjord-' + args.route + ''.join('-' + f for f in ['touch','storm','fpv','live'] if getattr(args,f))
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=50000)

def run(browser):
    size = dict(width=915,height=412) if args.touch else dict(width=1600,height=900)
    p = browser.new_page(viewport=size, has_touch=args.touch, is_mobile=args.touch)
    p.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    errors = []
    p.on('pageerror', lambda exc: errors.append(str(exc)))
    p.on('console', lambda msg: errors.append(msg.text[:360]) if graphics_error.search(msg.text) else None)
    press = p.tap if args.touch else p.click
    def capture(label):
        file = shots / (prefix + '-' + label + '.jpg')
        verify_image(p,p.screenshot(path=file, quality=96))

    try:
        p.goto(url, wait_until='domcontentloaded', timeout=120000)
        press('#flight-settings-open')
        settings = p.locator('#flight-settings')
        for key,value in [('controls','touch' if args.touch else 'keyboard'), ('view','fpv' if args.fpv else 'chase'),
                          ('preset','high'), ('resolution','full'), ('detail','1'),('timeRate','0'),
                          ('weather','tropical_squall' if args.storm else 'golden_clear')]:
            settings.locator('[name='+key+']').select_option(value)
        settings.locator('[name=minutes]').fill('840')
        settings.locator('[name=windSpeed]').press('Home')
        press('#flight-settings button[type=submit]')
        choose_sortie(p,'fjord',touch=args.touch)
        p.select_option('#fjord-route', args.route)
        scene = p.locator('#dispatch-scene')
        for attr,value in [('map','milford'),('model','corsair'),('fjord-route',args.route)]:
            expect(scene).to_have_attribute('data-'+attr,value)
        p.evaluate("async()=>{await document.fonts.ready; for(let i=0;i<16;i++)await new Promise(requestAnimationFrame)}")
        expect(p.locator('#fjord-route')).to_be_in_viewport(ratio=.96)
        capture('menu')
        press('#btn-run')
        panel=p.locator('#fjord-pursuit')
        expect(panel).to_be_visible()
        expect(panel).to_have_attribute('data-phase','recon')
        expect(p.locator('#fjord-objective')).to_contain_text('boat')
        expect(p.locator('#fjord-altitude')).to_contain_text('300')
        expect(panel).to_be_in_viewport(ratio=.99)
        expect(p.locator('#hud-mission-pill')).to_contain_text('FJORD PURSUIT')
        if args.touch:
            expect(p.locator('#touch-stick')).to_be_in_viewport(ratio=.95)
        print(prefix, panel.inner_text(), flush=True)
        p.evaluate("async()=>{for(let i=0;i<28;i++)await new Promise(requestAnimationFrame)}")
        capture('recon')
        if not args.touch:
            print('Cadence',sample_fps(p),flush=True)
        expect(p.locator('#fjord-course')).to_contain_text('m')
        expect(panel).to_have_attribute('data-phase','escape')
        expect(panel).to_have_attribute('data-point','1')
        expect(p.locator('#fjord-threat')).to_be_visible()
        capture('escape')
        if not args.touch:
            p.keyboard.down('Period')
            p.wait_for_timeout(700)
            capture('rear')
            p.keyboard.up('Period')
        if args.hold:
            expect(p.locator('#fjord-lock')).to_be_visible()
            expect(p.locator('#fjord-threat')).to_contain_text('Bank sharply')
            p.keyboard.down('Period')
            p.wait_for_timeout(650)
            expect(p.locator('.fjord-contact:visible').first).to_be_visible(timeout=1500)
            capture('tracking')
            p.keyboard.up('Period')
            expect(p.locator('#end-title')).to_have_text('Fighter lock')
            expect(panel).to_be_hidden()
            capture('debrief')
            print(prefix,'fighter tag and debrief verified', flush=True)
        print(prefix,'pursuit active',panel.inner_text(),flush=True)
        assert not errors,errors
    except Exception:
        print(prefix,errors,p.locator('#fjord-pursuit,#end-title,#run-guide').all_text_contents(),flush=True)
        p.screenshot(path=shots/(prefix+'-failure.jpg'))
        raise
    finally:
        p.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge',args=['--mute-audio','--enable-gpu','--use-angle=d3d11'])
    try:
        run(browser)
    finally:
        browser.close()
