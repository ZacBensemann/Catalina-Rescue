"""Run via python tests/hosted.py --only dogfight_bots."""
import os
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')
expect.set_options(timeout=30000)
desktop = dict(width=1024, height=720)
rows = '#arena-scores tbody tr'


def choose(page, field, value):
    control = page.locator('#' + field)
    expect(control).to_be_visible()
    control.select_option(value)
    expect(control).to_have_value(value)


def team_roster(page, personal_team, count, red='ace', blue='cadet'):
    expect(page.locator('#arena-team-score')).to_be_visible()
    expect(page.locator(rows)).to_have_count(count)
    expect(page.locator(rows + '[aria-current=true]')).to_have_attribute('data-team', personal_team)
    expect(page.locator(rows + '[data-bot]')).to_have_count(3)
    for team, skill, number in [('red', red, 1), ('blue', blue, 2)]:
        bots = page.locator(f'{rows}[data-team={team}][data-bot={skill}]')
        expect(bots).to_have_count(number)
        expect(bots.locator('td:nth-child(2) small')).to_have_text([skill] * number)
    # Ignore rank, kills and deaths. The battle continues during the late join.
    return sorted(page.locator(rows).evaluate_all("""list => list.map(row =>
        [row.cells[1].textContent, row.dataset.team, row.dataset.bot || 'human'])"""))


def mobile_controls(page):
    for width, height in [(390, 740), (740, 305)]:
        page.set_viewport_size(dict(width=width, height=height))
        for field in ['fight-rules', 'bot-allies', 'ally-skill', 'bot-enemies', 'enemy-skill', 'btn-run']:
            control = page.locator('#' + field)
            control.scroll_into_view_if_needed()
            expect(control).to_be_in_viewport()
            box = control.bounding_box()
            assert box and box['x'] >= -1 and box['x'] + box['width'] <= width + 1, (field, width, box)
    page.set_viewport_size(desktop)


with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader'])
    errors = []

    def player(query):
        page = browser.new_page(viewport=desktop)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(url + '/?' + query)
        return page

    host = player('host=1')
    expect(host.locator('#link-room-code')).to_be_visible()
    code = host.locator('#link-room-code').inner_text()
    host.click('#link-back')
    choose_sortie(host, 'dogfight')
    choose(host, 'fight-rules', 'coop')
    choose(host, 'fighter-count', '4')
    choose(host, 'escort-count', '2')
    choose(host, 'ally-skill', 'ace')
    choose(host, 'enemy-skill', 'cadet')
    expect(host.locator('#bot-enemies')).to_be_hidden()
    expect(host.locator('#bot-allies')).to_be_hidden()
    print('Co-op offers separate fighter and escort counts and skills')

    choose(host, 'fight-rules', 'arena')
    choose(host, 'round-end', 'kills')
    choose(host, 'ffa-limit', '10')
    choose(host, 'bot-enemies', '2')
    choose(host, 'enemy-skill', 'cadet')
    expect(host.locator('#bot-allies')).to_be_hidden()
    host.click('#btn-run')
    expect(host.locator(rows)).to_have_count(3)
    expect(host.locator(rows + '[data-bot=cadet]')).to_have_count(2)
    # Free-for-all shares the objective strip but has no team scores.
    expect(host.locator('#arena-goal')).to_have_text('First to 10 kills')
    for team in ('red', 'blue'):
        expect(host.locator(f'#arena-team-score [data-team={team}]')).to_be_hidden()
    print('Solo free-for-all launched against two Cadets')

    host.click('#btn-hud-lobby')
    choose_sortie(host, 'dogfight')
    choose(host, 'fight-rules', 'teams')
    choose(host, 'bot-allies', '1')
    choose(host, 'bot-enemies', '2')
    choose(host, 'ally-skill', 'ace')
    choose(host, 'enemy-skill', 'cadet')
    mobile_controls(host)
    host.click('#btn-run')
    team_roster(host, 'red', 4)
    print('Solo team battle launched with one Red Ace and two Blue Cadets')

    wing = player('crew=1&code=' + code)
    wing.click('[data-station=wingman]')
    late_roster = team_roster(wing, 'blue', 5)
    host_roster = team_roster(host, 'red', 5)
    assert late_roster == host_roster, (late_roster, host_roster)
    print('Late wingman and host see the same teams, bot names and skills')

    # Keep names, teams and counts unchanged to catch cached skill badges.
    host.click('#btn-hud-lobby')
    choose_sortie(host, 'dogfight')
    choose(host, 'fight-rules', 'teams')
    choose(host, 'bot-allies', '15')
    choose(host, 'bot-enemies', '15')
    expect(host.locator('#dispatch-ready')).to_contain_text('7 Blue AI + 7 Red AI')
    expect(wing.locator('#link-plan')).to_contain_text('7 of 15 Blue AI')
    choose(host, 'bot-allies', '1')
    choose(host, 'bot-enemies', '2')
    choose(host, 'ally-skill', 'veteran')
    choose(host, 'enemy-skill', 'ace')
    host.click('#btn-run')
    updated = team_roster(host, 'red', 5, red='veteran', blue='ace')
    assert team_roster(wing, 'blue', 5, red='veteran', blue='ace') == updated
    print('Both pilots see the new Veteran and Ace badges after relaunch')

    host.close()
    migrated = team_roster(wing, 'blue', 4, red='veteran', blue='ace')
    expected = [row for row in updated if row[1:] != ['red', 'human']]
    assert migrated == expected, (migrated, expected)
    assert not errors, errors
    print('Host migration preserved the remaining pilot and all three bots')
    browser.close()
