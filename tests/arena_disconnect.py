"""Drop only a guest's active arena socket, then reconnect through Crew."""
import json
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from hosted_loadout import pilot, url


def check(browser):
    errors = []
    host = pilot(browser, 'Kea', errors, hosting=True)
    guest = browser.new_page(viewport=dict(width=1440, height=900))
    guest.on('pageerror', lambda error: errors.append(f'Tui: {error}'))
    # Capture only the socket receiving actual arena snapshots. No synthetic
    # leave messages, injected server packets or changes to the host.
    guest.add_init_script("""
      Object.defineProperty(navigator,'getGamepads',{value:()=>[]});
      window.WebSocket = class extends WebSocket {
        constructor(...args) {
          super(...args);
          this.addEventListener('message', e => {
            if (typeof e.data !== 'string') return;
            const message = JSON.parse(e.data);
            if (message.kind === 'arenaState') window.battleSocket = this;
          });
        }
      };
    """)
    rounds = {}

    def watch(socket):
        def observe(raw):
            if not isinstance(raw, str):
                return
            message = json.loads(raw)
            if message.get('kind') == 'arenaState':
                rounds.setdefault(socket, set()).add(message['data']['id'])
        socket.on('framereceived', observe)

    guest.on('websocket', watch)
    humans = '#arena-scores tbody tr:not([data-bot])'
    bots = '#arena-scores tr[data-bot=cadet]'

    def flying(page, count):
        expect(page.locator('#hud-mission-pill')).to_be_visible()
        expect(page.locator('#hud-mission-pill')).to_contain_text('FREE-FOR-ALL')
        expect(page.locator(humans)).to_have_count(count)
        expect(page.locator(humans).filter(has_text='Kea')).to_have_count(1)
        expect(page.locator(humans).filter(has_text='Tui')).to_have_count(count-1)
        expect(page.locator(bots)).to_have_count(1)
        expect(page.locator('#hud-end-modal')).to_be_hidden()

    try:
        host.click('#link-host')
        room = host.locator('#link-room-code')
        expect(room).to_have_text(re.compile(r'^[0-9]{5}$'))
        code = room.inner_text()
        guest.goto(url)
        guest.click('#group-multi')
        guest.fill('#link-name', 'Tui')
        guest.fill('#link-code', code)
        guest.click('#link-join')
        guest.click('[data-station=wingman]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        host.bring_to_front()
        host.click('#link-back')
        expect(host.locator('#fight-rules')).to_have_value('arena')
        host.select_option('#bot-enemies', '1')
        host.select_option('#enemy-skill', 'cadet')
        host.click('#btn-run')
        flying(host, 2)
        flying(guest, 2)
        assert len(rounds) == 1, rounds
        original = next(iter(rounds))
        assert len(rounds[original]) == 1
        guest.bring_to_front()
        guest.evaluate('window.battleSocket.close()')
        expect(guest.locator('#hud-mission-pill')).to_be_hidden()
        expect(guest.locator('#crew-link[open]')).to_be_visible()
        retry = guest.locator('#link-retry')
        expect(retry).to_be_visible()
        expect(retry).to_be_enabled()
        flying(host, 1)
        assert original.is_closed()
        print('Guest socket closed. Host still flying with the Cadet.', flush=True)

        retry.click()
        flying(guest, 2)
        flying(host, 2)
        expect(guest.locator('#crew-link')).to_be_hidden()
        expect(guest.locator('.flight-map canvas')).to_be_visible()
        assert len(rounds) == 2, rounds
        replacement = next(socket for socket in rounds if socket is not original)
        assert not replacement.is_closed()
        assert rounds[replacement] == rounds[original], rounds
        assert not errors, errors
        print('Reconnect restored the guest wingman to the same live round.')
    except Exception:
        print('Guest connection failure', rounds, errors, guest.locator('#link-status').all_text_contents(), flush=True)
        Path('screenshots').mkdir(exist_ok=True)
        guest.screenshot(path='screenshots/arena-disconnect-failure.jpg', quality=92)
        raise
    finally:
        guest.close()
        host.close()


if __name__ == '__main__':
    expect.set_options(timeout=45000)
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=[
            '--enable-unsafe-swiftshader', '--mute-audio', '--disable-renderer-backgrounding',
            '--disable-background-timer-throttling'])
        try:
            check(browser)
        finally:
            browser.close()
