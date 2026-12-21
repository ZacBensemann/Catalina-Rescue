'''Check real lead and wingman navigation with no game-state injection.'''
import argparse, os, json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from flight_menu import choose_sortie

parser=argparse.ArgumentParser()
parser.add_argument('--live',action='store_true')
parser.add_argument('--recon',action='store_true')
parser.add_argument('--radar',action='store_true')
args=parser.parse_args()
url='https://mayday-pacific.fly.dev' if args.live else os.environ['GAME_URL']
expect.set_options(timeout=30000)
Path('screenshots').mkdir(exist_ok=True)
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader','--mute-audio'])
    lead=browser.new_page(viewport={'width':1280,'height':720})
    wing=browser.new_page(viewport={'width':915,'height':360},has_touch=True)
    errors=[]
    frames=[]
    received=[]
    def capture(raw):
        if not isinstance(raw,str):return
        msg=json.loads(raw)
        if msg.get('t')=='snap':frames.append(msg)
    for page in (lead,wing):
        page.on('pageerror',lambda e:errors.append(str(e)))
    def observe(raw):
        if isinstance(raw,str):
            packet=json.loads(raw)
            if packet.get('t')=='snap' and packet.get('x',{}).get('sunkBoats'):
                received.append(packet['x']['sunkBoats'])
    wing.on('websocket',lambda ws:ws.on('framereceived',observe))
    lead.on('websocket',lambda ws:ws.on('framesent',capture))
    lead.goto(url+'/?host=1')
    expect(lead.locator('#link-room-code')).to_be_visible()
    wing.goto(url+'/?crew=1&code='+lead.locator('#link-room-code').inner_text())
    wing.click('[data-station=wingman]')
    expect(lead.locator('#link-count')).to_have_text('2 / 2 READY')
    lead.click('#link-back')
    choose_sortie(lead, 'free')
    lead.select_option('#pacific-plane','mitchell')
    lead.select_option('#naval-count','breakwater')
    expect(wing.locator('#link-plan')).to_contain_text('Breakwater')
    lead.screenshot(path='screenshots/breakwater-menu.jpg')
    lead.bring_to_front()
    lead.click('#btn-run')
    expect(lead.locator('#hud-mission-pill')).to_contain_text('BREAKWATER')
    expect(lead.locator('#run-guide')).to_contain_text('Sink a gunboat')
    if not args.recon:
        lead.wait_for_function("document.querySelector('#run-guide').textContent.includes('DROP NOW')",timeout=25000)
        assert frames and frames[-1]['x']['breakwater']['stage']=='opening'
        lead.click('#btn-hud-bomb')
        print('Release',frames[-1]['m'],frames[-1]['s'][:3],frames[-1]['s'][7:10])
    for page in (lead,wing):
        expect(page.locator('#hud-mission-pill')).to_contain_text('BREAKWATER')
    lead.screenshot(path='screenshots/breakwater-lead.jpg')
    wing.screenshot(path='screenshots/breakwater-wing.jpg')
    for _ in range(900):
        if frames[-1]['x']['breakwater']['stage']!='opening' or frames[-1]['m'][0]!=0:break
        lead.wait_for_timeout(100)
    route='RECON' if args.recon else 'STRIKE'
    print('Result',frames[-1]['m'],frames[-1]['x']['breakwater'])
    for page in (lead,wing):
        expect(page.locator('#hud-mission-pill')).to_contain_text(route,timeout=5000)
        expect(page.locator('#run-guide')).to_contain_text(route.title())
    if not args.recon:
        for _ in range(50):
            if len(received)>2:break
            wing.wait_for_timeout(100)
        assert len(received)>2 and received[0]==received[-1] and len(received[0])==1,received[-1:]
        assert received[0][0][0]=='gunboat-1' and len(received[0][0])==5
    lead.screenshot(path='screenshots/breakwater-'+route.lower()+'.jpg')
    if args.radar:
        lead.wait_for_function("document.querySelector('#run-guide').textContent.includes('DROP NOW · Coastal radar')",timeout=22000)
        lead.click('#btn-hud-bomb')
        print('Radar release',frames[-1]['m'],frames[-1]['s'][:3],frames[-1]['s'][7:10])
        lead.screenshot(path='screenshots/radar-run.jpg')
        for _ in range(300):
            if frames[-1]['x']['breakwater']['radarHp']==0:break
            lead.wait_for_timeout(100)
        print('Radar result',frames[-1]['m'],frames[-1]['x']['breakwater'])
        for page in (lead,wing):
            expect(page.locator('#hud-mission-pill')).to_contain_text('RADAR OFF',timeout=5000)
        assert frames[-1]['x']['breakwater']['bonus']==600
        lead.screenshot(path='screenshots/radar-impact.jpg')
    assert not errors,errors
    print('Shared Breakwater orders passed',route)
    browser.close()
