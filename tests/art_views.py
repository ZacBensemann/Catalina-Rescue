"""Repeatable local photo views of live aircraft, arch and ship geometry."""
import argparse
from datetime import timedelta
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from history_capture import SEED, START
from flight_menu import choose_sortie
from queenstown import graphics_error, verify_image
import volcano_flow


def capture(url, browser, subject):
    page = browser.new_page(viewport=dict(width=1440, height=900), device_scale_factor=1)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('console', lambda msg: errors.append(msg.text[:450]) if graphics_error.search(msg.text) else None)
    page.add_init_script(SEED + "Object.defineProperty(navigator,'getGamepads',{value:()=>[]});")
    page.clock.install(time=START)
    page.clock.pause_at(START + timedelta(minutes=1))
    page.goto(url, timeout=90000)
    page.evaluate("""async()=>{
      const {GameEngine}=await import('/src/game/GameEngine.ts')
      const start=GameEngine.prototype.startMission;
      GameEngine.prototype.startMission=function(config,...args){
        window.engine=this;config.natureSeed=0;
        return start.call(this,config,...args)
      }
    }""")
    page.clock.run_for(512)
    mode = dict(arches='canyon', carrier='qualification', survivors='run').get(subject, 'free')
    choose_sortie(page, mode)
    if mode == 'free':
        page.select_option('#pacific-map', 'lagoon')
        page.select_option('#pacific-plane', 'catalina' if subject in ('wreck','coast') else subject)
    if mode == 'canyon':
        page.select_option('#pacific-map', 'rift')
        page.select_option('#canyon-direction', 'forward')
    page.clock.run_for(512)
    page.click('#btn-run')
    expect(page.locator('#lobby-root[inert], #hud-root:not(.hidden)')).to_have_count(1)
    if page.locator('#lobby-root[inert]').count():
        page.clock.fast_forward(1380)
    expect(page.locator('#hud-root:not(.hidden)')).to_have_count(1)
    page.clock.run_for(800)
    if subject == 'coast':
        page.wait_for_function('()=>!!engine.world.coastLayers?.length', polling=50, timeout=15000)
        page.evaluate("""()=>{
          const w=engine.world,t=w.group.getObjectByName('coast-trunk');
          const m=t.matrix.clone(),p=t.position.clone();
          t.getMatrixAt(0,m);p.setFromMatrixPosition(m);
          const nearest=w.islands.reduce((a,b)=>Math.hypot(a.x-p.x,a.z-p.z)<Math.hypot(b.x-p.x,b.z-p.z)?a:b);
          window.anchor=engine.camera.clone();
          anchor.position.copy(p);
          anchor.rotation.set(0,Math.atan2(p.x-nearest.x,p.z-nearest.z),0);
        }""")
    if subject == 'wreck':
        # Replay a single settled wreck packet using the game's own placement,
        # buoyancy and model selection. No multiplayer connection required.
        page.evaluate("""async()=>{
          const {SettledWrecks}=await import('/src/game/SettledWrecks.ts');
          const e=engine,p=e.flight.position.clone();p.y=0;
          const sites=new SettledWrecks(e.scene);
          sites.sync([[1,35,1,0,p.x,0,p.z,0,0,0,1,0,0,0]]);
          sites.update(0,e.world,e.entities,e.simTime,e.weatherSystem.getState().seaState,p);
          window.anchor=sites.sites.get(1).mesh;
        }""")
    if subject == 'survivors':
        page.evaluate("""()=>{
          const e=engine,raft=e.entities.objectives.find(o=>o.type==='rescue');
          if(!raft)throw Error('No survivors');
          window.anchor=raft.mesh;
        }""")
    if not args.source and subject in ('corsair','catalina','carrier','wreck','arches'):
        for kit in (['corsair','cockpit'] if subject == 'corsair' else ['damage' if subject=='wreck' else subject]):
            page.wait_for_function('name=>!!engine.scene.getObjectByName("Blender "+name)', arg=kit, polling=75, timeout=12000)
    # The clock is paused. Frame the actual local object in the running scene
    # using the flight photo renderer. Do not alter the aircraft pose or light.
    def photo(label, offset, focus, fov):
        page.evaluate("""([subject,offset,focus,fov])=>{
          const e=engine,c=e.camera.clone();
          const obj=window.anchor || (subject==='carrier'?e.recoveryDeck.root:subject==='arches'?
            e.scene.getObjectByName('Basalt arch 1'):(e.landPlane||e.aircraft).root);
          if(!obj.visible || e.missionState!=='playing')throw Error('Subject not in flight');
          const world=v=>obj.localToWorld(c.position.clone().fromArray(v));
          c.clearViewOffset();c.fov=fov;c.updateProjectionMatrix();
          c.position.copy(world(offset));c.lookAt(world(focus));c.updateMatrixWorld();
          e.world.updateCoast(c.position);
          if(subject==='coast' && !e.world.group.getObjectByName('near-trunk')?.count)throw Error('No close palms');
          e.postFX.setCamera(c);
          e.postFX.render();
          e.postFX.setCamera(e.camera);
        }""", [subject,offset,focus,fov])
        frame = page.screenshot(path=args.folder/(label+'.jpg'), quality=97, style='#hud-root{opacity:0!important}')
        print(label, verify_image(page,frame), errors, flush=True)
        assert not errors, errors
    if subject == 'corsair':
        photo('aviator',[-1.52,1.47,-.48],[0,.96,1.14],26)
        photo('corsair', [-6.8,2.85,-8.1],[0,.06,-.9],36)
        photo('hood', [3.5,2,-5.3],[0,.12,-1.8],33)
    if subject == 'catalina':
        photo('pilots',[-.65,2.06,-8.5],[0,1.85,-4.8],21)
        photo('catalina', [-14,9,-17],[0,1.6,-2],39)
        photo('radial', [-7.6,5.5,-6.3],[-3.9,3.3,-2.6],36)
    if subject == 'carrier':
        photo('carrier', [-58,46,73],[9,24,-9],34)
        photo('tower', [-25,36,-46],[16,36,-10],42)
    if subject == 'arches':
        photo('arches', [-125,177,-660],[0,106,0],44)
    if subject == 'coast':
        photo('coast',[9,17,24],[0,12,0],42)
    if subject == 'wreck':
        photo('wreck',[11,6,-11],[4,1,-2],36)
    if subject == 'mitchell':
        photo('bombercrew',[-.65,1.46,-6.9],[0,1.25,-3.2],21)
    if subject == 'survivors':
        photo('survivor',[2.5,3.25,7],[0,1.7,0],37)
        page.evaluate("""async()=>{
          const {buildEvacPassengers}=await import('/src/entities/EvacPassengers.ts');
          const group=buildEvacPassengers(engine.entities.rescueModel.hull.material);
          window.anchor.add(group.mesh);group.show(5);
        }""")
        photo('party',[-2,7,6],[0,1,0],40)
    page.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder',type=Path)
    parser.add_argument('--source',type=Path,help='Earlier checkout without the Blender kits')
    parser.add_argument('--subjects',nargs='+',default=['corsair','catalina','carrier','arches','coast','wreck'])
    args=parser.parse_args()
    if args.source:
        volcano_flow.root=args.source.resolve()
    args.folder.mkdir(exist_ok=True,parents=True)
    expect.set_options(timeout=20000)
    with volcano_flow.local_game() as origin, sync_playwright() as driver:
        browser=driver.chromium.launch(channel='msedge',args=['--enable-gpu','--use-angle=d3d11','--mute-audio'])
        for model in args.subjects:
            capture(origin,browser,model)
        browser.close()
