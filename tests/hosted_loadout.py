"""Check both pilots' first spawn. Set LOADOUT_DELAY=1 for 250 ms inbound delay."""
import os
import re

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')
delayed = os.environ.get('LOADOUT_DELAY') == '1'


def delay_inbound(page):
    # Deliver real frames, in order, after several picker changes can overlap.
    if delayed:
        page.add_init_script("""window.WebSocket = class extends WebSocket {
          constructor(...args) {
            super(...args);
            this.addEventListener('message', event => {
              if (!event.isTrusted) return;
              event.stopImmediatePropagation();
              setTimeout(() => this.dispatchEvent(new MessageEvent('message', {data:event.data})), 250);
            });
          }
        }""")


def launch_and_leave(host, guest, host_label, guest_label):
    host.click('#btn-run')
    for page, label in ((host, host_label), (guest, guest_label)):
        expect(page.locator('#hud-mission-pill')).to_contain_text('FREE-FOR-ALL', timeout=45000)
        expect(page.locator('#arena-scores tbody tr:not([data-bot])')).to_have_count(2)
        kit = page.locator('#arena-kit-current')
        expect(kit).to_be_visible()
        expect(kit).to_have_text(label)
    for page in (guest, host):
        page.click('#btn-hud-lobby')
        leave = page.locator('#pause-leave-match')
        expect(leave).to_be_visible()
        leave.click()
        expect(page.locator('#pause-screen')).to_be_hidden()
        expect(page.locator('#group-solo')).to_be_visible()
        expect(page.locator('#hud-mission-pill')).to_be_hidden()
        page.keyboard.press('Escape')
        expect(page.locator('#group-solo')).to_be_visible()
        if page is guest:
            expect(host.locator('#arena-scores tbody tr:not([data-bot])')).to_have_count(1)
    print('Guest and host exited to the main menu without resuming stale flights')


def pilot(browser, name, errors, *, hosting=False):
    page = browser.new_page(viewport=dict(width=1440, height=900))
    delay_inbound(page)
    page.on('pageerror', lambda error: errors.append(f'{name}: {error}'))
    # Qualify both profiles for the solo damage bonus to catch accidental carryover.
    page.add_init_script("""
      Object.defineProperty(navigator,'getGamepads',{value:()=>[]});
      localStorage.setItem('mayday.pilotLog.v1', JSON.stringify([{
        aircraft:'PBY Catalina',mode:'Free Flight',seconds:300,score:0,
        kills:0,assists:0,deaths:0,rescued:0,result:'Completed',at:Date.now()
      }]));
    """)
    page.goto(url)
    page.click('#group-multi')
    if hosting:
        page.click('#list-multi [data-mode-choice=arena]')
        expect(page.locator('#fight-rules')).to_have_value('arena')
        page.click('#btn-run')
    page.fill('#link-name', name)
    return page


def check(driver):
    expect.set_options(timeout=30000)
    browser = driver.chromium.launch(channel='msedge', args=[
        '--enable-unsafe-swiftshader', '--mute-audio', '--disable-renderer-backgrounding',
        '--disable-background-timer-throttling'])
    errors = []
    try:
        host = pilot(browser, 'Kea', errors, hosting=True)
        host.click('#link-host')
        room = host.locator('#link-room-code')
        expect(room).to_have_text(re.compile(r'^\d{5}$'))
        guest = pilot(browser, 'Tui', errors)
        guest.fill('#link-code', room.inner_text())
        guest.click('#link-join')
        guest.click('[data-station=wingman]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        expect(guest.locator('#link-plan')).to_contain_text('Free-for-all')
        pilots = [(host, 'Kea', 'corsair', 'autocannon', 'Corsair · 20 mm'),
                  (guest, 'Tui', 'spitfire', 'heavy', 'Spitfire · Heavy')]
        for page, _, model, weapon, _ in pilots:
            expect(page.locator('#link-arena-model')).to_be_visible(timeout=5000)
            if delayed:
                for pick in ('spitfire', 'mustang', 'corsair', 'spitfire', 'zero'):
                    page.select_option('#link-arena-model', pick)
            page.select_option('#link-arena-model', model)
            page.select_option('#link-arena-weapon', weapon)
        if delayed:
            # Allow all older acknowledgements to reach both selectors.
            guest.wait_for_timeout(750)
        for page, _, model, weapon, _ in pilots:
            expect(page.locator('#link-arena-model')).to_have_value(model)
            expect(page.locator('#link-arena-weapon')).to_have_value(weapon)
            for _, name, _, _, label in pilots:
                row = page.locator('#link-names > div').filter(has_text=name)
                expect(row.locator('[data-kit]')).to_be_visible()
                expect(row.locator('[data-kit]')).to_have_text(label)
        host.click('#link-back')
        expect(host.locator('#arena-boost')).to_be_hidden()
        launch_and_leave(host, guest, pilots[0][-1], pilots[1][-1])
        assert not errors, errors
        print('Both crew rosters and first-spawn HUDs matched the selected kits without solo bonuses')
    finally:
        browser.close()


if __name__ == '__main__':
    with sync_playwright() as driver:
        check(driver)
