# Isolated room only. Supply controlled outgoing poses to test projectile travel.
from playwright.sync_api import sync_playwright,expect
import os,re
from flight_menu import choose_sortie
url=os.getenv('GAME_URL','http://127.0.0.1:4173').rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+',url):
    raise ValueError('Arena tests require a local hosted listener')
expect.set_options(timeout=30000)

def respawn(page, change_weapon=False):
    page.bring_to_front()
    kit=page.locator('#respawn-kit')
    launch=page.locator('#kit-respawn')
    expect(kit).to_be_visible()
    expect(launch).to_be_enabled()
    if change_weapon:
        # Wait beyond the old automatic respawn even on a slow first frame.
        page.wait_for_timeout(5500)
        expect(kit).to_be_visible()
        expect(launch).to_be_enabled()
        expect(page.locator('#respawn-weapon')).to_have_text('Twin .50')
        page.click('[data-kit=weapon-next]')
        expect(page.locator('#respawn-weapon')).to_have_text('20 mm')
    launch.click()
    expect(kit).to_be_hidden()
    if change_weapon:
        expect(page.locator('#arena-kit-current')).to_contain_text('20 mm')

def standings(page,count,kills=0,deaths=0):
    rows=page.locator('#arena-scores tbody tr')
    expect(rows).to_have_count(count)
    own=rows.and_(page.locator('[aria-current=true]'))
    expect(own).to_be_visible()
    for index,value in enumerate((kills,deaths,kills*1000),start=2):
        expect(own.locator('td').nth(index)).to_have_text(str(value))
    return rows

def full_room(player):
    # Exercise 16 live relay connections without 15 extra WebGL contexts.
    host=player('host=1')
    expect(host.locator('#link-room-code')).to_be_visible()
    code=host.locator('#link-room-code').inner_text()
    host.evaluate("""code => {
        window.wings = Array.from({length:15}, (_,i) => {
            const ws=new WebSocket('ws://'+location.host);
            const send=m=>ws.send(JSON.stringify(m));
            ws.onopen=()=>send({t:'join',code,name:'Ace '+(i+1)});
            ws.onmessage=({data})=>{
                const m=JSON.parse(data);
                if(m.t==='error')throw new Error(m.message);
                if(m.t==='welcome'){
                    ws.player=m.id;
                    send({t:'claim',role:'wingman'});
                    send({t:'ready',ready:true});
                }
                if(m.kind!=='arenaState')return;
                const {rows,id}=m.data;
                const own=rows.find(r=>r.id===ws.player);
                if(!own)return;
                send({t:'evt',kind:'arenaPose',data:{id,life:own.life,
                    pose:[100*i,550,-900,0,0,0,1,0,0,0]}});
                ws.complete=rows.length===16 && rows.every(r=>r.pose && Number.isInteger(r.slot) && r.slot>=0 && r.slot<16)
                    && new Set(rows.map(r=>r.slot)).size===16;
            };
            return ws;
        });
    }""",code)
    expect(host.locator('#link-roster')).to_contain_text('15 wingmen')
    expect(host.locator('#link-capacity')).to_contain_text('Room full')
    expect(host.locator('#link-count')).to_contain_text('16 / 16 READY')
    expect(host.locator('#link-aircraft option')).to_have_count(16)
    expect(host.locator('#link-names > div')).to_have_count(16)
    refusal=host.evaluate("""code=>new Promise(resolve=>{
        const ws=new WebSocket('ws://'+location.host);
        ws.onopen=()=>ws.send(JSON.stringify({t:'join',code,name:'Overflow'}));
        ws.onmessage=({data})=>{
            const m=JSON.parse(data);
            if(m.t!=='error' && m.t!=='room')return;
            resolve(m.code);
            ws.close();
        };
        ws.onclose=()=>resolve('closed');
        setTimeout(()=>{ws.close();resolve('timeout')},5000);
    })""",code)
    assert refusal=='ROOM_FULL',refusal
    host.click('#link-back')
    choose_sortie(host, 'dogfight')
    host.select_option('#fight-rules','arena')
    host.click('#btn-run')
    expect(host.locator('#hud-mission-pill')).to_contain_text('16 PILOTS')
    host.wait_for_function('wings.every(ws=>ws.complete)')
    rows=standings(host,16)
    names=rows.locator('td:nth-child(2)').all_text_contents()
    assert sorted(names)==sorted([f'Ace {i}' for i in range(1,16)]+['Pilot']),names
    toggle=host.locator('#arena-toggle')
    toggle.click()
    expect(rows.first).to_be_hidden()
    toggle.click()
    board=host.locator('#arena-list')
    board.press('End')
    expect(rows.last).to_be_in_viewport()
    board.press('Home')
    expect(rows.first).to_be_in_viewport()
    host.set_viewport_size(dict(width=740,height=305))
    expect(toggle).to_have_attribute('aria-expanded','false')
    expect(rows.first).to_be_hidden()
    toggle.click()
    expect(rows.first).to_be_in_viewport()
    board.press('End')
    expect(rows.last).to_be_in_viewport()
    expect(host.locator('#arena-scores th').first).to_be_in_viewport()
    host.close()
    print('16 pilots exchanged poses in unique slots, a 17th was refused and standings scrolled on desktop and mobile')

with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader'])
    errors=[]
    def player(role):
        page=browser.new_page(viewport=dict(width=1024,height=720))
        page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(url+'/?'+role)
        return page
    host=player('host=1')
    expect(host.locator('#link-room-code')).to_be_visible()
    code=host.locator('#link-room-code').inner_text()
    def join():
        page=player('crew=1&code='+code)
        page.click('[data-station=wingman]')
        return page
    wing=join()
    expect(host.locator('#link-roster')).to_contain_text('1 wingman')
    host.click('#link-back')
    choose_sortie(host, 'dogfight')
    host.select_option('#fight-rules','arena')
    expect(wing.locator('#link-plan')).to_contain_text('Free-for-all')
    host.click('#btn-run')
    for page in [wing,host]:
        expect(page.locator('#hud-mission-pill')).to_contain_text('2 PILOTS')
    late=join()
    for page in [host,wing,late]:
        expect(page.locator('#hud-mission-pill')).to_contain_text('3 PILOTS')
    print('Three pilots joined including a late arrival')
    for i,page in enumerate([wing,host]):
        page.evaluate('''z=>{
          const send=WebSocket.prototype.send;
          WebSocket.prototype.send=function(raw){
            const m=JSON.parse(raw);
            if(m.kind==='arenaPose'){
                if(z===0 && window.arenaSocket!==this){
                    this.addEventListener('message',event=>{
                        const packet=JSON.parse(event.data);
                        if(packet.kind!=='arenaState')return;
                        window.lanes=packet.data.rows.map(({life,hp,pose,gunHits})=>
                          ({life,hp,xyz:pose?.slice(0,3),gunHits}));
                        const inLane=depth=>window.lanes.find(r=>r.xyz &&
                          r.xyz[0]===0 && r.xyz[1]===550 && r.xyz[2]===depth);
                        window.laneReady=inLane(0)?.hp>0 && inLane(-80)?.hp===100;
                        if(inLane(-80)?.hp<100)window.hitLife=inLane(-80).life;
                    });
                }
                window.arenaSocket=this;
                if(window.forceCrash){
                    window.forceCrash=false;
                    m.kind='arenaCrash';
                }
                m.data.pose.splice(0,7,0,550,z,0,0,0,1);
                if(window.moored){
                    m.data.pose=[0,2,z,0,0,0,1,0,0,0];
                    m.data.moored=true;
                }
            }
            if(m.kind==='arenaShot'){
                if(window.singleShot){
                    // Wait for both controlled poses, including the new life on
                    // reconnect. A stale target can miss the entire 320 ms pass.
                    if(!window.laneReady || window.hitLife || performance.now()<window.retryAt)return;
                    window.retryAt=performance.now()+1500;
                    window.testShots++;
                }
                m.data.shot=[-12,553,z,0,0,-1];
            }
            return send.call(this,JSON.stringify(m))
          }
        }''',80*i*-1)
    host.evaluate('''()=>{
        const guide=document.querySelector('#run-guide');
        window.damageWarnings=new Set();
        new MutationObserver(()=>window.damageWarnings.add(guide.textContent))
          .observe(guide,{childList:true,characterData:true,subtree:true});
    }''')
    def damage_once():
        wing.bring_to_front()
        wing.evaluate('''()=>{
            window.singleShot=true;
            window.hitLife=null;
            window.testShots=window.retryAt=0;
        }''')
        wing.keyboard.down('Space')
        try:
            wing.wait_for_function('window.testShots>0 && !!window.hitLife')
        except Exception:
            print('Wing hit not acknowledged',wing.evaluate('''()=>({
              lanes:window.lanes,shots:window.testShots,hit:window.hitLife
            })'''),errors,flush=True)
            raise
        finally:
            wing.keyboard.up('Space')
        print('Wing hit acknowledged',wing.evaluate('''()=>({
          shots:window.testShots,life:window.hitLife
        })'''),flush=True)

    # Simulate one wing hit and an idle water landing on the isolated relay.
    # flight-test.mjs exercises the real buoyancy and throttle requirements.
    damage_once()
    expect(host.locator('#run-guide')).to_contain_text('L WING DAMAGED')
    host.evaluate('window.moored=true')
    expect(host.locator('#run-guide')).to_contain_text('REPAIRING')
    expect(host.locator('#run-guide')).to_contain_text('REPAIRED')
    host.evaluate('window.moored=false')
    expect(host.locator('#run-guide')).not_to_contain_text('REPAIRED')
    expect(host.locator('#run-guide')).not_to_contain_text('DAMAGED')
    standings(host,3)
    standings(wing,3)
    print('Water repair cleared wing damage without a death or score change')
    wing.evaluate('window.singleShot=false')
    wing.keyboard.down('Space')
    expect(wing.locator('#hud-mission-pill')).to_contain_text('1 K')
    wing.keyboard.up('Space')
    host.wait_for_function("Array.from(window.damageWarnings).some(line=>line.includes('L WING DAMAGED'))")
    expect(host.locator('#run-guide')).to_contain_text('LEFT WING LOST')
    host.wait_for_function("Array.from(window.damageWarnings).some(line=>line.includes('IMPACT'))")
    expect(late.locator('#hud-end-modal')).to_be_hidden()
    respawn(host, change_weapon=True)
    expect(host.locator('#run-guide')).not_to_contain_text('RESPAWN')
    expect(host.locator('#hud-mission-pill')).to_contain_text('1 D')
    expect(host.locator('#run-guide')).not_to_contain_text('DAMAGED')
    expect(wing.locator('#hud-mission-pill')).to_contain_text('1 K')
    standings(host,3,deaths=1)
    standings(wing,3,kills=1)
    expect(standings(late,3).first.locator('td').last).to_have_text('1000')
    print('Host downed and respawned without ending the match')
    host.evaluate('window.arenaSocket.close()')
    for page in [wing,late]:
        expect(page.locator('#hud-mission-pill')).to_contain_text('2 PILOTS')
    expect(wing.locator('#hud-mission-pill')).to_contain_text('1 K')
    standings(wing,2,kills=1)
    print('Host migration kept both remaining pilots and score')
    host.click('#link-retry')
    expect(host.locator('#hud-mission-pill')).to_contain_text('3 PILOTS')
    standings(host,3,deaths=1)
    standings(wing,3,kills=1)
    print('Former host rejoined as wingman with the original death count')
    damage_once()
    host.bring_to_front()
    expect(host.locator('#run-guide')).to_contain_text('L WING DAMAGED')
    bail=host.locator('#arena-bail')
    expect(bail).to_be_visible()
    host.keyboard.down('c')
    host.wait_for_function("parseFloat(document.querySelector('#arena-bail').style.getPropertyValue('--hold'))>0")
    host.keyboard.up('c')
    host.wait_for_function("document.querySelector('#arena-bail').style.getPropertyValue('--hold')==='0%'")
    bail.hover()
    host.mouse.down()
    expect(host.locator('#run-guide')).to_contain_text('PARACHUTE')
    host.mouse.up()
    expect(host.locator('#hud-reticle')).to_be_hidden()
    expect(host.locator('.hud-bottom-left')).to_be_hidden()
    host.wait_for_timeout(1300)
    host.screenshot(path='screenshots/arena-bailout.jpg')
    standings(wing,3,kills=2)
    standings(host,3,deaths=2)
    respawn(host)
    expect(host.locator('#run-guide')).not_to_contain_text('RESPAWN')
    expect(bail).to_be_hidden()
    expect(host.locator('.hud-bottom-left')).to_be_visible()
    print('Keyboard release cancelled bailout, held pointer deployed parachute and awarded a single kill')
    host.close()
    expect(wing.locator('#hud-mission-pill')).to_contain_text('2 PILOTS')
    host=wing
    host.click('#btn-hud-lobby')
    choose_sortie(host, 'free')
    host.click('#btn-run')
    for page in [wing,late]:
        expect(page.locator('#hud-mission-pill')).to_contain_text('FREE FLIGHT')
        expect(page.locator('#arena-scores')).to_be_hidden()
    host.click('#btn-hud-lobby')
    choose_sortie(host, 'dogfight')
    host.select_option('#fight-rules','teams')
    expect(host.locator('#fighter-count')).to_be_disabled()
    host.click('#btn-run')
    for page in [host,late]:
        expect(page.locator('#arena-team-score')).to_contain_text('RED 0')
        for side in ['red','blue']:
            expect(page.locator('#arena-scores tbody tr[data-team='+side+']')).to_have_count(1)
    third=join()
    expect(third.locator('#arena-scores tbody tr')).to_have_count(3)
    expect(host.locator('#arena-scores tbody tr[data-team=red]')).to_have_count(2)
    print('Team battle started after free flight and balanced a late pilot')
    host.evaluate('window.forceCrash=true')
    expect(host.locator('#run-guide')).to_contain_text('WATCHING')
    respawn(host)
    expect(host.locator('#run-guide')).not_to_contain_text('RESPAWN')
    expect(host.locator('#run-guide')).not_to_contain_text('WATCHING')
    print('Surviving teammate camera returned to pilot after crash respawn')
    third.close()
    late.close()
    wing.close()
    full_room(player)
    assert not errors,errors
    browser.close()
