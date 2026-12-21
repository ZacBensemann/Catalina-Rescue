"""Local Edge regression for team victories, rematches and host transfer."""
import os
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')
expect.set_options(timeout=30000)


def firing_lane(page, z):
    # Only place the two aircraft and aim their guns. Space, cooldowns,
    # projectile travel, damage, scores and the victory come from the game.
    page.evaluate("""z => {
        const send = WebSocket.prototype.send;
        WebSocket.prototype.send = function(raw) {
            const m = JSON.parse(raw);
            if (m.kind === 'arenaPose') {
                window.matchId = m.data.id;
                m.data.pose.splice(0, 3, 0, 550, z);
            } else if (m.kind === 'arenaShot') {
                m.data.shot = [0, 550, z, 0, 0, z ? 1 : -1];
            } else return send.call(this, raw);
            return send.call(this, JSON.stringify(m));
        };
    }""", z)


def scores(page, winner=None):
    expect(page.locator('#arena-scores tbody tr')).to_have_count(2)
    for team in ('red', 'blue'):
        kills = int(winner == team)
        deaths = int(winner is not None and winner != team)
        expect(page.locator('#arena-team-score')).to_contain_text(f'{team.upper()} {kills}')
        row = page.locator(f'#arena-scores tbody tr[data-team={team}]')
        for index, value in enumerate((kills, deaths, kills * 1000, 0), start=3):
            expect(row.locator(f'td:nth-child({index})')).to_have_text(str(value))


def logbook(page, wins):
    # Each browser has independent storage. A rematch must preserve the prior
    # result without logging a second copy when the scoreboard changes.
    rows = page.evaluate("JSON.parse(localStorage.getItem('mayday.pilotLog.v1') ?? '[]')")
    actual = [(row['score'], row['kills'], row['assists'], row['deaths']) for row in rows]
    expected = [(1000, 1, 0, 0) if won else (0, 0, 0, 1) for won in reversed(wins)]
    assert actual == expected, (actual, expected)


def win(shooter, team):
    shooter.bring_to_front()
    shooter.keyboard.down('Space')
    try:
        expect(shooter.locator('#duel-fate')).to_contain_text('FINAL KILL')
        expect(shooter.locator('#arena-results')).to_be_hidden()
        expect(shooter.locator('#duel-fate')).to_contain_text('IMPACT')
        expect(shooter.locator('#arena-results')).to_be_visible()
    finally:
        shooter.keyboard.up('Space')
    for page in (host, guest):
        expect(page.locator('#arena-results')).to_be_visible()
        expect(page.locator('#arena-winner')).to_contain_text(team.upper() + ' WINS')
        scores(page, team)
    expect(host.locator('#arena-rematch')).to_be_visible()
    expect(host.locator('#arena-waiting')).to_be_hidden()
    expect(guest.locator('#arena-rematch')).to_be_hidden()
    expect(guest.locator('#arena-waiting')).to_be_visible()


with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader'])
    errors = []

    def player(query):
        page = browser.new_page(viewport=dict(width=1024, height=720))
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(url + '/?' + query)
        return page

    host = player('host=1')
    expect(host.locator('#link-room-code')).to_be_visible()
    code = host.locator('#link-room-code').inner_text()
    guest = player('crew=1&code=' + code)
    guest.click('[data-station=wingman]')
    expect(host.locator('#link-roster')).to_contain_text('1 wingman')
    firing_lane(host, 0)
    firing_lane(guest, -80)
    host.click('#link-back')
    choose_sortie(host, 'dogfight')
    host.select_option('#fight-rules', 'teams')
    # Loopback only. Keep this replay fixture to one kill using the legacy relay rule.
    host.eval_on_selector('#team-limit', "s => s.add(new Option('First to 1 kill', '1'))")
    host.select_option('#team-limit', '1')
    host.click('#btn-run')

    previous = None
    winners = []
    for shooter, team in ((host, 'red'), (guest, 'blue')):
        if previous:
            host.click('#arena-rematch')
        for page in (host, guest):
            page.wait_for_function('old => !!window.matchId && window.matchId !== old', arg=previous)
            expect(page.locator('#link-room-code')).to_have_text(code)
            expect(page.locator('#arena-results')).to_be_hidden()
            expect(page.locator('#arena-goal')).to_contain_text('First to 1')
            scores(page)
            logbook(page, [winner is page for winner in winners])
        previous = host.evaluate('window.matchId')
        assert previous == guest.evaluate('window.matchId')
        win(shooter, team)
        winners.append(shooter)
        for page in (host, guest):
            logbook(page, [winner is page for winner in winners])
        print(team.title(), 'won a fresh match in the same room, both pilots saw the final scores')

    host.close()
    expect(guest.locator('#arena-rematch')).to_be_visible()
    expect(guest.locator('#arena-waiting')).to_be_hidden()
    expect(guest.locator('#arena-winner')).to_contain_text('BLUE WINS')
    guest.click('#arena-rematch')
    expect(guest.locator('#arena-waiting')).to_contain_text('Invite a wingman')
    logbook(guest, [False, True])
    print('Both logbooks recorded one result per match and host transfer added no duplicate')
    print('Host transfer preserved the winner and handed rematch controls to the remaining pilot')
    assert not errors, errors
    browser.close()
