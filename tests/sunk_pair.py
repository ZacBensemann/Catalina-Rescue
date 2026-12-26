"""Two Catalina pilots, one hull hit, real-time flooding, SOS and rescue.

The fixture sets outbound aircraft positions and guest gun aim only. The
loopback referee produces all damage, timing, survivor and score snapshots.
"""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run with the isolated loopback listener from hosted.py')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=25000)

fixture = """(() => {
  Object.defineProperty(navigator, 'getGamepads', {value:()=>[]});
  const guest = new URLSearchParams(location.search).has('crew');
  const p = window.sunkPair = {
    rows:[], nextShot:0, pickup:false, signals:0, bails:0,
    get target(){return this.rows.find(r=>(r.id!==this.id)===guest)},
    get wing(){return this.rows.find(r=>(r.id===this.id)===guest)},
    get raft(){return this.target?.rescue}
  };
  window.WebSocket = class extends WebSocket {
    constructor(...args){
      super(...args);
      this.addEventListener('message', e=>{
        if(typeof e.data!=='string')return;
        const m=JSON.parse(e.data);
        if(m.t==='welcome')p.id=m.id;
        if(m.kind==='arenaState'){
          p.rows=m.data.rows;
          p.match=m.data.id;
          if(p.raft?.by)p.boarding=p.raft.by;
        }
      });
    }
    send(raw){
      if(typeof raw!=='string')return super.send(raw);
      const m=JSON.parse(raw);
      if(m.kind==='arenaPose'){
        // Keep a slow, unmoored Catalina on the water. After the SOS the
        // second pilot moves alongside the server's actual survivor.
        const b=guest && p.pickup && p.raft;
        m.data.pose=b ? [b.x+25,2,b.z,0,0,0,1,0,0,-1] :
          [0,2,guest?(p.target?.sunk?670:740):820,0,0,0,1,0,0,-5];
        m.data.onWater=true;
        m.data.moored=false;
      }else if(guest && m.kind==='arenaShot'){
        if(!p.target || p.target.hp<100 || performance.now()<p.nextShot)return;
        p.nextShot=performance.now()+1500;
        m.data.shot=[0,2,740,0,0,1];
      }else{
        if(m.kind==='arenaSignal')p.signals++;
        if(m.kind==='arenaBail')p.bails++;
        return super.send(raw);
      }
      return super.send(JSON.stringify(m));
    }
  };
})()"""


def check(host, wing):
    errors = []
    for page in (host, wing):
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script(fixture)
    host.goto(url + '/?host=1')
    code = host.locator('#link-room-code')
    expect(code).to_have_text(re.compile(r'^\d{5}$'))
    wing.goto(url + '/?crew=1&code=' + code.inner_text())
    wing.click('[data-station=wingman]')
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
    host.click('#link-back')
    choose_sortie(host, 'dogfight')
    host.select_option('#fight-rules', 'arena')
    host.select_option('#pacific-map', 'lagoon')
    host.select_option('#bot-enemies', '0')
    host.click('#btn-run')
    for page in (host, wing):
        expect(page.locator('#arena-scores tbody tr')).to_have_count(2)
        expect(page.locator('#arena-kit-current')).to_contain_text('Catalina')
        page.wait_for_function('sunkPair.target?.pose && sunkPair.wing?.pose')
    assert host.evaluate('sunkPair.match') == wing.evaluate('sunkPair.match')
    life = host.evaluate('sunkPair.target.life')
    rescuer = wing.evaluate('sunkPair.id')
    wing.bring_to_front()
    wing.keyboard.down('Space')
    try:
        wing.wait_for_function('sunkPair.target?.leak && sunkPair.target.hp>0', timeout=15000)
    finally:
        wing.keyboard.up('Space')
    host.bring_to_front()
    host.wait_for_function('sunkPair.target?.flood>20 && sunkPair.target.hp>0')
    assert host.evaluate('!sunkPair.raft && sunkPair.wing.gunHits===1')
    host.screenshot(path=shots / 'sunk-flooding.jpg')
    for page in (host, wing):
        page.wait_for_function('sunkPair.target?.sunk && sunkPair.raft?.y===0', timeout=45000)
        assert page.evaluate('!sunkPair.target.bailed && !sunkPair.target.hp && !sunkPair.raft.signal')
    down = host.locator('#rescue-display[data-role=down]')
    expect(down).to_be_visible()
    expect(host.locator('#rescue-left')).to_be_hidden()
    signal = host.locator('#rescue-signal')
    signal.tap()
    expect(signal).to_have_attribute('aria-pressed', 'true')
    wing.wait_for_function('sunkPair.raft?.signal>0')
    assert host.evaluate('sunkPair.signals===1 && !sunkPair.bails')
    expect(wing.locator('#rescue-display[data-role=pilot]')).to_be_visible()
    assert not host.evaluate('sunkPair.raft.by')
    host.screenshot(path=shots / 'sunk-raft.jpg')
    wing.screenshot(path=shots / 'sunk-sos.jpg')
    wing.evaluate('sunkPair.pickup=true')
    host.wait_for_function('sunkPair.raft?.progress>0')
    expect(down.locator('progress')).to_be_visible()
    for page in (host, wing):
        page.wait_for_function('!!sunkPair.raft?.savedBy')
        assert page.evaluate('sunkPair.boarding') == rescuer
        assert page.evaluate('sunkPair.raft.savedBy') == rescuer
        assert page.evaluate('sunkPair.target.deaths===1 && sunkPair.wing.kills===1 && sunkPair.wing.rescues===1')
    expect(wing.locator('#rescue-display strong')).to_have_text('Pilot aboard')
    expect(down.locator('strong')).to_contain_text('Rescued by ')
    host.screenshot(path=shots / 'sunk-saved.jpg')
    host.tap('#kit-respawn')
    for page in (host, wing):
        page.wait_for_function('old=>sunkPair.target.life!==old && sunkPair.target.hp>0', arg=life)
        assert page.evaluate('!sunkPair.raft && !sunkPair.target.sunk && !sunkPair.target.leak')
        expect(page.locator('#rescue-display')).to_be_hidden()
    assert not errors, errors
    print('One hull hit, unassisted sinking, touch SOS, Catalina pickup and clean respawn passed.')


if __name__ == '__main__':
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=[
            '--mute-audio', '--enable-unsafe-swiftshader', '--disable-renderer-backgrounding',
            '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'])
        host = browser.new_page(viewport=dict(width=1280, height=720), has_touch=True)
        wing = browser.new_page(viewport=dict(width=1280, height=720))
        try:
            check(host, wing)
        except Exception:
            for page, role in ((host, 'host'), (wing, 'wing')):
                print(role, page.evaluate('window.sunkPair?.rows'), flush=True)
                page.screenshot(path=shots / f'sunk-{role}-failure.jpg')
            raise
        finally:
            browser.close()
