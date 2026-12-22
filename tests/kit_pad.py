"""Verify that a real guest roster change preserves the host's pending D-pad edit."""
import json
import os
import re

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use an isolated loopback relay')
expect.set_options(timeout=15000)
A, B, RIGHT = 0, 1, 15


def press(page, index):
    # Sample neutral before each press so a new menu scope can arm the pad.
    page.evaluate("""async index => {
      const frame = () => new Promise(requestAnimationFrame);
      const button = window.testPad.buttons[index];
      await frame();
      Object.assign(button, {pressed:true, value:1});
      await frame();
      Object.assign(button, {pressed:false, value:0});
      await frame();
    }""", index)


def check(browser):
    host, guest = [browser.new_page(viewport=dict(width=1440, height=900)) for _ in range(2)]
    errors, commits, plans = [], [], []
    for page in host, guest:
        page.on('pageerror', lambda error: errors.append(str(error)))

    def sent(raw):
        if not isinstance(raw, str):
            return
        packet = json.loads(raw)
        if packet.get('t') == 'arenaLoadout':
            commits.append((packet['model'], packet['weapon']))
        elif packet.get('kind') == 'flightPlan':
            kit = packet['data'].get('loadout')
            if kit:
                plans.append((kit['model'], kit['weapon']))

    host.on('websocket', lambda ws: ws.on('framesent', sent))
    host.add_init_script("""window.testPad = {
      id:'Xbox Wireless Controller', index:0, connected:true, mapping:'standard',
      axes:[0,0,0,0], buttons:Array.from({length:17}, () => ({value:0,pressed:false}))
    };
    Object.defineProperty(navigator,'getGamepads',{value:()=>[window.testPad]});""")
    host.goto(url + '/?host=1')
    code = host.locator('#link-room-code')
    expect(code).to_have_text(re.compile(r'^\d{5}$'))
    guest.goto(url + '/?crew=1&code=' + code.inner_text())
    guest.click('[data-station=wingman]')
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
    host.bring_to_front()
    host.click('#link-back')
    host.click('#group-multi')
    host.click('#list-multi [data-mode-choice=arena]')
    expect(guest.locator('#link-arena-weapon')).to_be_visible()
    host_row = guest.locator('#link-names > div:not(.is-me) [data-kit]')
    guest_row = host.locator('#link-names > div:not(.is-me) [data-kit]')
    editing = host.locator('html[data-menu-editing]')
    expect(host_row).to_have_text('Catalina · Twin .50')
    current = ('catalina', 'fifty_cal')
    for selector, updated, label in [
        ('#pacific-plane', ('spitfire', 'fifty_cal'), 'Spitfire · Twin .50'),
        ('#arena-weapon', ('spitfire', 'autocannon'), 'Spitfire · 20 mm'),
    ]:
        field = host.locator(selector)
        slot = 0 if selector == '#pacific-plane' else 1
        for action, guest_gun, guest_label in [(B, 'heavy', 'Heavy'), (A, 'fifty_cal', 'Twin .50')]:
            field.focus()
            expect(field).to_have_value(current[slot])
            before, start = len(commits), len(plans)
            press(host, A)
            expect(editing).to_have_count(1)
            press(host, RIGHT)
            expect(field).to_have_value(updated[slot])
            guest.select_option('#link-arena-weapon', guest_gun)
            # Synchronize on the host's received roster, not a fixed sleep.
            expect(guest_row).to_have_text('Catalina · ' + guest_label)
            expect(field).to_be_focused()
            expect(field).to_have_value(updated[slot])
            expect(editing).to_have_count(1)
            assert plans[start:] and all(pair == current for pair in plans[start:]), plans[start:]
            assert len(commits) == before, commits
            press(host, action)
            expect(editing).to_have_count(0)
            if action == B:
                expect(field).to_have_value(current[slot])
                assert len(commits) == before, commits
            else:
                expect(host_row).to_have_text(label)
                assert commits[before:] == [updated], commits
                current = updated
    assert not errors, errors
    print('Host aircraft and gun edits survived guest changes, cancelled cleanly and committed once each')


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--mute-audio', '--enable-unsafe-swiftshader', '--disable-renderer-backgrounding',
        '--disable-background-timer-throttling'])
    try:
        check(browser)
    finally:
        browser.close()
