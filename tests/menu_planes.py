"""Exercise the connected aircraft picker repeatedly before starting a sortie."""
import json
import os
import re

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback relay')
expect.set_options(timeout=5000)


def check(browser):
    host, guest = [browser.new_page(viewport=dict(width=1280, height=720)) for _ in range(2)]
    errors, kits = [], []

    def sent(raw):
        if isinstance(raw, str) and '"arenaLoadout"' in raw:
            packet = json.loads(raw)
            if packet.get('t') == 'arenaLoadout':
                kits.append(packet['model'])

    for page in host, guest:
        page.set_default_timeout(8000)
        page.on('pageerror', lambda error: errors.append(str(error)))
    host.on('websocket', lambda ws: ws.on('framesent', sent))
    host.goto(url + '/?host=1')
    code = host.locator('#link-room-code')
    expect(code).to_have_text(re.compile(r'^\d{5}$'))
    guest.goto(url + '/?crew=1&code=' + code.inner_text())
    guest.click('[data-station=wingman]')
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
    host.click('#link-back')
    menu = host.locator('#group-multi')
    plane = host.locator('#pacific-plane')
    for cycle in range(2):
        for mode in ('quick', 'flags', 'arena', 'formation', 'coop', 'duel'):
            print('Cycle', cycle+1, mode, 'kit messages', len(kits), flush=True)
            if menu.get_attribute('aria-expanded') != 'true':
                menu.click()
            host.click(f'#list-multi [data-mode-choice="{mode}"]')
            if mode != 'formation':
                expect(host.locator('#fight-rules')).to_have_value('teams' if mode == 'flags' else mode)
            if mode == 'flags':
                expect(host.locator('#team-limit')).to_have_value('flags')
            expect(plane).to_be_visible()
            if mode == 'duel':
                expect(plane).to_be_disabled()
                expect(plane).to_have_value('catalina')
                continue
            expect(plane).to_be_enabled()
            arena = mode in ('quick', 'flags', 'arena')
            for model in ('zero', 'mustang', 'spitfire', 'catalina', 'corsair'):
                before = len(kits)
                plane.select_option(model)
                if arena:
                    expect(guest.locator('#link-names [data-kit]').first).to_contain_text(
                        re.compile(model, re.I))
                host.wait_for_function("""() => new Promise(done =>
                    requestAnimationFrame(() => requestAnimationFrame(() => done(true))))""")
                expect(plane).to_have_value(model)
                assert kits[before:] == ([model] if arena else []), (mode, model, kits[before:before+10])
                assert not errors, errors
    # No frame or roster waits between edits. Check actual input changes
    # independently of how many intermediate choices went over the wire.
    if menu.get_attribute('aria-expanded') != 'true':
        menu.click()
    host.click('#list-multi [data-mode-choice=arena]')
    expect(plane).to_have_value('corsair')
    plane.evaluate("""el => {
        window.picks = [];
        el.addEventListener('change', () => window.picks.push(el.value), true);
    }""")
    plane.focus()
    for _ in range(8):
        host.keyboard.press('Home')
        host.keyboard.press('ArrowDown')
    first_fighter = plane.locator('option').nth(1).get_attribute('value')
    picks = host.evaluate('window.picks')
    assert picks == ['catalina', first_fighter]*8, picks
    expect(guest.locator('#link-names [data-kit]').first).to_contain_text(re.compile(first_fighter, re.I))
    host.wait_for_function("""() => new Promise(done =>
        requestAnimationFrame(() => requestAnimationFrame(() => done(true))))""")
    expect(plane).to_be_focused()
    expect(plane).to_have_value(first_fighter)
    assert kits[-1] == first_fighter, kits[-5:]
    expect(host.locator('#btn-run')).to_be_enabled()
    assert not errors, errors
    print('Mode switching and repeated aircraft edits passed', len(kits), 'hosted kit changes')


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--mute-audio', '--enable-unsafe-swiftshader', '--disable-renderer-backgrounding',
        '--disable-background-timer-throttling'])
    try:
        check(browser)
    finally:
        browser.close()
