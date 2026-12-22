"""Real-time local flight via sampled flight controls only. No time skips,
teleports, snapshots or position holds. Run separately from graphics tests.
"""
from pathlib import Path
import os
import re

from playwright.sync_api import expect, sync_playwright
from volcano_flow import local_game
from flight_menu import choose_sortie


shots = Path('screenshots')
shots.mkdir(exist_ok=True)
incident=os.environ.get('EVAC_INCIDENT','Standard')
region=os.environ.get('EVAC_MAP','lagoon')
seed=int(os.environ.get('EVAC_SEED','0'))


def fly(route):
    response = route.fetch()
    assert response.ok
    route.fulfill(response=response,body=response.text()+"""
      import {evacPilot} from '/tests/evac-pilot.mjs';
      const start=GameEngine.prototype.startMission;
      GameEngine.prototype.startMission=function(cfg,...args) {
        if(cfg.volcano){
          cfg.volcano.seed=window.testSeed;
          window.evacEngine=this;
          const pilot=evacPilot();
          this.input.getPilotInput=()=>pilot(this.flight,this.evacuation.hud,this.simTime);
        }
        return start.call(this,cfg,...args);
      };
    """)


def run(page,url):
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.route(re.compile(re.escape(url)+r'/src/game/GameEngine\.ts(?:\?.*)?$'),fly)
    page.goto(url)
    page.evaluate('(seed)=>window.testSeed=seed',seed)
    choose_sortie(page,'volcano')
    page.select_option('#pacific-map',region)
    page.select_option('#volcano-difficulty','veteran')
    page.select_option('#volcano-incident',incident)
    page.click('#btn-run')
    expect(page.locator('#evac-hud')).to_be_visible()
    page.wait_for_function('evacEngine.simTime>1')
    observed=set()
    for _ in range(850):
        info=page.evaluate("""()=>{
            const {evacuation:{hud:h},flight:f,simTime:t,missionState:m}=evacEngine;
            return [Math.round(t),m,h.site,h.name,h.aboard,h.loading>0,h.missed,h.phase,Math.round(h.distance),Math.round(h.seconds),Math.round(f.position.y),Math.round(f.telemetry.airspeedKnots)];
        }""")
        t,result,site,name,boarded,loading,missed,phase,distance,seconds,y,kt=info
        if result!='playing':
            print(info,flush=True)
            break
        key=(site,phase,loading)
        if key not in observed:
            observed.add(key)
            print(info,flush=True)
            page.screenshot(path=shots/f'evac-pilot-{region}-{site}-{phase}-{int(loading)}.jpg')
        assert not errors,errors
        page.wait_for_timeout(850)
    expect(page.locator('#end-title')).to_have_text('All evacuees safe')
    expect(page.locator('#evac-manifest tbody tr[data-outcome=saved]')).to_have_count(3)
    page.screenshot(path=shots/f'evac-pilot-{region}-debrief.jpg')
    print(page.locator('#end-summary').inner_text(),flush=True)
    assert not errors,errors


if __name__=='__main__':
    expect.set_options(timeout=20000)
    with local_game() as url,sync_playwright() as driver:
        browser=driver.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader','--disable-renderer-backgrounding'])
        page=browser.new_page(viewport=dict(width=1440,height=900))
        try:
            run(page,url)
        except Exception:
            page.screenshot(path=shots/'evac-pilot-failure.jpg')
            raise
        finally:
            browser.close()
