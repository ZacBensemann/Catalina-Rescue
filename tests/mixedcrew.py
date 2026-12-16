"""Exercise one lead, two controllers and a separate pilot in the same LAN room."""
from playwright.sync_api import sync_playwright, expect

URL = 'http://127.0.0.1:4173/'
expect.set_options(timeout=30000)

with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader'])
    errors = []
    phone_frames = []
    def record(frame):
        if isinstance(frame,str):
            import json
            phone_frames.append(json.loads(frame).get("t"))

    def open_game(query=''):
        page = browser.new_page(viewport={'width':1024, 'height':720})
        page.on('pageerror', lambda error: errors.append(str(error)))
        if 'crew=1' in query:
            page.on("websocket",lambda ws: ws.on("framereceived",record))
        page.goto(URL + query)
        return page

    host = open_game('?host=1')
    expect(host.locator('#link-room-code')).to_be_visible()
    code = host.locator('#link-room-code').inner_text()
    pilots = '[data-station=wingman]'
    for role in ['gunner', 'ops']:
        remote = open_game('?crew=1&code=' + code)
        expect(remote.locator('#link-' + role)).to_be_visible()
        expect(remote.locator(pilots)).to_be_hidden()
    wing = open_game()
    wing.click('#crew-link-open')
    wing.fill('#link-code', code)
    wing.click('#link-join')
    wing.click(pilots)
    expect(host.locator('#link-roster')).to_have_text('Pilot · Gunner · Operations · 1 wingman')
    wing.click('#link-dispatch')
    expect(wing.locator('#crew-link')).to_be_hidden()
    expect(wing.locator('#crew-link-open')).to_contain_text(code)
    host.click('#link-back')
    host.click('[data-sortie=dogfight]')
    host.click('#btn-run')
    wing.click('#crew-link-open')
    expect(wing.locator('#link-sortie')).to_contain_text('Dogfight')
    expect(wing.locator(pilots)).to_have_attribute('aria-pressed', 'true')
    wing.click('#link-dispatch')
    wing.click('[data-sortie=dogfight]')
    wing.click('#btn-run')
    for page in [host,wing]:
        expect(page.locator('#hud-mission-pill')).to_contain_text('2 ALLIED')
    wing.screenshot(path='screenshots/wingman.jpg')
    print('Lead and Wingman both see two allied aircraft')
    host.click('#btn-hud-lobby')
    hold=wing.locator('#formation-hold')
    expect(hold).to_contain_text('Lead paused')
    frozen=wing.locator('#hud-alt').inner_text()
    wing.wait_for_timeout(650)
    assert wing.locator('#hud-alt').inner_text()==frozen
    host.click('.resume-note')
    expect(hold).to_be_hidden()
    expect(wing.locator('#hud-mission-pill')).to_contain_text('2 ALLIED')
    print('Lead pause and touch resume passed')
    wing.keyboard.press('Escape')
    wing.click('#crew-link-open')
    wing.click('#link-leave')
    expect(remote.locator('#link-roster')).to_have_text('Pilot · Gunner · Operations')
    assert 'evt' in phone_frames and not {'snap','wing'}.intersection(phone_frames),phone_frames[-20:]
    assert not errors, errors
    print('Wingman claim, mixed seats, linked lobby, lead sortie and departure passed')
    browser.close()
