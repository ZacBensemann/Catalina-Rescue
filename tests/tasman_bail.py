"""Tap Bail over Tasman Bay and complete the solo liferaft drill on the hosted build."""
from time import monotonic

from playwright.sync_api import expect, sync_playwright

from flight_menu import choose_sortie
from tasman_rescue import shots, url


def check(browser):
    page = browser.new_page(viewport=dict(width=1440, height=900), has_touch=True)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text) if 'Shader Error' in msg.text else None)
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    bail = page.locator('#tasman-bail')
    panel = page.locator('#tasman-bail-panel')
    raft = page.locator('#tasman-rescue')
    signal = page.locator('#raft-signal')

    def capture(stage):
        page.screenshot(path=shots / f'tasman-bail-{stage}.jpg', quality=95, scale='css')

    def phase(name):
        page.wait_for_function(
            "name => document.querySelector('#tasman-rescue')?.dataset.phase === name",
            arg=name, timeout=120000)
        expect(raft).to_have_attribute('data-rescuer', 'boat')
        print('Tasman bailout', name, raft.inner_text(), flush=True)

    try:
        page.goto(url)
        choose_sortie(page, 'tasman')
        page.select_option('#nz-start', 'rescue')
        page.select_option('#nz-raft-entry', 'bailout')
        expect(page.locator('#nz-plane')).to_have_value('catalina')
        page.click('#btn-run')
        expect(bail).to_be_in_viewport(ratio=.95)
        expect(bail).to_be_enabled()
        expect(raft).to_be_hidden()
        start = monotonic()
        bail.tap()
        expect(panel).to_have_attribute('data-phase', 'descending')
        expect(bail).to_be_hidden()
        # Frame the open canopy by altitude, independent of rendering speed.
        def below(metres):
            return page.wait_for_function("""limit => {
                const value=parseFloat(document.querySelector('#tasman-bail-height')?.textContent);
                return value>0 && value<=limit ? value : false;
            }""", arg=metres, timeout=100000).json_value()

        high = below(119)
        assert high > 100, high
        expect(raft).to_be_hidden()
        capture('canopy')
        low = below(32)
        assert low < high, (high, low)
        expect(panel).to_be_visible()
        capture('descent')
        phase('signal')
        elapsed = monotonic() - start
        assert elapsed >= 20, f'Unexpectedly short descent: {elapsed:.1f}s'
        expect(panel).to_be_hidden()
        expect(signal).to_contain_text('Send SOS')
        capture('raft')
        signal.tap()
        phase('approach')
        expect(signal).to_be_hidden()
        phase('flare')
        expect(signal).to_contain_text('Fire flare')
        signal.tap()
        phase('pickup')
        phase('saved')
        expect(page.locator('#hud-end-modal')).to_be_visible()
        expect(page.locator('#end-title')).to_have_text('Crew rescued')
        capture('victory')
        assert not errors, errors
        print(f'Tasman canopy descent took {elapsed:.1f}s wall time. Rescue launch recovered the crew.')
    except Exception:
        print('Tasman bailout errors', errors,
              page.locator('#tasman-bail-panel,#tasman-rescue,#end-title').all_text_contents(),
              flush=True)
        capture('failure')
        raise
    finally:
        page.close()


if __name__ == '__main__':
    expect.set_options(timeout=45000)
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
        try:
            check(browser)
        finally:
            browser.close()
