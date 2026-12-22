"""Fly into the sea and check shared crash history after a real arena respawn."""
import argparse
import json
import os
import re
from time import monotonic

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

parser = argparse.ArgumentParser()
parser.add_argument('--live', action='store_true')
args = parser.parse_args()
url = 'https://mayday-pacific.fly.dev' if args.live else os.environ['GAME_URL'].rstrip('/')
expect.set_options(timeout=30000)
flight = {}
errors = []


def sent(raw):
    if isinstance(raw, str):
        packet = json.loads(raw)
        if packet.get('kind') == 'arenaPose':
            flight.update(packet['data'])


def received(raw, history):
    if not isinstance(raw, str):
        return
    packet = json.loads(raw)
    if packet.get('kind') == 'arenaState':
        state = packet['data']
        if state.get('wrecks'):
            history.append(state)


def after_respawn(history, life):
    snapshots = set()
    for state in history:
        if state['id'] != flight['id']:
            continue
        if not any(row['life'] == flight['life'] and row['hp'] > 0 for row in state['rows']):
            continue
        for record in state['wrecks']:
            if record[0] == life:
                assert len(record) == 14 and record[3] == 0, record
                snapshots.add(tuple(record))
    return snapshots


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
    try:
        host = browser.new_page(viewport=dict(width=1024, height=720))
        guest = browser.new_page(viewport=dict(width=915, height=360), is_mobile=True, has_touch=True)
        a, b = [], []
        for page, history in ((host, a), (guest, b)):
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('websocket', lambda ws, h=history: ws.on('framereceived', lambda raw: received(raw, h)))
        host.on('websocket', lambda ws: ws.on('framesent', sent))
        host.goto(url + '/?host=1')
        code = host.locator('#link-room-code')
        expect(code).to_have_text(re.compile(r'^\d{5}$'))
        guest.goto(url + '/?crew=1&code=' + code.inner_text())
        guest.tap('[data-station=wingman]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        host.click('#link-back')
        choose_sortie(host, 'dogfight')
        host.select_option('#fight-rules', 'arena')
        host.select_option('#bot-enemies', '0')
        host.click('#btn-run')
        expect(guest.locator('#touch-stick')).to_be_visible()
        host.bring_to_front()
        expect(host.locator('#hud-alt')).to_be_visible()
        host.mouse.move(512, 360)
        held = False
        life = None
        try:
            deadline = monotonic() + 60
            while monotonic() < deadline:
                if host.locator('#duel-fate').text_content():
                    break
                if flight:
                    if life is None:
                        life = flight['life']
                    vertical = flight['pose'][8]
                    if not held and vertical > -35:
                        host.keyboard.down('w')
                        held = True
                    elif held and vertical < -50:
                        host.keyboard.up('w')
                        held = False
                host.wait_for_timeout(150)
            expect(host.locator('#duel-fate')).to_contain_text('IMPACT', timeout=3000)
        finally:
            host.keyboard.up('w')
        assert life is not None
        kit = host.locator('#respawn-kit')
        expect(kit).to_be_visible()
        host.locator('#kit-respawn').click()
        expect(kit).to_be_hidden()
        deadline = monotonic() + 25
        while monotonic() < deadline:
            host.wait_for_timeout(200)
            if flight['life'] == life:
                continue
            shared = after_respawn(a, life) & after_respawn(b, life)
            if len(shared) >= 2:
                assert len({r[2:] for r in shared}) == 1, shared
                # Manual launch can return the pilot after only three seconds.
                if max(r[1] for r in shared) < 5:
                    continue
                print('Both pilots retained the same crash after respawn', sorted(r[1] for r in shared))
                break
        else:
            raise AssertionError(('No shared post-respawn wreck', life, flight, len(a), len(b), errors))
        expect(guest.locator('#touch-stick')).to_be_visible()
        expect(host.locator('#hud-end-modal')).to_be_hidden()
        assert not errors, errors
    finally:
        browser.close()
