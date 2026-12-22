"""Guest launch kit recovery. Set GAME_URL to a local hosted build."""
import json
import os
import re

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use a loopback relay')
expect.set_options(timeout=15000)


class GuestLink:
    """Delay selected room confirmations and drop individual guest edits."""
    def __init__(self):
        self.hold = 'mustang'
        self.drop = None
        self.held = []
        self.edits = []

    def route(self, socket):
        server = socket.connect_to_server()

        def receive(raw):
            if self.hold and isinstance(raw, str):
                packet = json.loads(raw)
                if packet.get('t') == 'room' and (self.held or any(
                        not p['host'] and p.get('arenaLoadout', {}).get('model') == self.hold
                        for p in packet['players'])):
                    self.held.append((socket, raw))
                    return
            socket.send(raw)

        def send(raw):
            if isinstance(raw, str):
                packet = json.loads(raw)
                if packet.get('t') == 'arenaLoadout':
                    self.edits.append((packet['model'], packet['weapon']))
                    if self.edits[-1] == self.drop:
                        self.drop = None
                        return
            server.send(raw)

        server.on_message(receive)
        socket.on_message(send)

    def release(self):
        assert self.held, 'No guest room confirmation was intercepted'
        self.hold = None
        for socket, raw in self.held:
            socket.send(raw)
        self.held.clear()


def touch_layout(page, width, height):
    page.set_viewport_size(dict(width=width, height=height))
    retry = page.locator('#link-kit-retry')
    retry.evaluate("el => el.scrollIntoView({block:'center'})")
    note = page.locator('#link-arena-note')
    for control in (note, retry):
        expect(control).to_be_in_viewport(ratio=.99)
        assert control.evaluate('el => el.scrollWidth <= el.clientWidth + 1'), (width, control)
    a, b = note.bounding_box(), retry.bounding_box()
    assert a['y'] + a['height'] <= b['y'] + 1 and b['height'] >= 44, (width, a, b)
    retry.tap(trial=True)


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--enable-unsafe-swiftshader', '--mute-audio', '--disable-renderer-backgrounding',
        '--disable-background-timer-throttling'])
    try:
        host = browser.new_page(viewport=dict(width=1440, height=900))
        guest = browser.new_page(viewport=dict(width=320, height=640), is_mobile=True, has_touch=True)
        errors = []
        for page in (host, guest):
            page.on('pageerror', lambda error: errors.append(str(error)))
        link = GuestLink()
        guest.route_web_socket(url.replace('http:', 'ws:') + '/**', link.route)
        host.goto(url)
        host.click('#group-multi')
        host.click('#list-multi [data-mode-choice=arena]')
        host.click('#btn-run')
        host.fill('#link-name', 'Kea')
        host.click('#link-host')
        code = host.locator('#link-room-code')
        expect(code).to_have_text(re.compile(r'^\d{5}$'))
        guest.goto(url + '/?crew=1&code=' + code.inner_text())
        guest.tap('[data-station=wingman]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        expect(guest.locator('#link-plan')).to_contain_text('Free-for-all')
        model = guest.locator('#link-arena-model')
        gun = guest.locator('#link-arena-weapon')
        note = guest.locator('#link-arena-note')
        retry = guest.locator('#link-kit-retry')
        own = '#link-names > .is-me [data-kit]'
        other = '#link-names > div:not(.is-me) [data-kit]'

        model.select_option('mustang')
        expect(note).to_contain_text('Waiting for room confirmation')
        expect(host.locator(other)).to_have_text('Mustang · Twin .50')
        expect(retry).to_be_visible()
        expect(note).to_contain_text('Unconfirmed. Room uses Catalina · Twin .50')
        expect(guest.locator(own)).to_have_text('Catalina · Twin .50')
        expect(model).to_have_value('mustang')
        touch_layout(guest, 320, 640)
        link.release()
        expect(retry).to_be_hidden()
        expect(guest.locator(own)).to_have_text('Mustang · Twin .50')
        expect(note).to_contain_text('First spawn')
        assert link.edits == [('mustang', 'fifty_cal')], link.edits
        print('Late room confirmation cleared the retry prompt without resending')

        link.drop = ('mustang', 'heavy')
        gun.select_option('heavy')
        expect(note).to_contain_text('Waiting for room confirmation')
        expect(retry).to_be_visible()
        expect(note).to_contain_text('Unconfirmed. Room uses Mustang · Twin .50')
        expect(host.locator(other)).to_have_text('Mustang · Twin .50')
        touch_layout(guest, 640, 320)
        expect(model).to_have_value('mustang')
        expect(gun).to_have_value('heavy')
        retry.tap()
        expect(retry).to_be_hidden()
        expect(note).to_contain_text('First spawn')
        assert link.edits == [('mustang', 'fifty_cal'), ('mustang', 'heavy'), ('mustang', 'heavy')], link.edits

        # A lost first edit must not hold up the actual confirmed choice.
        link.drop = ('zero', 'heavy')
        model.select_option('zero')
        model.select_option('corsair')
        expect(guest.locator(own)).to_have_text('Corsair · Heavy')
        expect(note).to_contain_text('First spawn', timeout=1000)
        assert link.drop is None

        # Reselect the last known kit after a timeout. The previous edit is
        # already on the host, so the guest must actually send the reversal.
        link.hold = 'spitfire'
        model.select_option('spitfire')
        expect(host.locator(other)).to_have_text('Spitfire · Heavy')
        expect(retry).to_be_visible()
        model.select_option('corsair')
        expect(host.locator(other)).to_have_text('Corsair · Heavy')
        link.release()
        expect(model).to_have_value('corsair')

        # The first Mustang echo matches the final draft, but the Zero echo
        # arrives after timeout and the final Mustang edit never reached the room.
        model.select_option('mustang')
        expect(guest.locator(own)).to_have_text('Mustang · Heavy')
        link.hold = 'zero'
        model.select_option('zero')
        expect(host.locator(other)).to_have_text('Zero · Heavy')
        link.drop = ('mustang', 'heavy')
        model.select_option('mustang')
        guest.wait_for_timeout(3250)
        assert link.drop is None
        link.release()
        expect(guest.locator(own)).to_have_text('Zero · Heavy')
        expect(model).to_have_value('mustang')
        expect(note).to_contain_text('Unconfirmed. Room uses Zero · Heavy')
        retry.tap()
        expect(retry).to_be_hidden()
        expect(note).to_contain_text('First spawn')
        print('A missing edit and late intermediate confirmations preserved the latest guest draft')
        for page, lead, wing in ((host, own, other), (guest, other, own)):
            expect(page.locator(lead)).to_have_text('Catalina · Twin .50')
            expect(page.locator(wing)).to_have_text('Mustang · Heavy')
        host.click('#link-back')
        host.click('#btn-run')
        for page, label in ((host, 'Catalina · Twin .50'), (guest, 'Mustang · Heavy')):
            expect(page.locator('#arena-kit-current')).to_have_text(label, timeout=45000)
            expect(page.locator('#arena-scores tbody tr:not([data-bot])')).to_have_count(2)
        assert not errors, errors
        print('Touch retry restored the guest selection on both rosters and first launches')
    finally:
        browser.close()
