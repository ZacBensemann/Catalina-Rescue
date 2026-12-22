"""Local browser duel. Place the remote test aircraft in the pilot's sight line."""
import os,re,sys
from playwright.sync_api import sync_playwright, expect
from flight_menu import choose_sortie

url=os.environ.get('GAME_URL','http://127.0.0.1:4173').rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+',url):
    raise ValueError('Duel tests require a local hosted listener')
expect.set_options(timeout=30000)


def paused_disconnects(browser,host,wing,code,errors):
    host.click('#btn-hud-lobby')
    expect(host.locator('.resume-note')).to_be_visible()
    wing.close()
    expect(host.locator('#hud-end-modal')).to_be_visible()
    expect(host.locator('.resume-note')).to_be_hidden()
    expect(host.locator('#end-summary')).to_contain_text('Opponent left')
    replacement=browser.new_page()
    replacement.on('pageerror',lambda e:errors.append(str(e)))
    replacement.goto(url+'/?crew=1&code='+code)
    replacement.click('[data-station=wingman]')
    expect(host.locator('#link-roster')).to_contain_text('1 wingman')
    expect(replacement.locator('#link-status')).not_to_contain_text('Both duel pilots')
    host.click('#btn-end-restart')
    expect(replacement.locator('#hud-mission-pill')).to_contain_text('DUEL')
    expect(replacement.locator('#hud-end-modal')).to_be_hidden()
    replacement.keyboard.press('Escape')
    expect(replacement.locator('.resume-note')).to_be_visible()
    host.close()
    expect(replacement.locator('#hud-end-modal')).to_be_visible()
    expect(replacement.locator('.resume-note')).to_be_hidden()
    expect(replacement.locator('#end-title')).to_have_text('DUEL INTERRUPTED')
    expect(replacement.locator('#btn-end-restart')).to_be_hidden()
    replacement.click('#btn-end-lobby')
    expect(replacement.locator('#lobby-root')).to_be_visible()
    expect(replacement.locator('.resume-note')).to_be_hidden()
    print('Paused wingman forfeit, replacement pilot and paused host loss passed')


with sync_playwright() as driver:
    browser=driver.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader'])
    host,wing=[browser.new_page(viewport={'width':1024,'height':720}) for _ in range(2)]
    errors=[]
    for page in (host,wing):
        page.on('pageerror',lambda e:errors.append(str(e)))
    host.goto(url+'/?host=1')
    expect(host.locator('#link-room-code')).to_be_visible()
    code=host.locator('#link-room-code').inner_text()
    wing.goto(url+'/?crew=1&code='+code)
    wing.click('[data-station=wingman]')
    expect(host.locator('#link-roster')).to_contain_text('1 wingman')
    host.click('#link-back')
    choose_sortie(host, 'dogfight')
    host.select_option('#fight-rules','duel')
    expect(host.locator('#fighter-count')).to_have_value('0')
    expect(host.locator('#escort-count')).to_be_disabled()
    host.click('#btn-run')
    for page in (host,wing):
        expect(page.locator('#hud-mission-pill')).to_contain_text('DUEL')
        expect(page.locator('#hud-end-modal')).to_be_hidden()
    if '--disconnect-only' in sys.argv:
        paused_disconnects(browser,host,wing,code,errors)
        assert not errors,errors
        browser.close()
        sys.exit(0)
    extra=browser.new_page()
    extra.goto(url+'/?crew=1&code='+code)
    extra.click('[data-station=wingman]')
    expect(extra.locator('#link-status')).to_contain_text('Both duel pilots')
    extra.click('[data-station=ops]')
    expect(extra.locator('#link-ops')).to_be_visible()
    extra.select_option('#link-view','below')
    # Only adjust the test wing's outgoing position. Use normal controls and
    # real projectile travel, authoritative damage, snapshot and victory paths.
    wing.evaluate("""()=>{
        const send=WebSocket.prototype.send;
        let lead,held,step=0,wingHit=false,shot,flight;
        WebSocket.prototype.send=function(frame){
            const msg=JSON.parse(frame);
            if(msg.t==='wing'){
                if(!lead){
                    lead=[];
                    this.addEventListener('message',e=>{
                        const packet=JSON.parse(e.data);
                        if(packet.t==='snap'){
                            if(flight!==packet.x.flightId)shot=undefined;
                            flight=packet.x.flightId;
                            lead=packet.s;
                            wingHit=packet.x.rivalSurfaces?.[0]>0;
                        }
                        if(packet.kind==='flightShot' && packet.data.flightId===flight && !window.reverse)
                            shot=packet.data.shot;
                    });
                }
                if(lead.length){
                    msg.s[0]=lead[0];
                    msg.s[1]=lead[1]+3;
                    msg.s[2]=lead[2]+(window.reverse?80:-80);
                    if(!window.reverse && !window.ram){
                        // The lead climbs and banks as the chase camera settles.
                        // Intersect its latest real gun ray with the test plane's
                        // Z plane. Expose the left wing, then the fuselage.
                        if(shot && shot[5]<-.5){
                            const range=(msg.s[2]-shot[2])/shot[5];
                            msg.s[0]=shot[0]+shot[3]*range+(wingHit?0:8);
                            msg.s[1]=shot[1]+shot[4]*range-(wingHit?0:3);
                        }
                        msg.s.splice(3,7,0,0,0,1,...lead.slice(7,10));
                        window.aligned=true;
                    }
                    if(window.ram){
                        // Sweep through the interpolated lead repeatedly with uneven
                        // network delivery. Use the real contact and scoring paths.
                        for(let i=0;i<10;i++)msg.s[i]=lead[i];
                        if(window.clip)msg.s[0]+=24;
                        const ahead=(step++%16)*.046;
                        for(let i=0;i<3;i++)msg.s[i]+=lead[i+7]*ahead;
                        const delay=[0,24,7,32,3][step%5];
                        setTimeout(()=>send.call(this,JSON.stringify(msg)),delay);
                        return;
                    }
                    frame=JSON.stringify(msg);
                }
            }
            if(window.reverse && msg.kind==='wingShot' && lead?.length){
                // Align the test camera with the substituted aircraft position.
                msg.data.shot=[lead[0],lead[1],lead[2]+76,0,0,-1,250,1];
                // Emulate a delayed relay delivering two distinct shots in one burst.
                if(!held){held=msg;return;}
                send.call(this,JSON.stringify(held));
                held=undefined;
                window.pairs=(window.pairs||0)+1;
                frame=JSON.stringify(msg);
            }
            return send.call(this,frame);
        };
    }""")
    wing.evaluate("""()=>{
      window.warnings=new Set();
      const guide=document.querySelector('#run-guide');
      new MutationObserver(()=>window.warnings.add(guide.textContent))
        .observe(guide,{childList:true,characterData:true,subtree:true});
    }""")
    host.bring_to_front()
    host.mouse.move(512,360)
    # Capture transient replay states even when WebGL stalls between polls.
    host.evaluate("""()=>{
      window.replayStates=[];
      const fate=document.querySelector('#duel-fate');
      new MutationObserver(()=>window.replayStates.push(fate.textContent))
        .observe(fate,{childList:true});
    }""")
    wing.wait_for_function('window.aligned')
    host.keyboard.down('Space')
    expect(host.locator('#duel-fate')).to_contain_text('LEFT WING LOST')
    wing.wait_for_function("Array.from(window.warnings).some(line=>line.includes('L WING DAMAGED'))")
    print('Wing received localized damage warning and host confirmed left wing separation')
    expect(host.locator('#hud-end-modal')).to_be_hidden()
    expect(wing.locator('#duel-fate')).to_contain_text('YOUR AIRCRAFT')
    expect(extra.locator('#link-video')).to_be_visible()
    host.screenshot(path='screenshots/duel-breakup.jpg')
    host.wait_for_function("window.replayStates.some(text=>text.includes('IMPACT'))")
    expect(host.locator('#end-title')).to_have_text('DUEL WON')
    host.keyboard.up('Space')
    expect(host.locator('#run-guide')).to_contain_text('HITS 8')
    expect(wing.locator('#end-title')).to_have_text('DUEL LOST')
    expect(wing.locator('#btn-end-restart')).to_be_hidden()
    expect(extra.locator('#link-result h2')).to_have_text('DUEL WON')
    expect(extra.locator('#link-result p')).to_have_text('1000 points')
    expect(extra.locator('#link-result table')).to_be_hidden()
    # Set up the opposite firing lane before the new flight. Moving from -80 to
    # +80 during play would interpolate through the host and apply ram damage.
    wing.evaluate('window.reverse=true')
    host.click('#btn-end-restart')
    for page in (host,wing):
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        expect(page.locator('#hud-mission-pill')).to_contain_text('100%')
        expect(page.locator('#run-guide')).to_contain_text('YOUR HULL 100%')
        expect(page.locator('#run-guide')).not_to_contain_text('DAMAGED')
    expect(extra.locator('#link-result')).to_be_hidden()
    wing.bring_to_front()
    wing.keyboard.down('Space')
    expect(wing.locator('#end-title')).to_have_text('DUEL WON')
    wing.keyboard.up('Space')
    expect(wing.locator('#run-guide')).to_contain_text('HITS 8')
    assert wing.evaluate('window.pairs')>=4
    print('Both pilot hit counters confirmed, including delayed wing shot pairs')
    expect(host.locator('#end-title')).to_have_text('DUEL LOST')
    expect(extra.locator('#link-result h2')).to_have_text('DUEL LOST')
    expect(extra.locator('#link-result p')).to_have_text('0 points')
    extra.close()
    print('Operations station received both duel results and scores')
    host.bring_to_front()
    host.click('#btn-end-restart')
    expect(wing.locator('#hud-end-modal')).to_be_hidden()
    wing.evaluate('window.ram=true')
    for page in (host,wing):
        expect(page.locator('#end-title')).to_have_text('DUEL DRAW',timeout=55000)
        expect(page.locator('#end-summary')).to_contain_text('0 points')
    print('Both browsers agree on a zero-point collision draw under simulated jitter')
    wing.evaluate('window.ram=false;window.reverse=false')
    host.click('#btn-end-restart')
    expect(wing.locator('#hud-end-modal')).to_be_hidden()
    wing.evaluate('window.clip=true;window.ram=true')
    expect(host.locator('#duel-fate')).to_contain_text('BOTH AIRCRAFT')
    expect(wing.locator('#duel-fate')).to_contain_text('BOTH AIRCRAFT')
    for page in (host,wing):
        expect(page.locator('#end-title')).to_have_text('DUEL DRAW')
        expect(page.locator('#hud-end-modal')).to_be_visible()
    wing.evaluate('window.ram=false;window.clip=false')
    print('Shared wing separation and impact before debrief passed')
    host.click('#btn-end-lobby')
    host.select_option('#fight-rules','series')
    host.click('#btn-run')
    for number in range(1,4):
        for page in (host,wing):
            expect(page.locator('#hud-end-modal')).to_be_hidden()
            expect(page.locator('#hud-mission-pill')).to_contain_text('ROUND '+str(number))
            expect(page.locator('#run-guide')).to_contain_text('YOUR HULL 100%')
        host.bring_to_front()
        host.mouse.move(512,360)
        host.keyboard.down('Space')
        title='MATCH' if number==3 else 'ROUND'
        expect(host.locator('#end-title')).to_have_text(f'{title} WON · {number}–0')
        host.keyboard.up('Space')
        expect(wing.locator('#end-title')).to_have_text(f'{title} LOST · 0–{number}')
        if number<3:expect(host.locator('#btn-end-restart')).to_be_hidden()
    expect(host.locator('#end-summary')).to_contain_text('3 kills · 3000 points')
    host.click('#btn-end-restart')
    for page in (host,wing):
        expect(page.locator('#hud-mission-pill')).to_contain_text('0–0  /  ROUND 1')
    print('Three scored rounds, automatic respawns and match reset passed')
    host.click('#btn-hud-lobby')
    host.click('#pause-setup')
    host.select_option('#fight-rules','duel')
    host.click('#btn-run')
    expect(wing.locator('#hud-mission-pill')).to_contain_text('DUEL')
    expect(wing.locator('#hud-end-modal')).to_be_hidden()
    paused_disconnects(browser,host,wing,code,errors)
    assert not errors,errors
    print('Two-pilot duel, real pilot fire, mirrored win/loss and rematch passed')
    browser.close()
