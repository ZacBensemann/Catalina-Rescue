"""Run via tests/hosted.py --only menu_gamepad. No physical controller required."""
import os
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated local hosted server')
expect.set_options(timeout=30000)


def change_inventory(page, present, *, paused=False):
    page.evaluate('(connected) => { window.present = connected }', present)
    # Wait for the game's inventory poll, not a fixed sleep or a synthetic DOM event.
    expect(page.locator('#gamepad-telemetry .gp-chip')).to_have_count(int(present))
    expect(page.locator('#pause-screen')).to_be_visible(visible=paused)
    expect(page.locator('.dispatch')).to_be_visible(visible=not paused)
    expect(page.locator('[data-mode-group=solo]')).to_have_attribute('aria-current', 'true')
    if not paused:
        expect(page.locator('[data-mode-group=solo]')).to_have_attribute('aria-expanded', 'true')
        expect(page.locator('#lobby-root.solo-browse #list-solo')).to_be_visible()
    expect(page.locator('[data-mode-choice=free]')).to_have_attribute('aria-pressed', 'true')
    for selector, value in [('#pacific-plane', 'mustang'), ('#pacific-map', 'reach'), ('#naval-count', '0')]:
        field = page.locator(selector)
        expect(field).to_be_visible(visible=not paused)
        expect(field).to_have_value(value)
    expect(page.locator('#btn-run')).to_be_visible(visible=not paused)


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        page = browser.new_page(viewport=dict(width=1440, height=900))
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        # Same standard controller and button layout used by tests/controls.py.
        page.add_init_script("""window.fakePad = {id:"Xbox Wireless Controller",index:0,connected:true,
            mapping:"standard",axes:[0,0,0,0],buttons:Array.from({length:17},()=>({value:0,pressed:false}))};
            window.present=false;
            Object.defineProperty(navigator,'getGamepads',{value:()=>window.present?[window.fakePad]:[]});""")
        page.goto(url)
        expect(page.locator('#lobby-root.solo-browse #list-solo')).to_be_visible()
        expect(page.locator('#mode-library :focus')).to_have_count(0)
        choose_sortie(page, 'free')
        page.select_option('#pacific-map', 'reach')
        page.select_option('#pacific-plane', 'mustang')
        page.select_option('#naval-count', '0')
        finish = page.locator('#btn-finish-flight')
        change_inventory(page, True)
        orders = page.locator('#match-fields > p').first
        expect(orders).to_contain_text('mouse, X or touch Fire')
        # Same slot, different button legends. Wait for the real inventory
        # poll, then use a fresh D-pad press to reveal the navigation hints.
        page.evaluate("window.fakePad.id='DualSense Wireless Controller (Vendor: 054c Product: 0ce6)'")
        expect(orders).to_contain_text('mouse, Square or touch Fire')
        page.evaluate('''async () => {
            const frame = () => new Promise(requestAnimationFrame);
            await frame(); await frame();
            window.fakePad.buttons[13].pressed = true;
            await frame(); await frame();
            window.fakePad.buttons[13].pressed = false;
        }''')
        expect(page.locator('#menu-hints')).to_contain_text('Cross')
        expect(page.locator('#menu-hints')).to_contain_text('Circle')
        expect(finish).to_be_hidden()
        change_inventory(page, False)
        expect(orders).to_contain_text('mouse, Space or touch Fire')
        expect(page.locator('#menu-hints')).to_be_hidden()
        expect(finish).to_be_hidden()
        print('Landing selections survived a controller connection and disconnection')

        page.click('#btn-run')
        expect(page.locator('#hud-alt')).to_be_visible()
        page.mouse.move(720, 450)
        page.wait_for_timeout(1100)  # Log a positive amount of simulated flight time.
        page.click('#btn-hud-lobby')
        expect(finish).to_be_visible()
        for connected in (True, False):
            change_inventory(page, connected, paused=True)
            expect(finish).to_be_visible()
            expect(page.locator('.resume-note')).to_be_visible()
        assert not page.evaluate("localStorage.getItem('mayday.pilotLog.v1')")
        finish.click()
        expect(page.locator('#pause-screen')).to_be_hidden()
        expect(page.locator('.dispatch')).to_be_visible()
        expect(finish).to_be_hidden()
        expect(page.locator('.resume-note')).to_be_hidden()
        page.click('#btn-pilot-log')
        row = page.locator('#pilot-log-history > li')
        expect(row).to_have_count(1)
        expect(row).to_contain_text('Mustang')
        expect(row).to_contain_text('Completed')
        assert not errors, errors
        print('Finish logged the selected Mustang exactly once after two paused controller changes')
    finally:
        browser.close()
