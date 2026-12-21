"""Host and join from the multiplayer menu on a local room server."""
import os
import re

from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the local loopback hosted listener')
expect.set_options(timeout=20000)


def pilot(browser, name, errors):
    page = browser.new_page(viewport=dict(width=1440, height=900))
    page.on('pageerror', lambda error: errors.append(f'{name} {error}'))
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    page.goto(url)
    expect(page.locator('#dispatch-scene')).to_be_visible()
    page.click('#group-multi')
    expect(page.locator('#crew-link.room-docked[open]:not(:modal)')).to_be_visible()
    expect(page.locator('#list-multi')).to_be_visible()
    expect(page.locator('#dispatch-scene')).to_be_visible()
    page.fill('#link-name', name)
    return page


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio'])
    errors = []
    try:
        host = pilot(browser, 'Kea', errors)
        host.click('#link-host')
        room = host.locator('#link-room-code')
        expect(room).to_have_text(re.compile(r'^[0-9]{5}$'))
        code = room.inner_text()
        qr = host.locator('#link-qr')
        expect(qr).to_be_visible()
        host.wait_for_function("document.querySelector('#link-qr').naturalWidth > 0")
        host.click('#link-lock')
        expect(host.locator('#link-locked')).to_be_visible()
        host.click('#link-lock')
        expect(host.locator('#link-locked')).to_be_hidden()
        expect(qr).to_be_visible()

        wing = pilot(browser, 'Tui', errors)
        wing.fill('#link-code', code)
        wing.click('#link-join')
        expect(wing.locator('#link-room-code')).to_have_text(code)
        wing.click('[data-station=wingman]')
        expect(wing.locator('#link-names')).to_contain_text('Kea')
        expect(host.locator('#link-names')).to_contain_text('Tui')
        expect(host.locator('#link-roster')).to_contain_text('1 wingman')
        expect(host.locator('#list-multi')).to_be_visible()
        for width,height in [(1440,900),(1024,640),(844,390),(390,844),(320,568)]:
            host.set_viewport_size(dict(width=width,height=height))
            host.wait_for_timeout(350)
            assert host.evaluate('''() => ['#lobby-root','#crew-link','#link-room'].every(s=>{
                const e=document.querySelector(s)
                return e.scrollWidth<=e.clientWidth+1 && e.getBoundingClientRect().right<=innerWidth+1
            })'''), (width,height)
            host.screenshot(path=f'screenshots/home-crew-{width}.jpg',quality=94)
        host.set_viewport_size(dict(width=1440,height=900))
        host.click('#voice-toggle')
        expect(host.locator('#voice-panel')).to_be_visible()
        host.click('#voice-toggle')
        host.click('#link-settings')
        expect(host.locator('#flight-settings')).to_be_visible()
        host.click('#flight-settings button[type=submit]')
        host.click('#link-bindings')
        expect(host.locator('#control-remapper')).to_be_visible()
        host.click('#remap-close')
        expect(host.locator('#crew-link.room-docked')).to_be_visible()
        host.fill('#link-callsign', 'Kea 2')
        host.click('#link-rename button')
        expect(wing.locator('#link-names')).to_contain_text('Kea 2')
        host.click('#link-ballot summary')
        host.click('#link-maps [data-vote=spires]')
        expect(host.locator('#link-use-map')).to_be_visible()
        host.click('#link-use-map')
        expect(host.locator('#pacific-map')).to_have_value('spires')
        expect(host.locator('#dispatch-scene')).to_have_attribute('data-map','spires')
        host.click('#link-back')
        expect(host.locator('#crew-link')).to_be_hidden()
        expect(host.locator('#list-multi')).to_be_visible()
        expect(host.locator('#dispatch-scene')).to_be_visible()
        assert not errors, errors
        print('Multiplayer menu, hosting, QR, lock, wingman and flight selection passed')
    finally:
        browser.close()
