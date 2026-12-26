"""Drop the lead's real relay socket in flight, then host again without a reload."""
import json
import sys
import os
import re

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run through tests/hosted.py --only coastal_disconnect')
expect.set_options(timeout=30000)


def logbook(page):
    return page.evaluate("JSON.parse(localStorage.getItem('mayday.pilotLog.v1') || '[]')")


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    host, guest = [browser.new_page(viewport={'width': 1280, 'height': 720}) for _ in range(2)]
    errors, closures = [], []

    def observe(raw):
        if isinstance(raw, str):
            packet = json.loads(raw)
            if packet.get('t') == 'closed':
                closures.append(packet['reason'])

    guest.on('websocket', lambda ws: ws.on('framereceived', observe))
    for page in (host, guest):
        page.on('pageerror', lambda error: errors.append(str(error)))
    # Keep a reference to the actual flight socket. No replacement server or
    # fabricated status events, and the same tab must be able to reconnect.
    host.add_init_script("""
        window.WebSocket = class extends WebSocket {
            send(data) {
                if (typeof data === 'string' && data.startsWith('{') && JSON.parse(data).t === 'snap') {
                    window.dropLead = () => this.close(1000, 'Coastal disconnect test');
                }
                return super.send(data);
            }
        };
    """)
    host.goto(url + '/?host=1')
    code = host.locator('#link-room-code')
    digits = re.compile(r'^\d{5}$')
    expect(code).to_have_text(digits)
    old = code.inner_text()
    guest.goto(url + '/?crew=1&code=' + old)
    guest.click('[data-station=wingman]')
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
    host.click('#link-back')
    group = host.locator('[data-mode-group=multi]')
    if group.get_attribute('aria-expanded') != 'true':
        group.click()
    host.click('#list-multi [data-mode-choice=coop-coastal]')
    host.select_option('#pacific-plane', 'mitchell')
    before = [logbook(page) for page in (host, guest)]
    host.bring_to_front()
    host.click('#btn-run')
    for page in (host, guest):
        expect(page.locator('#hud-mission-pill')).to_contain_text(re.compile('Coastal Strike', re.I))
    if '--settings' in sys.argv:
        host.click('#btn-hud-settings')
        expect(host.locator('#flight-settings')).to_be_visible()
    host.evaluate('window.dropLead()')
    if '--settings' in sys.argv:
        expect(guest.locator('#link-interrupted[data-closed=true]')).to_be_visible()
        host.click('#fs-close')
    expect(host.locator('#crew-link #link-interrupted[data-role=host]')).to_be_visible()
    expect(host.locator('#link-code')).to_have_value('')
    expect(host.locator('#link-retry')).to_be_hidden()
    for page in (host, guest):
        expect(page.locator('#hud-mission-pill')).to_be_hidden()
        expect(page.locator('#lobby-root')).to_be_visible()
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        expect(page.locator('.resume-note')).to_be_hidden()
    expect(guest.locator('#link-interrupted[data-closed=true]')).to_be_visible()
    expect(guest.locator('#link-retry')).to_be_hidden()
    host.screenshot(path='screenshots/interrupt-host.jpg')
    guest.screenshot(path='screenshots/interrupt-wing.jpg')
    assert closures == ['host_disconnected'], closures
    restart = host.locator('#link-host')
    expect(restart).to_have_text('Start a new room')
    restart.click()
    expect(code).to_be_visible()
    expect(code).to_have_text(digits)
    expect(code).not_to_have_text(old)
    expect(host.locator('#link-interrupted')).to_be_hidden()
    expect(host.locator('#link-count')).to_have_text('1 / 1 READY')
    assert [logbook(page) for page in (host, guest)] == before, 'Disconnect logged a result'
    assert not errors, errors
    print('Coastal Strike closed for both pilots without a loss. Fresh room', old, '->', code.inner_text())
    browser.close()
