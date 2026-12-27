"""Check canyon splits and a real saved ghost using scripted gate approaches."""
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie
from volcano_flow import local_game

shots = Path('screenshots')
shots.mkdir(exist_ok=True)

# Sample on both sides of each plane, including the actual collision sweeps.
# No writes to the clock, splits, personal best store, HUD or mission phase.
script = """async () => {
  const {GameEngine}=await import('/src/game/GameEngine.ts');
  const start=GameEngine.prototype.startMission;
  GameEngine.prototype.startMission=function(...args){
    window.engine=this;
    return start.apply(this,args);
  };
  window.flyGates=(count)=>{
    const m=engine.natureFlight,f=engine.flight,up=f.position.clone().set(0,1,0);
    const h=m.trial.hud;
    if(m.gates.length!==14 || m.gates.filter(g=>g.maneuver).length!==8)throw Error('Expected mixed course');
    const speed=count===1?45:55;
    const position=f.position.clone(),velocity=f.velocity.clone(),quaternion=f.quaternion.clone();
    for(const g of m.gates.slice(h.times.length,count)){
      velocity.set(g.nx,0,g.nz).multiplyScalar(speed);
      quaternion.setFromAxisAngle(up,Math.atan2(-g.nx,-g.nz));
      for(const d of [-5,5]){
        const target=position.clone().set(g.x+d*g.nx,g.y,g.z+d*g.nz);
        const length=target.distanceTo(position);
        const steps=Math.ceil(length/10);
        for(let i=steps;i>0;i--){
          position.lerp(target,1/i);
          m.update(length/((h.previous && g===m.gates[4]?36:speed)*steps),{position,velocity,onWater:false,bankDeg:0,quaternion},
            engine.input.approachAssist,engine.config.conditions);
          if(m.hud.phase==='failed')throw Error(m.hud.objective);
        }
      }
    }
    // Resume physics from the exit instead of sweeping back through the arch.
    f.position.copy(position);
    f.velocity.copy(velocity);
    f.quaternion.copy(quaternion);
    return {phase:m.hud.phase,times:h.times,previous:h.previous,summary:h.summary,
      ghost:h.ghost,visible:!!m.group.getObjectByName('Personal best · Catalina')?.visible};
  };
}"""


def check(page, url):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url, wait_until='domcontentloaded', timeout=120000)
    page.evaluate(script)
    choose_sortie(page, 'canyon')
    page.select_option('#pacific-map', 'lagoon')
    direction = page.locator('#canyon-direction')
    ghost = page.locator('#trial-ghost')
    expect(direction).to_be_visible()
    expect(ghost).to_be_visible()
    for value in ('forward', 'random', 'reverse'):
        direction.select_option(value)
        expect(direction).to_have_value(value)
    for value in ('off', 'on'):
        ghost.select_option(value)
        expect(ghost).to_have_value(value)
    page.wait_for_timeout(650)
    page.screenshot(path=shots/'canyon-trial-menu.jpg',quality=94)
    page.click('#btn-run')
    live = page.locator('#nature-hud #circuit-live')
    expect(live).to_be_visible()
    page.wait_for_function('engine.natureFlight.trial.hud.elapsed > 0')
    assert page.evaluate('engine.natureFlight.gates[0].z<0')
    result = page.evaluate('flyGates(14)')
    print('Reverse finish', result, flush=True)
    times = result['times']
    assert result['phase'] == 'success' and len(times) == 14, result
    assert all(a < b for a, b in zip([0]+times, times)), result
    report = page.locator('#circuit-times')
    expect(report).to_be_visible()
    expect(page.locator('#end-summary')).to_contain_text('Personal best')
    splits = report.locator('details:not(.lap-replay) summary')
    expect(splits).to_contain_text('14')
    splits.click()
    expect(report.locator('details:not(.lap-replay) tr')).to_have_count(15)
    expect(report.locator('details:not(.lap-replay) tr').nth(4)).to_be_in_viewport()
    page.screenshot(path=shots/'canyon-trial-finish.jpg', quality=94)
    splits.click()
    report.locator('.lap-replay summary').click()
    expect(report.locator('.lap-replay canvas')).to_be_visible()
    report.get_by_role('button',name='Next gate').click()
    page.screenshot(path=shots/'canyon-trial-replay.jpg',quality=94)
    report.locator('.lap-replay summary').click()
    page.click('#btn-end-restart')
    expect(report).to_be_hidden()
    expect(live).to_contain_text(re.compile('ghost', re.I))
    retry = page.evaluate('flyGates(1)')
    print('Retry split', retry, flush=True)
    assert retry['previous'] == times and retry['ghost'] and retry['visible'], retry
    assert len(retry['times']) == 1 and retry['times'][0] > times[0], retry
    expect(live.locator('strong')).to_contain_text('Gate 1 ·')
    expect(live).to_contain_text(re.compile('behind', re.I))
    page.screenshot(path=shots/'canyon-trial-ghost.jpg', quality=94)
    slower=page.evaluate('flyGates(14)')
    assert slower['phase']=='success' and slower['times'][-1]>times[-1],slower
    expect(report).to_be_visible()
    report.locator('.lap-replay summary').click()
    jump=report.locator('.lap-review')
    expect(jump).to_contain_text('Review gate 5')
    jump.click()
    expect(report.locator('.lap-buttons button').nth(1)).to_have_text('Pause')
    expect(report.locator('.lap-buttons button').nth(1)).to_be_in_viewport(ratio=.95)
    page.screenshot(path=shots/'canyon-trial-review.jpg',quality=94)
    assert not errors, errors


if __name__ == '__main__':
    expect.set_options(timeout=45000)
    with local_game() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport=dict(width=1440, height=900))
        try:
            check(page, url)
        except Exception:
            page.screenshot(path=shots/'canyon-trial-failure.jpg')
            raise
        finally:
            browser.close()
