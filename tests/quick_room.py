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
                if sum(bool(row.get('pose')) for row in state['rows']) == 2:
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
    host.select_option('#bot-enemies', '0')
    host.click('#btn-run')
    peers = [(host, h), (wing, w)]

    def flying(round_number):
        deadline = time.monotonic()+45
        while time.monotonic() < deadline:
            host.wait_for_timeout(100)
            if all(p.get('state', {}).get('quickPlay', {}).get('round') == round_number
                   and p.get('flying') == p['state']['id'] for _, p in peers):
                assert h['state']['id'] == w['state']['id']
                return h['state']['id']
        raise AssertionError(('Pilots failed to enter round', round_number, errors, h, w))

    first = flying(1)
    for page, data in peers:
        expect(page.locator('#arena-scores tbody tr')).to_have_count(2)
        expect(page.locator('#hud-alt')).to_be_visible()
        assert data['state']['quickPlay']['mode'] == 'ffa'
    print('Two active pilots in Quick Play', first, flush=True)
    server.stdin.write(b'advance\n')
    server.stdin.flush()
    card = '#arena-vote button[data-vote="2"]'
    for page, data in peers:
        expect(page.locator(card)).to_be_visible()
        expect(page.locator('#arena-rematch')).to_be_hidden()
        expect(page.locator('#arena-vote button')).to_have_count(3)
        page.click(card)
    selected = h['state']['quickPlay']['vote']['options'][2]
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
