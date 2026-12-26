"""Local formation damage fixture. Real physics, propellers, HUD and R input."""
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

from flight_menu import choose_sortie
from volcano_flow import local_game


shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def launch(page, url, duel):
    page.goto(url, wait_until='domcontentloaded', timeout=120000)
    choose_sortie(page, 'free')
    page.select_option('#pacific-plane', 'catalina')
    # Vite has no relay. Supply the roster at launch and exercise the real
    # non-arena dogfight and duel code, including the duel shot adjudicator.
    page.evaluate("""async duel => {
      const {GameEngine}=await import('/src/game/GameEngine.ts');
      const {multiplayer:net}=await import('/src/net/MultiplayerClient.ts');
      const launch=GameEngine.prototype.startMission;
      GameEngine.prototype.startMission=function(config,...args){
        const players=[
          {id:'lead',host:true,seat:'pilot',name:'Lead',ready:true},
          {id:'wing',host:false,seat:'wingman',name:'Wing',ready:true}
        ];
        // A crew member at Ops with neutral input prevents an AI repair.
        if(!duel)players.push({id:'ops',host:false,seat:'ops',name:'Ops',ready:true,aircraftId:'lead'});
        net._playerId='lead';
        net._status='in_room';
        net._room={t:'room',hostId:'lead',code:'52525',players,mode:'wingman',maxPlayers:16,
          seats:{pilot:'lead',gunner:null,ops:duel?null:'ops'}};
        const cfg={...config,sortie:'dogfight',duel,enemyFighters:duel?0:1,enemyGunboats:0,escorts:0};
        const result=launch.call(this,cfg,...args);
        window.engine=this;
        return result;
      };
    }""", duel)
    page.click('#btn-run')
    page.mouse.move(720,405)
    expect(page.locator('#hud-mission-pill')).to_contain_text('DUEL' if duel else 'ISLAND FURY')
    page.wait_for_function('engine.simTime>.25')
    assert page.evaluate("""() => engine.formation.radialCombat && !engine.landPlane && !engine.arena &&
        engine.flight.leftEngineDamage===0 && engine.flight.rightEngineDamage===0""")


def check(page, url, duel):
    name = 'duel' if duel else 'coop'
    errors = []
    page.on('pageerror',lambda error:errors.append(str(error)))
    launch(page,url,duel)
    cue = page.locator('#climb-cue[data-engine]')
    expect(cue).to_have_count(0)
    page.evaluate("""() => {
      const e=engine;
      if(e.formation.duel) e.formation.duel.queueShot('lead',71,true);
      else {
        e.repairCooldown=8;
        e.enemyDamage(.71*e.aircraft.maxHull);
      }
    }""")
    expect(cue).to_be_visible()
    expect(cue).to_contain_text(re.compile('Left engine out.*Right rudder',re.I))
    page.wait_for_function("""() => {
      const f=engine.flight, a=engine.aircraft;
      const l=a.propLeft.userData,r=a.propRight.userData;
      return f.leftEngineDamage===100 && f.rightEngineDamage===0 &&
        a.leftEngineDamage===100 && a.rightEngineDamage===0 &&
        l.blades.visible && !l.disc.visible && !r.blades.visible && r.disc.visible;
    }""")
    # Allow the flash to fade so the windmilling blades and smoke are legible.
    page.wait_for_function('engine.simTime>1.6')
    page.screenshot(path=shots/f'formation-engines-{name}.jpg',quality=94)
    print(name, cue.inner_text(), flush=True)
    if duel:
        expect(cue).not_to_contain_text('Repair')
    else:
        expect(cue).to_contain_text('Repair')
    page.keyboard.down('r')
    try:
        start = page.evaluate('() => {engine.repairCooldown=0; return engine.simTime;}')
        page.wait_for_function('t=>engine.simTime>t+.25',arg=start)
    finally:
        page.keyboard.up('r')
    if duel:
        assert page.evaluate('engine.formation.duel.lead===29 && engine.flight.leftEngineDamage===100')
        expect(cue).to_contain_text('Left engine out')
    else:
        expect(cue).to_contain_text('Left engine damaged')
        page.wait_for_function("""() => {
          const f=engine.flight, a=engine.aircraft;
          return f.leftEngineDamage>0 && f.leftEngineDamage<100 && !f.rightEngineDamage &&
            a.propLeft.userData.disc.visible && !a.propLeft.userData.blades.visible;
        }""")
        print('Partial repair',page.evaluate('engine.flight.leftEngineDamage'),'% left damage',flush=True)
        page.screenshot(path=shots/'formation-engines-repair.jpg',quality=94)
        # Skip the remaining cooldown, then use the same normal key to patch
        # above the healthy threshold. The warning must clear on its own.
        page.keyboard.down('r')
        try:
            page.evaluate('engine.repairCooldown=0')
            page.wait_for_function('engine.aircraft.hull/engine.aircraft.maxHull>=.65')
        finally:
            page.keyboard.up('r')
        expect(cue).to_have_count(0)
        assert page.evaluate('!engine.flight.leftEngineDamage && !engine.flight.rightEngineDamage')
    assert page.evaluate("engine.missionState==='playing'")
    assert not errors, errors


with local_game() as url, sync_playwright() as driver:
    browser=driver.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader'])
    try:
        for duel in (False,True):
            page=browser.new_page(viewport={'width':1440,'height':810})
            try:
                check(page,url,duel)
            except Exception:
                page.screenshot(path=shots/'formation-engines-failure.jpg')
                raise
            finally:
                page.close()
    finally:
        browser.close()
