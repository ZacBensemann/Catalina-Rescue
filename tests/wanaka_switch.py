"""An interrupted terrain download must never start a retired flight."""
from playwright.sync_api import expect, sync_playwright
from queenstown_battle import pair, lobby, live

assert not live, 'Run on the local relay with tests/hosted.py'
expect.set_options(timeout=45000)

with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'])
    try:
        host, wing, room, errors = pair(browser, 'coop-wanaka', lambda _: None)
        pending = []
        wing.route('**/wanaka.bin', lambda route: pending.append(route))
        host.select_option('#nz-plane', 'cessna')
        host.select_option('#nz-start', 'hawea')
        host.click('#btn-run')
        expect(host.locator('#hud-mission-pill')).to_contain_text('NZWF')
        waiting = wing.locator('.terrain-loading')
        expect(waiting).to_contain_text('Wānaka')
        expect(wing.locator('#hud-root')).to_be_hidden()
        lobby(host, wing, room)
        expect(waiting).not_to_be_attached()
        assert len(pending) == 1
        with wing.expect_response('**/wanaka.bin'):
            pending.pop().continue_()
        wing.unroute('**/wanaka.bin')
        host.click('#link-back')
        if host.locator('#group-multi').get_attribute('aria-expanded') != 'true':
            host.click('#group-multi')
        host.click('#list-multi [data-mode-choice=coop-queenstown]')
        host.select_option('#nz-start', 'bay')
        expect(wing.locator('#link-briefing')).to_have_attribute('data-map', 'queenstown')
        expect(wing.locator('#hud-root')).to_be_hidden()
        host.click('#btn-run')
        for page in (host, wing):
            expect(page.locator('#hud-mission-pill')).to_contain_text('NZQN')
        lobby(host, wing, room)
        assert not errors, errors
        print('Wānaka download completed after host ended flight. Both pilots flew Queenstown in the same room.')
    finally:
        browser.close()
