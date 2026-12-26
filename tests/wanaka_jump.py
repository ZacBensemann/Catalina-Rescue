"""Fly Wānaka's short skydive via hosted.py --only wanaka_jump or --live.
Use --preview on the local listener for desktop and mobile menu captures only.
"""
from pathlib import Path
import re
import sys

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

live = '--live' in sys.argv
preview = '--preview' in sys.argv
if live and preview:
    raise ValueError('Use --preview with the local hosted listener only')
if live:
    url = 'https://mayday-pacific.fly.dev'
else:
    from hosted_loadout import url


def check_preview(browser):
    shots = Path('screenshots')
    shots.mkdir(exist_ok=True)
    for width, height, touch in [(1440, 900, False), (915, 412, True)]:
        page = browser.new_page(viewport=dict(width=width, height=height), device_scale_factor=1,
                                is_mobile=touch, has_touch=touch)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('console', lambda msg: errors.append(msg.text) if 'Shader Error' in msg.text else None)
        page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
        try:
            page.goto(url)
            choose_sortie(page, 'skydive', touch)
            scene = page.locator('#dispatch-scene')
            page.select_option('#jump-start', 'exit')
            for zone, region in [('wanaka', 'wanaka'), ('motueka', 'tasman')]:
                page.select_option('#jump-zone', zone)
                expect(page.locator('#jump-zone')).to_have_value(zone)
                expect(scene).to_have_attribute('data-map', region)
                expect(scene).to_have_attribute('data-skydive', 'true')
                expect(scene).to_be_visible()
                expect(page.locator('#btn-run')).to_be_enabled()
                page.mouse.move(width/2, height/2)
                page.evaluate("""async()=>{
                    await document.fonts.ready;
                    for(let i=0;i<12;i++)await new Promise(requestAnimationFrame);
                }""")
                page.screenshot(path=shots / f'wanaka-preview-{zone}-{width}.jpg', quality=96, scale='css')
            # Stay on the same scenery so the jump-specific preview must
            # clear even when the underlying region has not changed.
            choose_sortie(page, 'tasman', touch)
            expect(scene).to_have_attribute('data-map', 'tasman')
            expect(scene).to_have_attribute('data-skydive', 'false')
            expect(page.locator('#jump-zone')).to_be_hidden()
            expect(page.locator('#hud-root')).to_be_hidden()
            assert not errors, errors
            print(width, 'Wānaka and Motueka skydive previews, then Tasman free flight passed.', flush=True)
        finally:
            page.close()


def check(browser):
    page = browser.new_page(viewport=dict(width=1440, height=900), device_scale_factor=1)
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text) if 'Shader Error' in msg.text else None)
    shots = Path('screenshots')
    shots.mkdir(exist_ok=True)
    panel = page.locator('#skydive-panel')
    result = page.locator('#hud-end-modal')
    jump = page.locator('#jump-action')

    def capture(stage):
        suffix = '-live' if live else ''
        page.screenshot(path=shots / f'wanaka-jump-{stage}{suffix}.jpg', quality=96, scale='css')

    def phase(name):
        expect(panel).to_have_attribute('data-phase', name, timeout=120000)
        expect(panel).to_be_visible()
        state = panel.evaluate('el=>({...el.dataset})')
        print(name, state, flush=True)
        return state

    def below(key, limit):
        page.wait_for_function("""([key,limit])=>{
            const panel=document.querySelector('#skydive-panel');
            return panel && Number(panel.dataset[key])<=limit;
        }""", arg=[key, limit], timeout=180000)

    def briefing():
        state = phase('briefing')
        assert 350 < int(state['distance']) < 700 and int(state['agl']) >= 600, state
        expect(page.locator('.flight-map-bar span').first).to_have_text('NZWF')
        expect(jump).to_be_enabled()
        expect(result).to_be_hidden()

    try:
        page.goto(url)
        choose_sortie(page, 'skydive')
        page.select_option('#jump-zone', 'wanaka')
        page.select_option('#jump-start', 'exit')
        expect(page.locator('#dispatch-scene')).to_have_attribute('data-map', 'wanaka')
        expect(page.locator('#jump-zone')).to_have_value('wanaka')
        expect(page.locator('#jump-start')).to_have_value('exit')
        expect(page.locator('#btn-run')).to_be_enabled()
        page.mouse.move(720, 450)
        page.evaluate('async()=>{await document.fonts.ready;await new Promise(requestAnimationFrame)}')
        capture('setup')
        page.click('#btn-run')
        page.mouse.move(720, 450)
        briefing()
        capture('exit')
        # Use the displayed distance instead of wall time. This is the only
        # jump input. Let the reserve open and fly a neutral canopy to grass.
        below('distance', 325)
        page.keyboard.press('Space')
        fall = phase('freefall')
        assert 270 <= int(fall['distance']) <= 330 and int(fall['agl']) > 580, fall
        below('agl', 535)
        capture('fall')
        canopy = phase('canopy')
        assert 120 < int(canopy['agl']) <= 240, canopy
        capture('canopy')
        below('agl', 32)
        capture('target')
        landed = phase('landed')
        assert int(landed['agl']) == 0 and int(landed['distance']) <= 50, landed
        expect(result).to_be_visible()
        expect(page.locator('#end-title')).to_have_text('On target')
        summary = page.locator('#end-summary')
        expect(summary).to_contain_text(re.compile(r'Wānaka · \d+\.\d m from centre'))
        print(summary.inner_text(), flush=True)
        capture('result')
        page.click('#btn-end-restart')
        briefing()
        page.keyboard.press('o')
        expect(page.locator('#flight-settings')).to_be_visible()
        expect(page.locator('#fs-lead-weather')).to_contain_text('Skydive · Clear sky')
        expect(page.locator('#fs-weather')).to_be_hidden()
        page.keyboard.press('Escape')
        expect(page.locator('#flight-settings')).to_be_hidden()
        assert not errors, errors
        print('NZWF short final, automatic reserve, on-target landing and retry passed.')
    except Exception:
        print(errors, page.locator('#skydive-panel,#end-title,#end-summary').all_text_contents(), flush=True)
        capture('failure')
        raise
    finally:
        page.close()


if __name__ == '__main__':
    expect.set_options(timeout=45000)
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
        try:
            if preview:
                check_preview(browser)
            else:
                check(browser)
        finally:
            browser.close()
