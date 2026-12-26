"""Run the solo Catalina pump drill through the hosted desktop and touch HUD."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

from flight_menu import choose_sortie

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:\d+', url):
    raise ValueError('Use tests/hosted.py --only flood_drill on a loopback server')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def check(browser, touch):
    device = 'mobile' if touch else 'desktop'
    viewport = dict(width=915, height=412) if touch else dict(width=1440, height=900)
    page = browser.new_page(viewport=viewport, has_touch=touch, is_mobile=touch)
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text) if 'Shader Error' in msg.text else None)
    press = page.tap if touch else page.click
    panel = page.locator('#crew-flood')
    label = page.locator('#crew-flood-label')
    pump = page.locator('#crew-pump')

    def screenshot(phase):
        page.screenshot(path=shots / f'flood-drill-{device}-{phase}.jpg', quality=94, scale='css')

    def observe(phase):
        expect(panel).to_be_visible()
        expect(panel).to_be_in_viewport(ratio=.95)
        expect(label).to_be_visible()
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        print(device, phase, panel.inner_text(), flush=True)
        screenshot(phase)

    try:
        page.goto(url)
        choose_sortie(page, 'free', touch)
        page.select_option('#pacific-plane', 'catalina')
        drill = page.locator('#hull-drill')
        expect(drill).to_be_visible()
        drill.select_option('on')
        expect(drill).to_have_value('on')
        press('#btn-run')
        expect(page.locator('#hud-root')).to_be_visible()
        if touch:
            expect(page.locator('#touch-stick')).to_be_visible()
        expect(panel).to_have_attribute('data-phase', 'ready')
        expect(pump).to_be_visible()
        expect(pump).to_be_enabled()
        expect(pump).to_be_in_viewport(ratio=.98)
        observe('ready')
        # Check the actual hit target, including transparent overlays. A
        # forced click would mask a touch joystick covering the pump.
        assert pump.evaluate("""button => {
          const r = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2));
        }"""), f'{device} pump is covered'
        press('#crew-pump')
        expect(panel).to_have_attribute('data-phase', 'pumping', timeout=5000)
        expect(label).to_contain_text(re.compile(r'pumping.*\d', re.I))
        expect(pump).to_be_hidden()
        observe('pumping')
        # Let the simulation count the eight seconds. A fixed wall-clock
        # delay loses the sealed status on fast machines or slow WebGL.
        expect(panel).to_have_attribute('data-phase', 'sealed', timeout=45000)
        expect(panel).to_contain_text(re.compile('sealed|take off', re.I))
        expect(pump).to_be_hidden()
        observe('sealed')
        assert not errors, errors
    except Exception:
        print(device, panel.all_text_contents(), errors, flush=True)
        screenshot('failure')
        raise
    finally:
        page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
    try:
        for touch in (False, True):
            check(browser, touch)
    finally:
        browser.close()
