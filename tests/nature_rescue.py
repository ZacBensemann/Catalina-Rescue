"""Full two-player rescues on a disposable Vite + relay server.

Run with python tests/nature_rescue.py. The flight fixture holds approaches
over real water/fire sites. Game physics, drop ballistics, boarding, room
transport, scoring and results run normally. No fixture code ships.
"""
from contextlib import contextmanager
from pathlib import Path
import re
import subprocess

from playwright.sync_api import expect, sync_playwright
from volcano_flow import expose_engine


@contextmanager
def server():
    program = """
        import {createServer} from 'vite';
        import {createRelayServer} from './server/relay.mjs';
        const vite=await createServer({logLevel:'error',server:{middlewareMode:true,hmr:false,watch:null},
          plugins:[{name:'test-relay',transformIndexHtml:html=>html.replace('<head>',
            '<head><meta name="crew-same-origin" content="1">')}]});
        const app=createRelayServer({serveGame:vite.middlewares});
        app.listen(0,'127.0.0.1',()=>console.log(app.address().port));
        process.stdin.once('end',()=>{app.close();process.exit(0)});
        process.stdin.resume();
    """
    proc = subprocess.Popen(['node','--input-type=module','-e',program],cwd=Path(__file__).resolve().parents[1],
                            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    try:
        yield 'http://127.0.0.1:'+str(int(proc.stdout.readline()))
    finally:
        proc.stdin.close()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.terminate()
            proc.wait(timeout=5)
        proc.stdout.close()


def run(browser,url):
    errors=[]
    def pilot(name):
        p=browser.new_page(viewport={'width':1200,'height':780})
        p.on('pageerror',lambda error: errors.append(str(error)))
        p.route(re.compile(re.escape(url)+r'/src/game/GameEngine\.ts(?:\?.*)?$'),expose_engine)
        p.goto(url)
        p.click('#group-multi')
        if name=='Lead':
            p.click('#list-multi [data-mode-choice=coop-volcano]')
            p.click('#btn-run')
        p.fill('#link-name',name)
        return p

    host=pilot('Lead')
    host.click('#link-host')
    code=host.locator('#link-room-code')
    expect(code).to_have_text(re.compile(r'^\d{5}$'))
    guest=pilot('Wing')
    guest.fill('#link-code',code.inner_text())
    guest.click('#link-join')
    guest.click('[data-station=wingman]')
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
    host.click('#list-multi [data-mode-choice=coop-volcano]')
    host.select_option('#volcano-incident','Heavy lift')
    host.click('#btn-run')
    for p in (host,guest):
        expect(p.locator('#evac-hud')).to_be_visible()
        p.evaluate('window.holdPlane={x:0,z:260,height:120,speed:55}')

    def place(p,delivery=False):
        p.evaluate("""delivery=>{
          const {x,z}=evacEngine.evacuation.hud;
          window.holdPlane={x,z,speed:delivery?55:0,height:delivery?70:null};
        }""",delivery)

    loads={host:0,guest:0}
    for i,pilot_page in enumerate([guest,host,guest],1):
        loads[pilot_page]+=host.evaluate('evacEngine.evacuation.hud.group')
        place(pilot_page)
        for p in (host,guest):
            p.wait_for_function('i=>evacEngine.evacuation.hud.groupsSaved===i',arg=i)
            assert p.evaluate('evacEngine.flight.passengerKg')==loads[p]*75
        print('Pickup',i,'lead',loads[host],'wing',loads[guest],flush=True)
    place(host,True)
    guest.wait_for_function('n=>evacEngine.evacuation.hud.team.delivered===n',arg=loads[host])
    assert guest.evaluate('evacEngine.evacuation.hud.phase')=='extract'
    place(guest,True)
    for p in (host,guest):
        expect(p.locator('#end-title')).to_have_text('All evacuees safe')
        expect(p.locator('#evac-manifest tbody tr[data-outcome=saved]')).to_have_count(3)
    scores=[p.evaluate('evacEngine.score') for p in (host,guest)]
    assert scores[0]==scores[1],scores
    print('All passengers delivered',host.locator('#end-summary').inner_text(),flush=True)
    for p in (host,guest):
        expect(p.locator('#crew-link.room-docked[open]')).to_be_visible()
        expect(p.locator('#link-room-code')).to_have_text(code.inner_text())
    host.click('#list-multi [data-mode-choice=coop-fire]')
    host.click('#btn-run')
    for i,p in enumerate((host,guest)):
        expect(p.locator('#fire-tank')).to_be_visible()
        # Hover over the two ignition sites to test aim, water simulation
        # and how the host combines two concurrent drops into one victory.
        p.evaluate("""i=>{
          const e=evacEngine,point=e.wildfire.hud.cells.filter(c=>c.heat>0)[i];
          const step=e.stepSimulation.bind(e);
          e.stepSimulation=dt=>{
            e.flight.position.set(point.x,point.y+75,point.z);
            e.flight.velocity.set(0,0,-1);
            e.flight.angularVelocity.set(0,0,0);
            e.flight.quaternion.identity();
            return step(dt);
          };
        }""",i)
    guest.wait_for_timeout(800)
    for p in (guest,host):
        p.keyboard.down('Space')
        expect(p.locator('#fire-litres')).to_have_text('0 L')
        p.keyboard.up('Space')
    for p in (host,guest):
        expect(p.locator('#end-title')).to_have_text('Wildfire contained')
        assert p.evaluate('evacEngine.wildfire.hud.contained')==2
    scores=[p.evaluate('evacEngine.score') for p in (host,guest)]
    assert scores[0]==scores[1],scores
    print('Two pilots contained the wildfire',scores,flush=True)
    assert not errors,errors


if __name__=='__main__':
    expect.set_options(timeout=30000)
    with server() as url,sync_playwright() as driver:
        browser=driver.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader','--mute-audio',
            '--disable-renderer-backgrounding','--disable-background-timer-throttling'])
        try:
            run(browser,url)
        except Exception:
            for i,context in enumerate(browser.contexts):
                for page in context.pages:
                    page.screenshot(path=f'screenshots/nature-rescue-failure-{i}.jpg')
            raise
        finally:
            browser.close()
