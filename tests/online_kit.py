"""Two independent pilots on the hosted.py loopback relay, with a real crash and respawn."""
import os
import re
from time import monotonic

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run via tests/hosted.py --only online_kit')
expect.set_options(timeout=30000)


def dive(page):
    # A steady descent avoids looping over the water, including at low render rates.
    page.bring_to_front()
    page.keyboard.down('w')
    held = True
    try:
        deadline = monotonic() + 100
        while monotonic() < deadline:
            rate = page.evaluate("""async () => {
              const alt = () => parseFloat(document.querySelector('#hud-alt').textContent);
              const initial = alt();
              let time = 0, prev = performance.now();
              while (time < 250) {
                const now = await new Promise(requestAnimationFrame);
                if (!document.querySelector('#respawn-kit').hidden) return null;
                time += Math.min(50, Math.max(0, now-prev));
                prev = now;
              }
              return (alt()-initial)*1000/time;
            }""")
            if rate is None:
                return
            if held and rate < -50:
                page.keyboard.up('w')
                held = False
            elif not held and rate > -35:
                page.keyboard.down('w')
                held = True
        raise AssertionError('No respawn picker after the dive')
    finally:
        page.keyboard.up('w')


def player(browser, query, errors):
    page = browser.new_context(viewport=dict(width=1024, height=720)).new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    # Give both pilots enough time logged for the offline upgrade. Record real
    # snapshots independently on each socket. Only place the two aircraft in
    # a firing lane once the respawn has already been confirmed by both peers.
    page.add_init_script("""
      localStorage.setItem('mayday.pilotLog.v1', JSON.stringify([{
        aircraft:'PBY Catalina',mode:'Free Flight',seconds:300,score:0,
        kills:0,assists:0,deaths:0,rescued:0,result:'Completed',at:Date.now()
      }]));
      window.kitHistory=[];
      window.WebSocket=class extends WebSocket {
        constructor(...args) {
          super(...args);
          this.addEventListener('message', event=>{
            if(typeof event.data!=='string')return;
            const packet=JSON.parse(event.data);
            if(packet.kind!=='arenaState')return;
            const {rows,id}=packet.data;
            window.lastArenaId=id;
            const red=rows.find(row=>row.team==='red'), blue=rows.find(row=>row.team==='blue');
            if(!red || !blue)return;
            window.kitHistory.push({id,life:red.life,model:red.model,weapon:red.weapon,
              nextModel:red.nextModel,nextWeapon:red.nextWeapon,alive:red.hp>0,
              posed:!!red.pose,deaths:red.deaths,blueHp:blue.hp,hits:red.gunHits});
          });
        }
        send(raw) {
          if(window.laneZ!==undefined && typeof raw==='string') {
            const packet=JSON.parse(raw);
            if(packet.kind==='arenaPose')packet.data.pose=[0,550,window.laneZ,0,0,0,1,0,0,0];
            else if(packet.kind==='arenaShot')packet.data.shot=[0,550,window.laneZ,0,0,-1];
            else return super.send(raw);
            raw=JSON.stringify(packet);
          }
          return super.send(raw);
        }
      };
    """)
    page.goto(url+'/?'+query)
    return page


def check(browser):
    errors = []
    host = player(browser, 'host=1', errors)
    expect(host.locator('#link-room-code')).to_have_text(re.compile(r'^\d{5}$'))
    code = host.locator('#link-room-code').inner_text()
    wing = player(browser, 'crew=1&code='+code, errors)
    wing.click('[data-station=wingman]')
    expect(host.locator('#link-roster')).to_contain_text('1 wingman')
    host.click('#link-back')
    choose_sortie(host, 'dogfight')
    host.select_option('#fight-rules','teams')
    # Loopback only. Keep this replay fixture to one kill using the legacy relay rule.
    host.eval_on_selector('#team-limit', "s => s.add(new Option('First to 1 kill', '1'))")
    host.select_option('#team-limit','1')
    host.select_option('#bot-enemies','0')
    host.select_option('#bot-allies','0')
    expect(host.locator('#arena-boost')).to_be_hidden()
    expect(host.locator('#arena-weapon')).to_have_value('fifty_cal')
    expect(host.locator('#arena-weapon')).to_be_enabled()
    host.click('#btn-run')
    for page in [host,wing]:
        expect(page.locator('#arena-scores tbody tr')).to_have_count(2)
        expect(page.locator('#arena-kit-current')).to_have_text('Catalina · Twin .50')
        expect(page.locator('#hud-alt')).to_be_visible()
    print('Both 30 XP pilots launched online with the standard Catalina')

    dive(host)
    host.keyboard.press('7')
    host.keyboard.press('8')
    expect(host.locator('#respawn-model')).to_have_text('Corsair')
    expect(host.locator('#respawn-weapon')).to_have_text('20 mm')
    for page in [host,wing]:
        page.wait_for_function("""kitHistory.some(r=>!r.alive && r.nextModel==='corsair' &&
            r.nextWeapon==='autocannon' && r.model==='catalina' && r.weapon==='fifty_cal')""")
    host.click('#kit-respawn')
    for page in [host,wing]:
        page.wait_for_function("""kitHistory.some(r=>r.alive && r.posed && r.model==='corsair' &&
            r.weapon==='autocannon' && r.life!==kitHistory[0].life && r.deaths===1)""")
    assert host.evaluate('kitHistory[0].id') == wing.evaluate('kitHistory[0].id')
    expect(host.locator('#respawn-kit')).to_be_hidden()
    expect(host.locator('#arena-kit-current')).to_have_text('Corsair · 20 mm')
    expect(wing.locator('#arena-kit-current')).to_have_text('Catalina · Twin .50')
    print('Both sockets received the pending kit and airborne Corsair with one retained death')

    wing.evaluate('window.laneZ=-80')
    host.evaluate('window.laneZ=0')
    wing.wait_for_function("kitHistory.at(-1).alive && kitHistory.at(-1).posed")
    host.keyboard.down('Space')
    try:
        expect(host.locator('#arena-results')).to_be_visible()
    finally:
        host.keyboard.up('Space')
    for page, outcome in [(wing,'Defeat'),(host,'Victory')]:
        expect(page.locator('#arena-winner')).to_have_text('RED WINS')
        assert page.evaluate("kitHistory.some(r=>r.blueHp===75 && r.hits===1)"), 'Expected 25 damage'
        assert page.evaluate("kitHistory.at(-1).hits===4 && kitHistory.at(-1).blueHp===0")
        page.evaluate('delete window.laneZ')
        expect(page.locator('#arena-lobby')).to_have_text('Return all to lobby' if page is host else 'Crew lobby')
    # Neither pilot chooses rematch. The relay returns everyone together.
    for page, outcome in [(wing,'Defeat'),(host,'Victory')]:
        expect(page.locator('#lobby-root')).to_be_visible(timeout=20000)
        expect(page.locator('#crew-link.room-docked[open]')).to_be_visible(timeout=5000)
        expect(page.locator('#link-arena-model')).to_be_visible(timeout=5000)
        expect(page.locator('#pause-screen')).to_be_hidden()
        expect(page.locator('#link-room-code')).to_have_text(code)
        saved, prior = page.evaluate("JSON.parse(localStorage.getItem('mayday.pilotLog.v1'))")
        assert prior['mode']=='Free Flight'
        assert saved['result']==outcome and saved['deaths']==1, saved
        assert saved['kills']==int(page is host), saved
    assert not errors, errors
    print('Unboosted 20 mm hits, victory, debrief exit and both logbooks verified')

    # Both pilots change launch equipment in the same room. Changing rules
    # must keep their choices and leave the previous match's result behind.
    pilots = [(host, 'mustang', 'heavy', 'Mustang · Heavy'),
              (wing, 'zero', 'autocannon', 'Zero · 20 mm')]
    for page, model, weapon, _ in pilots:
        page.select_option('#link-arena-model', model)
        page.select_option('#link-arena-weapon', weapon)
    for page, model, weapon, _ in pilots:
        expect(page.locator('#link-names [data-kit]')).to_have_text([p[3] for p in pilots])
        expect(page.locator('#link-arena-model')).to_have_value(model)
        expect(page.locator('#link-arena-weapon')).to_have_value(weapon)
    host.click('#list-multi [data-mode-choice=arena]')
    expect(host.locator('#fight-rules')).to_have_value('arena')
    expect(host.locator('#pacific-plane')).to_have_value('mustang')
    expect(host.locator('#arena-weapon')).to_have_value('heavy')
    expect(wing.locator('#link-plan')).to_contain_text('Free-for-all')
    expect(wing.locator('#link-arena-model')).to_have_value('zero')
    expect(wing.locator('#link-arena-weapon')).to_have_value('autocannon')
    host.select_option('#bot-enemies', '0')
    host.click('#btn-run')
    for page, _, _, label in pilots:
        page.wait_for_function('lastArenaId !== kitHistory[0].id')
        expect(page.locator('#hud-mission-pill')).to_contain_text('FREE-FOR-ALL')
        expect(page.locator('#arena-scores tbody tr')).to_have_count(2)
        expect(page.locator('#arena-kit-current')).to_be_visible()
        expect(page.locator('#arena-kit-current')).to_have_text(label)
        for selector in ('#crew-link', '#arena-results', '#pause-screen', '#respawn-kit'):
            expect(page.locator(selector)).to_be_hidden()
    assert host.evaluate('lastArenaId') == wing.evaluate('lastArenaId')
    assert not errors, errors
    print('Both pilots reopened Crew lobby and launched Free-for-all with their new kits')


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--mute-audio', '--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-swiftshader',
        '--disable-background-timer-throttling', '--disable-renderer-backgrounding'])
    try:
        check(browser)
    finally:
        browser.close()
