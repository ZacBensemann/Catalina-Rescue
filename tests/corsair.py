"""Two pilots, normal inputs, no injected game state. Optional short live check."""
import argparse,json,os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

parser=argparse.ArgumentParser()
parser.add_argument('--live',action='store_true')
args=parser.parse_args()
url='https://mayday-pacific.fly.dev' if args.live else os.environ['GAME_URL']
expect.set_options(timeout=35000)
Path('screenshots').mkdir(exist_ok=True)
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader','--mute-audio'])
    errors=[]
    shots=[]
    models=[]
    def capture(raw):
        if not isinstance(raw,str):return
        msg=json.loads(raw)
        if msg.get('kind')=='flightShot':shots.append(msg['data']['shot'])
        if msg.get('t')=='snap':models.append(msg.get('x',{}).get('fighter'))
    host=browser.new_page(viewport=dict(width=1280,height=720))
    wing=browser.new_page(viewport=dict(width=915,height=360),has_touch=True)
    for page in (host,wing):
        page.on('pageerror',lambda err:errors.append(str(err)))
    wing.on('websocket',lambda ws:ws.on('framereceived',capture))
    host.goto(url+'/?host=1')
    expect(host.locator('#link-room-code')).to_be_visible()
    wing.goto(url+'/?crew=1&code='+host.locator('#link-room-code').inner_text())
    wing.click('[data-station=wingman]')
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
    host.click('#link-back')
    host.click('[data-sortie=free]')
    host.select_option('#pacific-plane','corsair')
    expect(wing.locator('#link-plan')).to_contain_text('F4U Corsair')
    expect(wing.locator('#link-wing-kit')).to_be_hidden()
    host.click('#btn-run')
    for page in (host,wing):
        expect(page.locator('#btn-hud-gear')).to_have_attribute('data-state','UP')
        expect(page.locator('#btn-hud-bomb')).to_be_enabled()
    host.bring_to_front()
    host.wait_for_timeout(500)
    host.screenshot(path='screenshots/corsair-chase.jpg')
    assert 'corsair' in models,models[-3:]
    host.keyboard.down('Space')
    for _ in range(40):
        if len(shots)>=6:break
        host.wait_for_timeout(100)
    host.keyboard.up('Space')
    assert len(shots)>=6 and all(s[6]==250 for s in shots[:6]),shots
    assert len(set(round(abs(s[0]),1) for s in shots[:6]))>=3,shots[:6]
    host.keyboard.press('v')
    expect(host.locator('#btn-hud-cam')).to_contain_text('FPV')
    host.wait_for_timeout(350)
    host.screenshot(path='screenshots/corsair-cockpit.jpg')
    assert host.evaluate("document.querySelector('#run-guide').getBoundingClientRect().top>=document.querySelector('#voice-toggle').getBoundingClientRect().bottom")
    host.keyboard.press('v')
    host.keyboard.press('g')
    expect(host.locator('#btn-hud-gear')).to_have_attribute('data-state','DOWN')
    host.screenshot(path='screenshots/corsair-gear.jpg')
    wing.tap('#btn-hud-bomb')
    expect(wing.locator('#btn-hud-bomb')).to_be_disabled()
    print('Shared Corsair, six gun ports, cockpit, retractable gear and wing bomb passed')
    if not args.live:
        wing.close()
        expect(host.locator('#link-roster')).not_to_contain_text('1 wingman')
        host.click('#btn-hud-lobby')
        host.click('[data-sortie=tasman]')
        host.select_option('#nz-plane','corsair')
        host.select_option('#nz-start','runway')
        host.click('#btn-run')
        expect(host.locator('#hud-mission-pill')).to_contain_text('F4U CORSAIR')
        expect(host.locator('#btn-hud-gear')).to_be_disabled()
        host.wait_for_timeout(800)
        host.screenshot(path='screenshots/corsair-runway.jpg')
        print('NZMK runway start with gear interlock passed')
    assert not errors,errors
    browser.close()
