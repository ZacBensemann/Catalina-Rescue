"""Inspect both depot states from a repeatable in-world camera, then test debrief.
Use the real drop button over each initial site. The follow-up is scripted:
place the B-25 at patrols for scans or supply two casualties, then fly home.
"""
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from volcano_flow import local_game
from flight_menu import choose_sortie

shots = Path('screenshots')
shots.mkdir(exist_ok=True)
install = """async () => {
  const {GameEngine}=await import('/src/game/GameEngine.ts');
  const start=GameEngine.prototype.startMission;
  GameEngine.prototype.startMission=function(...args){
    const result=start.apply(this,args);
    window.engine=this;
    if(!this.blackoutCamera){
      const draw=this.postFX.render.bind(this.postFX);
      this.postFX.render=()=>{
        if(window.closeup && this.depot){
          const p=this.depot.root.position;
          this.camera.position.set(p.x+65,p.y+39,p.z-78);
          this.camera.lookAt(p.x,p.y+9,p.z);
          this.camera.updateMatrixWorld();
        }
        draw();
      };
      this.blackoutCamera=true;
    }
    return result;
  }
}"""
expect.set_options(timeout=30000)
with local_game() as url, sync_playwright() as p:
    b=p.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader'])
    page=b.new_page(viewport=dict(width=1440,height=900))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text[:256]) if 'Shader Error' in m.text else None)
    try:
        page.goto(url, timeout=90000)
        page.evaluate(install)
        choose_sortie(page,'blackout')
        page.click('#btn-run')
        for branch in ('fuel','radar'):
            if branch=='radar':
                page.click('#btn-end-restart')
            page.wait_for_function('window.engine?.missionState==="playing" && engine.depotHp===100')
            if branch=='fuel':
                page.evaluate("window.closeup=true;document.querySelector('#hud-root').style.visibility='hidden'")
                page.wait_for_timeout(1100)
                page.screenshot(path=shots/'blackout-depot-intact.jpg',quality=95)
                page.evaluate("window.closeup=false;document.querySelector('#hud-root').style.visibility=''")
            cue='Coastal radar' if branch=='radar' else 'Fuel depot'
            page.wait_for_function("c=>document.querySelector('#run-guide').innerText.includes('DROP NOW · '+c)",arg=cue,timeout=65000)
            page.click('#btn-hud-bomb')
            page.wait_for_function("b=>engine.world.coastalDefence.state.firstSite===b",arg=branch,timeout=20000)
            if branch=='fuel':
                page.evaluate("window.closeup=true;document.querySelector('#hud-root').style.visibility='hidden'")
                page.wait_for_timeout(2800)
                page.screenshot(path=shots/'blackout-depot-wreck.jpg',quality=95)
                page.evaluate("window.closeup=false;document.querySelector('#hud-root').style.visibility=''")
                for i in (1,2):
                    page.evaluate("""()=>{const s=engine.world.coastalDefence.state;
                      const boat=engine.entities.enemies.find(e=>e.kind==='gunboat'&&!s.scanned.includes(e.id));
                      engine.flight.position.set(boat.position.x,320,boat.position.z)}""")
                    page.wait_for_function('i=>engine.world.coastalDefence.state.scanned.length===i',arg=i)
            else:
                page.evaluate("engine.entities.enemies.filter(e=>e.kind==='gunboat').slice(0,2).forEach(e=>e.hp=0)")
            page.wait_for_function("engine.world.coastalDefence.state.stage==='return'")
            page.evaluate("engine.flight.position.set(0,320,260)")
            expect(page.locator('#end-summary')).to_contain_text('Tender reached')
            expect(page.locator('#end-summary')).to_contain_text('2/2')
            print(branch,page.locator('#end-summary').inner_text(),flush=True)
            page.screenshot(path=shots/f'blackout-{branch}-debrief.jpg',quality=94)
        assert not errors,errors
    except Exception:
        print(errors,page.evaluate('window.engine?.world.coastalDefence?.state'),flush=True)
        page.screenshot(path=shots/'blackout-depot-error.jpg')
        raise
    finally:
        b.close()
