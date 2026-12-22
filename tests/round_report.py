"""Check a solo team debrief and Quick Play ballot on the loopback production build.

Shorten the clock in this browser only. Give the team match a deterministic
scoreline so using the team score or top pilot in the report cannot pass.
Quick Play has no seeded scores. The referee resolves both matches normally.
"""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')

clock = re.compile(r'(?P<arena>[\w$]+)\.started\+(?P<minutes>[\w$]+)\*(?:6e4|60000)(?=-[\w$]+\))')
replacement = r"""(a=>{
    if(a.teams && !a.settings.quickPlay && !a.clock){
        const rows=Array.from(a.rows.values());
        const self=rows.find(r=>!r.bot);
        const ally=rows.find(r=>r.bot && r.team===self.team);
        const enemy=rows.find(r=>r.team!==self.team);
        Object.assign(self,{kills:1,assists:3,deaths:2});
        ally.kills=4;
        Object.assign(enemy,{kills:2,deaths:5});
        a.teams[self.team]=5;
        a.teams[enemy.team]=2;
    }
    return a.started+4000;
})(\g<arena>)"""


def check(browser, quick):
    page = browser.new_page(viewport=dict(width=1280, height=720), has_touch=True)
    errors, patches = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('websocket', lambda socket: errors.append(socket.url))

    def shorten(route):
        response = route.fetch()
        source, count = clock.subn(replacement, response.text())
        patches.append(count)
        route.fulfill(status=response.status, content_type='text/javascript', body=source)

    page.route(url + '/assets/startGame-*.js', shorten)
    page.goto(url)
    choose_sortie(page, 'dogfight', touch=True)
    assert patches == [1], f'Check production roundClock expression: {patches}'
    page.select_option('#fight-rules', 'quick' if quick else 'teams')
    page.select_option('#pacific-map', 'lagoon')
    page.select_option('#bot-enemies', '4')
    if not quick:
        page.select_option('#bot-allies', '1')
        page.select_option('#round-end', 'time')
        page.select_option('#team-minutes', '5')
    page.tap('#btn-run')
    results = page.locator('#arena-results')
    report = results.locator('#round-report')
    expect(results).to_be_visible(timeout=60000)
    expect(report).to_be_visible()
    own = results.locator('#arena-scores tr[aria-current=true]')
    expect(own).to_have_count(1)
    cells = own.locator('td').all_text_contents()
    stats = [cells[2], '0' if quick else cells[5], cells[3]]
    expect(report.locator('dt')).to_have_text(['Kills', 'Assists', 'Losses'])
    expect(report.locator('dd')).to_have_text(stats)
    rematch = results.locator('#arena-rematch')
    menu = results.locator('#arena-lobby')
    expect(menu).to_have_text('Main menu')
    if quick:
        expect(rematch).to_be_hidden()
    else:
        assert stats == ['1', '3', '2'], stats
        expect(results.locator('#arena-team-score .mine')).to_have_text(re.compile(r' 5$'))
        expect(report.locator('strong')).to_have_text('Wingman')
        expect(rematch).to_be_enabled()
        expect(rematch).to_be_in_viewport(ratio=.99)
    expect(report).to_be_in_viewport(ratio=.99)
    if not quick:
        page.screenshot(path=shots / 'round-desktop.jpg', quality=90)
    page.set_viewport_size(dict(width=360, height=640))
    report.scroll_into_view_if_needed()
    expect(report).to_be_in_viewport(ratio=.99)
    assert report.evaluate("""el=>[el,...el.querySelectorAll('dt,dd,strong')].every(
        n=>n.scrollWidth<=n.clientWidth+1 && n.scrollHeight<=n.clientHeight+1)"""), 'Clipped report'
    if quick:
        cards = results.locator('#arena-vote [data-vote]')
        expect(cards).to_have_count(3)
        cards.last.tap()
        expect(cards.last).to_have_attribute('aria-pressed', 'true')
        expect(cards.last.locator('b')).to_have_text('1 vote')
        page.screenshot(path=shots / 'round-small.jpg', quality=90)
        expect(report.locator('dd')).to_have_text(stats)
        menu.tap()
        expect(page.locator('#btn-run')).to_be_visible()
    else:
        menu.tap(trial=True)
        rematch.tap()
        expect(results).to_be_hidden()
        expect(page.locator('#arena-kit-current')).to_be_visible()
    assert not errors, errors
    page.close()
    print('Quick Play vote and menu' if quick else 'Team report and rematch', stats, flush=True)


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--use-angle=d3d11'])
    expect.set_options(timeout=30000)
    try:
        check(browser, False)
        check(browser, True)
    finally:
        browser.close()
