"""Choose a hosted team kit before connecting, then fly and leave on loopback."""
import os
import re

from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener')
expect.set_options(timeout=30000)

with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
    try:
        page = browser.new_page(viewport=dict(width=1440, height=900))
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
        page.goto(url)
        page.click('#group-multi')
        page.click('#list-multi [data-mode-choice=teams]')
        page.select_option('#bot-allies', '0')
        page.select_option('#bot-enemies', '1')
        page.select_option('#pacific-start', 'carrier')
        page.select_option('#pacific-plane', 'mustang')
        page.select_option('#arena-weapon', 'heavy')
        expect(page.locator('#dispatch-scene')).to_have_attribute('data-model', 'mustang')
        expect(page.locator('#arena-boost')).to_be_hidden()
        expect(page.locator('#btn-run')).to_have_text('Host / Join')
        page.click('#btn-run')
        page.fill('#link-name', 'Kea')
        page.click('#link-host')
        expect(page.locator('#link-room-code')).to_have_text(re.compile(r'^\d{5}$'))
        expect(page.locator('#link-arena-model')).to_have_value('mustang')
        expect(page.locator('#link-arena-weapon')).to_have_value('heavy')
        expect(page.locator('#link-names .is-me [data-kit]')).to_have_text('Mustang · Heavy')
        page.click('#link-back')
        expect(page.locator('#pacific-plane')).to_have_value('mustang')
        expect(page.locator('#arena-weapon')).to_have_value('heavy')
        page.click('#btn-run')
        expect(page.locator('#arena-kit-current')).to_be_visible()
        expect(page.locator('#arena-kit-current')).to_have_text('Mustang · Heavy')
        expect(page.locator('#run-guide')).to_contain_text('DECK READY')
        page.click('#btn-hud-lobby')
        page.click('#pause-leave-match')
        expect(page.locator('#pause-screen')).to_be_hidden()
        expect(page.locator('#group-solo')).to_be_visible()
        expect(page.locator('#hud-mission-pill')).to_be_hidden()
        assert not errors, errors
        print('Pre-host Mustang and Heavy preserved through room creation, deck spawn and exit')
    finally:
        browser.close()
