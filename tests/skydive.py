"""Fly the Motueka jump run using the hosted Edge build and normal controls."""
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from flight_menu import choose_sortie
from hosted_loadout import url

shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def check(browser):
    page = browser.new_page(viewport=dict(width=1440, height=900))
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text) if 'Shader Error' in msg.text else None)
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    panel = page.locator('#skydive-panel')
    jump = page.locator('#jump-action')
    pause = page.locator('#pause-screen')

    def capture(stage):
        page.screenshot(path=shots / f'skydive-desktop-{stage}.jpg', quality=94, scale='css')

    def phase(name):
        expect(panel).to_have_attribute('data-phase', name)
        expect(panel).to_be_visible()
        expect(panel).to_be_in_viewport(ratio=.99)
        state = panel.evaluate('el => ({...el.dataset})')
        print(name, state, flush=True)
        return state

    try:
        page.goto(url)
        choose_sortie(page, 'skydive')
        expect(page.locator('#btn-run')).to_be_enabled()
        capture('menu')
        page.click('#btn-run')
        page.mouse.move(720, 450)
        phase('briefing')
        altitude = page.locator('#hud-alt')
        expect(altitude).to_be_visible()
        start = int(altitude.inner_text().rstrip('m'))
        assert 350 <= start < 600, start
        expect(jump).to_be_disabled()
        capture('climb')

        # The supplied power setting puts a hands-off Cessna in a gentle climb.
        # Wait for the actual HUD window rather than assuming a fixed sim rate.
        expect(jump).to_be_enabled(timeout=180000)
        phase('briefing')
        assert int(altitude.inner_text().rstrip('m')) >= 600
        expect(jump).to_be_in_viewport(ratio=1)
        capture('exit-window')
        jump.click()
        page.mouse.move(720, 450)
        fall = phase('freefall')
        assert int(fall['distance']) <= 1600 and int(fall['agl']) > 550, fall
        capture('exit')
        page.wait_for_function("() => +document.querySelector('#skydive-panel').dataset.agl<570")
        capture('freefall')
        page.keyboard.press('Space')
        canopy = phase('canopy')
        # A low deployment could be the reserve opening automatically.
        assert 240 < int(canopy['agl']) < int(fall['agl']), (fall, canopy)
        capture('canopy')

        page.click('#btn-hud-lobby')
        expect(pause).to_be_visible()
        expect(page.locator('#group-solo')).to_be_hidden()
        pause.locator('.resume-note').click()
        expect(pause).to_be_hidden()
        resumed = phase('canopy')
        page.wait_for_function("""h => +document.querySelector('#skydive-panel').dataset.agl < h-3""",
                               arg=int(resumed['agl']), timeout=15000)
        page.click('#btn-hud-lobby')
        expect(pause).to_be_visible()
        page.click('#pause-leave-match')
        expect(page.locator('#group-solo')).to_be_visible()
        expect(panel).to_be_hidden()
        expect(page.locator('#hud-root')).to_be_hidden()
        assert not errors, errors
        print('Motueka jump window, freefall, Space deployment, pause, resume and exit passed.')
    except Exception:
        print(panel.all_text_contents(), page.locator('#hud-alt,#hud-thr,#end-title').all_text_contents(),
              errors, flush=True)
        capture('failure')
        raise
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
        try:
            check(browser)
        finally:
            browser.close()
