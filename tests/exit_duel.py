"""Local duel host leaves through Pause. Escape must not resume the old flight."""
import os
import re

from playwright.sync_api import expect, sync_playwright

from flight_menu import choose_sortie

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use a local hosted listener')
expect.set_options(timeout=30000)


def expect_main_menu(page):
    expect(page.locator('#lobby-root:not(.paused)')).to_be_visible()
    expect(page.locator('#flight-squad.online')).to_have_count(0)
    expect(page.locator('#pause-screen')).to_be_hidden()
    expect(page.locator('#hud-root')).to_be_hidden()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
    try:
        host, wing = [browser.new_page(viewport=dict(width=1024, height=720)) for _ in range(2)]
        errors = []
        for page in (host, wing):
            page.on('pageerror', lambda error: errors.append(str(error)))
        host.goto(url + '/?host=1')
        code = host.locator('#link-room-code')
        expect(code).to_have_text(re.compile(r'^\d{5}$'))
        wing.goto(url + '/?crew=1&code=' + code.inner_text())
        wing.click('[data-station=wingman]')
        expect(host.locator('#link-roster')).to_contain_text('1 wingman')
        host.bring_to_front()
        host.click('#link-back')
        choose_sortie(host, 'dogfight')
        host.select_option('#fight-rules', 'duel')
        host.click('#btn-run')
        for page in (host, wing):
            expect(page.locator('#hud-mission-pill')).to_contain_text('DUEL')
            expect(page.locator('#hud-end-modal')).to_be_hidden()
        host.click('#btn-hud-lobby')
        expect(host.locator('#pause-leave-match')).to_be_in_viewport(ratio=1)
        host.click('#pause-leave-match')
        expect_main_menu(host)
        expect(wing.locator('#end-title')).to_have_text('DUEL INTERRUPTED')
        expect(wing.locator('#btn-end-lobby')).to_have_text('MAIN MENU')
        expect(wing.locator('#btn-end-leave')).to_be_hidden()
        host.keyboard.press('Escape')
        host.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
        expect_main_menu(host)
        assert not errors, errors
        print('Host left duel via pause, wing saw interruption, Escape kept the main menu open')
        # Reverse the departure. The surviving host can leave directly from
        # the result even at short landscape and portrait sizes.
        host.goto(url + '/?host=1')
        expect(code).to_have_text(re.compile(r'^\d{5}$'))
        wing.goto(url + '/?crew=1&code=' + code.inner_text())
        wing.click('[data-station=wingman]')
        expect(host.locator('#link-roster')).to_contain_text('1 wingman')
        host.click('#link-back')
        choose_sortie(host, 'dogfight')
        host.select_option('#fight-rules', 'duel')
        host.click('#btn-run')
        expect(wing.locator('#hud-mission-pill')).to_contain_text('DUEL')
        wing.click('#btn-hud-lobby')
        wing.click('#pause-leave-match')
        expect_main_menu(wing)
        expect(host.locator('#end-summary')).to_contain_text('Opponent left')
        for width,height in [(1280,720),(740,305),(320,568)]:
            host.set_viewport_size(dict(width=width,height=height))
            for selector in ('#btn-end-restart','#btn-end-lobby','#btn-end-leave'):
                button=host.locator(selector)
                expect(button).to_be_in_viewport(ratio=.99,timeout=5000)
                button.click(trial=True)
        host.screenshot(path='screenshots/duel-exit.jpg')
        host.click('#btn-end-leave')
        expect_main_menu(host)
        assert not errors,errors
        print('Host left from the duel results after a forfeit')
    finally:
        browser.close()
