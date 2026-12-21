"""Two pilots fly the default opposing tracks into an opt-in arena collision."""
import argparse
import json
import os
import re
from time import monotonic

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

parser = argparse.ArgumentParser()
parser.add_argument('--live', action='store_true')
url = 'https://mayday-pacific.fly.dev' if parser.parse_args().live else os.environ['GAME_URL'].rstrip('/')
expect.set_options(timeout=30000)


def receive(raw, history):
    if isinstance(raw, str):
        packet = json.loads(raw)
        if packet.get('kind') == 'arenaState':
            history.append(packet['data'])


def collided(state):
    return len(state['rows']) == 2 and all(r.get('collision') and r.get('shotDown')
                                            and r['hp'] == 0 for r in state['rows'])


def retained(history, lost):
    records = set()
    for state in history:
        rows = state['rows']
        if len(rows) != 2 or any(r['life'] in lost or r['hp'] <= 0 for r in rows):
            continue
        assert all(not r.get('collision') and not r['kills'] and r['deaths'] == 1 for r in rows)
        for wreck in state.get('wrecks', []):
            if wreck[0] in lost:
                assert len(wreck) == 14 and wreck[3] == 1, wreck
                records.add((wreck[0], *wreck[2:]))
    return records


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
    try:
        host, guest = [browser.new_page(viewport=dict(width=1024, height=720)) for _ in range(2)]
        errors, histories = [], [[], []]
        for page, history in zip((host, guest), histories):
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('websocket', lambda ws, h=history: ws.on('framereceived', lambda raw: receive(raw, h)))
        host.goto(url + '/?host=1')
        code = host.locator('#link-room-code')
        expect(code).to_have_text(re.compile(r'^\d{5}$'))
        guest.goto(url + '/?crew=1&code=' + code.inner_text())
        guest.click('[data-station=wingman]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        host.click('#link-back')
        choose_sortie(host, 'dogfight')
        host.select_option('#fight-rules', 'arena')
        host.select_option('#bot-enemies', '0')
        host.select_option('#arena-collisions', 'on')
        host.click('#btn-run')
        for page in (host, guest):
            page.mouse.move(512, 360)
            expect(page.locator('#hud-alt')).to_be_visible()
        expect(host.locator('#run-guide')).to_contain_text('BREAK AWAY',timeout=15000)
        # Crosswind and client startup timing can separate the opposing tracks
        # vertically. Give the higher pilot a short nose-down input to intercept.
        a,b=[r['pose'] for r in sorted(histories[0][-1]['rows'],key=lambda r:r['slot'])]
        gap=a[1]-b[1]
        print('Height difference at warning',round(gap,2))
        if abs(gap)>3:
            (host if gap>0 else guest).keyboard.press('w',delay=65)
        host.screenshot(path='screenshots/contact-warning.jpg')
        deadline = monotonic() + 10
        while monotonic() < deadline:
            host.wait_for_timeout(150)
            if all(any(collided(s) for s in h) for h in histories):
                break
        else:
            pairs=[(s['rows'][0]['pose'],s['rows'][1]['pose']) for s in histories[0] if len(s['rows'])==2 and all(r['pose'] for r in s['rows'])]
            for a,b in pairs:
                if abs(a[2]-b[2])<32:print(a[:3],b[:3])
            raise AssertionError(('No shared collision', errors))
        expect(host.locator('#hud-mission-pill')).to_contain_text('MIDAIR COLLISION',timeout=3000)
        host.screenshot(path='screenshots/contact-impact.jpg')
        lost = None
        for history in histories:
            state = next(s for s in history if collided(s))
            assert state['collisions'] is True and all(r['kills'] == 0 for r in state['rows'])
            lives = {r['life'] for r in state['rows']}
            assert len(lives) == 2 and (lost is None or lives == lost)
            lost = lives
        deadline = monotonic() + 20
        while monotonic() < deadline:
            host.wait_for_timeout(200)
            shared = retained(histories[0], lost) & retained(histories[1], lost)
            if {r[0] for r in shared} == lost:
                break
        else:
            raise AssertionError(('Missing shared wrecks after respawn', lost, shared, errors))
        assert not errors, errors
        print('Both pilots saw the midair, zero kills, two shared wrecks and clean respawns')
    finally:
        browser.close()
