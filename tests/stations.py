"""Live desktop crew controls and compact layouts against the local game."""
from playwright.sync_api import sync_playwright,expect
from pathlib import Path
import json,os

url=os.getenv('GAME_URL','http://127.0.0.1:4173').rstrip('/')
expect.set_options(timeout=20000)
Path('screenshots').mkdir(exist_ok=True)
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader'])
    host=browser.new_page()
    crew=browser.new_page(viewport={'width':1280,'height':720},has_touch=True)
    errors=[]
    for page in (host,crew):
        page.on('pageerror',lambda e:errors.append(str(e)))
    inputs=[]
    displayed=[]
    def capture(frame):
        msg=json.loads(frame)
        if msg.get('kind')=='stationDisplayed':displayed.append(msg['data']['stamp'])
        if msg.get('t')=='input' and 'g' in msg:inputs.append(msg['g'])
    crew.on('websocket',lambda ws:ws.on('framesent',capture))
    # Suppress only display feedback to exercise the stalled viewer fallback.
    crew.add_init_script("""
      const send = WebSocket.prototype.send;
      WebSocket.prototype.send = function(data) {
        if (window.blockFeedback && typeof data === 'string' && data.includes('stationDisplayed')) return;
        return send.call(this, data);
      };
    """)
    host.goto(url+'/?host=1')
    expect(host.locator('#link-room-code')).to_be_visible()
    crew.goto(url+'/?crew=1&code='+host.locator('#link-room-code').inner_text())
    crew.click('[data-station=gunner]')
    expect(host.locator('#link-names')).not_to_contain_text('Waiting')
    host.click('#link-back')
    host.click('[data-sortie=free]')
    host.click('#btn-run')
    crew.bring_to_front()
    crew.wait_for_function("document.querySelector('#link-video').naturalWidth===512")
    crew.check('#link-saver')
    crew.wait_for_function("document.querySelector('#link-video').naturalWidth===320")
    expect(crew.locator('#link-latency')).to_contain_text('Camera round trip')
    expect(crew.locator('#link-latency')).to_contain_text('320×180')
    crew.uncheck('#link-saver')
    crew.wait_for_function("document.querySelector('#link-video').naturalWidth===512")
    print('Live data saver, camera round trip and return to automatic quality passed')
    crew.evaluate('window.blockFeedback = true')
    crew.wait_for_function("document.querySelector('#link-video').naturalWidth===320")
    crew.evaluate('window.blockFeedback = false')
    crew.wait_for_timeout(1000)
    assert displayed, 'Missing camera display feedback'
    crew.click('#link-screen')
    crew.wait_for_function("document.fullscreenElement?.id==='link-remote'")
    expect(crew.locator('#link-swap')).to_be_visible()
    box=crew.locator('#link-pad').bounding_box()
    assert box['width']>850,box
    crew.mouse.move(box['x']+.76*box['width'],box['y']+.25*box['height'])
    status=crew.locator('#gun-status')
    expect(status).to_have_attribute('data-state','ready')
    crew.wait_for_timeout(160)
    assert inputs[-1][0]>.45 and inputs[-1][1]>.4 and not inputs[-1][2],inputs[-1]
    crew.mouse.down()
    expect(status).to_have_attribute('data-state','firing')
    crew.wait_for_timeout(260)
    assert inputs[-1][2]&1
    crew.mouse.up()
    expect(status).to_have_attribute('data-state','ready')
    crew.wait_for_timeout(150)
    assert not inputs[-1][2]
    crew.screenshot(path='screenshots/desktop-gunner.jpg')
    crew.keyboard.press('o')
    expect(crew.locator('#link-ops')).to_be_visible()
    expect(status).to_be_hidden()
    expect(crew.locator('#link-view')).to_have_value('below')
    crew.click('#link-swap')
    expect(crew.locator('#link-gunner')).to_be_visible()
    expect(crew.locator('#link-view')).to_have_value('nose')
    crew.click('#link-screen')
    crew.wait_for_function('!document.fullscreenElement')
    for w,h in [(844,390),(740,305),(390,740)]:
        crew.set_viewport_size({'width':w,'height':h})
        crew.wait_for_timeout(150)
        for selector in ['#link-screen','#link-focus','#link-swap','#link-pad','[data-action=fire]','#gun-status']:
            box=crew.locator(selector).bounding_box()
            assert box and box['x']>=0 and box['y']>=0 and box['x']+box['width']<=w and box['y']+box['height']<=h,(w,h,selector,box)
        if w==740:
            # A finger on the sight aims without firing. A second finger on
            # the trigger must keep the aim while sending live fire packets.
            session=crew.context.new_cdp_session(crew)
            pad=crew.locator('#link-pad').bounding_box()
            trigger=crew.locator('[data-action=fire]').bounding_box()
            aim=dict(id=1,x=pad['x']+.28*pad['width'],y=pad['y']+.32*pad['height'])
            fire=dict(id=2,x=trigger['x']+trigger['width']/2,y=trigger['y']+trigger['height']/2)
            session.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[aim]))
            try:
                crew.wait_for_timeout(200)
                assert inputs[-1][0]<-.3 and inputs[-1][1]>.2 and not inputs[-1][2],inputs[-1]
                session.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[aim,fire]))
                expect(status).to_have_attribute('data-state','firing')
                crew.wait_for_timeout(200)
                assert inputs[-1][0]<-.3 and inputs[-1][1]>.2 and inputs[-1][2]&1,inputs[-1]
                crew.screenshot(path='screenshots/touch-gunner-firing.jpg')
            finally:
                session.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
                session.detach()
            expect(status).to_have_attribute('data-state','ready')
            crew.wait_for_timeout(200)
            assert not inputs[-1][2],inputs[-1]
            print('Touch aim, separate trigger and release verified on outgoing crew inputs')
        if w==390:
            crew.screenshot(path='screenshots/portrait-gunner.jpg')
    crew.keyboard.press('Escape')
    expect(crew.locator('#link-room-code')).to_be_visible()
    assert not errors,errors
    print('Fullscreen, mouse aim/fire/release, in-flight transfers and compact controls passed')
    browser.close()
