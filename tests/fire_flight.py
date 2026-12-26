"""Isolated browser flight with approach/skim positioning on a local Vite page.
The pilot's release, rising water mass, flight HUD, fire physics and outcome
are all exercised through normal game code. No test hooks ship in production.
"""
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie
from volcano_flow import local_game, shots


def expose(route):
    response = route.fetch()
    assert response.ok, response.status
    route.fulfill(response=response, body=response.text() + """
      const launchFireTest=GameEngine.prototype.startMission;
      GameEngine.prototype.startMission=function(config,...args){
        window.testEngine=this;
        window.station=null;
        if(config.nature==='fire')config.natureSeed=0;
        return launchFireTest.call(this,config,...args);
      };
      const stepFireTest=GameEngine.prototype.stepSimulation;
      GameEngine.prototype.stepSimulation=function(dt){
        if(window.station!==null && this.wildfire && this.missionState==='playing'){
          const f=this.flight;
          const {hud,spawn}=this.wildfire;
          const target=hud.cells[window.station];
          f.angularVelocity.set(0,0,0);
          if(target){
            const yaw=spawn.heading;
            const t=Math.sqrt(95/4.905);
            f.position.set(target.x+Math.sin(yaw)*45*t,target.y+95,target.z+Math.cos(yaw)*45*t);
            f.velocity.set(-Math.sin(yaw)*50,0,-Math.cos(yaw)*50);
            f.quaternion.setFromAxisAngle(new THREE.Vector3(0,1,0),yaw);
          }else{
            f.position.set(0,6,-150);
            f.velocity.set(0,0,-36);
            f.quaternion.identity();
          }
        }
        return stepFireTest.call(this,dt);
      };
    """)


def run(page, url, touch):
    device='phone' if touch else 'desktop'
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.on('console',lambda msg:errors.append(msg.text) if 'Shader Error' in msg.text else None)
    page.route(re.compile(re.escape(url)+r'/src/game/GameEngine\.ts(?:\?.*)?$'),expose)
    page.goto(url)
    press=page.tap if touch else page.click
    choose_sortie(page,'fire',touch)
    page.select_option('#pacific-map','coral')
    page.select_option('#nature-difficulty','cadet')
    page.screenshot(path=shots/f'fire-{device}-menu.jpg',scale='css')
    press('#btn-run')
    hud=page.locator('#fire-tank')
    expect(hud).to_be_visible()
    expect(hud).to_be_in_viewport(ratio=.98)
    expect(page.locator('#fire-litres')).to_have_text('2000 L')
    page.wait_for_function('testEngine.simTime>1')
    page.screenshot(path=shots/f'fire-{device}-approach.jpg',scale='css')
    if touch:
        expect(page.locator('#touch-fire')).to_have_text('Drop')
        expect(page.locator('#touch-fire')).to_be_in_viewport(ratio=.98)
    print(device,'loaded approach',hud.inner_text(),flush=True)
    assert not errors,errors
    for i in [10,14]:
        page.evaluate('i=>window.station=i',i)
        expect(page.locator('#fire-cue')).to_contain_text(re.compile('drop now',re.I))
        expect(page.locator('#fire-diamond')).to_be_visible()
        page.screenshot(path=shots/f'fire-{device}-release-{i}.jpg',scale='css')
        if touch:
            page.locator('#touch-fire').tap(timeout=5000)
        else:
            page.keyboard.press('Space',delay=180)
        expect(page.locator('#fire-litres')).to_have_text('0 L',timeout=4500)
        assert page.evaluate('testEngine.flight.passengerKg')==0
        page.wait_for_timeout(800)
        page.screenshot(path=shots/f'fire-{device}-stream-{i}.jpg',scale='css')
        if i==10:
            expect(page.locator('#fire-count')).to_have_text('1 fire')
            page.evaluate('window.station=-1')
            expect(page.locator('#fire-cue')).to_contain_text('Filling')
            page.screenshot(path=shots/f'fire-{device}-refill.jpg',scale='css')
            expect(page.locator('#fire-litres')).to_have_text('2000 L')
            assert page.evaluate('testEngine.flight.passengerKg')==2000
    expect(page.locator('#end-title')).to_have_text('Wildfire contained')
    expect(hud).to_be_hidden()
    page.screenshot(path=shots/f'fire-{device}-debrief.jpg',scale='css')
    print(device,page.locator('#end-summary').inner_text(),flush=True)
    press('#btn-end-restart')
    expect(page.locator('#fire-count')).to_have_text('2 fires')
    expect(page.locator('#fire-litres')).to_have_text('2000 L')
    press('#btn-hud-lobby')
    expect(page.locator('#pause-screen')).to_be_visible()
    press('#pause-leave-match')
    expect(page.locator('#group-solo')).to_be_visible()
    choose_sortie(page,'run',touch)
    press('#btn-run')
    expect(page.locator('#hud-mission-pill')).to_contain_text('ORANGE SMOKE')
    expect(hud).to_be_hidden()
    assert not errors,errors
    print(device,'success, restart, exit and return to ordinary rescue passed',flush=True)


if __name__=='__main__':
    shots.mkdir(exist_ok=True)
    expect.set_options(timeout=25000)
    with local_game() as server,sync_playwright() as driver:
        browser=driver.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader'])
        try:
            for touch,width,height in [(False,1440,900),(True,915,412)]:
                page=browser.new_page(viewport=dict(width=width,height=height),is_mobile=touch,has_touch=touch)
                try:
                    run(page,server,touch)
                except Exception:
                    page.screenshot(path=shots/'fire-failure.jpg')
                    raise
                finally:
                    page.close()
        finally:
            browser.close()
