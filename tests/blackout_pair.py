"""Fly the radar-first Blackout branch on two private, loopback Vite clients."""
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from canyon_pair import local_relay
from volcano_flow import local_game


shots = Path('screenshots')
shots.mkdir(exist_ok=True)

# Keep the short release window independent of screenshot and driver latency.
# Read the actual cue, press the HUD bomb button once, and let flight physics,
# the bomb, patrol, and relay determine the outcome on the two clients.
instrument = """async lead=>{
  const {GameEngine}=await import('/src/game/GameEngine.ts');
  const start=GameEngine.prototype.startMission;
  const trace=window.trace={};
  GameEngine.prototype.startMission=function(...args){
    const result=start.apply(this,args);
    window.engine=this;
    trace.launch={model:this.config.model,low:!!this.config.navalLow,
      high:this.flight.position.y>200,blackout:this.config.blackout};
    const tick=()=>{
      const guide=document.querySelector('#run-guide');
      const text=guide?.innerText||'';
      const op=this.world.coastalDefence;
      if(op?.state.blackout && op.state.stage==='opening' && /radar/i.test(text) &&
         /fuel/i.test(text) && guide.getClientRects().length)trace.opening??=text;
      if(lead && !trace.released && /DROP NOW/i.test(text) && /radar/i.test(text)
        && op?.radarRun(this.flight.position,this.flight.velocity)){
        const button=document.querySelector('#btn-hud-bomb');
        if(button && !button.hidden && !button.disabled){
          button.click();
          trace.released={text,time:this.simTime,active:this.bombs.active.length};
        }
      }
      if(op?.state.firstSite)trace.branch??={...op.state};
      if(!trace.branch)requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return result;
  };
}"""


def check(browser, url, port):
    errors = []
    host, wing = [browser.new_page(viewport=dict(width=1440, height=900)) for _ in range(2)]
    for page, name in ((host, 'Harbour'), (wing, 'Tern')):
        page.on('pageerror', lambda exc, pilot=name: errors.append(f'{pilot}: {exc}'))
        page.add_init_script("""window.WebSocket=class extends WebSocket {
          constructor(url,...args){
            super(String(url).replace('ws://127.0.0.1:5174','ws://127.0.0.1:%d'),...args);
          }
        };""" % port)
        page.goto(url, timeout=120000)
        page.evaluate(instrument, page is host)
        page.click('#group-multi')
        if page is host:
            page.click('#list-multi [data-mode-choice=arena]')
            page.click('#btn-run')
        page.fill('#link-name', name)
    host.click('#link-host')
    code = host.locator('#link-room-code')
    expect(code).to_have_text(re.compile(r'^\d{5}$'))
    room = code.inner_text()
    wing.fill('#link-code', room)
    wing.click('#link-join')
    wing.click('[data-station=wingman]')
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
    host.click('#list-multi [data-mode-choice=coop-blackout]')
    host.select_option('#pacific-map','rift')
    wing.click('#link-back')
    for selector, value in [('#pacific-map','rift'),('#naval-count', 'blackout'), ('#pacific-plane', 'mitchell'),
                            ('#naval-entry', 'high')]:
        expect(host.locator(selector)).to_have_value(value)
        expect(wing.locator(selector)).to_have_value(value)
        expect(wing.locator(selector)).to_be_disabled()
    expect(host.locator('#btn-run')).to_contain_text(re.compile('Launch Blackout', re.I))
    host.bring_to_front()
    host.click('#btn-run')
    for page in (host, wing):
        expect(page.locator('#hud-mission-pill')).to_contain_text(re.compile('Blackout', re.I))
        page.wait_for_function('!!trace.opening')
        launch = page.evaluate('trace.launch')
        assert launch == dict(model='mitchell', low=False, high=True, blackout=True), launch
    host.screenshot(path=shots/'blackout-pair-approach.jpg', quality=94)
    host.wait_for_function('!!trace.released', timeout=65000)
    released = host.evaluate('trace.released')
    print('Radar release', released, flush=True)
    assert released['active'] == 1, released
    branches = []
    for page, seat in ((host, 'lead'), (wing, 'wing')):
        page.wait_for_function('''() => {
          const s=engine.world.coastalDefence.state;
          return s.firstSite && s.scrambled>=2;
        }''', timeout=65000)
        op = page.evaluate('engine.world.coastalDefence.state')
        print(seat, page.evaluate('trace'), op, flush=True)
        assert op['blackout'] and op['fuelHp'] == 100 and op['radarHp'] == 0, op
        branches.append((op['firstSite'], op['route'], op['stage']))
        expect(page.locator('#run-guide')).to_contain_text(re.compile('Strike', re.I))
        page.screenshot(path=shots/f'blackout-pair-{seat}.jpg', quality=94)
    assert branches == [('radar', 'strike', 'strike')]*2, branches
    host.click('#btn-hud-lobby')
    host.click('#pause-end-match')
    for page in (host, wing):
        expect(page.locator('#crew-link.room-docked[open]')).to_be_visible()
        expect(page.locator('#link-room-code')).to_have_text(room)
        expect(page.locator('#hud-mission-pill')).to_be_hidden()
    assert not errors, errors
    print('Both pilots back in the original Blackout lobby', flush=True)


if __name__ == '__main__':
    expect.set_options(timeout=45000)
    with local_game() as url, local_relay(url) as port, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader',
            '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'])
        try:
            check(browser, url, port)
        except Exception:
            for i, context in enumerate(browser.contexts):
                for page in context.pages:
                    print(page.evaluate('({trace:window.trace,op:window.engine?.world?.coastalDefence?.state})'),
                          flush=True)
                    page.screenshot(path=shots/f'blackout-pair-failure-{i}.jpg')
            raise
        finally:
            browser.close()
