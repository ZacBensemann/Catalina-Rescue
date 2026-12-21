"""Run against Vite on 8431 and the LAN relay on 5174. Requires Edge and Python Playwright."""
from playwright.sync_api import sync_playwright, expect
from flight_menu import choose_sortie

URL = 'http://127.0.0.1:8431'

errors = []

with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader'])
    def device(width, height, touch):
        page = browser.new_context(viewport={'width':width, 'height':height}, has_touch=touch, is_mobile=touch).new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(URL + ('/?crew=1' if touch else '/'))
        page.evaluate("""async () => {
          window.net = (await import('/src/net/MultiplayerClient.ts')).multiplayer;
        }""")
        return page

    def join(page, code):
        page.fill('#link-code',code)
        page.tap('#link-join')
        expect(page.locator('#link-room-code')).to_have_text(code)

    host = device(1280,720,False)
    host.click('#crew-link-open')
    host.click('#link-host')
    assert len(host.context.pages)==1
    expect(host.locator('#link-room-code')).to_be_visible()
    code = host.locator('#link-room-code').inner_text()
    assert len(code) == 5 and code.isdigit()
    host.click('#link-back')
    phone = device(390,844,True)
    join(phone,code)
    phone.tap('[data-station=ops]')
    expect(phone.locator('#link-ops')).to_be_visible()
    tablet = device(844,390,True)
    join(tablet,code)
    expect(tablet.locator('#link-pad')).to_be_visible()
    tablet.tap('[data-station=gunner]')
    expect(tablet.locator('[data-station=ops]')).to_be_disabled()
    choose_sortie(host, 'run')
    host.click('#btn-run')
    expect(phone.locator('#link-instruments')).to_contain_text(' kt',timeout=30000)
    expect(tablet.locator('#link-objective')).to_contain_text(' m')
    expect(tablet.locator('[data-action=fire]')).to_be_hidden()
    host.keyboard.press('Escape')
    choose_sortie(host, 'free')
    host.click('#btn-run')
    expect(tablet.locator('[data-action=fire]')).to_be_visible()
    host.keyboard.press('Escape')
    tablet.tap('#link-pad',position={'x':25,'y':25})
    host.wait_for_function('net.getLatestRemoteInputs().gunner?.input.aimX < -0.2')
    for page, role, action in [(phone,'ops','interact'),(phone,'ops','repair'),(tablet,'gunner','fire')]:
        button = page.locator(f'[data-action={action}]')
        button.scroll_into_view_if_needed()
        rect = button.bounding_box()
        page.mouse.move(rect['x']+20,rect['y']+20)
        page.mouse.down()
        value = f'net.getLatestRemoteInputs().{role}?.input.{action}'
        host.wait_for_function(value,timeout=3000)
        page.mouse.up()
        host.wait_for_function(value+' === false',timeout=3000)
    phone.tap('#link-leave')
    host.wait_for_function('net.room.seats.ops === null')
    phone.tap('#link-retry')
    expect(phone.locator('#link-ops')).to_be_visible()
    host.click('#crew-link-open')
    host.click('#link-leave')
    expect(phone.locator('#link-status')).to_contain_text('closed')
    expect(tablet.locator('#link-status')).to_contain_text('closed')
    assert not errors, errors
    print('Host, touch seat assignment, telemetry, control press/release, reconnect and room close passed')
    browser.close()
