"""Browse flight presets on an isolated hosted build without starting a flight."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the local loopback hosted listener')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)


def check(browser, mobile):
    name = 'mobile' if mobile else 'desktop'
    page = browser.new_page(is_mobile=mobile, has_touch=mobile,
                            viewport=dict(width=844, height=390) if mobile else dict(width=1440, height=900))
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    press = page.tap if mobile else page.click
    dialog = page.locator('#mode-library')
    launch = page.locator('#btn-run')

    def choose(mode, sortie, **fields):
        press('#browse-modes')
        expect(dialog).to_be_visible()
        press(f'#mode-library [data-mode-choice="{mode}"]')
        expect(dialog).to_be_hidden()
        expect(page.locator('[data-sortie][aria-pressed=true]')).to_have_attribute('data-sortie', sortie)
        for key, value in fields.items():
            expect(page.locator('#' + key.replace('_', '-'))).to_have_value(value)
        expect(launch).to_be_visible()
        expect(launch).to_be_enabled()

    try:
        page.goto(url)
        press('#browse-modes')
        expect(dialog).to_be_visible()
        expect(dialog.locator('[data-mode-choice]').first).to_be_visible()
        page.screenshot(path=shots / f'mode-library-{name}.png')
        page.keyboard.press('Escape')
        expect(dialog).to_be_hidden()
        expect(page.locator('[data-sortie="run"]')).to_have_attribute('aria-pressed', 'true')
        choose('tasman', 'tasman')
        expect(page.locator('#nz-start')).to_be_visible()
        choose('free', 'free', pacific_start='air', naval_count='0')
        choose('deck', 'free', pacific_start='carrier')
        expect(page.locator('#pacific-plane')).to_have_value(re.compile(r'^(corsair|spitfire|zero|mustang)$'))
        choose('naval', 'free', naval_count='3', pacific_start='air')
        choose('breakwater', 'free', naval_count='breakwater')
        expect(page.locator('#pacific-start')).to_be_hidden()
        choose('quick', 'dogfight', fight_rules='quick')
        expect(page.locator('#quick-play-plan')).to_be_visible()
        choose('control', 'dogfight', fight_rules='teams', team_limit='control', round_end='kills')
        choose('hop', 'dogfight', fight_rules='teams', team_limit='rotating', round_end='kills')
        choose('teams', 'dogfight', fight_rules='teams')
        expect(page.locator('#team-limit')).to_have_value(re.compile(r'^(10|15|20|30)$'))
        choose('arena', 'dogfight', fight_rules='arena')
        choose('bots', 'dogfight', fight_rules='coop')
        choose('run', 'run')
        expect(launch).to_contain_text('Fly rescue run')
        choose('circuit', 'circuit')
        expect(launch).to_contain_text('Race the circuit')
        press('#browse-modes')
        press('[data-mode-choice=custom]')
        expect(page.locator('#btn-launch')).to_be_visible()
        press('#btn-back')
        for mode in ('room', 'duel', 'series', 'coop'):
            press('#browse-modes')
            press(f'[data-mode-choice="{mode}"]')
            expect(page.locator('#crew-link')).to_be_visible()
            press('#link-close')
            if mode != 'room':
                expect(page.locator('#fight-rules')).to_have_value(mode)
        expect(page.locator('#hud-root')).to_be_hidden()
        assert not errors, errors
        print(name, 'Escape and all 18 choices passed', flush=True)
    finally:
        page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio'])
    for mobile in (False, True):
        check(browser, mobile)
    browser.close()
