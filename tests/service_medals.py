"""Check profile-specific medal art, progress and an in-flight award on loopback."""
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from canyon_trial import script as canyon_driver
from flight_menu import choose_sortie
from volcano_flow import local_game


shots = Path('screenshots')
shots.mkdir(exist_ok=True)


def seed(page):
    awards = page.evaluate("""async()=>{
      const {recordFlight}=await import('/src/game/PilotLog.ts');
      const {serviceAwards}=await import('/src/game/ServiceRecord.ts');
      const change=recordFlight({aircraft:'PBY Catalina',mode:'Hurricane Hunter',
        seconds:250,score:2400,kills:0,assists:0,deaths:0,rescued:2,
        result:'Victory',at:Date.now()-600000,service:{
          awards:['guardian','deck','storm'],lowMetres:8900,landings:3,peakMetres:3220
        }});
      return {earned:change?.newAwards,catalog:serviceAwards};
    }""")
    assert set(awards['earned']) == {'guardian', 'deck', 'storm'}, awards
    return awards['catalog']


def service(page, press, catalog, empty=False):
    panel = page.locator('#pilot-log-service')
    if not panel.evaluate('p=>p.open'):
        press('#pilot-log-service > summary')
    expect(page.locator('#service-count')).to_have_text(f'{0 if empty else 3} / {len(catalog)} earned')
    expect(page.locator('#service-low')).to_have_text('0 / 10 km' if empty else '8.9 / 10 km')
    expect(page.locator('#service-landings')).to_have_text('0' if empty else '3')
    expect(page.locator('#service-peak')).to_have_text('0 m ASL' if empty else '3,220 m ASL')
    expect(page.locator('#service-progress')).to_have_js_property('value', 0 if empty else 8900)
    earned = set() if empty else {'guardian', 'deck', 'storm'}
    expect(page.locator('#service-awards > li')).to_have_count(len(catalog))
    for medal in catalog:
        code = medal['id']
        item = page.locator(f'#service-awards > li[data-award="{code}"]')
        expect(item).to_have_attribute('data-earned', str(code in earned).lower())
        expect(item.locator('strong')).to_have_text(medal['name'])
        expect(item.locator('div > span')).to_have_text('Earned' if code in earned else 'Locked')
        expect(item).to_contain_text(medal['goal'])
        expect(item.locator('svg')).to_be_visible()
        if code == 'low' and not empty:
            expect(page.locator('#service-next')).to_contain_text(medal['goal'])
    history = page.locator('#pilot-log-history .flight-medals [data-award]')
    assert set(history.evaluate_all('ns=>ns.map(n=>n.dataset.award)')) == earned
    assert page.locator('#pilot-log-scroll').evaluate('p=>p.scrollWidth<=p.clientWidth+1')


def debrief(page, catalog):
    # Seed a second short flight. Earn the final 30 m during real simulation
    # before sending the same scripted gate samples as the canyon trial.
    low = next(m for m in catalog if m['id'] == 'low')
    progress = page.evaluate("""async()=>{
      const {recordFlight,readCareer}=await import('/src/game/PilotLog.ts');
      recordFlight({aircraft:'PBY Catalina',mode:'Free Flight',seconds:40,
        score:0,kills:0,assists:0,deaths:0,rescued:0,result:'Completed',at:Date.now()-60000,
        service:{lowMetres:1070,landings:0,peakMetres:60}});
      return readCareer().service;
    }""")
    assert progress['lowMetres'] == 9970 and 'low' not in progress['awards'], progress
    page.evaluate(canyon_driver)
    page.evaluate("""async()=>{
      const {GameEngine}=await import('/src/game/GameEngine.ts');
      const step=GameEngine.prototype.stepSimulation;
      GameEngine.prototype.stepSimulation=function(dt){
        if(this.natureFlight && this.logSeconds<3){
          this.flight.position.y=22;
          this.flight.velocity.y=0;
        }
        return step.call(this,dt);
      };
    }""")
    choose_sortie(page, 'canyon')
    page.select_option('#pacific-map', 'lagoon')
    page.select_option('#canyon-direction', 'reverse')
    page.click('#btn-run')
    expect(page.locator('#circuit-live')).to_be_visible()
    page.wait_for_function('engine.logSeconds>=3')
    result = page.evaluate('flyArches(14)')
    assert result['phase'] == 'success', result
    row = page.locator('#end-career .career-award[data-award=low]')
    expect(row).to_be_visible()
    expect(row.locator('.award-name')).to_have_text(low['name'])
    expect(row.locator('.award-goal')).to_have_text(low['goal'])
    expect(row.locator('svg')).to_be_visible()
    row.scroll_into_view_if_needed()
    page.screenshot(path=shots/'service-medals-debrief.jpg', quality=94)
    page.reload()
    page.click('#btn-pilot-log')
    page.click('#pilot-log-service > summary')
    expect(page.locator('#service-low')).to_have_text('10 / 10 km')
    expect(page.locator('#service-awards > li[data-award=low]')).to_have_attribute('data-earned','true')
    expect(page.locator('#pilot-log-history .flight-medals [data-award=low]')).to_have_count(1)


def check(page, url, touch):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    press = page.tap if touch else page.click
    page.goto(url, timeout=120000)
    catalog = seed(page)
    press('#btn-pilot-log')
    service(page, press, catalog)
    page.locator('#pilot-log-service').evaluate("p=>p.scrollIntoView({block:'start'})")
    name = 'touch' if touch else 'desktop'
    page.screenshot(path=shots/f'service-medals-{name}.jpg', quality=94)
    if touch:
        page.locator('#service-awards > li[data-award=storm]').scroll_into_view_if_needed()
        page.screenshot(path=shots/'service-medals-touch-art.jpg', quality=94)
    else:
        picker = page.locator('#profile-select')
        original = picker.input_value()
        page.click('#profile-new')
        page.fill('#profile-name', 'Kestrel')
        page.click('#profile-save')
        expect(picker.locator('option:checked')).to_have_text('Kestrel')
        service(page, press, catalog, empty=True)
        picker.select_option(original)
        page.reload()
        page.click('#btn-pilot-log')
        expect(picker).to_have_value(original)
        service(page, press, catalog)
        page.click('#pilot-log-close')
        debrief(page, catalog)
    assert not errors, errors
    print(name, 'service medals and progress passed', flush=True)


if __name__ == '__main__':
    expect.set_options(timeout=45000)
    with local_game() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
        try:
            for touch in (True, False):
                page = browser.new_page(viewport=dict(width=740, height=360) if touch else dict(width=1440, height=960),
                                        locale='en-US', is_mobile=touch, has_touch=touch)
                try:
                    check(page, url, touch)
                except Exception:
                    page.screenshot(path=shots/'service-medals-failure.jpg')
                    raise
                finally:
                    page.close()
        finally:
            browser.close()
