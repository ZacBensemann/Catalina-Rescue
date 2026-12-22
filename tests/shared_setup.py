"""Verify a wingman can follow host setup changes without editing the match."""
import os
import re

from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback relay')
expect.set_options(timeout=10000)


def check(browser):
    host, guest = [browser.new_page(viewport=dict(width=1440, height=900)) for _ in range(2)]
    errors = []
    for page in (host, guest):
        page.set_default_timeout(12000)
        page.on('pageerror', lambda error: errors.append(str(error)))

    host.goto(url + '/?host=1')
    code = host.locator('#link-room-code')
    expect(code).to_have_text(re.compile(r'^\d{5}$'))
    invitation = url + '/?crew=1&code=' + code.inner_text()
    expect(host.locator('#crew-link.room-docked[open]')).to_be_visible()
    expect(host.locator('#crew-link:modal')).to_have_count(0)
    host.click('#link-back')
    if not host.locator('#list-multi').is_visible():
        host.click('#group-multi')
    host.click('#list-multi [data-mode-choice=quick]')
    host.select_option('#pacific-map', 'coral')

    guest.goto(invitation)
    dock = guest.locator('#crew-link.room-docked[open]')
    expect(dock).to_be_visible()
    expect(guest.locator('#crew-link:modal')).to_have_count(0)
    guest.click('[data-station=wingman]')
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
    guest.click('#link-close')
    panel = guest.locator('#solo-setup')
    expect(panel).to_be_visible()
    expect(guest.locator('#list-multi')).to_be_visible()

    def shared(selector, value):
        field = panel.locator(selector)
        expect(field).to_be_visible()
        expect(field).to_have_value(value)
        expect(field).to_be_disabled()
        expect(host.locator(selector)).to_be_enabled()
        expect(host.locator(selector)).to_have_value(value)

    shared('#fight-rules', 'quick')
    shared('#pacific-map', 'coral')
    host.click('#list-multi [data-mode-choice=teams]')
    shared('#fight-rules', 'teams')
    expect(guest.locator('#list-multi [data-mode-choice=teams]')).to_have_attribute('aria-pressed', 'true')
    host.select_option('#pacific-map', 'rift')
    shared('#pacific-map', 'rift')
    for count in ('2', '3'):
        host.select_option('#bot-enemies', count)
        shared('#bot-enemies', count)

    guest.click('#btn-run')
    expect(dock).to_be_visible()
    expect(guest.locator('#crew-link:modal')).to_have_count(0)
    guest.click('#link-leave')
    expect(guest.locator('#link-leave')).to_be_hidden()
    expect(host.locator('#link-count')).to_have_text('1 / 1 READY')
    assert not errors, errors
    print('Late join, locked host setup, live mode/map/bot changes and guest exit passed')


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
    try:
        check(browser)
    finally:
        browser.close()
