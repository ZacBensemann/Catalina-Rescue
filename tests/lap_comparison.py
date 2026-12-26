"""Two synthetic lap paths on real courses. Check replay interaction without a physical controller."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from volcano_flow import local_game

shots=Path('screenshots')
shots.mkdir(exist_ok=True)

with local_game() as url, sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge',args=['--mute-audio'])
    try:
        page=browser.new_page(viewport={'width':420,'height':760},has_touch=True)
        page.route('**/lap-test',lambda r:r.fulfill(content_type='text/html',body="""
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <body style="background:#102433"><div class="hud-brand"></div><div id="end-summary"></div></body>
        """))
        page.goto(url+'/lap-test')
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        courses=page.evaluate("""async ()=>{
          const {CircuitDisplay}=await import('/src/ui/CircuitDisplay.ts');
          const {courses,start}=await import('/src/game/LagoonCircuit.ts');
          const {MenuEdit}=await import('/src/ui/MenuEdit.ts');
          const ui=new CircuitDisplay(document.body);
          window.choose=name=>{
            const points=courses[name].points;
            const trace=dt=>({times:points.map((_,i)=>(i+1)*dt),
              poses:[start.toArray(),...points].map(([x,y,z],i)=>[dt*i,x*10,y*10,z*10,0,0,0,1000])});
            const run=trace(7000),best=trace(5600);
            ui.update({times:run.times,previous:best.times,replay:{run,best},leaders:[],conditions:'Clear'},'victory');
          };
          window.pad=new MenuEdit();
          return Object.keys(courses);
        }""")
        for name in courses:
            page.evaluate('name=>choose(name)',name)
            page.locator('.lap-replay summary').tap()
            slider=page.locator('input')
            expect(slider).to_be_visible()
            expect(page.locator('.lap-key .run')).to_be_visible()
            assert slider.evaluate("s=>pad.begin(s)")
            page.evaluate("pad.handle('right')")
            expect(slider).to_have_value('1000')
            page.evaluate("pad.handle('back')")
            expect(slider).to_have_value('0')
            page.locator('[aria-label="Next gate"]').tap()
            expect(slider).to_have_value('5600')
            slider.press('ArrowLeft')
            expect(slider).to_have_value('4600')
            slider.press('End')
            page.locator('[aria-label="Previous gate"]').tap()
            if name=='lagoon':
                page.locator('[aria-label="Previous gate"]').tap()
                page.locator('.lap-replay').screenshot(path=shots/'trial-comparison.png')
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            page.locator('.lap-buttons button').nth(1).tap()
        assert not errors,errors
        print('Touch, comparison and simulated pad scrub passed',courses)
    finally:
        browser.close()
