"""Co-op fighter credit using a close-range test wing position and normal weapon input."""
import os,json
from flight_menu import choose_sortie
from playwright.sync_api import sync_playwright, expect

url=os.environ.get('GAME_URL','http://127.0.0.1:4173').rstrip('/')
expect.set_options(timeout=30000)
with sync_playwright() as driver:
    browser=driver.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader'])
    host,wing=[browser.new_page(viewport={'width':1024,'height':720}) for _ in range(2)]
    errors=[]
    for page in (host,wing):
        page.on('pageerror',lambda e:errors.append(str(e)))
    host.goto(url+'/')
    host.click('#crew-link-open')
    host.fill('#link-name','Kea')
    host.click('#link-host')
    expect(host.locator('#link-room-code')).to_be_visible()
    ids=[]
    def capture(raw):
        packet=json.loads(raw)
        if packet.get('t')=='welcome':ids.append(packet['id'])
    wing.on('websocket',lambda ws:ws.on('framereceived',capture))
    wing.goto(url+'/?crew=1')
    wing.fill('#link-name','Tui')
    wing.fill('#link-code',host.locator('#link-room-code').inner_text())
    wing.click('#link-join')
    wing.click('[data-station=wingman]')
    expect(host.locator('#link-roster')).to_contain_text('1 wingman')
    gunner=browser.new_page(viewport={'width':740,'height':305},has_touch=True,is_mobile=True)
    ops=browser.new_page(viewport={'width':390,'height':740},has_touch=True,is_mobile=True)
    for station in (gunner,ops):
        station.on('pageerror',lambda e:errors.append(str(e)))
        station.goto(url+'/?crew=1&code='+host.locator('#link-room-code').inner_text())
        expect(station.locator('#link-aircraft')).to_be_visible()
    gunner.click('[data-station=gunner]')
    expect(gunner.locator('#link-ready')).to_have_attribute('aria-pressed','true')
    gunner.click('#link-screen')
    ops.select_option('#link-aircraft',index=1)
    ops.click('[data-station=ops]')
    expect(ops.locator('#link-ready')).to_have_attribute('aria-pressed','true')
    ops.select_option('#link-view','off')
    wing.evaluate("""()=>{
      const send=WebSocket.prototype.send;
      let target;
      WebSocket.prototype.send=function(raw){
        const packet=JSON.parse(raw);
        if(packet.t==='wing' && !this.tracking){
          window.wingSocket=this;
          this.tracking=true;
          this.addEventListener('message', event=>{
            const msg=JSON.parse(event.data);
            if(msg.t==='snap')target=msg.e[0];
          });
        }
        if(target){
          const [,,x,y,z]=target;
          if(packet.t==='wing')packet.s.splice(0,3,x,y,z+18);
          if(packet.kind==='wingShot')packet.data.shot=[x,y,z+10,0,0,-1,250,1];
        }
        return send.call(this,JSON.stringify(packet));
      };
    }""")
    host.click('#link-back')
    choose_sortie(host, 'dogfight')
    host.select_option('#fighter-count','1')
    host.select_option('#escort-count','0')
    host.click('#btn-run')
    expect(wing.locator('#run-guide')).to_contain_text('YOU 0 K')
    wing.bring_to_front()
    wing.keyboard.down('Space')
    for page in (host,wing):
        expect(page.locator('#flight-scores')).to_be_visible()
        rows=page.locator('#flight-scores tbody tr')
        expect(rows).to_have_count(2)
        expect(rows.first).to_contain_text('Tui')
        expect(rows.first.locator('td').nth(1)).to_have_text('1')
        expect(rows.last).to_contain_text('Kea')
    wing.keyboard.up('Space')
    for station,name in [(gunner,'Kea'),(ops,'Tui')]:
        expect(station.locator('#link-result h2')).to_have_text('MISSION ACCOMPLISHED!')
        expect(station.locator('#link-result .own')).to_contain_text(name)
        expect(station.locator('#link-result tbody tr').first.locator('td').nth(1)).to_have_text('1')
        expect(station.locator('#link-pad')).to_be_hidden()
        expect(station.locator('#link-result h2')).to_be_in_viewport()
    expect(gunner.locator('[data-action=fire]')).to_be_hidden()
    expect(wing.locator('#btn-end-restart')).to_be_hidden()
    # Drop only the transport. Rejoin without retaining seat privileges.
    wing.evaluate('window.wingSocket.close()')
    expect(wing.locator('#link-retry')).to_be_visible()
    expect(host.locator('#link-roster')).not_to_contain_text('1 wingman')
    wing.locator('#flight-scores tbody').evaluate('body=>body.replaceChildren()')
    wing.click('#link-retry')
    expect(host.locator('#link-roster')).to_contain_text('1 wingman')
    expect(wing.locator('#crew-link')).to_be_hidden()
    expect(wing.locator('#flight-scores .own')).to_contain_text('Tui')
    expect(wing.locator('#flight-scores .own td').nth(1)).to_have_text('1')
    expect(wing.locator('#flight-scores tbody tr')).to_have_count(2)
    assert len(ids)==2 and ids[0]!=ids[1],ids
    ops.select_option('#link-aircraft',index=1)
    ops.click('[data-station=ops]')
    expect(ops.locator('#link-result .own')).to_contain_text('Tui')
    print('Wingman reconnected on a fresh socket with original kill credit')
    host.click('#btn-end-restart')
    for page in (host,wing):
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        expect(page.locator('#run-guide')).to_contain_text('YOU 0 K')
    for station in (gunner,ops):
        expect(station.locator('#link-result')).to_be_hidden()
    expect(gunner.locator('#link-video')).to_be_visible()
    expect(gunner.locator('[data-action=fire]')).to_be_visible()
    ops.select_option('#link-view','off')
    expect(ops.locator('#link-view')).to_have_value('off')
    expect(ops.locator('#link-monitor')).to_be_hidden()
    # Deliver lethal damage through the pilot's real relay. Advance only the
    # outgoing mission clock so software rendering doesn't slow the countdown.
    host.evaluate("id=>window.wingId=id",ids[-1])
    host.evaluate("""()=>{
      const send=WebSocket.prototype.send;
      window.testClock=20;
      window.downWing=true;
      WebSocket.prototype.send=function(raw){
        const packet=JSON.parse(raw);
        if(packet.t==='snap'){
          const to=window.wingId;
          if(window.downWing){
            window.downWing=false;
            packet.m[1]=window.testClock;
            send.call(this,JSON.stringify(packet));
            for(let i=0;i<32;i++)send.call(this,JSON.stringify({
              t:'evt',kind:'wingDamage',to,data:{flightId:packet.x.flightId,damage:10}
            }));
          }
          packet.m[1]=window.testClock;
          if(window.teamWon){
            packet.m[0]=1;
            packet.m[2]=1250;
            packet.m[5]=1;
            packet.x.scores.find(row=>row.name==='Kea').kills=1;
            packet.e=[];
          }
        }
        return send.call(this,JSON.stringify(packet));
      };
    }""")
    expect(wing.locator('#end-title')).to_have_text('REJOINING IN 6 S')
    expect(host.locator('#hud-mission-pill')).not_to_contain_text('ALLIED')
    expect(ops.locator('#link-result h2')).to_have_text('REJOINING IN 6 S')
    host.evaluate('window.testClock=25')
    expect(wing.locator('#end-title')).to_have_text('REJOINING IN 1 S')
    expect(ops.locator('#link-result h2')).to_have_text('REJOINING IN 1 S')
    host.evaluate('window.testClock=26')
    expect(wing.locator('#hud-end-modal')).to_be_hidden()
    expect(ops.locator('#link-result')).to_be_hidden()
    expect(ops.locator('#link-instruments')).to_contain_text('Hull 100%')
    expect(host.locator('#hud-mission-pill')).to_contain_text('1 ALLIED')
    host.evaluate('window.downWing=true')
    expect(ops.locator('#link-result h2')).to_have_text('REJOINING IN 6 S')
    # Simulate the host finishing while this crew is down.
    host.evaluate('window.teamWon=true')
    expect(wing.locator('#end-title')).to_have_text('MISSION ACCOMPLISHED!')
    expect(ops.locator('#link-result p')).to_have_text('1250 points')
    for table in (wing.locator('#flight-scores'),ops.locator('#link-result table')):
        expect(table.locator('tbody tr').filter(has_text='Kea').locator('td').nth(1)).to_have_text('1')
    print('Co-op recovery countdown, full hull and team result during recovery passed')
    print('Landscape gunner and portrait controls-only wing operations results and rematch passed')
    assert not errors,errors
    print('Shared co-op scoreboard, wingman credit and clean rematch passed')
    browser.close()
