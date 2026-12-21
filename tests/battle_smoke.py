"""Opt-in hosted smoke test. Use normal UI, synthetic microphones and no pose overrides."""
import argparse
import os
import json
from time import monotonic
from playwright.sync_api import sync_playwright, expect
from flight_menu import choose_sortie

parser = argparse.ArgumentParser()
parser.add_argument('--live', action='store_true')
parser.add_argument('--vote', action='store_true')
parser.add_argument('--mobile-guest', action='store_true', help='Emulate a landscape phone for the second pilot')
parser.add_argument('--teams', action='store_true')
parser.add_argument('--bots', action='store_true')
parser.add_argument('--soak', action='store_true', help='Run a three-minute, 16-aircraft team battle')
parser.add_argument('--debrief', action='store_true', help='Play to ten kills with 14 bots, then rematch')
args = parser.parse_args()
if args.soak and args.debrief:
    parser.error('Choose an unlimited soak or a scored debrief')
if args.soak or args.debrief:
    args.teams = args.bots = True
allies, enemies = (7,7) if args.soak or args.debrief else (1,2)
url = 'https://mayday-pacific.fly.dev' if args.live else os.getenv('GAME_URL','http://127.0.0.1:4198')
expect.set_options(timeout=30000)
with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
        '--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        errors = []
        desktop = dict(viewport=dict(width=1280, height=720))
        mobile = dict(viewport=dict(width=915, height=360), is_mobile=True, has_touch=True, device_scale_factor=3.5)
        host = browser.new_page(**desktop)
        guest = browser.new_page(**(mobile if args.mobile_guest else desktop))
        samples = [[], []]
        def monitor(raw, history):
            msg = json.loads(raw)
            if msg.get('kind') == 'arenaState':
                state = msg['data']
                history.append((monotonic(), len(state['rows']), state['teams']))
        for page, history in zip((host, guest), samples):
            page.on('pageerror', lambda error: errors.append(str(error)))
            if args.soak:
                page.on('websocket',lambda ws,h=history: ws.on('framereceived',lambda raw:monitor(raw,h)))
        host.goto(url+'/?host=1')
        expect(host.locator('#link-room-code')).to_be_visible()
        code = host.locator('#link-room-code').inner_text()
        assert len(code) == 5 and code.isdigit()
        guest.goto(url+'/?crew=1')
        guest.fill('#link-code', code)
        guest.click('#link-join')
        guest.click('[data-station=wingman]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        if args.vote:
            for page in (host,guest):
                page.click('#link-ballot summary')
            guest.click('[data-vote=coral]')
            expect(host.locator('[data-vote=coral] b')).to_have_text('1')
            host.click('[data-vote=reach]')
            expect(guest.locator('#link-vote-status')).to_contain_text('Tied')
            expect(host.locator('#link-use-map')).to_be_hidden()
            host.click('[data-vote=reach]')
            expect(guest.locator('#link-vote-total')).to_have_text('1 / 2')
            host.click('[data-vote=coral]')
            expect(guest.locator('[data-vote=coral] b')).to_have_text('2')
            expect(guest.locator('#link-use-map')).to_be_hidden()
            expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
            if not args.live:
                os.makedirs('screenshots',exist_ok=True)
                host.locator('#link-ballot').screenshot(path='screenshots/lobby-vote.png')
                guest.locator('#link-ballot').screenshot(path='screenshots/guest-vote.png')
            expect(host.locator('#link-use-map')).to_be_enabled()
            host.click('#link-use-map')
            expect(host.locator('#link-use-map')).to_be_disabled()
            for page in (host,guest):
                expect(page.locator('#link-briefing')).to_have_attribute('data-map','coral')
                page.click('#link-ballot summary')
            print('Votes synced, tied, cleared and applied by host without resetting readiness')
        for page in (host,guest):
            page.click('#voice-toggle')
            page.click('#voice-enable')
        for page in (host,guest):
            expect(page.locator('#voice-status')).to_contain_text('1 connected')
            page.click('#voice-toggle')
        host.click('#link-back')
        choose_sortie(host, 'dogfight')
        if args.vote:
            expect(guest.locator('#link-wing-kit')).to_be_visible()
            guest.select_option('#link-wing-kit','gunship')
            expect(guest.locator('#link-kit-note')).to_contain_text('245 hull')
            expect(host.locator('#link-names')).to_contain_text('PBY Gunship')
            if args.mobile_guest:
                assert guest.locator('#link-names').evaluate('n=>n.scrollHeight<=n.clientHeight'), 'Second pilot clipped'
            if not args.live:
                guest.locator('#link-names').screenshot(path='screenshots/wing-kits.png')
        host.select_option('#fight-rules','teams' if args.teams else 'arena')
        if args.vote:
            expect(guest.locator('#link-wing-kit')).to_be_hidden()
            expect(guest.locator('#link-names')).to_contain_text('Match rules')
            expect(guest.locator('#link-names')).not_to_contain_text('Gunship')
            print('Wingman preset synchronized and competitive default restored')
        if args.debrief:
            host.select_option('#team-limit','10')
        if args.bots:
            host.select_option('#bot-enemies',str(enemies))
            host.select_option('#enemy-skill','cadet')
            if args.teams:
                host.select_option('#bot-allies',str(allies))
                host.select_option('#ally-skill','ace')
            expect(guest.locator('#link-plan')).to_contain_text('Cadet')
        if args.vote:
            expect(host.locator('#pacific-map')).to_have_value('coral')
            expect(host.locator('#pacific-map option:checked')).to_have_attribute('label','Coral Crown · 2 votes')
        else:
            host.select_option('#pacific-map','coral')
        host.click('#btn-run')
        count = 2 + (enemies + (allies if args.teams else 0)) * int(args.bots)
        for page in (host,guest):
            expect(page.locator('#hud-mission-pill')).to_contain_text(f'{count} PILOTS')
            expect(page.locator('.flight-map-bar span').first).to_have_text('CORAL')
            expect(page.locator('#arena-scores tbody tr')).to_have_count(count)
            if args.bots:
                expect(page.locator('#arena-scores tr[data-bot=cadet]')).to_have_count(enemies)
            expect(page.locator('#voice-hold')).to_be_visible()
            if args.teams:
                expect(page.locator('#arena-team-score')).to_contain_text('RED ')
                if args.bots:
                    expect(page.locator('#arena-scores tr[data-team=red][data-bot=ace]')).to_have_count(allies)
                for side in ['red','blue']:
                    expect(page.locator('#arena-scores tbody tr[data-team='+side+']:not([data-bot])')).to_have_count(1)
        if args.debrief:
            # Keep one pilot on Team through the results and the next sortie.
            guest.click('#voice-toggle')
            channel = guest.locator('#voice-team')
            expect(channel).not_to_be_checked()
            channel.check()
            guest.click('#voice-toggle')
            expect(host.locator('#arena-results')).to_be_visible(timeout=240000)
            expect(guest.locator('#arena-results')).to_be_visible()
            for selector in ('#arena-winner','#arena-team-score'):
                expect(guest.locator(selector)).to_have_text(host.locator(selector).text_content())
            if args.mobile_guest:
                expect(guest.locator('#arena-winner')).to_be_in_viewport(ratio=.99)
                expect(guest.locator('#arena-waiting')).to_be_in_viewport(ratio=.99)
            expect(guest.locator('#arena-rematch')).to_be_hidden()
            print('Both pilots saw',host.locator('#arena-winner').inner_text())
            host.click('#arena-rematch')
            for page in (host, guest):
                expect(page.locator('#arena-results')).to_be_hidden()
                expect(page.locator('#arena-goal')).to_contain_text('First to 10')
                expect(page.locator('#arena-scores tbody tr')).to_have_count(count)
            guest.click('#voice-toggle')
            expect(channel).to_be_checked()
            channel.uncheck()
            guest.click('#voice-toggle')
            print('Same-room rematch preserved Team transmit and permitted return to Room')
        if args.soak:
            for history in samples:
                history.clear()
            for step in range(6):
                host.wait_for_timeout(30000)
                print('Elapsed seconds',30*(step+1),'updates',[len(h) for h in samples],flush=True)
                for history in samples:
                    assert history and monotonic()-history[-1][0]<5, 'Arena updates stopped'
            for page,history in zip((host,guest),samples):
                gaps=sorted((b[0]-a[0])*1000 for a,b in zip(history,history[1:]))
                print('Updates',len(history),'p95/max gap ms',round(gaps[int(.95*len(gaps))]),round(max(gaps)),
                      'score',history[-1][2])
                assert all(item[1]==16 for item in history)
                assert sum(history[-1][2].values())>0
                expect(page.locator('#voice-toggle')).to_contain_text('1')
            assert samples[0][-1][2] in [h[2] for h in samples[1][-50:]] or samples[1][-1][2] in [h[2] for h in samples[0][-50:]]
        assert not errors, errors
        print('Code entry, readiness, voice, Coral map and standings passed', url, count, 'pilots')
    finally:
        browser.close()
