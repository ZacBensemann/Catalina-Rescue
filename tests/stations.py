"""Live desktop crew controls and compact layouts against the local game."""
from flight_menu import choose_sortie
from playwright.sync_api import sync_playwright,expect
from pathlib import Path
import json,os
from urllib.parse import urlparse

url=os.getenv('GAME_URL','http://127.0.0.1:4173').rstrip('/')
if urlparse(url).hostname not in ('127.0.0.1','localhost','::1'):
    raise ValueError('Use the isolated local hosted game for crew feedback fixtures')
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
    counters=[]
    def instruments(frame):
        if isinstance(frame,str) and '"instruments"' in frame:
            msg=json.loads(frame)
            if msg.get('kind')=='instruments':
                counters.append(msg['data'].get('gunHits'))
    crew.on('websocket',lambda ws:ws.on('framereceived',instruments))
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
    choose_sortie(host, 'free')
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
    # Free Flight has no target to hit. First verify the unmodified pilot
    # stream, then vary only its counter through the actual local relay.
    marker=crew.locator('#crew-gun-hit')
    expect(marker).to_have_text('HIT')
    expect(marker).to_be_hidden()
    assert counters and counters[-1]==0,counters[-5:]
    marker.evaluate("""el => {
        window.hitPulses = 0;
        new MutationObserver(() => {
            if (!el.hidden) window.hitPulses++;
        }).observe(el,{attributeFilter:['hidden']});
    }""")
    host.evaluate("""() => {
        const send=WebSocket.prototype.send;
        window.fixtureHits=1;
        WebSocket.prototype.send=function(raw){
            if(typeof raw==='string' && raw.includes('"instruments"')){
                const packet=JSON.parse(raw);
                if(packet.kind==='instruments' && Number.isInteger(packet.data.gunHits)){
                    packet.data.gunHits=window.fixtureHits;
                    raw=JSON.stringify(packet);
                }
            }
            return send.call(this,raw);
        };
    }""")
    marker.wait_for(state='visible',timeout=5000)
    marker.wait_for(state='hidden',timeout=2000)
    assert counters[-1]==1,counters[-5:]
    def verify_trigger(firing):
        expect(status).to_have_attribute('data-state','firing' if firing else 'ready')
        # Require fresh outgoing inputs, not just the on-screen indicator.
        first=len(inputs)
        crew.wait_for_timeout(200)
        packets=inputs[first:]
        assert packets and all(bool(g[2]&1)==firing for g in packets),packets
        return packets[-1]

    crew.mouse.down()
    try:
        verify_trigger(True)
        crew.evaluate("window.dispatchEvent(new Event('blur'))")
        verify_trigger(False)
    finally:
        crew.mouse.up()
    sight=crew.locator('#link-pad')
    button=crew.locator('[data-action=fire]')
    for target in [sight,button]:
        target.hover()
        crew.mouse.down(button='right')
        try:
            verify_trigger(False)
        finally:
            crew.mouse.up(button='right')
    sight.focus()
    crew.keyboard.press('Home')
    assert verify_trigger(False)[:2]==[0,0]
    crew.keyboard.press('ArrowUp')
    crew.keyboard.press('ArrowLeft')
    crew.keyboard.down('Space')
    try:
        x,y,_=verify_trigger(True)
        assert -.1<x<0 and 0<y<.1,(x,y)
    finally:
        crew.keyboard.up('Space')
    verify_trigger(False)
    crew.keyboard.down('Space')
    try:
        verify_trigger(True)
        button.focus()
        verify_trigger(False)
    finally:
        crew.keyboard.up('Space')
    # Keep Enter held across the round trip. Rejoining the gunner station
    # must start centered and idle before the original key is released.
    crew.keyboard.down('Enter')
    try:
        verify_trigger(True)
        assert crew.evaluate('window.hitPulses')==1,'Repeated totals replayed HIT'
        host.evaluate('window.fixtureHits=2')
        marker.wait_for(state='visible',timeout=5000)
        assert counters[-1]==2,counters[-5:]
        crew.keyboard.press('o')
        expect(crew.locator('#link-ops')).to_be_visible()
        expect(status).to_be_hidden()
        # The marker itself must be cleared, even if its parent is hidden.
        assert marker.evaluate('el => el.hidden'),'Gunner HIT persisted into Operations'
        host.evaluate('window.fixtureHits=3')
        expect(crew.locator('#link-view')).to_have_value('below')
        # Wait for the next actual instrument frame, including any queued
        # gunner packet from just before the seat handover.
        for _ in range(30):
            if counters[-1] is None:break
            crew.wait_for_timeout(100)
        assert counters[-1] is None,'Operations received gunner feedback'
        crew.click('#link-swap')
        expect(crew.locator('#link-gunner')).to_be_visible()
        expect(crew.locator('#link-view')).to_have_value('nose')
        assert verify_trigger(False)[:2]==[0,0]
    finally:
        crew.keyboard.up('Enter')
    verify_trigger(False)
    expect(marker).to_be_hidden()
    for _ in range(30):
        if counters[-1]==3:break
        crew.wait_for_timeout(100)
    assert counters[-1]==3,counters[-5:]
    assert crew.evaluate('window.hitPulses')==2,'A hit from before rejoining was replayed'
    print('Pilot hit counter, pulse expiry, seat transfer and silent rejoin passed')
    print('Secondary buttons, blur, keyboard aim/fire, focus loss and held-trigger transfer passed')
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
            stray=dict(id=3,x=pad['x']+.74*pad['width'],y=pad['y']+.68*pad['height'])
            session.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[aim]))
            try:
                crew.wait_for_timeout(200)
                assert inputs[-1][0]<-.3 and inputs[-1][1]>.2 and not inputs[-1][2],inputs[-1]
                session.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[aim,fire]))
                expect(status).to_have_attribute('data-state','firing')
                crew.wait_for_timeout(200)
                assert inputs[-1][0]<-.3 and inputs[-1][1]>.2 and inputs[-1][2]&1,inputs[-1]
                crew.screenshot(path='screenshots/touch-gunner-firing.jpg')
                original=inputs[-1][:2]
                session.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[aim,fire,stray]))
                assert verify_trigger(True)[:2]==original
                stray['x']-=pad['width']*.1
                session.send('Input.dispatchTouchEvent',dict(type='touchMove',touchPoints=[aim,fire,stray]))
                assert verify_trigger(True)[:2]==original
                aim['x']+=pad['width']*.35
                session.send('Input.dispatchTouchEvent',dict(type='touchMove',touchPoints=[aim,fire,stray]))
                assert verify_trigger(True)[0]>.15
                session.send('Input.dispatchTouchEvent',dict(type='touchCancel',touchPoints=[]))
                verify_trigger(False)
                # A fresh press after cancellation must remain usable.
                session.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[fire]))
                verify_trigger(True)
            finally:
                session.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
                session.detach()
            expect(status).to_have_attribute('data-state','ready')
            crew.wait_for_timeout(200)
            assert not inputs[-1][2],inputs[-1]
            print('Touch aim ownership, separate trigger, stray finger, cancellation and release passed')
        if w==390:
            crew.screenshot(path='screenshots/portrait-gunner.jpg')
    crew.keyboard.press('Escape')
    expect(crew.locator('#link-room-code')).to_be_visible()
    assert not errors,errors
    print('Fullscreen, mouse aim/fire/release, in-flight transfers and compact controls passed')
    browser.close()
