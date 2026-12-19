"""Two pilots, normal inputs, no injected game state. Optional short live check."""
import argparse,json,os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

parser=argparse.ArgumentParser()
parser.add_argument('--live',action='store_true')
parser.add_argument('--aircraft',choices=['corsair','zero'],default='corsair')
args=parser.parse_args()
plane=args.aircraft
label,ports=('A6M Zero',4) if plane=='zero' else ('F4U Corsair',6)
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
    host.select_option('#pacific-plane',plane)
    expect(host.locator('#aircraft-brief')).to_contain_text('Tight turns' if plane=='zero' else 'Fast and heavy')
    expect(wing.locator('#link-plan')).to_contain_text(label)
    expect(wing.locator('#link-wing-kit')).to_be_hidden()
    host.click('#btn-run')
    for page in (host,wing):
        expect(page.locator('#btn-hud-gear')).to_have_attribute('data-state','UP')
        expect(page.locator('#btn-hud-bomb')).to_be_enabled()
    host.bring_to_front()
    host.wait_for_timeout(500)
    host.screenshot(path=f'screenshots/{plane}-chase.jpg')
    assert plane in models,models[-3:]
    host.keyboard.down('Space')
    for _ in range(40):
        if len(shots)>=ports:break
        host.wait_for_timeout(100)
    host.keyboard.up('Space')
    assert len(shots)>=ports and all(s[6]==250 for s in shots[:ports]),shots
    # World space includes wind drift between alternating shots.
    spans=[shots[i+1][0]-shots[i][0] for i in range(0,ports,2)]
    expected=[.38,4.96] if plane=='zero' else [5.44,5.94,6.44]
    assert all(abs(a-b)<.65 for a,b in zip(spans,expected)),shots[:ports]
    assert spans==sorted(spans),spans
    host.keyboard.press('v')
    expect(host.locator('#btn-hud-cam')).to_contain_text('FPV')
    host.wait_for_timeout(350)
    host.screenshot(path=f'screenshots/{plane}-cockpit.jpg')
    assert host.evaluate("document.querySelector('#run-guide').getBoundingClientRect().top>=document.querySelector('#voice-toggle').getBoundingClientRect().bottom")
    host.keyboard.press('v')
    host.keyboard.press('g')
    expect(host.locator('#btn-hud-gear')).to_have_attribute('data-state','DOWN')
    host.screenshot(path=f'screenshots/{plane}-gear.jpg')
    wing.tap('#btn-hud-bomb')
    expect(wing.locator('#btn-hud-bomb')).to_be_disabled()
    print(f'Shared {label}, {ports} gun ports, cockpit, retractable gear and wing bomb passed')
    if not args.live:
        wing.close()
        expect(host.locator('#link-roster')).not_to_contain_text('1 wingman')
        host.click('#btn-hud-lobby')
        host.click('[data-sortie=tasman]')
        host.select_option('#nz-plane',plane)
        host.select_option('#nz-start','runway')
        host.click('#btn-run')
        expect(host.locator('#hud-mission-pill')).to_contain_text(label.upper())
        expect(host.locator('#btn-hud-gear')).to_be_disabled()
        host.wait_for_timeout(800)
        host.screenshot(path=f'screenshots/{plane}-runway.jpg')
        print('NZMK runway start with gear interlock passed')
    assert not errors,errors
    browser.close()
