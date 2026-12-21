"""Fly a solo B-25 strike with real keyboard and HUD controls on a local build."""
import os
from pathlib import Path
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use an isolated local hosted server')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--use-angle=d3d11'])
    page = browser.new_page(viewport=dict(width=1600, height=900))
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    guide = page.locator('#run-guide')
    pill = page.locator('#hud-mission-pill')
    sight = page.locator('#bomb-sight')
    cue = page.locator('#naval-lead .naval-cue[data-id="gunboat-1"]')
    diamond = cue.locator('.naval-diamond')
    vector = cue.locator('.naval-vector')
    toggle = page.locator('#flight-settings [name=bombLead]')

    def launch():
        choose_sortie(page, 'free')
        page.select_option('#pacific-map', 'lagoon')
        page.select_option('#pacific-plane', 'mitchell')
        page.select_option('#naval-count', 'breakwater')
        page.click('#btn-run')
        expect(pill).to_contain_text('BREAKWATER', timeout=45000)
        expect(guide).to_contain_text('Sink a gunboat')

    def aligned():
        page.wait_for_function("""() => {
          const mark = document.querySelector('#naval-lead .naval-cue.is-ready[data-id="gunboat-1"] .naval-diamond');
          return mark && mark.getClientRects().length && !document.querySelector('#bomb-sight').hidden &&
            document.querySelector('#run-guide').textContent.includes('DROP NOW');
        }""", timeout=35000)

    def change(enabled):
        page.click('#btn-hud-settings')
        expect(toggle).to_be_checked(checked=not enabled)
        toggle.set_checked(enabled)
        page.click('#flight-settings button[type=submit]')
        expect(page.locator('#flight-settings')).to_be_hidden()

    try:
        page.goto(url)
        launch()
        expect(diamond).to_be_visible()
        expect(diamond).to_be_in_viewport()
        expect(sight).to_be_visible()
        page.screenshot(path=shots / 'naval-lead-approach.png')
        aligned()
        # Release first. Capturing the overlap on a second pass avoids losing
        # the release window to PNG encoding on slower graphics hardware.
        page.click('#btn-hud-bomb')
        expect(page.locator('#btn-hud-bomb')).to_be_disabled()
        expect(pill).to_contain_text('STRIKE')
        expect(guide).to_contain_text('Strike')
        page.screenshot(path=shots / 'naval-lead-strike.png')
        change(False)
        page.reload()
        launch()
        expect(sight).to_be_visible()
        expect(page.locator('#naval-lead .naval-cue:visible')).to_have_count(0)
        page.screenshot(path=shots / 'naval-lead-off.png')
        change(True)
        expect(diamond).to_be_visible()
        expect(vector).to_be_visible()
        aligned()
        page.screenshot(path=shots / 'naval-lead-aligned.png')
        assert not errors, errors
        print('Solo Breakwater lead, moving vector, alignment, bomb hit and persisted toggle passed')
    except Exception:
        page.screenshot(path=shots / 'naval-lead-failure.png')
        print('Guide', guide.all_text_contents(), 'mission', pill.all_text_contents(), 'errors', errors)
        raise
    finally:
        browser.close()
