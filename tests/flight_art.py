"""Matched in-flight art captures. Run python tests/flight_art.py <folder>.

--source points to an optional local checkout with dependencies available.
Only the test page positions the player, using the first gate or fire cell.
No hooks ship in the game. Keep the JPEGs for review before archiving.
"""
import argparse
from datetime import timedelta
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
import volcano_flow
from flight_menu import choose_sortie
from history_capture import START, SEED
from queenstown import graphics_error, verify_image


def capture(browser, url, folder, region, mixed=False):
    fire = region == 'coral'
    page = browser.new_page(viewport=dict(width=1440, height=900), device_scale_factor=1)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('console', lambda msg: errors.append(msg.text[:1500]) if graphics_error.search(msg.text) else None)
    page.add_init_script(SEED + "Object.defineProperty(navigator,'getGamepads',{value:()=>[]});")
    page.clock.install(time=START)
    page.clock.pause_at(START + timedelta(minutes=1))
    try:
        page.goto(url, wait_until='load', timeout=90000)
        page.evaluate("""async()=>{
          const {GameEngine}=await import('/src/game/GameEngine.ts');
          const start=GameEngine.prototype.startMission;
          GameEngine.prototype.startMission=function(config,...args){
            window.engine=this;
            config.natureSeed=0;
            return start.call(this,config,...args);
          };
        }""")
        page.clock.run_for(512)
        choose_sortie(page, 'fire' if fire else 'canyon')
        page.select_option('#pacific-map', region)
        page.select_option('#nature-difficulty','cadet')
        if not fire:
            page.select_option('#canyon-direction','forward')
        page.clock.run_for(512)
        page.click('#btn-run')
        expect(page.locator('#lobby-root[inert], #hud-root:not(.hidden)')).to_have_count(1)
        if page.locator('#lobby-root[inert]').count():
            page.clock.fast_forward(1380)
        expect(page.locator('#hud-root')).not_to_have_class(re.compile(r'\bhidden\b'))
        page.clock.run_for(640)
        def record(view):
            assert page.evaluate("engine.missionState==='playing'")
            expect(page.locator('#btn-hud-cam')).to_contain_text('CHASE')
            page.mouse.move(1439,899)
            page.evaluate('document.fonts.ready')
            pose=page.evaluate("""()=>{
              const {flight:f,camera:c}=engine;
              return [f.position,f.quaternion,c.position,c.quaternion].flatMap(v=>v.toArray()).map(v=>+v.toFixed(5));
            }""")
            frame=page.screenshot(path=folder/(view+'.jpg'), quality=96)
            print(view,pose,verify_image(page,frame),flush=True)
            assert not errors,errors
        if not fire:
            record(region+'-wide')
        data = page.evaluate("""()=>{
          const {flight:f,natureFlight:m,wildfire:w}=engine;
          const g=w?w.hud.cells[10]:m.gates[0];
          const angle=w?w.spawn.heading:Math.atan2(-g.nx,-g.nz);
          const range=w?380:275;
          f.position.set(g.x+Math.sin(angle)*range,g.y+(w?86:0),g.z+Math.cos(angle)*range);
          f.velocity.set(-Math.sin(angle)*50,0,-Math.cos(angle)*50);
          f.angularVelocity.set(0,0,0);
          f.quaternion.setFromAxisAngle(f.position.clone().set(0,1,0),angle);
          engine.cameraRig.reset();
          return [g.name,...f.position.toArray()];
        }""")
        page.clock.run_for(1280)
        expect(page.locator('#fire-tank' if fire else '#nature-hud')).to_be_visible()
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        if fire:
            assert page.evaluate("engine.wildfire.hud.cells[10].heat>0")
        else:
            assert data[0]=={'lagoon':'Cathedral','rift':'Jungle Tunnel','fjord':'Sky Bridge'}[region]
            forward,side=page.evaluate("""()=>{
              const g=engine.natureFlight.gates[0],p=engine.flight.position;
              return [(g.x-p.x)*g.nx+(g.z-p.z)*g.nz,(g.x-p.x)*g.nz-(g.z-p.z)*g.nx];
            }""")
            assert abs(forward-210)<5 and abs(side)<5,(forward,side)
        record(region)
        if mixed and region=='lagoon':
            # Approach the first open gates in order using the same physical
            # crossing sweeps as the ghost replay test. Never set a split.
            from canyon_trial import script
            page.evaluate(script)
            for index in range(1,6):
                result=page.evaluate('i=>flyGates(i)',index)
                assert len(result['times'])==index and result['phase']=='playing',result
                move=page.evaluate("""i=>{
                  const {flight:f,natureFlight:m}=engine,g=m.gates[i];
                  const yaw=Math.atan2(-g.nx,-g.nz);
                  f.position.set(g.x-320*g.nx, g.y+(g.maneuver==='climb'?-24:g.maneuver==='dive'?32:0),g.z-320*g.nz);
                  f.velocity.set(g.nx*52,0,g.nz*52);
                  f.angularVelocity.set(0,0,0);
                  f.quaternion.setFromAxisAngle(f.position.clone().set(0,1,0),yaw);
                  engine.cameraRig.reset();
                  return g.maneuver||'arch';
                }""", index)
                page.clock.run_for(1056)
                assert page.evaluate('engine.natureFlight.checkpoint')==index
                if move in ('right','left'):
                    expect(page.locator('#nature-hud')).to_contain_text('Bank '+move)
                record('gate-'+str(index+1)+'-'+move)
    except Exception:
        print(region,errors,flush=True)
        page.screenshot(path=folder/(region+'-failure.jpg'))
        raise
    finally:
        page.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder',type=Path)
    parser.add_argument('--source',type=Path)
    parser.add_argument('--mixed',action='store_true',help='Also sample the first five transitions on Island Fury')
    parser.add_argument('--maps',nargs='+',choices=['lagoon','rift','fjord','coral'],default=['lagoon','rift','fjord','coral'])
    args=parser.parse_args()
    if args.source:
        volcano_flow.root=args.source.resolve()
    args.folder.mkdir(exist_ok=True,parents=True)
    expect.set_options(timeout=20000)
    with volcano_flow.local_game() as url, sync_playwright() as driver:
        browser=driver.chromium.launch(channel='msedge',args=['--mute-audio','--enable-gpu','--use-angle=d3d11'])
        try:
            for region in args.maps:
                capture(browser,url,args.folder,region,args.mixed)
        finally:
            browser.close()
