"""Play an Air Tag transfer and debrief with an isolated local Vite server.

The fixture holds the pilot near a moving bot, then shortens the clock. The
actual game scores the tag and handles restarts, boundaries and pause.
"""
from pathlib import Path
import re
from playwright.sync_api import sync_playwright, expect
from flight_menu import choose_sortie
from volcano_flow import local_game

shots=Path('screenshots')
shots.mkdir(exist_ok=True)

def edge_labels(browser):
    """Check real CSS layout without starting a mission or reading the game DOM."""
    page=browser.new_page()
    page.set_content('<div class="tag-marker">IT · Kestrel on patrol · 1.8 km</div>')
    page.add_style_tag(path='src/game/air-tag.css')
    for width in (320,915,1440):
        page.set_viewport_size(dict(width=width,height=412))
        page.evaluate("""()=>{
          const label=document.querySelector('.tag-marker');
          for(const below of [true,false]){
            label.classList.toggle('below',below);
            for(const x of [2,50,98]){
              label.style.setProperty('--tag-x',x+'vw');
              const r=label.getBoundingClientRect();
              const pointer=r.left+parseFloat(getComputedStyle(label,'::after').left);
              if(r.left<3.9 || r.right>innerWidth-3.9 || Math.abs(pointer-innerWidth*x/100)>.1){
                throw Error(JSON.stringify({x,below,r,pointer,width:innerWidth}));
              }
            }
          }
        }""")
    page.close()
    print('Air Tag labels and pointers fit both edges and centre at three widths',flush=True)

def capture(route):
    response=route.fetch()
    route.fulfill(response=response,body=response.text()+"""
      const startTag=GameEngine.prototype.startMission;
      GameEngine.prototype.startMission=function(...args){
        window.testPlane=this;
        return startTag.apply(this,args);
      };
      const stepTag=GameEngine.prototype.stepSimulation;
      GameEngine.prototype.stepSimulation=function(dt){
        if(this.tag && window.follow){
          const f=this.flight;
          const bot=this.tag.bots[0].pilot;
          f.position.copy(bot.position).add(new THREE.Vector3(0,10,65));
          f.velocity.copy(bot.velocity);
          f.angularVelocity.set(0,0,0);
        }
        return stepTag.call(this,dt);
      };
    """)

def fly(page,url,touch):
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if 'Shader Error' in m.text else None)
    page.route(re.compile(re.escape(url)+r'/src/game/GameEngine\.ts(?:\?.*)?$'),capture)
    press=page.tap if touch else page.click
    page.goto(url,wait_until='domcontentloaded',timeout=90000)
    choose_sortie(page,'tag',touch)
    press('#btn-run')
    hud=page.locator('#air-tag')
    expect(hud).to_be_visible()
    expect(hud).to_contain_text('You’re IT')
    expect(hud).to_be_in_viewport(ratio=.99)
    page.wait_for_function('testPlane.simTime>1')
    page.screenshot(path=shots/('tag-phone.jpg' if touch else 'tag-desktop.jpg'))
    page.evaluate('window.follow=true')
    page.wait_for_function('testPlane.tag.round.frame.rows[0].tags===1')
    expect(hud).to_contain_text('Evade')
    page.evaluate('testPlane.tag.round.frame.time=.25')
    expect(page.locator('#air-tag-results')).to_be_visible()
    expect(page.locator('#air-tag-results div')).to_have_count(4)
    page.screenshot(path=shots/('tag-end-phone.jpg' if touch else 'tag-end-desktop.jpg'))
    print(page.locator('#air-tag-results').inner_text(),flush=True)
    page.evaluate('window.follow=false')
    press('#btn-end-restart')
    expect(hud).to_have_count(1)
    expect(hud).to_be_visible()
    expect(page.locator('#air-tag-results')).to_be_hidden()
    page.evaluate('testPlane.flight.position.y=-8')
    expect(hud).to_contain_text('Rejoining')
    press('#btn-hud-lobby')
    expect(page.locator('#pause-screen')).to_be_visible()
    press('#pause-leave-match')
    expect(page.locator('#group-solo')).to_be_visible()
    expect(hud).to_be_hidden()
    choose_sortie(page,'run',touch)
    press('#btn-run')
    expect(page.locator('#hud-mission-pill')).to_contain_text('ORANGE SMOKE')
    expect(hud).to_have_count(0)
    expect(page.locator('#air-tag-results')).to_have_count(0)
    assert not errors,errors
    print('Touch' if touch else 'Desktop','tag transfer, round, retry, recovery and exit passed',flush=True)

if __name__=='__main__':
    expect.set_options(timeout=45000)
    with local_game() as url,sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader'])
        edge_labels(browser)
        for touch in [False,True]:
            viewport=dict(width=915,height=412) if touch else dict(width=1440,height=900)
            page=browser.new_page(viewport=viewport,is_mobile=touch,has_touch=touch)
            try:
                fly(page,url,touch)
            except Exception:
                page.screenshot(path=shots/'tag-failure.jpg')
                raise
            finally:
                page.close()
        browser.close()
