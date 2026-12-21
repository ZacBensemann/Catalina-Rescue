"""Rescue observer and two-thumb pilot firing on the production listener."""
import json,os
from flight_menu import choose_sortie
from playwright.sync_api import sync_playwright,expect

url=os.environ.get('GAME_URL','http://127.0.0.1:4173').rstrip('/')
expect.set_options(timeout=30000)
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader'])
    host=browser.new_page(viewport=dict(width=740,height=305),has_touch=True,is_mobile=True)
    crew=browser.new_page()
    errors=[]
    shots=[]
    drops=[]
    for page in (host,crew):
        page.on('pageerror',lambda e:errors.append(str(e)))
    def capture(frame):
        msg=json.loads(frame)
        if msg.get('kind')=='flightBomb':drops.append(msg['data']['drop'])
        if msg.get('kind')=='flightShot':shots.append(msg['data'])
    crew.on('websocket',lambda ws:ws.on('framereceived',capture))
    host.goto(url+'/?host=1')
    expect(host.locator('#link-room-code')).to_be_visible()
    crew.goto(url+'/?crew=1&code='+host.locator('#link-room-code').inner_text())
    crew.click('[data-station=gunner]')
    expect(crew.locator('#link-ready')).to_have_attribute('aria-pressed','true')
    host.click('#link-back')
    choose_sortie(host, 'run')
    host.click('#btn-run')
    expect(crew.locator('#link-mouse')).to_contain_text('Guns safe')
    expect(crew.locator('[data-action=fire]')).to_be_hidden()
    expect(crew.locator('#link-video')).to_be_visible()
    expect(host.locator('#touch-fire')).to_be_hidden()
    host.click('#btn-hud-lobby')
    host.click('#pause-setup')
    crew.click('[data-station=wingman]')
    expect(host.locator('#link-roster')).to_contain_text('1 wingman')
    choose_sortie(host, 'free')
    host.click('#btn-run')
    expect(crew.locator('#hud-mission-pill')).to_contain_text('FREE FLIGHT')
    host.bring_to_front()
    expect(host.locator('#touch-fire')).to_be_in_viewport(ratio=1)
    expect(host.locator('#hud-reticle')).to_be_visible()
    cdp=host.context.new_cdp_session(host)
    def point(selector,i,offset=0):
        b=host.locator(selector).bounding_box()
        return dict(x=b['x']+b['width']/2+offset,y=b['y']+b['height']/2,id=i)
    stick=point('#touch-stick',1,9)
    fire=point('#touch-fire',2)
    cdp.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[stick,fire]))
    for _ in range(80):
        if len(shots)>=2:break
        host.wait_for_timeout(100)
    assert len(shots)>=2,shots
    assert host.locator('#touch-stick i').evaluate("e=>e.style.transform.includes('translate')")
    cdp.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
    host.wait_for_timeout(400)
    count=len(shots)
    host.wait_for_timeout(450)
    assert len(shots)==count
    host.set_viewport_size(dict(width=360,height=740))
    expect(host.locator('#touch-fire')).to_be_in_viewport(ratio=1)
    host.tap('#touch-flaps')
    expect(host.locator('#touch-flaps')).to_contain_text('50%')
    assert not errors,errors
    print('Unarmed rescue camera, simultaneous stick and replicated fire, release and portrait flaps passed')
    host.click('#btn-hud-lobby')
    host.click('#pause-setup')
    host.select_option('#pacific-plane','spitfire')
    host.select_option('#naval-count','3')
    host.select_option('#pacific-map','reach')
    host.click('#btn-run')
    for page in (host,crew):
        expect(page.locator('#btn-hud-gear')).to_be_visible()
        expect(page.locator('#hud-mission-pill')).to_contain_text('3 NAVAL')
    crew.bring_to_front()
    crew.click('#btn-hud-bomb')
    expect(crew.locator('#btn-hud-bomb')).to_be_disabled()
    for _ in range(70):
        if drops:break
        crew.wait_for_timeout(100)
    assert len(drops)==1 and len(drops[0])==6,drops
    host.bring_to_front()
    host.tap('#btn-hud-bomb')
    expect(host.locator('#btn-hud-bomb')).to_be_disabled()
    for _ in range(70):
        if len(drops)==2:break
        host.wait_for_timeout(100)
    assert len(drops)==2,drops
    assert not errors,errors
    print('Shared Spitfires and two-way bomb releases passed')
    browser.close()
