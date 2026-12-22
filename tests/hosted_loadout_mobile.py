"""Touch host on an isolated local relay. Set GAME_URL to the loopback listener."""
import os
from pathlib import Path
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the local hosted.py listener')
expect.set_options(timeout=15000)
shots = Path('screenshots')
shots.mkdir(exist_ok=True)


def reachable(page, selector):
    control = page.locator(selector)
    control.scroll_into_view_if_needed()
    expect(control).to_be_in_viewport(ratio=.99)
    control.tap(trial=True)
    return control


def check_layout(page, orientation):
    kit = page.locator('#link-arena-loadout')
    kit.evaluate("el => el.scrollIntoView({block:'center'})")
    expect(kit).to_be_in_viewport(ratio=.99)
    page.screenshot(path=shots / f'hosted-loadout-{orientation}.png')
    for selector in ('html', '#crew-link', '#link-room', '#link-arena-loadout'):
        widths = page.locator(selector).evaluate('el => [el.scrollWidth, el.clientWidth]')
        assert widths[0] <= widths[1] + 1, (orientation, selector, widths)


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    page = browser.new_page(viewport=dict(width=320, height=640), is_mobile=True, has_touch=True)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    try:
        page.goto(url + '/?host=1')
        expect(page.locator('#link-room-code')).to_have_text(re.compile(r'^\d{5}$'))
        page.tap('#link-back')
        choose_sortie(page, 'dogfight', touch=True)
        page.select_option('#fight-rules', 'teams')
        page.select_option('#bot-enemies', '2')
        page.tap('#crew-link-open')
        reachable(page, '#link-arena-model').select_option('mustang')
        reachable(page, '#link-arena-weapon').select_option('heavy')
        expect(page.locator('#link-names .is-me [data-kit]')).to_have_text('Mustang · Heavy')
        expect(page.locator('#link-arena-note')).to_contain_text('34 damage')
        check_layout(page, 'portrait')
        reachable(page, '#link-leave')
        page.set_viewport_size(dict(width=640, height=320))
        expect(reachable(page, '#link-arena-model')).to_have_value('mustang')
        expect(reachable(page, '#link-arena-weapon')).to_have_value('heavy')
        check_layout(page, 'landscape')
        reachable(page, '#link-back').tap()
        reachable(page, '#btn-run').tap()
        expect(page.locator('#arena-kit-current')).to_have_text('Mustang · Heavy', timeout=45000)
        page.screenshot(path=shots / 'hosted-loadout-flight.png')
        assert not errors, errors
        print('Phone host launched with Mustang and Heavy after rotation')
    except Exception:
        page.screenshot(path=shots / 'hosted-loadout-failure.png')
        raise
    finally:
        browser.close()
