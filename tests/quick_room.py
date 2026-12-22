"""Run python tests/quick_room.py after npm run build. No existing server needed."""
import os
import re
import socket
import subprocess
import time
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
handoff = os.environ.get('VOTE_HOST_EXIT') == '1'
# Isolated relay wall clock. Advance once after both aircraft are flying.
# Gradual steps let live sockets refresh lastSeen between heartbeat checks.
CLOCK = """
const wall=Date.now;
let offset=0;
Date.now=()=>wall()+offset;
await import('./server/hosted.mjs');
process.stdin.once('data',()=>{
  const timer=setInterval(()=>{
    offset+=5000;
    if(offset>=300000)clearInterval(timer);
  },100);
});
"""


def pilot(browser, url, errors):
    page = browser.new_page(viewport={'width': 1080, 'height': 720})
    page.on('pageerror', lambda error: errors.append(str(error)))
    # Observe actual inbound packets without changing any socket data.
    def receive(raw):
        if isinstance(raw, str) and '"arenaState"' in raw:
            import json
            msg = json.loads(raw)
            if msg.get('kind') == 'arenaState':
                state = msg['data']
                latest.update(state=state)
                if len(state['rows']) >= 2 and all(row.get('pose') for row in state['rows']):
                    latest['flying'] = state['id']

    latest = {}
    page.on('websocket', lambda ws: ws.on('framereceived', receive))
    page.goto(url)
    return page, latest


def check(browser, url, server):
    errors = []
    host, h = pilot(browser, url+'/?host=1', errors)
    code = host.locator('#link-room-code')
    expect(code).to_have_text(re.compile(r'^\d{5}$'))
    wing, w = pilot(browser, url+'/?crew=1&code='+code.inner_text(), errors)
    wing.click('[data-station=wingman]')
    expect(host.locator('#link-roster')).to_contain_text('1 wingman')
    host.click('#link-back')
    expect(host.locator('#flight-squad li')).to_have_count(2)
    expect(host.locator('#flight-squad li.ready, #flight-squad li .ready')).to_have_count(2)
    expect(host.locator('#flight-squad')).to_contain_text('wingman')
    host.click('[data-mode-group=multi]')
    host.click('[data-mode-choice=quick]')
    host.screenshot(path='screenshots/squad-home.jpg',quality=92)
    peers = [(host, h), (wing, w)]
    if handoff:
        third, t = pilot(browser, url+'/?crew=1&code='+code.inner_text(), errors)
        third.click('[data-station=wingman]')
        expect(host.locator('#link-count')).to_have_text('3 / 3 READY')
        peers.append((third,t))
    host.select_option('#bot-enemies', '0')
    host.click('#btn-run')

    def flying(round_number):
        deadline = time.monotonic()+45
        while time.monotonic() < deadline:
            host.wait_for_timeout(100)
            if all(p.get('state', {}).get('quickPlay', {}).get('round') == round_number
                   and p.get('flying') == p['state']['id'] for _, p in peers):
                assert len({p['state']['id'] for _,p in peers}) == 1
                return peers[0][1]['state']['id']
        raise AssertionError(('Pilots failed to enter round', round_number, errors, h, w))

    first = flying(1)
    for page, data in peers:
        expect(page.locator('#arena-scores tbody tr')).to_have_count(len(peers))
        expect(page.locator('#hud-alt')).to_be_visible()
        assert data['state']['quickPlay']['mode'] == 'ffa'
    print(len(peers), 'active pilots in Quick Play', first, flush=True)
    realtime = os.environ.get('REALTIME_QUICK_ROOM') == '1'
    if realtime:
        # Keep two normal clients connected through a complete unaccelerated
        # round and open the pause screen just before the vote.
        deadline = time.monotonic() + 315
        mark = 240
        while time.monotonic() < deadline:
            host.wait_for_timeout(500)
            remaining = h['state']['clock']['seconds']
            if remaining <= mark:
                assert h['state']['id'] == w['state']['id'] == first
                assert abs(w['state']['clock']['seconds'] - remaining) <= 2
                print('Shared round seconds remaining', remaining, flush=True)
                mark -= 60
            if remaining <= 8:
                break
        else:
            raise AssertionError('Quick Play clock did not advance')
    pause = os.environ.get('VOTE_WHILE_PAUSED')
    if pause:
        wing.click('#btn-hud-lobby')
        expect(wing.locator('#pause-leave-match')).to_be_visible()
        if pause == 'settings':
            wing.click('#pause-settings')
            expect(wing.locator('#flight-settings')).to_be_visible()
        print('Wing paused before full time', pause, flush=True)
    if not realtime:
        server.stdin.write(b'advance\n')
        server.stdin.flush()
    card = '#arena-vote button[data-vote="2"]'
    ballot_timeout = 23000 if realtime else 15000
    if pause == 'settings':
        expect(host.locator(card)).to_be_visible(timeout=ballot_timeout)
        expect(wing.locator('#flight-settings')).to_be_visible()
        wing.keyboard.press('Escape')
        expect(wing.locator('#flight-settings')).to_be_hidden()
    if handoff:
        expect(host.locator(card)).to_be_visible(timeout=ballot_timeout)
        host.click('#arena-vote button[data-vote="0"]')
        expect(host.locator('#arena-vote button[data-vote="0"]')).to_have_attribute('aria-pressed','true')
        host.click('#arena-lobby')
        expect(host.locator('#group-solo')).to_be_visible()
        peers.pop(0)
        print('Host left after voting for a different option', flush=True)
    for page, data in peers:
        expect(page.locator(card)).to_be_visible(timeout=ballot_timeout)
        expect(page.locator('#arena-rematch')).to_be_hidden()
        expect(page.locator('#arena-vote button')).to_have_count(3)
        page.click(card)
    selected = w['state']['quickPlay']['vote']['options'][2]
    for page, data in peers:
        expect(page.locator(card+' b')).to_have_text('2 votes', timeout=9000)
        expect(page.locator(card)).to_have_attribute('aria-pressed', 'true')
        assert list(data['state']['quickPlay']['vote']['ballots'].values()) == [2, 2]
    print('Both pilots confirmed', selected, flush=True)
    second = flying(2)
    assert second != first
    for page, data in peers:
        state = data['state']
        assert state['map'] == selected['map']
        assert all(state['quickPlay'][k] == selected[k] for k in ('mode', 'weather'))
        assert 'vote' not in state['quickPlay'] and not state.get('winner')
        assert all(row['model'] == selected['model'] and row['hp'] for row in state['rows'])
        for selector in ['#arena-results', '#arena-vote', '#respawn-kit', '#lobby-root']:
            expect(page.locator(selector)).to_be_hidden()
        expect(page.locator('#arena-kit-current')).to_contain_text(selected['model'].capitalize())
        expect(page.locator('#hud-alt')).to_be_visible()
        expect(page.locator('#arena-clock')).to_be_visible()
    assert not errors, errors
    print('Both flying next round with fresh HUD', second)


if __name__ == '__main__':
    expect.set_options(timeout=45000)
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        port = s.getsockname()[1]
    url = f'http://127.0.0.1:{port}'
    env = dict(os.environ, PORT=str(port), PUBLIC_ORIGIN=url, MAYDAY_BETA_SECONDS='0')
    with subprocess.Popen(['node', '--input-type=module', '-e', CLOCK], cwd=ROOT, env=env,
                          stdin=subprocess.PIPE) as relay:
        try:
            for _ in range(80):
                if relay.poll() is not None:
                    raise RuntimeError('Local relay exited. Build the game first.')
                try:
                    with urlopen(url+'/health', timeout=.5):
                        break
                except OSError:
                    time.sleep(.1)
            with sync_playwright() as driver:
                browser = driver.chromium.launch(channel='msedge', args=[
                    '--mute-audio', '--disable-background-timer-throttling',
                    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'])
                try:
                    check(browser, url, relay)
                finally:
                    browser.close()
        finally:
            if relay.poll() is None:
                relay.terminate()
