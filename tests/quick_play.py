"""Solo Quick Play against the isolated hosted production build.

Only the first local round is shortened in this page's JavaScript response.
The vote, second five-minute clock and all bot/flight logic run unmodified.
"""
import os
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')

# Pin the single expression in roundClock. Fail loudly on a new bundle shape.
clock = re.compile(r'(?P<arena>[\w$]+)\.started\+(?P<minutes>[\w$]+)\*(?:6e4|60000)(?=-[\w$]+\))')
patches = []


def shorten_first_round(route):
    response = route.fetch()
    source, count = clock.subn(
        r'\g<arena>.started+\g<minutes>*(\g<arena>.settings.quickPlay?.round===1?800:60000)',
        response.text())
    patches.append(count)
    route.fulfill(status=response.status, content_type='text/javascript', body=source)


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--use-angle=d3d11'])
    page = browser.new_page(viewport=dict(width=1280, height=720))
    errors, sockets = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('websocket', lambda socket: sockets.append(socket.url))
    page.route(url + '/assets/startGame-*.js', shorten_first_round)
    expect.set_options(timeout=30000)
    try:
        page.goto(url)
        choose_sortie(page, 'dogfight')
        assert patches == [1], f'Check the production roundClock expression: {patches}'
        page.select_option('#fight-rules', 'quick')
        page.select_option('#pacific-map', 'lagoon')
        page.select_option('#bot-enemies', '4')
        expect(page.locator('#quick-play-plan')).to_contain_text('5 min')
        page.click('#btn-run')
        goal = page.locator('#arena-goal')
        expect(goal).to_have_text('Free-for-all · Most kills')
        expect(page.locator('#arena-scores tbody tr')).to_have_count(5)
        results = page.locator('#arena-results')
        expect(results).to_be_visible(timeout=60000)
        expect(page.locator('#arena-rematch')).to_be_hidden()
        cards = page.locator('#arena-vote [data-vote]')
        expect(cards).to_have_count(3)
        for index in range(3):
            expect(cards.nth(index)).to_be_visible()
        expect(page.locator('#arena-vote-clock')).to_contain_text('Launch in')
        first, chosen = cards.nth(0), cards.nth(2)
        expect(chosen).to_have_attribute('data-map', 'reach')
        expect(chosen).to_have_attribute('data-mode', 'control')
        expect(chosen.locator('small')).to_contain_text('Zero')
        first.click()
        expect(first).to_have_attribute('aria-pressed', 'true')
        expect(first.locator('b')).to_have_text('1 vote')
        chosen.click()
        expect(chosen).to_have_attribute('aria-pressed', 'true')
        expect(first).to_have_attribute('aria-pressed', 'false')
        expect(first.locator('b')).to_have_text('0 votes')
        expect(chosen.locator('b')).to_have_text('1 vote')
        if page.locator('#arena-winner').inner_text().strip().lower()=='draw':
            expect(results.locator('.arena-kicker')).not_to_contain_text('Won on time')
        page.screenshot(path='screenshots/quick-play-vote.png')
        print('Three cards and changed vote confirmed', flush=True)
        expect(results).to_be_hidden(timeout=90000)
        expect(goal).to_have_text('Hold the Sky · Hold 60s')
        expect(page.locator('.flight-map-bar span').first).to_have_text('REACH')
        expect(page.locator('#arena-kit-current')).to_contain_text('Zero')
        expect(page.locator('#arena-clock')).to_have_text(re.compile(r'^(05:00|04:5\d)$'))
        expect(page.locator('#arena-scores tbody tr')).to_have_count(5)
        assert not sockets, sockets
        assert not errors, errors
        print('Automatic round two on Storm Reach, five-minute clock, no sockets or page errors')
    finally:
        browser.close()
