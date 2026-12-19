"""Opt-in hosted smoke test. Use normal UI, synthetic microphones and no pose overrides."""
import argparse
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument('--live', action='store_true')
parser.add_argument('--teams', action='store_true')
parser.add_argument('--bots', action='store_true')
args = parser.parse_args()
url = 'https://mayday-pacific.fly.dev' if args.live else 'http://127.0.0.1:4198'
expect.set_options(timeout=30000)
with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
        '--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        errors = []
        host, guest = [browser.new_page(viewport={'width': 1280, 'height': 720}) for _ in range(2)]
        for page in (host, guest):
            page.on('pageerror', lambda error: errors.append(str(error)))
        host.goto(url+'/?host=1')
        expect(host.locator('#link-room-code')).to_be_visible()
        code = host.locator('#link-room-code').inner_text()
        assert len(code) == 5 and code.isdigit()
        guest.goto(url+'/?crew=1')
        guest.fill('#link-code', code)
        guest.click('#link-join')
        guest.click('[data-station=wingman]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        for page in (host,guest):
            page.click('#voice-toggle')
            page.click('#voice-enable')
        for page in (host,guest):
            expect(page.locator('#voice-status')).to_contain_text('1 connected')
            page.click('#voice-toggle')
        host.click('#link-back')
        host.click('[data-sortie=dogfight]')
        host.select_option('#fight-rules','teams' if args.teams else 'arena')
        if args.bots:
            host.select_option('#bot-enemies','2')
            host.select_option('#enemy-skill','cadet')
            if args.teams:
                host.select_option('#bot-allies','1')
                host.select_option('#ally-skill','ace')
            expect(guest.locator('#link-plan')).to_contain_text('Cadet')
        host.select_option('#pacific-map','coral')
        host.click('#btn-run')
        count = 2 + (3 if args.teams else 2) * int(args.bots)
        for page in (host,guest):
            expect(page.locator('#hud-mission-pill')).to_contain_text(f'{count} PILOTS')
            expect(page.locator('.flight-map-bar span').first).to_have_text('CORAL')
            expect(page.locator('#arena-scores tbody tr')).to_have_count(count)
            if args.bots:
                expect(page.locator('#arena-scores tr[data-bot=cadet]')).to_have_count(2)
            expect(page.locator('#voice-hold')).to_be_visible()
            if args.teams:
                expect(page.locator('#arena-team-score')).to_contain_text('RED ')
                if args.bots:
                    expect(page.locator('#arena-scores tr[data-team=red][data-bot=ace]')).to_have_count(1)
                for side in ['red','blue']:
                    expect(page.locator('#arena-scores tbody tr[data-team='+side+']:not([data-bot])')).to_have_count(1)
        assert not errors, errors
        print('Code entry, readiness, voice, Coral map and standings passed', url, count, 'pilots')
    finally:
        browser.close()
