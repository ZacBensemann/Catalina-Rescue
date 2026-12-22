"""Run with python tests/volcano_flow.py. Uses a private local Vite server.

The browser fixture positions the Catalina and shortens deadlines. Flight
physics, water detection, boarding, outcomes and HUD all run in the game.
"""
from contextlib import contextmanager
from pathlib import Path
import re
import socket
import subprocess

from playwright.sync_api import expect, sync_playwright

from flight_menu import choose_sortie


root = Path(__file__).resolve().parents[1]
shots = root / 'screenshots'


@contextmanager
def local_game():
    # Ask the OS for an unused loopback port. Never attach to an existing game.
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    start = """
        import { createServer } from 'vite';
        const server = await createServer({logLevel:'error',
          server:{host:'127.0.0.1',port:Number(process.argv[1]),strictPort:true,hmr:false,watch:null}});
        await server.listen();
        console.log(server.httpServer.address().port);
        process.stdin.resume();
        process.stdin.once('end', async () => { await server.close(); process.exit(0); });
    """
    proc = subprocess.Popen(['node', '--input-type=module', '-e', start, str(port)], cwd=root,
                            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    try:
        assert int(proc.stdout.readline()) == port
        yield f'http://127.0.0.1:{port}'
    finally:
        proc.stdin.close()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.terminate()
            proc.wait(timeout=5)
        proc.stdout.close()


def expose_engine(route):
    # Append only to this page's Vite module. Keep the fixture out of game source.
    response = route.fetch()
    assert response.ok, response.status
    route.fulfill(response=response, body=response.text() + """
      const launchEvacTest = GameEngine.prototype.startMission;
      GameEngine.prototype.startMission = function(...args) {
        window.evacEngine = this;
        window.holdPlane = null;
        return launchEvacTest.apply(this, args);
      };
      const stepEvacTest = GameEngine.prototype.stepSimulation;
      GameEngine.prototype.stepSimulation = function(dt) {
        const p = window.holdPlane;
        if (p && this.evacuation && this.missionState === 'playing') {
          const f = this.flight;
          const wave = this.world.getWaveHeight(p.x,p.z,this.simTime,
                                                this.weatherSystem.getState().seaState);
          f.position.set(p.x, p.height ?? wave + 2, p.z);
          f.velocity.set(0,0,-p.speed);
          f.angularVelocity.set(0,0,0);
          f.quaternion.identity();
        }
        return stepEvacTest.call(this,dt);
      };
    """)


def check(page, url):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route(re.compile(re.escape(url) + r'/src/game/GameEngine\.ts(?:\?.*)?$'), expose_engine)
    page.goto(url)
    choose_sortie(page, 'volcano')
    page.select_option('#volcano-difficulty', 'cadet')
    page.select_option('#volcano-incident', 'Standard')
    page.click('#btn-run')

    def hud():
        return page.evaluate('() => window.evacEngine.evacuation.hud')

    def fresh():
        expect(page.locator('#evac-hud')).to_be_visible()
        expect(page.locator('#evac-site')).to_contain_text('1/3')
        h = hud()
        assert h['phase'] == 'pickup' and h['total'] > 0, h
        assert h['aboard'] == h['missed'] == h['score'] == h['loading'] == 0, h
        return h['total']

    def place(height=None, speed=0):
        page.evaluate("""([height,speed])=>{
            const {x,z} = window.evacEngine.evacuation.hud;
            window.holdPlane = {x,z,height,speed};
        }""", [height, speed])

    def board():
        before = hud()
        assert before['phase'] == 'pickup' and before['group'] > 0, before
        place()
        # An injected jump can reach the next raft before the previous
        # three-second notice fades. Verify boarding independently of it.
        page.wait_for_function('() => window.evacEngine.evacuation.hud.loading > 0')
        if before['site'] == 1:
            expect(page.locator('#evac-orders')).to_contain_text('Boarding')
        page.wait_for_function('n => window.evacEngine.evacuation.hud.groupsSaved === n',
                               arg=before['groupsSaved'] + 1)
        after = hud()
        assert after['aboard'] == before['aboard'] + before['group'], after
        assert after['missed'] == before['missed'], after
        expect(page.locator('#evac-aboard')).to_contain_text(
            f"{after['aboard']}/{after['total']} aboard")

    def expire():
        # Move to the last frame of this window, then let the normal update resolve it.
        page.evaluate("""()=>{
            const h = window.evacEngine.evacuation.hud;
            window.holdPlane = {x:h.x,z:h.z,height:150,speed:45};
            h.seconds = 0.001;
        }""")
        page.wait_for_function('() => window.evacEngine.evacuation.hud.seconds !== 0.001')

    def result(title, summary, filename):
        expect(page.locator('#end-title')).to_be_visible()
        expect(page.locator('#end-title')).to_have_text(title)
        expect(page.locator('#end-summary')).to_contain_text(summary)
        manifest = page.locator('#evac-manifest')
        expect(manifest).to_be_visible()
        expect(manifest.locator('#evac-route')).to_have_text(hud()['routeName'])
        expect(manifest.locator('#evac-condition')).to_have_text('Standard')
        expect(manifest.locator('tbody tr')).to_have_count(3)
        expect(manifest.locator('tr[data-outcome=saved]')).to_have_count(hud()['groupsSaved'])
        expect(page.locator('#btn-end-restart')).to_have_text('Retry route')
        expect(page.locator('#btn-end-new-route')).to_have_text('New route')
        expect(page.locator('#evac-hud')).to_be_hidden()
        assert not errors, errors
        page.screenshot(path=shots / f'volcano-flow-{filename}.jpg')
        print(title, page.locator('#end-summary').inner_text(), flush=True)

    total = fresh()
    # Even at the exact target and below the speed limit, flying cannot board.
    place(height=40, speed=12)
    expect(page.locator('#evac-orders')).to_contain_text('Touch down')
    start = hud()['seconds']
    page.wait_for_function('t => window.evacEngine.evacuation.hud.seconds < t', arg=start - 2.2)
    assert hud()['aboard'] == hud()['loading'] == 0
    place(speed=21)
    expect(page.locator('#evac-orders')).to_contain_text('Reduce power')
    assert hud()['loading'] == 0
    for site in (1, 2, 3):
        expect(page.locator('#evac-site')).to_contain_text(f'{site}/3')
        board()
    expect(page.locator('#evac-site')).to_have_text('Tender')
    place(height=140, speed=48)
    page.wait_for_function("() => window.evacEngine.evacuation.hud.hint === 'descend'")
    assert hud()['phase'] == 'extract'
    place(height=65, speed=48)
    result('All evacuees safe', f'{total} of {total} delivered', 'full')
    assert hud()['score'] == total * 200 + 500

    page.click('#btn-end-restart')
    total = fresh()
    expire()
    expect(page.locator('#evac-site')).to_contain_text('2/3')
    board()
    saved = hud()['aboard']
    expire()
    expect(page.locator('#evac-site')).to_have_text('Tender')
    assert 0 < saved < total and hud()['missed'] == total - saved
    place(height=65, speed=48)
    result('Evacuation complete', f'{saved} of {total} delivered', 'partial')
    assert hud()['score'] == saved * 200

    page.click('#btn-end-restart')
    total = fresh()
    for _ in range(3):
        expire()
    result('Pickup windows closed', f'0 aboard · {total} missed', 'missed')

    page.click('#btn-end-restart')
    total = fresh()
    board()
    saved = hud()['aboard']
    expire()
    expire()
    expect(page.locator('#evac-site')).to_have_text('Tender')
    expire()
    result('Tender missed', f'{saved} aboard · {total - saved} missed', 'late')
    previous = hud()['log'][0]['name']
    page.click('#btn-end-new-route')
    fresh()
    assert hud()['name'] != previous and hud()['condition'] == 'Standard'
    page.click('#btn-hud-lobby')
    expect(page.locator('#pause-screen')).to_be_visible()
    paused = hud()['seconds']
    page.wait_for_timeout(550)
    assert hud()['seconds'] == paused
    page.click('#pause-leave-match')
    expect(page.locator('#group-solo')).to_be_visible()
    print('Fresh route changed itinerary. Pause held the clock. Exit returned to Solo Play.')
    assert not errors, errors


if __name__ == '__main__':
    shots.mkdir(exist_ok=True)
    expect.set_options(timeout=20000)
    with local_game() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=[
            '--mute-audio', '--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport=dict(width=1280, height=720))
        try:
            check(page, url)
        except Exception:
            page.screenshot(path=shots / 'volcano-flow-failure.jpg')
            raise
        finally:
            browser.close()
