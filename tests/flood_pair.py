"""Exercise a Catalina hull drill from a touch Operations station on the local relay."""
import json
import os
from pathlib import Path
import re
from time import monotonic

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def check(browser):
    host = browser.new_page(viewport=dict(width=1280, height=720))
    ops = browser.new_page(viewport=dict(width=915, height=412), is_mobile=True, has_touch=True)
    errors, readings = [], []

    def observe(raw):
        if not isinstance(raw, str):
            return
        message = json.loads(raw)
        if message.get('kind') == 'instruments':
            flood = message['data'].get('crewFlood')
            if flood:
                readings.append(flood)

    def capture(stage):
        for page, seat in ((ops, 'ops'), (host, 'pilot')):
            page.screenshot(path=shots / f'flood-pair-{seat}-{stage}.jpg', quality=94, scale='css')

    for page in (host, ops):
        page.on('pageerror', lambda error: errors.append(str(error)))
    ops.on('websocket', lambda socket: socket.on('framereceived', observe))
    try:
        host.goto(url + '/?host=1')
        code = host.locator('#link-room-code')
        expect(code).to_have_text(re.compile(r'^\d{5}$'))
        ops.goto(url + '/?crew=1&code=' + code.inner_text())
        ops.tap('[data-station=ops]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        host.click('#link-back')
        choose_sortie(host, 'free')
        host.select_option('#pacific-plane', 'catalina')
        host.select_option('#naval-count', '0')
        drill = host.locator('#hull-drill')
        expect(drill).to_be_visible()
        drill.select_option('on')
        host.click('#btn-run')
        pilot = host.locator('#crew-flood')
        crew = ops.locator('#link-flood')
        pump = ops.locator('[data-action=repair]')
        expect(pilot).to_be_visible()
        expect(crew).to_be_visible()
        expect(crew).to_have_attribute('data-phase', 'ready')
        # Let at least ten percent accumulate so draining is observable over the relay.
        expect(ops.locator('#link-flood-water')).to_contain_text(re.compile(r'[1-9]\d%'))
        expect(pump).to_have_text('Start pump')
        capture('ready')

        # One touch, released immediately. Both stations must then show a
        # complete pump cycle without a held input or a second repair action.
        started = monotonic()
        pump.tap()
        expect(pilot).to_have_attribute('data-phase', 'pumping', timeout=5000)
        expect(crew).to_have_attribute('data-phase', 'pumping', timeout=5000)
        expect(pump).to_contain_text('Pumping')
        capture('pumping')
        expect(pilot).to_have_attribute('data-phase', 'sealed', timeout=60000)
        expect(crew).to_have_attribute('data-phase', 'sealed')
        elapsed = monotonic() - started
        capture('sealed')
        cycle = [r for r in readings if r['phase'] == 'pumping']
        assert elapsed >= 7.8, ('Pump finished early', elapsed)
        assert len(cycle) >= 2 and cycle[0]['seconds'] > cycle[-1]['seconds'], cycle
        assert cycle[0]['water'] > cycle[-1]['water'], cycle
        assert readings[-1]['phase'] == 'sealed' and readings[-1]['water'] == 0, readings[-1]
        expect(crew).to_be_hidden()
        # After the brief seal acknowledgement, keep the next objective in sight.
        expect(pilot).to_contain_text('Full power')
        expect(host.locator('#crew-pump')).to_be_hidden()
        expect(host.locator('#hud-end-modal')).to_be_hidden()
        assert not errors, errors
        print(f'One Ops tap sealed the Catalina in {elapsed:.1f}s wall time', cycle[0], readings[-1])
    except Exception:
        print('Flood telemetry', readings[-5:], errors, flush=True)
        capture('failure')
        raise


if __name__ == '__main__':
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=[
            '--mute-audio', '--enable-unsafe-swiftshader', '--disable-renderer-backgrounding',
            '--disable-background-timer-throttling'])
        try:
            check(browser)
        finally:
            browser.close()
