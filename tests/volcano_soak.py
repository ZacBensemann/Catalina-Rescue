"""Sustained local WebGL run. The test fixture flies a fixed camera path to
compare render times across maps. No test hooks ship with the game.
Set EVAC_SECONDS=55 to exercise all storm cycles and EVAC_TOUCH=1 for mobile.
"""
from pathlib import Path
import json
import os
import re
import time

from playwright.sync_api import expect, sync_playwright
from volcano_flow import local_game, expose_engine
from flight_menu import choose_sortie

maps = ['lagoon','spires','coral','reach','fjord','rift']
events = ['Aftershocks','Ashfall','Heavy lift','Standard']
touch = os.environ.get('EVAC_TOUCH') == '1'
seconds = max(4, min(120, int(os.environ.get('EVAC_SECONDS', '8'))))
outputs = Path('screenshots')
outputs.mkdir(exist_ok=True)
profile = 'touch' if touch else 'desktop'
count = int(os.environ.get('EVAC_COUNT', '24'))
width, height = (915, 412) if touch else (1440, 900)


def run(page,url):
    errors = []
    page.on('pageerror',lambda exc: errors.append(str(exc)))
    page.on('console',lambda msg: errors.append(msg.text) if 'Shader Error' in msg.text or 'VALIDATE_STATUS false' in msg.text else None)
    page.route(re.compile(re.escape(url)+r'/src/game/GameEngine\.ts(?:\?.*)?$'), expose_engine)
    page.goto(url)
    choose_sortie(page,'volcano',touch)
    page.select_option('#volcano-incident',events[0])
    page.click('#btn-run')
    expect(page.locator('#evac-hud')).to_be_visible()
    print(profile, page.evaluate("""()=>{
        const gl=evacEngine.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)
    }"""))
    page.evaluate("""()=>{
        window.cfg=structuredClone(evacEngine.config);
        window.stats={};
        let last=0;
        function tick(now){
            const e=evacEngine,h=e.evacuation?.hud;
            if(!h || !stats.frames)return requestAnimationFrame(tick);
            if (now-stats.start>2100 && last && !document.hidden)stats.frames.push(now-last);
            last=now;
            stats.maxAsh=Math.max(stats.maxAsh,e.world.ash);
            stats.maxSurge=Math.max(stats.maxSurge,h.surge);
            requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
    }""")
    report=[]
    for i in range(count):
        name=maps[i%6]
        incident=events[(i%6+i//6)%4]
        wall=time.monotonic()
        page.evaluate("""([map,incident,i])=>{
            const e=evacEngine;
            e.startMission({...cfg,pacificMap:map,volcano:{seed:i+8,incident}});
            // A low orbit view toward the summit, without external crew or AI.
            const v=e.vent, away=Math.max(630, v.y*1.5);
            let z=v.z+away, y=Math.max(v.y+32,e.world.getIslandCollisionHeight(v.x,z)+68);
            window.holdPlane={x:v.x,z,height:y,speed:54};
            window.stats={start:performance.now(),frames:[],maxAsh:0,maxSurge:0};
        }""",[name,incident,i])
        page.wait_for_function("evacEngine.simTime>1")
        if i < 6:
            page.screenshot(path=outputs/f'evac-{profile}-{name}.jpg',scale='css')
        page.wait_for_timeout(max(1000,round((seconds-(time.monotonic()-wall))*1000)))
        sample=page.evaluate("""()=>{
            const e=evacEngine,h=e.evacuation.hud,r=e.renderer,frames=stats.frames.slice().sort((a,b)=>a-b);
            const pct=p=>+(frames[Math.floor(frames.length*p)]||0).toFixed(2);
            return {incident:h.condition,phase:h.phase, elapsed:+e.simTime.toFixed(2),count:frames.length,
                fps:+(1000*frames.length/frames.reduce((a,b)=>a+b,0)).toFixed(1),median:pct(.5),p95:pct(.95),
                ash:+stats.maxAsh.toFixed(2),surge:+stats.maxSurge.toFixed(2),...r.info.memory,
                pixels:[r.domElement.width,r.domElement.height],eruptions:e.scene.children.filter(c=>c.name==='Erupting summit').length};
        }""")
        report.append(dict(sample,map=name))
        print(i+1,name,json.dumps(sample),flush=True)
        assert not errors,errors
        assert sample['count']>0 and sample['phase']=='pickup' and sample['incident']==incident and sample['eruptions']==1
        if sample['elapsed']>=51:
            assert sample['surge']>.4
        (outputs/f'evac-{profile}-soak.json').write_text(json.dumps(report,indent=2))
    print('Passed',len(report),'consecutive evacuation scenarios')


if __name__=='__main__':
    expect.set_options(timeout=30000)
    with local_game() as url,sync_playwright() as driver:
        browser=driver.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader','--disable-renderer-backgrounding','--disable-background-timer-throttling'])
        try:
            page=browser.new_page(viewport=dict(width=width,height=height),is_mobile=touch,has_touch=touch)
            run(page,url)
        finally:
            browser.close()
