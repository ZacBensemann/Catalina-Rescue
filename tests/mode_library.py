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
    choices = page.locator('[data-mode-choice]:visible')
    scene = page.locator('#dispatch-scene')
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    launch = page.locator('#btn-run')

    def preview(sortie, **attrs):
        for key, value in {'preview-sortie': sortie, **attrs}.items():
            expect(scene).to_have_attribute('data-' + key, value, timeout=18000)
        expect(page.locator('#lobby-root.scene-ready')).to_be_visible()

    def open_group(group):
        selector = f'[data-mode-group="{group}"]'
        press(selector)
        expect(page.locator(selector)).to_have_attribute('aria-expanded', 'true')
        expect(choices).to_have_count({'solo': 5, 'free': 4, 'multi': 9}[group])

    def select(group, mode):
        open_group(group)
        press(f'[data-mode-choice="{mode}"]')
        expect(choices).to_have_count(0)

    def choose(group, mode, sortie, **fields):
        select(group, mode)
        preview(sortie)
        if 'fight_rules' in fields:
            expect(scene).to_have_attribute('data-rules', fields['fight_rules'])
        if 'pacific_start' in fields:
            expect(scene).to_have_attribute('data-start', fields['pacific_start'])
        expect(page.locator('[data-sortie][aria-pressed=true]')).to_have_attribute('data-sortie', sortie)
        for key, value in fields.items():
            expect(page.locator('#' + key.replace('_', '-'))).to_have_value(value)
        expect(launch).to_be_visible()
        expect(launch).to_be_enabled()

    try:
        page.goto(url)
        preview('run')
        expect(page.locator('[data-mode-group]:visible')).to_have_count(3)
        expect(choices).to_have_count(0)
        open_group('solo')
        page.screenshot(path=shots / f'mode-library-{name}.png')
        page.keyboard.press('Escape')
        expect(choices).to_have_count(0)
        expect(page.locator('[data-mode-group=solo]')).to_have_attribute('aria-expanded', 'false')
        expect(page.locator('[data-sortie="run"]')).to_have_attribute('aria-pressed', 'true')
        choose('free', 'tasman', 'tasman')
        expect(scene).to_have_attribute('data-map', 'tasman')
        expect(page.locator('#nz-start')).to_be_visible()
        choose('free', 'free', 'free', pacific_start='air', naval_count='0')
        choose('free', 'deck', 'free', pacific_start='carrier')
        expect(page.locator('#pacific-plane')).to_have_value(re.compile(r'^(corsair|spitfire|zero|mustang)$'))
        choose('free', 'naval', 'free', naval_count='3', pacific_start='air')
        choose('solo', 'breakwater', 'free', naval_count='breakwater')
        expect(page.locator('#pacific-start')).to_be_hidden()
        choose('multi', 'quick', 'dogfight', fight_rules='quick')
        expect(page.locator('#quick-play-plan')).to_be_visible()
        choose('multi', 'control', 'dogfight', fight_rules='teams', team_limit='control', round_end='kills')
        choose('multi', 'hop', 'dogfight', fight_rules='teams', team_limit='rotating', round_end='kills')
        choose('multi', 'teams', 'dogfight', fight_rules='teams')
        expect(page.locator('#team-limit')).to_have_value(re.compile(r'^(10|15|20|30)$'))
        choose('multi', 'arena', 'dogfight', fight_rules='arena')
        choose('solo', 'bots', 'dogfight', fight_rules='coop')
        choose('solo', 'run', 'run')
        expect(launch).to_contain_text('Fly rescue run')
        choose('solo', 'circuit', 'circuit')
        expect(launch).to_contain_text('Race the circuit')
        select('solo', 'custom')
        preview('custom')
        expect(page.locator('#btn-launch')).to_be_visible()
        press('#btn-back')
        for mode in ('room', 'duel', 'series', 'coop'):
            select('multi', mode)
            expect(page.locator('#crew-link')).to_be_visible()
            press('#link-close')
            if mode != 'room':
                expect(page.locator('#fight-rules')).to_have_value(mode)
        expect(page.locator('#hud-root')).to_be_hidden()
        assert not errors, errors
        print(name, 'Escape, previews and all 18 choices passed', flush=True)
    finally:
        page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio'])
    for mobile in (False, True):
        check(browser, mobile)
    browser.close()
