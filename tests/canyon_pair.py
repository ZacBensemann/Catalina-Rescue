"""Race two independent Vite clients through the first arch on a private relay."""
from contextlib import contextmanager
from pathlib import Path
import re
from os import getenv
import subprocess

from playwright.sync_api import expect, sync_playwright
from volcano_flow import local_game, root


shots = Path('screenshots')
shots.mkdir(exist_ok=True)


@contextmanager
def local_relay(origin):
    # The OS chooses a free port. Never connect to an existing LAN room.
    launch = """
        import {createRelayServer} from './server/relay.mjs';
        const server=createRelayServer({allowedOrigin:process.argv[1]});
        server.listen(0,'127.0.0.1',()=>console.log(server.address().port));
    """
    relay = subprocess.Popen(['node', '--input-type=module', '-e', launch, origin],
                             cwd=root, stdout=subprocess.PIPE, text=True)
    try:
        yield int(relay.stdout.readline())
    finally:
        relay.terminate()
        relay.wait(timeout=10)
        relay.stdout.close()


# Provide heading and airspeed each tick. The actual simulation moves the
# Catalina. Never inject a split, a network frame, or a change to the race.
pilot = """async speed=>{
  const {GameEngine}=await import('/src/game/GameEngine.ts');
  const step=GameEngine.prototype.stepSimulation;
  const trace=window.trace={digits:[],gate:0};
  GameEngine.prototype.stepSimulation=function(dt){
    if(!this.race || !this.natureFlight)return step.call(this,dt);
    window.engine=this;
    const f=this.flight,p=f.position,frame=this.race.frame;
    if(frame?.elapsed<0)trace.waited=true;
    if(trace.waited && frame?.elapsed>=0 && !frame.done){
      trace.start??=Date.now();
      const gates=this.natureFlight.gates;
      let g=gates[trace.gate];
      if(g && (p.x-g.x)*g.nx+(p.z-g.z)*g.nz>10)g=gates[++trace.gate];
      if(g){
        const dx=g.x-p.x,dz=g.z-p.z,length=Math.hypot(dx,dz);
        // Carry the current heading across the plane before turning.
        if(length>18 && dx*g.nx+dz*g.nz>0){
          f.velocity.set(dx,g.y-p.y,dz).setLength(speed);
          f.angularVelocity.set(0,0,0);
          f.quaternion.setFromAxisAngle({x:0,y:1,z:0},Math.atan2(-dx,-dz));
        }
      }
    }
    const result=step.call(this,dt);
    const countdown=document.querySelector('#canyon-countdown');
    if(countdown?.getClientRects().length){
      const label=countdown.textContent.trim();
      if(label && label!==trace.digits.at(-1))trace.digits.push(label);
    }
    return result;
  };
}"""


def check(browser, url, port):
    errors = []
    host, wing = [browser.new_page(viewport=dict(width=1440, height=900)) for _ in range(2)]
    complete = getenv('CANYON_FINISH') == '1'
    for page, callsign, speed in ((host, 'Harbour', 102 if complete else 59), (wing, 'Tern', 96 if complete else 51)):
        page.on('pageerror', lambda error, name=callsign: errors.append(f'{name}: {error}'))
        delay_ms = int(getenv('CANYON_DELAY_MS', '0'))
        page.add_init_script("""window.WebSocket=class extends WebSocket {
          constructor(url,...args){
            super(String(url).replace('ws://127.0.0.1:5174','ws://127.0.0.1:%d'),...args);
            const delay=%d;
            if(delay>0 && new URL(url).port==='5174'){
              this.addEventListener('message',event=>{
                if(!event.isTrusted)return;
                event.stopImmediatePropagation();
                setTimeout(()=>{
                  if(this.readyState===WebSocket.OPEN)
                    this.dispatchEvent(new MessageEvent('message',{data:event.data,origin:event.origin}));
                },delay);
              });
            }
          }
        };""" % (port, delay_ms))
        page.goto(url, timeout=120000)
        page.evaluate(pilot, speed)
        page.click('#group-multi')
        if page is host:
            page.click('#list-multi [data-mode-choice=arena]')
            page.click('#btn-run')
        page.fill('#link-name', callsign)
    host.click('#link-host')
    code = host.locator('#link-room-code')
    expect(code).to_have_text(re.compile(r'^\d{5}$'))
    room = code.inner_text()
    wing.fill('#link-code', room)
    wing.click('#link-join')
    wing.click('[data-station=wingman]')
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
    host.click('#list-multi [data-mode-choice=coop-canyon]')
    host.select_option('#pacific-map', 'lagoon')
    host.select_option('#nature-difficulty', 'cadet')
    host.select_option('#nature-cloud', '700')
    host.select_option('#canyon-direction', 'reverse')
    wing.click('#link-back')
    for selector, value in [('#pacific-map', 'lagoon'), ('#nature-cloud', '700'),
                            ('#nature-difficulty', 'cadet'), ('#canyon-direction', 'reverse')]:
        control = wing.locator(selector)
        expect(control).to_have_value(value)
        expect(control).to_be_disabled()
    for page in (host, wing):
        expect(page.locator('#trial-ghost')).to_be_hidden()
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
    host.click('#btn-run')
    starts = []
    for page in (host, wing):
        expect(page.locator('#canyon-race')).to_be_visible(timeout=60000)
        page.wait_for_function('trace.start !== undefined', timeout=60000)
        trace = page.evaluate('trace')
        print('Race start', trace, flush=True)
        assert trace['digits'], trace
        starts.append(trace['start'])
        assert page.evaluate("""() => engine.config.pacificMap==='lagoon' &&
          engine.natureFlight.gates.length===14 && engine.natureFlight.gates[0].z<0""")
    assert abs(starts[1]-starts[0]) <= 2000, starts
    standings = []
    for page, seat in ((host, 'lead'), (wing, 'wing')):
        page.wait_for_function("""() => engine.race.frame.rows.length===2 &&
          engine.race.frame.rows.every(r=>r.gates>=1 && r.state==='racing')""", timeout=90000)
        rows = page.evaluate('engine.race.frame.rows')
        print(seat, rows, page.locator('#canyon-race').inner_text(), flush=True)
        assert all(r['penalty'] == 0 and r['ms'] > 0 for r in rows), rows
        standings.append([r['id'] for r in rows])
        expect(page.locator('#canyon-countdown')).to_be_hidden()
        expect(page.locator('#canyon-rank')).to_be_visible()
        expect(page.locator('#canyon-rival')).to_be_visible()
        page.screenshot(path=shots/f'canyon-pair-{seat}.jpg', quality=94)
    assert standings[0] == standings[1] and len(set(standings[0])) == 2, standings
    if complete:
        finishes = []
        for page in (host, wing):
            page.wait_for_function('engine.race.frame.done', timeout=360000)
            expect(page.locator('#canyon-results')).to_be_visible()
            rows = page.evaluate('engine.race.frame.rows')
            print('Finish', rows, flush=True)
            assert all(r['gates'] == 14 and r['state'] == 'finished' for r in rows), rows
            finishes.append(rows)
        assert finishes[0] == finishes[1]
        host.screenshot(path=shots/'canyon-pair-results.jpg', quality=94)
    else:
        host.click('#btn-hud-lobby')
        host.click('#pause-end-match')
    for page in (host, wing):
        expect(page.locator('#crew-link.room-docked[open]')).to_be_visible()
        expect(page.locator('#link-room-code')).to_have_text(room)
        expect(page.locator('#canyon-race')).to_be_hidden()
    assert not errors, errors
    print('Both pilots returned to the original lobby', flush=True)


if __name__ == '__main__':
    expect.set_options(timeout=30000)
    with local_game() as url, local_relay(url) as port, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader',
            '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'])
        try:
            check(browser, url, port)
        except Exception:
            for i, context in enumerate(browser.contexts):
                for page in context.pages:
                    print(page.evaluate('({trace:window.trace,frame:window.engine?.race?.frame})'), flush=True)
                    page.screenshot(path=shots/f'canyon-pair-failure-{i}.jpg')
            raise
        finally:
            browser.close()
