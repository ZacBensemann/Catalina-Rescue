"""Exercise one lead, two controllers and a separate pilot in the same LAN room."""
import json, math, os, time
from flight_menu import choose_sortie
from playwright.sync_api import sync_playwright, expect

URL = os.getenv('GAME_URL','http://127.0.0.1:4173/').rstrip('/')+'/'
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
        if 'crew=1&code=' in query:
            page.on("websocket",lambda ws: ws.on("framereceived",record))
        page.goto(URL + query)
        return page

    host = open_game()
    host.click('#crew-link-open')
    host.fill('#link-name','Kea')
    host.click('#link-host')
    expect(host.locator('#link-room-code')).to_be_visible()
    code = host.locator('#link-room-code').inner_text()
    assert len(code)==5 and code.isdigit()
    pilots = '[data-station=wingman]'
    stations={}
    for role in ['gunner', 'ops']:
        remote = open_game('?crew=1&code=' + code)
        stations[role]=remote
        remote.set_viewport_size({'width':844,'height':390})
        expect(remote.locator('#link-' + role)).to_be_visible()
        expect(remote.locator(pilots)).to_be_visible()
    leads,guests,welcomes,events=[],[],[],[]
    def collect(frame,kind,store):
        msg=json.loads(frame)
        if msg['t']==kind:store.append(msg)
    def wait_for(page,condition):
        deadline=time.monotonic()+35
        while not condition() and time.monotonic()<deadline:page.wait_for_timeout(100)
        assert condition(), 'Expected formation snapshot missing'
    wing = open_game('?crew=1')
    def track(ws):
        ws.on('framereceived',lambda frame:collect(frame,'welcome',welcomes))
        ws.on('framereceived',lambda frame:collect(frame,'evt',events))
        ws.on('framereceived',lambda frame:collect(frame,'snap',leads))
        ws.on('framesent',lambda frame:collect(frame,'wing',guests))
    wing.on('websocket',track)
    wing.fill('#link-name','Tui')
    wing.fill('#link-code', code)
    host.click('#link-lock')
    expect(host.locator('#link-locked')).to_be_visible()
    expect(host.locator('#link-invite')).to_be_hidden()
    expect(remote.locator('#link-lock')).to_be_hidden()
    wing.click('#link-join')
    expect(wing.locator('#link-status')).to_contain_text('Room locked')
    expect(host.locator('#link-roster')).to_have_text('Pilot · Gunner · Operations')
    host.click('#link-lock')
    expect(host.locator('#link-invite')).to_be_visible()
    wing.click('#link-retry')
    print('Locked room refusal and invitation retry passed')
    wing.click(pilots)
    expect(host.locator('#link-names')).to_contain_text('Tui')
    expect(wing.locator('#link-names')).to_contain_text('Kea')
    expect(host.locator('#link-roster')).to_have_text('Pilot · Gunner · Operations · 1 wingman')
    expect(wing.locator('#link-ready')).to_have_attribute('aria-pressed','true')
    guest=stations['gunner']
    guest.click('#link-ready')
    guest.fill('#link-callsign','Fog')
    guest.click('#link-rename button')
    expect(host.locator('#link-names')).to_contain_text('Fog')
    expect(guest.locator('#link-ready')).to_have_attribute('aria-pressed','true')
    guest.click('#link-settings')
    expect(guest.locator('#fs-lead-weather')).to_contain_text('host')
    guest.click('#fs-close')
    guest.click('#link-bindings')
    expect(guest.locator('[data-bind-btn=throttleUp]')).to_be_visible()
    expect(guest.locator('[data-bind-combo=flapsDown]')).to_be_visible()
    guest.click('#remap-close')
    expect(guest.locator('#link-ready')).to_have_attribute('aria-pressed','true')
    print('QR guest rename, waiting-room settings and bindings passed')
    host.click('#link-back')
    host.click('#flight-settings-open')
    host.select_option('[name=weather]','tropical_squall')
    host.select_option('[name=timeRate]','0')
    host.locator('[name=minutes]').press('Home')
    host.locator('[name=windSpeed]').press('Home')
    host.click('#flight-settings button[type=submit]')
    choose_sortie(host, 'dogfight')
    host.select_option('#pacific-map','coral')
    host.select_option('#fighter-count','4')
    expect(host.locator('#dispatch-ready')).to_contain_text('Waiting for')
    for guest in (wing,stations['ops']):
        expect(guest.locator('#link-plan')).to_contain_text('Dogfight · Coral Crown · Co-op · 4 enemy AI')
    expect(wing.locator('#link-wing-kit')).to_be_visible()
    wing.select_option('#link-wing-kit','gunship')
    for page in (host,wing,remote):
        expect(page.locator('#link-names')).to_contain_text('PBY Gunship')
    expect(wing.locator('#link-ready')).to_have_attribute('aria-pressed','true')
    wing.select_option('#link-wing-kit','scout')
    expect(host.locator('#link-names')).to_contain_text('XP-44 Scout')
    host.select_option('#fight-rules','duel')
    expect(wing.locator('#link-wing-kit')).to_be_hidden()
    expect(wing.locator('#link-names')).not_to_contain_text('XP-44 Scout')
    expect(wing.locator('#link-names')).to_contain_text('Match rules')
    expect(wing.locator('#link-plan')).to_contain_text('Duel · 0 enemy AI')
    host.click('#btn-custom')
    expect(wing.locator('#link-plan')).to_contain_text('Custom mission')
    host.select_option('#sel-airframe',index=1)
    host.select_option('#sel-airframe',index=0)
    host.click('#btn-back')
    expect(wing.locator('#link-plan')).to_contain_text('Coral Crown · Duel · 0 enemy AI')
    expect(host.locator('#escort-count')).to_be_disabled()
    host.select_option('#fight-rules','coop')
    expect(wing.locator('#link-wing-kit')).to_have_value('scout')
    expect(host.locator('#link-names')).to_contain_text('XP-44 Scout')
    host.select_option('#fighter-count','4')
    host.click('#btn-run')
    expect(host.locator('#link-status')).to_contain_text('Waiting for')
    stations['ops'].click('#link-ready')
    expect(host.locator('#link-names')).not_to_contain_text('Waiting')
    host.click('#link-back')
    host.click('#btn-run')
    expect(wing.locator('#crew-link')).to_be_hidden()
    expect(stations['ops'].locator('#link-plan')).to_be_hidden()
    print('Host readiness, map, AI and rule previews passed')
    expect(wing.locator('#hud-mission-pill')).to_contain_text('2 ALLIED')
    assert len(leads[0]['e'])==4
    wait_for(wing,lambda:any(packet.get('a')=='scout' for packet in guests))
    print('Wing loadout synchronized, locked for duels and launched as Scout in co-op')
    for page in [host,wing]:
        expect(page.locator('.flight-map-bar span').first).to_have_text('CORAL')
    expect(remote.locator('#link-sortie')).to_contain_text('Coral Crown')
    print('Five-digit lobby, readiness gate and automatic wing launch passed')
    gunner=stations['gunner']
    def live(page):
        page.wait_for_function("[320,512].includes(document.querySelector('#link-video').naturalWidth) && !document.querySelector('#link-video').hidden",timeout=25000)
    live(gunner)
    live(remote)
    gunner.bring_to_front()
    gunner.evaluate("""()=>{
        window.pad={connected:true,mapping:'standard',id:'Xbox Wireless Controller',index:0,
          axes:[.8,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
        Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]});
        pad.buttons[5].pressed=true;
    }""")
    expect(gunner.locator('#link-view')).to_have_value('rear')
    gunner.wait_for_function("parseFloat(document.querySelector('#link-pad i').style.left)>60")
    gunner.evaluate("pad.buttons[5].pressed=false;pad.axes[0]=0;pad.buttons[10].pressed=true")
    gunner.wait_for_function("document.querySelector('#link-pad i').style.left==='50%'")
    gunner.evaluate("pad.buttons[10].pressed=false")
    expect(gunner.locator('#link-view')).to_have_value('rear')
    print('Xbox bumper switches once per press and stick click centres the reticle')
    live(gunner)
    gunner.screenshot(path='screenshots/crew-tail.jpg')
    def seen_shot(wing_shot):
        return any(e.get('kind')=='flightShot' and
                   e['data'].get('shooter')==(welcomes[-1]['id'] if wing_shot else None) and
                   e['data']['shot'][6:]==[250,1] and
                   e['data']['flightId']==leads[-1]['x']['flightId'] for e in events)
    gunner.evaluate('pad.buttons[7].pressed=true')
    wait_for(wing,lambda:seen_shot(False))
    gunner.evaluate('pad.buttons[7].pressed=false')
    wing.bring_to_front()
    wing.keyboard.down('Space')
    wait_for(wing,lambda:seen_shot(True))
    wing.keyboard.up('Space')
    print('Lead gunner and wing pilot shot replication passed')
    for selector in ['#link-pad','[data-action=fire]','#link-view','#link-focus']:
        box=gunner.locator(selector).bounding_box()
        assert box and box['y']>=0 and box['y']+box['height']<=390,(selector,box)
    remote.click('#link-focus')
    remote.select_option('#link-view','off')
    expect(remote.locator('#link-monitor')).to_be_hidden()
    remote.select_option('#link-aircraft',index=1)
    remote.click('[data-station=ops]')
    expect(host.locator('#crew-link-open')).to_be_attached()
    live(remote)
    remote.click('#link-focus')
    remote.select_option('#link-view','rear')
    previous=remote.locator('#link-aircraft').input_value()
    remote.click('#link-leave')
    remote.click('#link-retry')
    expect(remote.locator('#link-aircraft')).to_have_value(previous)
    expect(remote.locator('#link-view')).to_have_value('rear')
    expect(remote.locator('[data-station=ops]')).to_have_attribute('aria-pressed','true')
    live(remote)
    remote.click('#link-focus')
    print('Wingman crew reconnected with the same role and camera')
    remote.select_option('#link-aircraft',index=0)
    remote.click('[data-station=ops]')
    live(remote)
    print('Nose, rear, downward, controls only and wingman crew transfer passed')
    for page in [host,wing]:
        expect(page.locator('#hud-mission-pill')).to_contain_text('2 ALLIED')
    wait_for(wing,lambda:bool(guests))
    assert leads[0]['x']['escortHealth']==[100]
    assert all(len(row['x']['escortHealth'])==len(row['x']['escorts']) for row in leads)
    flight=guests[0]['flightId']
    assert flight==leads[-1]['x']['flightId']
    # Auto-launch can happen before the lead passes the old late-join landmark.
    assert abs(guests[0]['s'][0]-leads[0]['s'][0]-63)<5,guests[0]['s']
    assert any(90<guests[0]['s'][2]-r['s'][2]<130 for r in leads)
    assert min(math.dist(guests[0]['s'][:3],r['s'][:3]) for r in leads)<190
    print('Wing spawned behind moving lead')
    expect(wing.locator('#hud-wind')).to_contain_text('0KT ')
    wing.screenshot(path='screenshots/wingman-night.jpg')
    wing.click('#btn-hud-settings')
    expect(wing.locator('#fs-lead-weather')).to_contain_text('Storm / 00:00 / 0 kt')
    expect(wing.locator('#fs-weather')).to_be_hidden()
    wing.click('#fs-close')
    host.click('#btn-hud-settings')
    host.select_option('[name=weather]','golden_clear')
    host.locator('[name=minutes]').press('End')
    host.locator('[name=windSpeed]').press('End')
    host.click('#flight-settings button[type=submit]')
    expect(wing.locator('#hud-wind')).to_contain_text('50KT ')
    wing.click('#btn-hud-settings')
    expect(wing.locator('#fs-lead-weather')).to_contain_text('Clear sky / 23:59 / 50 kt')
    wing.click('#fs-close')
    print('Initial and live formation weather passed')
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
    host.click('#btn-hud-lobby')
    choose_sortie(host, 'dogfight')
    host.select_option('#pacific-map','spires')
    host.select_option('#escort-count','0')
    host.click('#btn-run')
    wait_for(wing,lambda:guests[-1]['flightId']!=flight)
    assert guests[-1]['flightId']==leads[-1]['x']['flightId']
    for page in [host,wing]:
        expect(page.locator('#hud-mission-pill')).to_contain_text('1 ALLIED')
    assert leads[-1]['x']['escortHealth']==[]
    for page in [host,wing]:
        expect(page.locator('.flight-map-bar span').first).to_have_text('SPIRES')
    print('Co-op map selection and same-mode change from Coral Crown to Twin Spires passed')
    print('Host restart and refreshed allied count passed')
    # Deliver one stale and one current enemy hit through the real host relay.
    # Only the current flight should lose hull. AI selection is tested separately.
    before=guests[-1]['s'][11]
    host.evaluate("""([to,old])=>{
        const send=WebSocket.prototype.send;
        WebSocket.prototype.send=function(frame){
            const packet=JSON.parse(frame);
            if(packet.t==='snap'){
                WebSocket.prototype.send=send;
                for(const flightId of [old,packet.x.flightId]){
                    send.call(this,JSON.stringify({t:'evt',kind:'wingDamage',to,data:{flightId,damage:flightId===old?10:4}}));
                }
            }
            return send.call(this,frame);
        };
    }""",[welcomes[-1]['id'],flight])
    wait_for(wing,lambda:guests[-1]['s'][11]<before)
    assert .014<before-guests[-1]['s'][11]<.036
    print('Wingman received host damage after restart')
    # Fly the outgoing test pose through the lead. Keep the actual wing hull field
    # so the return event and the damage on both browsers are independently checked.
    wing.evaluate("""() => {
        const send=WebSocket.prototype.send;
        let lead,step=0;
        WebSocket.prototype.send=function(frame){
            const msg=JSON.parse(frame);
            if(msg.t==='wing'){
                if(!lead){
                    this.addEventListener('message',e=>{
                        const packet=JSON.parse(e.data);
                        if(packet.t==='snap')lead=packet.s;
                    });
                    lead=[];
                }
                if(lead.length){
                    for(let i=0;i<10;i++)msg.s[i]=lead[i];
                    // Sweep along the flight path across a range of round-trip delays.
                    const offset=(step++%40)*.025;
                    for(let i=0;i<3;i++)msg.s[i]+=lead[i+7]*offset;
                    frame=JSON.stringify(msg);
                }
            }
            return send.call(this,frame);
        };
    }""")
    wait_for(wing,lambda:leads[-1]['s'][11]<=.75 and guests[-1]['s'][11]<=.75)
    print('Lead and wingman contact damage passed')
    wing.keyboard.press('Escape')
    wing.click('#crew-link-open')
    wing.click('#link-leave')
    expect(remote.locator('#link-roster')).to_have_text('Pilot · Gunner · Operations')
    wing.click('#link-close')
    expect(wing.locator('.resume-note')).to_be_hidden()
    wing.keyboard.press('Escape')
    expect(wing.locator('#lobby-root')).to_be_visible()
    expect(wing.locator('#hud-root')).to_be_hidden()
    print('Escape cannot resume the departed wingman’s stale flight')
    assert 'evt' in phone_frames and not {'snap','wing'}.intersection(phone_frames),phone_frames[-20:]
    assert not errors, errors
    print('Wingman claim, mixed seats, linked lobby, lead sortie and departure passed')
    browser.close()
