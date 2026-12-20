"""Keep the multiplayer room in place during remote updates. Run hosted.py --only crew_scroll."""
import os
import re

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the local hosted.py listener')
expect.set_options(timeout=15000)


def rename(page, callsign):
    page.fill('#link-callsign', callsign)
    page.click('#link-rename button')
    expect(page.locator('#link-names .is-me')).to_contain_text(callsign)


def verify(reader, peer, names):
    # Focus an unfinished edit, then scroll away from the top. From this point
    # only the other pilot interacts with the UI until both updates arrive.
    draft = reader.locator('#link-callsign')
    draft.fill('Unsent')
    panel = reader.locator('#crew-link')
    start = panel.evaluate("""async el => {
        el.scrollTop = Math.floor((el.scrollHeight - el.clientHeight) * .65);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const start = el.scrollTop;
        window.crewDrift = 0;
        el.addEventListener('scroll', () => {
            window.crewDrift = Math.max(window.crewDrift, Math.abs(el.scrollTop - start));
        });
        return start;
    }""")
    assert start > 30, (reader.viewport_size, start)
    # Include at least one periodic station refresh even on a fast machine.
    reader.wait_for_timeout(1250)
    for name in names:
        rename(peer, name)
        expect(reader.locator('#link-names > div:not(.is-me)')).to_contain_text(name)
        expect(draft).to_have_value('Unsent')
        expect(draft).to_be_focused()
        current, drift = panel.evaluate("""async el => {
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            return [el.scrollTop, window.crewDrift];
        }""")
        print(reader.viewport_size, name, 'scroll', start, current, 'max drift', drift, flush=True)
        assert max(abs(current-start), drift) <= 2, (name, start, current, drift)


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader'])
    try:
        host = browser.new_page(viewport=dict(width=1120, height=420))
        guest = browser.new_page(viewport=dict(width=915, height=360), has_touch=True,
                                 is_mobile=True, device_scale_factor=3.5)
        errors = []
        for page in (host, guest):
            page.on('pageerror', lambda error: errors.append(str(error)))
        host.goto(url+'/?host=1')
        code = host.locator('#link-room-code')
        expect(code).to_have_text(re.compile(r'^\d{5}$'))
        guest.goto(url+'/?crew=1&code='+code.inner_text())
        guest.tap('[data-station=gunner]')
        expect(guest.locator('#link-ready')).to_have_attribute('aria-pressed', 'true')
        expect(host.locator('#link-names .is-ready:not(.is-me)')).to_have_count(1)
        # Keep roster dimensions constant and wait for the invite to finish loading.
        expect(host.locator('#link-qr')).to_be_visible()
        rename(host, 'Hawk')
        rename(guest, 'Kite')
        expect(host.locator('#link-names')).to_contain_text('Kite')
        verify(host, guest, ['Wren', 'Lark'])
        verify(guest, host, ['Dove', 'Tern'])
        assert not errors, errors
    finally:
        browser.close()
