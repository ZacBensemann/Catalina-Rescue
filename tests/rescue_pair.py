"""Run with python tests/hosted.py --only rescue_pair against a rebuilt game.

Two Edge pilots, two real sockets, one local arena. As in arena.py the pilot
fixture changes only outbound flight positions and the aim of the guest's
first shot. Bailout, steering, signal, pickup timing, score and respawn run
through the ordinary client and server, without skipping time. Screenshots
are for UI history, not evidence that the fixture flew a water landing.
"""
from base64 import b64encode
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

from flight_menu import choose_sortie

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Rescue pair requires the isolated loopback relay.')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=25000)

# Aim from the wingman's Catalina at the host's left wing over open water.
# The server assigns all damage and derives the survivor position itself.
fixture = """(() => {
  Object.defineProperty(navigator,'getGamepads',{value:()=>[]});
  const guest = new URLSearchParams(location.search).has('crew');
  const p = window.rescuePair = {
    guest, rows:[], events:[], nextShot:0, shots:0, approach:'air',
    get casualty(){return this.rows.find(r=>r.bailed)},
    get beacon(){return this.casualty?.rescue},
    get own(){return this.rows.find(r=>r.id===this.id)},
    get victim(){return this.rows.find(r=>r.id!==this.id)}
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
          if(p.beacon?.by)p.recovering=p.beacon.by;
          if(p.beacon?.savedBy)p.saved=p.beacon.savedBy;
        }
      });
    }
    send(raw){
      if(typeof raw!=='string')return super.send(raw);
      const m=JSON.parse(raw);
      if(m.kind==='arenaPose'){
        const b=p.beacon;
        if(p.approach==='formation'){
          // Fly the freshly respawned host just ahead of the guest's actual
          // chase camera. Only outgoing positions change, never received paint.
          if(guest || !p.victim?.pose)return super.send(raw);
          const pose=p.victim.pose.slice();
          const [vx,vy,vz]=pose.slice(7);
          const speed=Math.max(1,Math.hypot(vx,vy,vz));
          pose[0]+=(52*vx+13*vz)/speed;
          pose[1]+=7+52*vy/speed;
          pose[2]+=(52*vz-13*vx)/speed;
          m.data.pose=pose;
        }else if(guest && b && p.approach!=='air'){
          const speed=p.approach==='fast'?18:1;
          m.data.pose=[b.x+25,2,b.z,0,0,0,1,0,0,-speed];
          m.data.onWater=true;
        }else{
          m.data.pose=[0,128,guest?900:820,0,0,0,1,0,0,0];
          m.data.onWater=false;
        }
      }else if(guest && m.kind==='arenaShot'){
        if(!p.victim || p.victim.hp<100 || performance.now()<p.nextShot)return;
        p.nextShot=performance.now()+1500;
        p.shots++;
        m.data.shot=[-12,131,900,0,0,-1];
      }else if(['arenaBail','arenaSignal','arenaSteer'].includes(m.kind)){
        p.events.push({kind:m.kind,turn:m.data.turn});
      }else return super.send(raw);
      return super.send(JSON.stringify(m));
    }
  };
})()"""


def orange_pixels(guest, name):
    # Exclude the map and HUD corners. Compare the same stock guest's chase
    # view before and after the remote Catalina moves into formation.
    image = guest.screenshot(path=shots / f'rescue-{name}.png')
    return guest.evaluate("""async src => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + src;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 1000;
        canvas.height = 450;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, -220, -120);
        const pixels = ctx.getImageData(0, 0, 1000, 450).data;
        let warm = 0;
        for(let i=0;i<pixels.length;i+=4){
            if(pixels[i]>80 && pixels[i]>pixels[i+1]+38 && pixels[i+1]>pixels[i+2]+10)warm++;
        }
        return warm;
    }""", b64encode(image).decode('ascii'))


def check(host, guest, errors):
    for page in (host, guest):
        page.set_default_timeout(60000)
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script(fixture)
    host.goto(url)
    host.click('#btn-pilot-log')
    host.click('#pilot-log-paint summary')
    paint = host.locator('button[data-livery=rescue]')
    paint.click()
    expect(paint).to_have_attribute('aria-pressed', 'true')
    host.goto(url + '/?host=1', wait_until='commit')
    code = host.locator('#link-room-code')
    expect(code).to_have_text(re.compile(r'^\d{5}$'))
    guest.goto(url + '/?crew=1&code=' + code.inner_text(), wait_until='commit')
    guest.click('[data-station=wingman]')
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
    host.click('#link-back')
    choose_sortie(host, 'dogfight')
    host.select_option('#fight-rules', 'arena')
    host.select_option('#pacific-map', 'lagoon')
    host.select_option('#bot-enemies', '0')
    host.click('#btn-run')
    for page in (host, guest):
        expect(page.locator('#arena-scores tbody tr')).to_have_count(2)
        expect(page.locator('#arena-kit-current')).to_contain_text('Catalina')
        page.wait_for_function('rescuePair.own?.pose && rescuePair.victim?.pose')
    assert host.evaluate('rescuePair.match') == guest.evaluate('rescuePair.match')
    guest.wait_for_function("rescuePair.victim?.livery==='rescue'")
    assert guest.evaluate("!rescuePair.own.livery")
    old_life = host.evaluate('rescuePair.own.life')
    rescuer = guest.evaluate('rescuePair.id')
    guest.bring_to_front()
    guest.keyboard.down('Space')
    try:
        guest.wait_for_function('rescuePair.shots && rescuePair.victim.hp<100')
    finally:
        guest.keyboard.up('Space')
    host.bring_to_front()
    bail = host.locator('#arena-bail')
    expect(bail).to_be_visible()
    bail.hover()
    host.mouse.down()
    try:
        host.wait_for_function('rescuePair.own?.bailed && rescuePair.beacon')
    finally:
        host.mouse.up()
    down = host.locator('#rescue-display[data-role=down]')
    expect(down).to_be_visible()
    signal = host.locator('#rescue-signal')
    signal.click()
    expect(signal).to_have_attribute('aria-pressed', 'true')
    steer = host.locator('#rescue-left')
    steer.hover()
    host.mouse.down()
    try:
        host.wait_for_function("rescuePair.events.some(e=>e.kind==='arenaSteer' && e.turn<0)")
    finally:
        host.mouse.up()
    host.wait_for_function("rescuePair.events.filter(e=>e.kind==='arenaSteer').at(-1)?.turn===0")
    host.wait_for_function('rescuePair.beacon.signal>0 && rescuePair.beacon.y>0 && rescuePair.beacon.y<112')
    host.mouse.move(1439,899)
    host.screenshot(path=shots/'rescue-parachute.png')
    guest.wait_for_function('rescuePair.beacon?.signal>0')
    expect(guest.locator('#rescue-display[data-role=pilot]')).to_be_visible()
    guest.screenshot(path=shots/'rescue-beacon.png')
    host.wait_for_function('rescuePair.beacon.y===0', timeout=45000)
    expect(down.locator('strong')).to_have_text('In the water')
    # Enter on a focused SOS button must not launch the selected aircraft.
    # Space should toggle the same button without firing the pilot's guns.
    expect(host.locator('#kit-respawn')).to_be_enabled()
    signal.press('Enter')
    expect(signal).to_have_attribute('aria-pressed', 'false')
    signal.press('Space')
    expect(signal).to_have_attribute('aria-pressed', 'true')
    assert host.evaluate('rescuePair.own.life') == old_life
    host.screenshot(path=shots/'rescue-survivor.png')
    guest.evaluate("rescuePair.approach='fast'")
    guest.wait_for_function('rescuePair.own?.pose?.[1]===2')
    guest.wait_for_timeout(700)
    assert not guest.evaluate('rescuePair.beacon.progress || rescuePair.saved')
    guest.evaluate("rescuePair.approach='slow'")
    host.wait_for_function('rescuePair.beacon.progress>0')
    expect(down.locator('progress')).to_be_visible()
    host.screenshot(path=shots/'rescue-pickup.png')
    for page in (host,guest):
        page.wait_for_function('!!rescuePair.saved')
        assert page.evaluate('rescuePair.saved') == rescuer
        assert page.evaluate('rescuePair.recovering') == rescuer
        assert page.evaluate('rescuePair.casualty.deaths') == 1
        assert page.evaluate('rescuePair.rows.find(r=>r.id===rescuePair.saved).kills') == 1
        assert page.evaluate('rescuePair.rows.find(r=>r.id===rescuePair.saved).rescues') == 1
    expect(guest.locator('#rescue-display strong')).to_have_text('Pilot aboard')
    expect(down.locator('strong')).to_contain_text('Rescued by ')
    host.screenshot(path=shots/'rescue-recovered.png')
    launch=host.locator('#kit-respawn')
    expect(launch).to_be_enabled()
    launch.click()
    for page in (host,guest):
        page.wait_for_function('old=>rescuePair.rows.every(r=>r.life!==old && !r.rescue && r.hp>0)',arg=old_life)
        expect(page.locator('#rescue-display')).to_be_hidden()
    assert guest.evaluate("rescuePair.victim.livery==='rescue' && !rescuePair.own.livery")
    guest.bring_to_front()
    guest.evaluate("rescuePair.approach='formation'")
    guest.wait_for_function("rescuePair.own?.pose?.[1]>10 && rescuePair.victim?.pose")
    before = orange_pixels(guest, 'before-formation')
    host.evaluate("rescuePair.approach='formation'")
    guest.wait_for_function("rescuePair.victim?.pose?.[1]!==128 && rescuePair.victim?.pose")
    guest.wait_for_timeout(700)
    after = orange_pixels(guest, 'remote-livery')
    print('Remote Rescue paint orange pixels before and after formation', before, after, flush=True)
    assert after > before + 100, 'Remote Rescue paint missing in guest chase view'
    assert not errors, errors
    print('Two Catalina pilots confirmed steering, beacon, descent, speed gate, shared pickup and new life.',flush=True)


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge',args=[
        '--mute-audio','--enable-unsafe-swiftshader','--disable-renderer-backgrounding',
        '--disable-background-timer-throttling','--disable-backgrounding-occluded-windows'])
    pages = [browser.new_page(viewport=dict(width=1440,height=900)) for _ in range(2)]
    errors = []
    try:
        check(*pages,errors)
    except Exception:
        for page,role in zip(pages,['host','guest']):
            print(role, page.evaluate("""()=>{const p=window.rescuePair;return p &&
              {id:p.id,rows:p.rows,events:p.events.slice(-5),shots:p.shots,saved:p.saved}}"""),flush=True)
            page.screenshot(path=shots/f'rescue-pair-{role}-failure.jpg')
        print(errors,flush=True)
        raise
    finally:
        browser.close()
