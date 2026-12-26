"""Flight-control-driven circuit replay against an isolated local Vite build."""
from pathlib import Path
from playwright.sync_api import expect,sync_playwright
from flight_menu import choose_sortie
from volcano_flow import local_game

shots=Path('screenshots')
shots.mkdir(exist_ok=True)

def pilot(page):
    page.evaluate("""async()=>{
      const {GameEngine}=await import('/src/game/GameEngine.ts');
      const startTrial=GameEngine.prototype.startMission;
      GameEngine.prototype.startMission=function(...args){
        const result=startTrial.apply(this,args);
        if(!this.circuit)return result;
        window.trialEngine=this;
        this.input.approachAssist=true;
        let reduced=false;
        this.input.getPilotInput=()=>{
          const f=this.flight,g=this.circuit.guidance(f.position);
          const delta=((g?.bearing||0)-f.telemetry.headingDeg+540)%360-180;
          if(f.velocity.length()<42)reduced=true;
          return {pitch:0,roll:Math.max(-1,Math.min(1,delta/18)),useAbsoluteThrottle:true,
             throttle:reduced?.505:0,yaw:0,flaps:.5,trimPitch:0,throttleDelta:0};
        };
        return result;
      };
    }""")

def verify(page,url):
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(url,wait_until='domcontentloaded',timeout=150000)
    print('Circuit page ready',flush=True)
    pilot(page)
    choose_sortie(page,'circuit')
    page.select_option('#pacific-map','lagoon')
    expect(page.locator('#trial-ghost')).to_have_value('on')
    page.click('#btn-run')
    live=page.locator('#circuit-live')
    expect(live).to_be_visible()
    expect(live).to_contain_text('Assisted')
    expect(live).to_contain_text('Gate 1 ·')
    print('First gate', live.inner_text(),flush=True)
    page.screenshot(path=shots/'trial-crossing.jpg')
    report=page.locator('#circuit-times')
    expect(report).to_be_visible(timeout=155000)
    expect(page.locator('#end-summary')).to_contain_text('Personal best')
    expect(report).to_contain_text('(you)')
    report.locator('summary').click()
    expect(report.locator('details tr')).to_have_count(11)
    print('Trial finish',report.inner_text(),flush=True)
    page.screenshot(path=shots/'trial-debrief.jpg')
    page.click('#btn-end-restart')
    expect(report).to_be_hidden()
    expect(live).to_contain_text('Racing your ghost')
    # Diverge from the recorded flight so the ghost is visible.
    page.evaluate('''()=>{
       const e=trialEngine;
       const fly=e.input.getPilotInput;
       e.input.getPilotInput=()=>({...fly(),throttle:.05});
    }''')
    page.wait_for_function("""()=>trialEngine.circuit.group.getObjectByName('Personal best · Catalina')?.visible""",timeout=45000)
    page.wait_for_timeout(2200)
    page.screenshot(path=shots/'trial-ghost.jpg')
    print('Visible personal ghost',live.inner_text(),flush=True)
    page.click('#btn-hud-lobby')
    page.click('#pause-leave-match')
    choose_sortie(page,'circuit')
    page.select_option('#trial-ghost','off')
    page.click('#btn-run')
    expect(live).to_contain_text('Splits vs best')
    assert page.evaluate("()=>!trialEngine.circuit.group.getObjectByName('Personal best · Catalina')")
    page.set_viewport_size({'width':915,'height':412})
    expect(live).to_be_in_viewport(ratio=.99)
    page.screenshot(path=shots/'trial-compact.jpg')
    print('Ghost toggle, matching class and compact HUD passed',flush=True)
    assert not errors,errors

if __name__=='__main__':
    expect.set_options(timeout=45000)
    with local_game() as url,sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader','--disable-renderer-backgrounding'])
        page=browser.new_page(viewport={'width':1440,'height':900})
        try:
            verify(page,url)
        except Exception:
            page.screenshot(path=shots/'trial-failure.jpg')
            raise
        finally:
            browser.close()
