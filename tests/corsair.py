"""Two pilots, normal inputs, no injected game state. Optional short live check."""
import argparse,json,os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from flight_menu import choose_sortie

parser=argparse.ArgumentParser()
parser.add_argument('--live',action='store_true')
parser.add_argument('--aircraft',choices=['corsair','zero','mustang','mitchell'],default='corsair')
args=parser.parse_args()
plane=args.aircraft
label,tip,expected={
    'zero': ('A6M Zero','Tight turns',[.38,4.96]),
    'corsair': ('F4U Corsair','Fast and heavy',[5.44,5.94,6.44]),
    'mitchell': ('B-25 Mitchell','Twin-engine bomber',[1.0]),
    'mustang': ('P-51 Mustang','High-speed escort',[4.72,5.22,5.72]),
}[plane]
ports=2*len(expected)
url='https://mayday-pacific.fly.dev' if args.live else os.environ['GAME_URL']
expect.set_options(timeout=35000)
Path('screenshots').mkdir(exist_ok=True)
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader','--mute-audio'])
    errors=[]
    shots=[]
    models=[]
    gear={'snap':[], 'wing':[]}
    def capture(raw):
        if not isinstance(raw,str):return
        msg=json.loads(raw)
        if msg.get('kind')=='flightShot':shots.append(msg['data']['shot'])
        if msg.get('t') in gear and len(msg.get('s',[]))>13:gear[msg['t']].append(msg['s'][13])
        if msg.get('t')=='snap':models.append(msg.get('x',{}).get('fighter'))
    host=browser.new_page(viewport=dict(width=1280,height=720))
    wing=browser.new_page(viewport=dict(width=915,height=360),has_touch=True)
    for page in (host,wing):
        page.on('pageerror',lambda err:errors.append(str(err)))
    host.on('websocket',lambda ws:ws.on('framereceived',capture))
    wing.on('websocket',lambda ws:ws.on('framereceived',capture))
    host.goto(url+'/?host=1')
    expect(host.locator('#link-room-code')).to_be_visible()
    wing.goto(url+'/?crew=1&code='+host.locator('#link-room-code').inner_text())
    wing.click('[data-station=wingman]')
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
    host.click('#link-back')
    choose_sortie(host, 'free')
    host.select_option('#pacific-plane',plane)
    expect(host.locator('#aircraft-brief')).to_contain_text(tip)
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
    assert all(abs(a-b)<.65 for a,b in zip(spans,expected)),shots[:ports]
    assert spans==sorted(spans),spans
    host.keyboard.press('v')
    expect(host.locator('#btn-hud-cam')).to_contain_text('FPV')
    host.wait_for_timeout(350)
    host.screenshot(path=f'screenshots/{plane}-cockpit.jpg')
    assert host.evaluate("document.querySelector('#run-guide').getBoundingClientRect().top>=document.querySelector('#voice-toggle').getBoundingClientRect().bottom")
    host.keyboard.press('v')
    host.keyboard.press('g')
    wing.tap('#btn-hud-gear')
    expect(host.locator('#btn-hud-gear')).to_have_attribute('data-state','DOWN')
    for _ in range(80):
        if all(1 in readings for readings in gear.values()):break
        host.wait_for_timeout(100)
    for source,readings in gear.items():
        assert 0 in readings and 1 in readings and any(0<x<1 for x in readings),(source,readings)
    host.screenshot(path=f'screenshots/{plane}-gear.jpg')
    wing.tap('#btn-hud-bomb')
    expect(wing.locator('#btn-hud-bomb')).to_be_disabled()
    print(f'Shared {label}, {ports} gun ports, cockpit, two-way gear travel and wing bomb passed')
    if not args.live:
        wing.close()
        expect(host.locator('#link-roster')).not_to_contain_text('1 wingman')
        host.click('#btn-hud-lobby')
        choose_sortie(host, 'tasman')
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
