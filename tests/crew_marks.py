"""Three seats share target marks and radio feedback over the hosted relay."""
import json
import os
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=45000)


def check(browser):
    host, gun = [browser.new_page(viewport=dict(width=1280, height=720)) for _ in range(2)]
    ops = browser.new_page(viewport=dict(width=915, height=360), is_mobile=True, has_touch=True)
    errors = []
    room = {}
    events = []

    def receive(raw):
        if isinstance(raw, str):
            msg = json.loads(raw)
            if msg.get('t') == 'room':
                room.update(msg)

    def outgoing(role, raw):
        if isinstance(raw, str):
            msg = json.loads(raw)
            if msg.get('t') == 'evt' and msg.get('kind') == 'crewMark':
                events.append((role, msg))

    for page in (host, gun, ops):
        page.on('pageerror', lambda e: errors.append(str(e)))
    host.on('websocket', lambda ws: ws.on('framereceived', receive))
    gun.on('websocket', lambda ws: ws.on('framesent', lambda raw: outgoing('gunner', raw)))
    ops.on('websocket', lambda ws: ws.on('framesent', lambda raw: outgoing('ops', raw)))
    host.goto(url + '/?host=1')
    code = host.locator('#link-room-code')
    expect(code).to_have_text(re.compile(r'^\d{5}$'))
    expect(host.locator('#link-access')).to_contain_text('Private')
    for page, role in ((gun, 'gunner'), (ops, 'ops')):
        page.goto(url + '/?crew=1&code=' + code.inner_text())
        press = page.tap if page == ops else page.click
        press(f'[data-station={role}]')
    expect(host.locator('#link-count')).to_have_text('3 / 3 READY')
    host.bring_to_front()
    host.click('#link-back')
    if host.locator('#group-multi').get_attribute('aria-expanded') != 'true':
        host.click('#group-multi')
    host.click('#list-multi [data-mode-choice=coop-custom]')
    host.select_option('[data-role=pilot]', 'keyboard')
    for field in ('fighters', 'gunboats', 'mines', 'rescues'):
        host.locator('#rng-' + field).press('Home')
    host.click('#btn-launch')
    expect(host.locator('#mission-act')).to_be_visible()
    host.mouse.move(640, 360)
    for page in (gun, ops):
        expect(page.locator('#link-sortie')).to_contain_text('ACT I')
        expect(page.locator('#link-mark')).to_be_visible()
        expect(page.locator('#link-focus')).to_have_text('Crew & seats')

    def verify(role):
        sender = re.compile(role, re.I)
        marker = host.locator(f'#crew-signals .crew-mark[data-role={role}] > div')
        expect(marker).to_be_visible(timeout=8000)
        expect(marker).to_contain_text(sender)
        expect(marker.locator('span').last).to_contain_text(re.compile(r'\d+ k?m'))
        label = marker.locator('span').first.text_content().strip()
        assert label, role
        expect(host.locator('#crew-speaker')).to_contain_text(sender, timeout=5000)
        expect(host.locator('#crew-message')).to_contain_text(re.compile('marking', re.I))
        for page in (gun, ops):
            received = page.locator('#link-last-mark')
            expect(received).to_be_visible(timeout=8000)
            expect(received).to_contain_text(sender, timeout=8000)
            expect(received).to_contain_text(label, timeout=5000)
            expect(page.locator('#link-radio')).to_contain_text(re.compile(role + '.*marking', re.I), timeout=5000)
        print(role, marker.inner_text(), host.locator('#crew-message').inner_text(), flush=True)

    gun.click('#link-mark')
    verify('gunner')
    gun.screenshot(path=shots / 'crew-marks-gunner.jpg')
    ops.tap('#link-mark')
    verify('ops')
    ops.screenshot(path=shots / 'crew-marks-ops-mobile.jpg')
    host.bring_to_front()
    host.keyboard.press('KeyC')
    verify('pilot')
    host.screenshot(path=shots / 'crew-marks-pilot.jpg')
    assert [role for role, _ in events] == ['gunner', 'ops'], events
    for _, event in events:
        assert event.get('to') == room['hostId'] and event.get('data') == {}, event
    assert not errors, errors


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
    try:
        check(browser)
    finally:
        browser.close()
