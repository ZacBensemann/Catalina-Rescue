"""Two pilots over Queenstown (or --wanaka), then Motueka in the same hosted room."""
import json
import os
import sys
from pathlib import Path
import re
from time import monotonic

from playwright.sync_api import expect, sync_playwright
live = '--live' in sys.argv
if live:
    url = 'https://mayday-pacific.fly.dev'
else:
    from hosted_loadout import url


shots = Path('screenshots')
shots.mkdir(exist_ok=True)
first = ('wanaka', 'NZWF') if '--wanaka' in sys.argv else ('queenstown', 'NZQN')
regions = [first, ('tasman', 'TASMAN')]


def shot(page, label):
    if live:
        label += '-live'
    page.screenshot(path=shots / f'{first[0]}-{label}.jpg', quality=94, scale='css')


def verify_wanaka(page):
    expect(page.locator('#pacific-map option:checked')).to_have_text('Wānaka · NZWF')
    expect(page.locator('#map-brief')).to_contain_text('Lake Wānaka')
    expect(page.locator('#dispatch-scene')).to_have_attribute('data-map', 'wanaka')


def pair(browser, mode, inspect, inspect_host=None):
    host, guest = [browser.new_page(viewport=dict(width=1440, height=900)) for _ in range(2)]
    errors = []
    for page, seat in ((host, 'lead'), (guest, 'wing')):
        page.on('pageerror', lambda e, role=seat: errors.append((role, str(e))))

    def receive(raw):
        if isinstance(raw, str):
            inspect(json.loads(raw))

    # Passive observer only. All loadouts, inputs and map changes go through
    # the public menus. Never manufacture an arena state or relay frame.
    guest.on('websocket', lambda socket: socket.on('framereceived', receive))
    if inspect_host:
        def observe_host(raw):
            if isinstance(raw, str):
                inspect_host(json.loads(raw))
        host.on('websocket', lambda socket: socket.on('framereceived', observe_host))
    host.goto(url + '/?host=1')
    code = host.locator('#link-room-code')
    expect(code).to_have_text(re.compile(r'^\d{5}$'))
    room = code.inner_text()
    guest.goto(url + '/?crew=1&code=' + room)
    guest.click('[data-station=wingman]')
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
    host.bring_to_front()
    host.click('#link-back')
    if host.locator('#group-multi').get_attribute('aria-expanded') != 'true':
        host.click('#group-multi')
    host.click(f'#list-multi [data-mode-choice="{mode}"]')
    return host, guest, room, errors


def settings(guest, region, *fields):
    expect(guest.locator('#link-briefing')).to_have_attribute('data-map', region)
    guest.click('#link-back')
    for field, value in (('pacific-map', region), *fields):
        control = guest.locator('#'+field)
        expect(control).to_have_value(value)
        expect(control).to_be_disabled()
    expect(guest.locator('#pacific-map')).to_be_visible()
    if region == 'wanaka':
        verify_wanaka(guest)


def lobby(host, guest, room):
    host.bring_to_front()
    host.click('#btn-hud-lobby')
    host.click('#pause-end-match')
    for page in (host, guest):
        expect(page.locator('#crew-link.room-docked[open]')).to_be_visible()
        expect(page.locator('#link-room-code')).to_have_text(room)
        expect(page.locator('#link-names > div')).to_have_count(2)
        expect(page.locator('#hud-root')).to_be_hidden()


def check(browser):
    full = os.environ.get(first[0].upper()+'_FFA') == '1'
    frames = {}
    starts = {}

    def inspect(msg):
        if msg.get('kind') != 'arenaState':
            return
        state = msg['data']
        flags, motion = frames.setdefault(state['id'], (set(), {}))
        flags.add((state['map'], state.get('tasmanArena'), bool(state.get('queenstown')),
                   bool(state.get('wanaka')), set(state.get('teams') or {}) == {'red','blue'}))
        # Larger rooms use arena-codec.mjs v2. Read the same three fields
        # without requiring a debug build or injecting page scripts.
        rows = state.get('rows')
        if rows is None:
            rows = [dict(id=r[0], pose=r[11], bot=len(r) > 13 and r[13].get('bot'))
                    for r in state['packedRows']]
        for row in rows:
            if row.get('pose'):
                starts.setdefault(state['id'], {}).setdefault(row['id'], tuple(row['pose'][:3]))
            if row.get('bot') and row.get('pose'):
                motion.setdefault(row['id'], set()).add(tuple(row['pose'][:3]))

    host, guest, room, errors = pair(browser, 'arena' if full else 'teams', inspect)
    controls = [('bot-enemies', '1'), ('bot-allies', '1'), ('enemy-skill', 'cadet'), ('ally-skill', 'ace')]
    if full:
        controls = [('bot-enemies', '14'), ('enemy-skill', 'cadet')]
    for index, (region, chart) in enumerate(regions[:1] if full else regions):
        if index:
            host.click('#link-back')
        host.select_option('#pacific-map', region)
        if region == 'wanaka':
            verify_wanaka(host)
        if not index:
            for field, value in controls:
                host.select_option('#'+field, value)
            host.select_option('#pacific-plane', 'corsair')
            host.select_option('#arena-weapon', 'autocannon')
            guest.select_option('#link-arena-model', 'spitfire')
            guest.select_option('#link-arena-weapon', 'heavy')
            expect(host.locator('#link-names')).to_contain_text('Spitfire')
        settings(guest, region, *controls)
        if not index:
            shot(guest, 'battle-settings')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        host.click('#btn-run')
        for page, seat, kit in ((host, 'lead', 'Corsair · 20 mm'), (guest, 'wing', 'Spitfire · Heavy')):
            expect(page.locator('#hud-mission-pill')).to_contain_text('FREE-FOR-ALL' if full else 'TEAM', timeout=60000)
            expect(page.locator('.flight-map-bar span').first).to_have_text(chart)
            expect(page.locator('.flight-map canvas')).to_be_visible()
            expect(page.locator('#arena-kit-current')).to_have_text(kit)
            rows = page.locator('#arena-scores tbody')
            expect(rows.locator('tr')).to_have_count(16 if full else 4)
            if full:
                expect(rows.locator('tr[data-bot=cadet]')).to_have_count(14)
                shot(page, 'ffa-'+seat)
                continue
            for team, skill in (('red', 'ace'), ('blue', 'cadet')):
                expect(rows.locator(f'tr[data-team={team}]:not([data-bot])')).to_have_count(1)
                expect(rows.locator(f'tr[data-team={team}][data-bot={skill}]')).to_have_count(1)
            if not index:
                shot(page, 'battle-'+seat)
        deadline = monotonic()+12
        while monotonic() < deadline:
            if len(frames) == index+1:
                flags, motion = list(frames.values())[-1]
                start = starts.get(list(frames)[-1], {})
                if (len(motion) == (14 if full else 2) and min(map(len, motion.values())) >= 3
                        and (region != 'wanaka' or len(start) == len(motion)+2)):
                    break
            guest.wait_for_timeout(100)
        else:
            raise AssertionError([(f, list(map(len, m.values()))) for f, m in frames.values()])
        assert flags == {('lagoon', True, region == 'queenstown', region == 'wanaka', not full)}, flags
        if region == 'wanaka':
            # The first positions from both actual players and every referee
            # bot should be around Glendhu Bay, far from the origin at NZWF.
            for x, y, z in start.values():
                assert (x+18500)**2+(z+6300)**2 < 1500**2 and y > 100, (x, y, z)
            print('Glendhu Bay pilot starts', [p for pilot, p in start.items() if pilot not in motion], flush=True)
        if full:
            from queenstown import sample_fps
            guest.bring_to_front()
            print('Two active Edge pilots, guest rAF', guest.viewport_size, sample_fps(guest), flush=True)
        print(chart, 'FFA' if full else 'teams', flags, 'moving bots', list(map(len, motion.values())), flush=True)
        lobby(host, guest, room)
        assert not errors, errors


def run(check_pair, label):
    expect.set_options(timeout=30000)
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=[
            '--enable-unsafe-swiftshader', '--mute-audio', '--disable-renderer-backgrounding',
            '--disable-background-timer-throttling'])
        try:
            check_pair(browser)
        except Exception:
            for i, context in enumerate(browser.contexts):
                for page in context.pages:
                    shot(page, f'{label}-failure-{i}')
            raise
        finally:
            browser.close()


if __name__ == '__main__':
    run(check, 'battle')
