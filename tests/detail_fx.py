"""Compare the same frozen Catalina frame, then benchmark normal live flight."""
from base64 import b64encode
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie
from volcano_flow import local_game


shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=45000)
sequence = [('off','off'), ('smaa','smaa'), ('contact','contact'), ('off','restored')]


def select(page, mode):
    page.click('#btn-hud-settings')
    panel = page.locator('#flight-settings')
    field = panel.locator('[name=detailFX]')
    expect(panel.locator('[name=resolution]')).to_have_value('full')
    expect(panel.locator('[name=effects]')).to_have_value('grade')
    field.select_option(mode)
    panel.locator('button[type=submit]').click()
    expect(panel).to_be_hidden()
    page.mouse.move(720,405)
    page.wait_for_function('mode=>!engine.isPaused && engine.postFX.activeDetail===mode', arg=mode)


def capture(page, name):
    page.evaluate("""async()=>{for(let i=0;i<5;i++)await new Promise(requestAnimationFrame);}""")
    expect(page.locator('#hud-end-modal')).to_be_hidden()
    image = page.screenshot(path=shots / f'detail-fx-{name}.png')
    # Compare lossless RGB in the middle of the same frame, excluding most UI.
    return page.evaluate("""async src=>{
      const image=new Image();
      image.src='data:image/png;base64,'+src;
      await image.decode();
      const canvas=document.createElement('canvas');
      canvas.width=920; canvas.height=500;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(image,-260,-155);
      const data=ctx.getImageData(0,0,920,500).data;
      const ref=window.referenceFrame??=data;
      let lit=0, changed=0, delta=0;
      for(let i=0;i<data.length;i+=4){
        const diff=Math.abs(data[i]-ref[i])+Math.abs(data[i+1]-ref[i+1])+Math.abs(data[i+2]-ref[i+2]);
        delta+=diff;
        if(diff>=6)changed++;
        if(data[i]+data[i+1]+data[i+2]>75)lit++;
      }
      const gl=document.querySelector('#game-canvas').getContext('webgl2');
      return {lit,changed,delta,time:engine.simTime,error:gl.getError()};
    }""",b64encode(image).decode('ascii'))


sample = """async()=>{
  const canvas=document.querySelector('#game-canvas'),gl=canvas.getContext('webgl2');
  const ext=gl.getExtension('WEBGL_debug_renderer_info');
  const renderer=gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER);
  const frame=()=>new Promise(requestAnimationFrame);
  for(let i=0;i<8;i++)await frame();
  const start=await frame(), time=engine.simTime, mode=engine.postFX.activeDetail;
  const intervals=[];
  let last=start;
  do{
    const now=await frame();
    if(document.hidden || gl.isContextLost() || engine.postFX.activeDetail!==mode)
      throw Error('Lost foreground flight or effect while sampling '+mode);
    intervals.push(now-last);
    last=now;
  }while(last-start<2400 || intervals.length<12);
  const sorted=intervals.slice().sort((a,b)=>a-b);
  const round=x=>Math.round(x*100)/100;
  const p=q=>round(sorted[Math.ceil(sorted.length*q)-1]);
  return {renderer,mode,buffer:[canvas.width,canvas.height],frames:intervals.length,
    seconds:round((last-start)/1000),simSeconds:round(engine.simTime-time),
    fps:round(1000*intervals.length/(last-start)),medianMs:p(.5),p95Ms:p(.95),
    error:gl.getError(),intervals:intervals.map(round)};
}"""


def check(page, url):
    errors = []
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text[:400])
            if any(tag in m.text for tag in ('Shader Error','CONTEXT_LOST_WEBGL','INVALID_OPERATION','INVALID_ENUM')) else None)
    page.goto(url, wait_until='domcontentloaded', timeout=120000)
    page.click('#flight-settings-open')
    panel = page.locator('#flight-settings')
    field = panel.locator('#fs-graphics [name=detailFX]')
    expect(field).to_have_value('off')
    for key,value in (('preset','high'),('resolution','full'),('detail','1'),
                      ('effects','grade'),('weather','golden_clear'),('timeRate','0')):
        panel.locator(f'[name={key}]').select_option(value)
    panel.locator('[name=minutes]').fill('960')
    panel.locator('[name=windSpeed]').press('Home')
    expect(field).to_have_value('off')
    panel.locator('button[type=submit]').click()
    # Hold only physics for the A/B captures. The game still runs its own
    # renderer, animation loop, settings, compositor and shader compilation.
    page.evaluate("""async()=>{
      const {GameEngine}=await import('/src/game/GameEngine.ts');
      const step=GameEngine.prototype.stepSimulation;
      window.holdFrame=true;
      GameEngine.prototype.stepSimulation=function(dt){
        window.engine=this;
        if(!window.holdFrame || this.simTime<1.25)return step.call(this,dt);
        window.frameHeld=true;
      };
    }""")
    choose_sortie(page,'free')
    page.select_option('#pacific-map','lagoon')
    page.select_option('#pacific-plane','catalina')
    page.click('#btn-run')
    expect(page.locator('#hud-mission-pill')).to_contain_text('FREE FLIGHT')
    page.mouse.move(720,405)
    page.wait_for_function("window.frameHeld && engine.postFX.activeDetail==='off'")
    frames, timings = {}, {}
    for mode,name in sequence:
        if name!='off':
            select(page,mode)
        frame = frames[name] = capture(page,name)
        print('Frozen', name, frame, flush=True)
        assert frame['lit']>100000 and frame['error']==0, frame
        assert frame['time']==frames['off']['time'], frame
        if mode!='off':
            assert frame['changed']>100, frame
    page.evaluate('window.holdFrame=false')
    for mode,name in sequence:
        if name!='off':
            select(page,mode)
        result = timings[name] = page.evaluate(sample)
        print('Live',name,{k:v for k,v in result.items() if k!='intervals'},flush=True)
        assert result['mode']==mode and result['error']==0 and result['simSeconds']>0, name
        assert result['buffer']==timings['off']['buffer'], result['buffer']
    (shots/'detail-fx-samples.json').write_text(json.dumps(dict(frames=frames,timings=timings),indent=2))
    assert not errors, errors


with local_game() as url, sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader','--mute-audio'])
    try:
        page = browser.new_page(viewport=dict(width=1440,height=810))
        check(page,url)
    finally:
        browser.close()
