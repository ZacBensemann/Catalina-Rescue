"""Mountain Rescue using only the menu, real flight controls and relay.

Default: lead and wingman fly a straight ridge search and return to the lobby.
--solo captures all six route/entry combinations on a landscape phone.
--final flies an assisted pickup from the lake approach on route 0.
--solo --full starts at the ridge and flies through the assisted pickup.
--live targets the public site; otherwise use a loopback GAME_URL.
"""
import argparse
import re
from time import monotonic

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie
from queenstown_battle import live, lobby, pair, shots, url


def capture(page, name):
    suffix = '-live' if live else ''
    path = shots/f'queenstown-mission-{name}{suffix}.jpg'
    page.screenshot(path=path, quality=95, scale='css', mask=[
        page.locator('#link-room-code:visible, #link-invite:visible, #crew-link-open:visible, #link-code:visible')])


def select(host, wing, route, entry):
    host.select_option('#alpine-route', str(route))
    host.select_option('#alpine-entry', entry)
    if wing:
        expect(wing.locator('#link-briefing')).to_have_attribute('data-map', 'queenstown')
        wing.click('#link-back')
        for selector, value in (('#alpine-route', str(route)), ('#alpine-entry', entry)):
            field = wing.locator(selector)
            expect(field).to_be_visible()
            expect(field).to_have_value(value)
            expect(field).to_be_disabled()
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        host.click('#btn-run')
    else:
        host.tap('#btn-run')


def phase(page, value, timeout=90000):
    panel = page.locator('.alpine-rescue')
    if value == 'pickup':
        # Surface a crash immediately rather than waiting out the mission.
        page.locator('.alpine-rescue[data-phase=pickup]:visible, '
                     '.alpine-rescue[data-phase=lost]:visible, #hud-end-modal:visible').first.wait_for(timeout=timeout)
        assert panel.get_attribute('data-phase') == value, page.locator('#end-title').text_content()
    expect(panel).to_have_attribute('data-phase', value, timeout=timeout)
    expect(panel).to_be_visible()
    expect(page.locator('#hud-end-modal')).to_be_hidden()
    print(value, panel.inner_text().replace('\n', ' / '), flush=True)


def engage(page, touch):
    button = page.locator('#alpine-assist')
    expect(button).to_have_attribute('aria-pressed', 'false')
    if touch:
        button.tap()
    else:
        button.click()
        page.mouse.move(720, 450)
    expect(button).to_have_attribute('aria-pressed', 'true')


def pickup(page, label):
    # Water taxi can take longer than the descent. Observe the actual hold
    # and end screen, without injecting any pose or forcing the rescue state.
    phase(page, 'pickup', timeout=360000)
    capture(page, label+'-pickup')
    expect(page.locator('#hud-end-modal')).to_contain_text(re.compile('Rescue complete', re.I),
                                                           timeout=180000)
    expect(page.locator('#hud-end-modal')).to_be_visible()
    capture(page, label+'-complete')


def paired(browser, final):
    phases = []
    received = {}

    def inspect(msg):
        if msg.get('t') != 'snap':
            return
        extra = msg.get('x') or {}
        state = extra.get('alpineRescue') or {}
        value = state.get('phase')
        if value:
            received[value] = state
        if value and (not phases or value != phases[-1]):
            phases.append(value)
            print('Wing received', value, flush=True)

    host, wing, room, errors = pair(browser, 'coop-alpine', inspect)
    entry = 'final' if final else 'search'
    select(host, wing, 0, entry)
    for page, role in ((host, 'lead'), (wing, 'wing')):
        phase(page, 'approach' if final else 'search')
        if final:
            engage(page, False)
        expect(page.locator('.flight-map-bar span').first).to_have_text('NZQN')
        page.mouse.move(720, 450)
        capture(page, entry+'-'+role)
    if final:
        pickup(host, 'paired')
        expect(wing.locator('#hud-end-modal')).to_contain_text(re.compile('Rescue complete', re.I))
        expected = ['approach', 'pickup', 'saved']
    else:
        for page, role in ((host, 'lead'), (wing, 'wing')):
            phase(page, 'approach', timeout=150000)
            capture(page, 'approach-'+role)
        expected = ['search', 'approach']
    deadline = monotonic()+8
    while expected[-1] not in phases and monotonic() < deadline:
        wing.wait_for_timeout(100)
    # A wave can interrupt the continuous hold and trigger a second approach.
    assert list(dict.fromkeys(phases)) == expected and phases[-1] == expected[-1], phases
    assert all(s['routeIndex'] == 0 and s['practice'] == final for s in received.values())
    if final:
        assert received['saved']['rescued'] == 3 and received['saved']['progress'] == 1
    else:
        assert received['approach']['scout'] and received['approach']['score'] >= 300
    if not final:
        lobby(host, wing, room)
    assert not errors, errors


def phone(browser, final, full):
    scenarios = [(0, 'final' if final else 'search')] if final or full else [
        (route, entry) for route in range(3) for entry in ('search', 'final')]
    for route, entry in scenarios:
        page = browser.new_page(viewport=dict(width=915, height=412), is_mobile=True, has_touch=True)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('websocket', lambda _: errors.append('Unexpected relay connection in solo flight'))
        page.goto(url, timeout=120000)
        choose_sortie(page, 'alpine', touch=True)
        select(page, None, route, entry)
        label = f'touch-{route}-{entry}'
        phase(page, 'approach' if entry == 'final' else 'search')
        expect(page.locator('.alpine-rescue')).to_be_in_viewport(ratio=.95)
        expect(page.locator('#touch-stick')).to_be_visible()
        expect(page.locator('.flight-map-bar span').first).to_have_text('NZQN')
        capture(page, label)
        if full:
            phase(page, 'approach', timeout=150000)
        if final or full:
            engage(page, True)
            capture(page, label+'-assisted')
            pickup(page, label)
        assert not errors, errors
        page.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--live', action='store_true')
    parser.add_argument('--solo', action='store_true')
    scenario = parser.add_mutually_exclusive_group()
    scenario.add_argument('--final', action='store_true')
    scenario.add_argument('--full', action='store_true')
    args = parser.parse_args()
    if args.full and not args.solo:
        parser.error('--full requires --solo')
    expect.set_options(timeout=30000)
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=[
            '--enable-unsafe-swiftshader', '--mute-audio', '--disable-renderer-backgrounding',
            '--disable-background-timer-throttling'])
        try:
            if args.solo:
                phone(browser, args.final, args.full)
            else:
                paired(browser, args.final)
        except Exception:
            for i, context in enumerate(browser.contexts):
                for page in context.pages:
                    if page.locator('.alpine-rescue').is_visible():
                        capture(page, f'failure-{i}')
            raise
        finally:
            browser.close()
