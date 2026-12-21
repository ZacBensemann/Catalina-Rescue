"""Local hosted Edge battles against real bots without a relay or gameplay fixtures."""
import os
from pathlib import Path
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run through tests/hosted.py --only solo_arena')
expect.set_options(timeout=30000)
shots = Path('screenshots')
shots.mkdir(exist_ok=True)


def flights(page):
    return page.evaluate("JSON.parse(localStorage.getItem('mayday.pilotLog.v1') || '[]')")


def check(page):
    errors, sockets = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('websocket', lambda socket: sockets.append(socket.url))
    page.goto(url)
    choose_sortie(page, 'dogfight')
    # Keep the local listener available only to load the app. After that,
    # even rematches and changing team modes must work disconnected.
    page.context.set_offline(True)
    rules = page.locator('#fight-rules')
    enemies = page.locator('#bot-enemies')
    allies = page.locator('#bot-allies')
    summary = page.locator('#dispatch-ready')
    start = page.locator('#btn-run')
    finish = page.locator('#btn-finish-flight')
    resume = page.locator('.resume-note')
    scores = page.locator('#arena-scores tbody tr')
    toggle = page.locator('#arena-toggle')
    standings = page.locator('#arena-list')
    teams = page.locator('#arena-team-score')
    timer = page.locator('#arena-sector')
    result = page.locator('#arena-results')
    pill = page.locator('#hud-mission-pill')
    saved = []

    def launch(count):
        expect(summary).to_contain_text(f'{count}/16')
        expect(start).to_contain_text('Start battle')
        start.click()
        expect(page.locator('#hud-alt')).to_be_visible()
        expect(scores).to_have_count(count)
        expect(page.locator('#arena-scores tr[aria-current=true]')).to_have_count(1)
        expect(result).to_be_hidden()
        assert not sockets, sockets

    def logged(mode, outcome):
        records = flights(page)
        assert len(records) == len(saved)+1 and records[1:] == saved, records
        entry = records[0]
        assert (entry['mode'], entry['result']) == (mode, outcome), entry
        assert entry['aircraft'] == 'PBY Catalina' and entry['seconds'] > 0, entry
        assert entry['score'] == entry['kills']*1000 + entry['assists']*250, entry
        saved.insert(0, entry)

    def check_standings(expanded):
        expect(toggle).to_be_visible()
        expect(toggle).to_have_attribute('aria-expanded', str(expanded).lower())
        if expanded:
            expect(standings).to_be_visible()
        else:
            expect(standings).to_be_hidden()
        expect(page.locator('#arena-kit-current')).to_be_in_viewport(ratio=.95)
        # Read the rank and the visible summary in the same frame. A kill
        # between separate reads can legitimately change the pilot's rank.
        page.wait_for_function("""() => {
            const rows = [...document.querySelectorAll('#arena-scores tbody tr')];
            const rank = rows.findIndex(row => row.matches('[aria-current=true]')) + 1;
            return rank && document.querySelector('#arena-toggle').textContent
              === 'Standings · #' + rank + ' of ' + rows.length;
        }""")

    def pause():
        page.click('#btn-hud-lobby')
        expect(resume).to_be_visible()
        expect(finish).to_have_text('End battle & log')
        expect(finish).to_be_visible()
        assert flights(page) == saved, 'Pausing recorded a flight'

    def depart(mode):
        pause()
        finish.click()
        expect(resume).to_be_hidden()
        expect(finish).to_be_hidden()
        logged(mode, 'Departed')

    rules.select_option('arena')
    expect(summary).to_contain_text('You vs 3 bots')
    # Playwright's enabled-state matcher can report the surrounding select's
    # state. Read the option's own DOM flag while the picker remains usable.
    expect(enemies.locator('option[value="0"]')).to_have_js_property('disabled', True)
    expect(allies).to_be_hidden()
    enemies.select_option('15')
    page.select_option('#enemy-skill', 'cadet')
    launch(16)
    expect(page.locator('#arena-scores tr[data-bot=cadet]')).to_have_count(15)
    expect(pill).to_contain_text('FREE-FOR-ALL')
    expect(teams).to_be_hidden()
    check_standings(False)
    page.set_viewport_size(dict(width=1280, height=769))
    check_standings(True)
    page.set_viewport_size(dict(width=1280, height=768))
    check_standings(False)
    toggle.click()
    check_standings(True)
    expect(page.locator('#arena-local-help')).to_be_visible()
    expect(page.locator('#arena-local-help')).to_contain_text('Pause to end the battle')
    page.wait_for_timeout(1200)
    check_standings(True)
    toggle.click()
    check_standings(False)
    page.set_viewport_size(dict(width=1280, height=720))
    depart('Free-for-all')
    print('Offline free-for-all with 15 cadet bots logged once', flush=True)

    rules.select_option('teams')
    enemies.select_option('3')
    allies.select_option('2')
    enemies.select_option('15')
    expect(allies).to_have_value('0')
    enemies.select_option('3')
    allies.select_option('2')
    page.select_option('#enemy-skill', 'ace')
    page.select_option('#ally-skill', 'veteran')
    page.select_option('#team-minutes', '0')
    expect(summary).to_contain_text(re.compile(r'Red.*You \+ 2 allies.*Blue.*3 enemies'))
    for limit, mode in [('control', 'Hold the Sky'), ('rotating', 'Island Hop')]:
        page.select_option('#team-limit', limit)
        launch(6)
        expect(page.locator('#arena-scores tr[data-team=blue][data-bot=ace]')).to_have_count(3)
        expect(page.locator('#arena-scores tr[data-team=red][data-bot=veteran]')).to_have_count(2)
        expect(pill).to_contain_text(mode.upper())
        expect(teams).to_be_visible()
        expect(page.locator('#arena-goal')).to_contain_text('Hold 60s')
        if limit == 'control':
            expect(timer).to_be_hidden()
            page.wait_for_timeout(1100)
        else:
            expect(timer).to_have_text(re.compile(r'Sector 1 · 2\d+s'))
            expect(page.locator('.flight-map canvas')).to_have_accessible_name(re.compile('NEXT 2'))
            pause()
            frozen = timer.text_content()
            page.wait_for_timeout(1700)
            assert timer.text_content() == frozen, 'Sector clock advanced while paused'
            resume.click()
            expect(timer).to_be_visible()
            expect(timer).not_to_have_text(frozen)
            expect(timer).to_contain_text('Sector 1')
            assert flights(page) == saved
        depart(mode)
        print(mode, 'solo team composition, HUD and log verified', flush=True)

    # A genuine bot exchange supplies the first kill. No injected scores,
    # forced positions or fixed winner. The human stays on the Red team.
    # Loopback only. Keep this replay fixture to one kill using the legacy relay rule.
    page.eval_on_selector('#team-limit', "s => s.add(new Option('First to 1 kill', '1'))")
    page.select_option('#team-limit', '1')
    page.select_option('#ally-skill', 'ace')
    launch(6)
    expect(page.locator('#arena-goal')).to_have_text('First to 1')
    expect(timer).to_be_hidden()
    # Even a pilot who hides the table in flight should see the final ranks.
    check_standings(True)
    toggle.click()
    check_standings(False)
    expect(result).to_be_visible(timeout=90000)
    expect(result.locator('#arena-list')).to_be_visible()
    expect(result.locator('#arena-scores tbody tr')).to_have_count(6)
    expect(toggle).to_be_hidden()
    winner = result.get_attribute('data-winner')
    assert winner in ('red', 'blue'), winner
    expect(page.locator('#arena-winner')).to_contain_text(winner.upper()+' WINS')
    expect(page.locator('#arena-lobby')).to_have_text('Main menu')
    expect(page.locator('#arena-waiting')).to_be_hidden()
    expect(teams).to_contain_text(winner.upper()+' 1')
    kills = page.locator('#arena-scores tbody td:nth-child(3)').all_text_contents()
    assert sum(map(int, kills)) == 1, kills
    logged('Team Deathmatch', 'Victory' if winner == 'red' else 'Defeat')
    page.screenshot(path=shots / 'solo-arena-result.jpg', quality=90)
    page.click('#arena-rematch')
    expect(result).to_be_hidden()
    expect(scores).to_have_count(6)
    expect(teams).to_contain_text('RED 0')
    expect(teams).to_contain_text('BLUE 0')
    expect(page.locator('#arena-goal')).to_have_text('First to 1')
    page.wait_for_timeout(550)
    depart('Team Deathmatch')
    assert not sockets, sockets
    assert not errors, errors
    print(winner, 'won on a real kill. Rematch reset the score and logged separately without sockets')


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--mute-audio', '--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-swiftshader'])
    try:
        check(browser.new_page(viewport=dict(width=1280, height=720)))
    finally:
        browser.close()
