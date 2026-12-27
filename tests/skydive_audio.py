"""Exercise the local game graph in headless Edge offline, without speaker output."""
from pathlib import Path
from subprocess import check_output
from playwright.sync_api import sync_playwright
import json

root = Path(__file__).resolve().parents[1]
folder = root / 'screenshots'
folder.mkdir(exist_ok=True)

def source(path):
    js = """const src=require('node:fs').readFileSync(process.argv[1],'utf8');
    process.stdout.write(require('node:module').stripTypeScriptTypes(src))"""
    return check_output(['node', '--disable-warning=ExperimentalWarning', '-e', js, path],
                        cwd=root, encoding='utf-8')

modules = [source('src/game/Skydive.ts'), source('src/audio/SkydiveAudio.ts')]
test = """async ([flight,audio])=>{
  const load=txt=>import(URL.createObjectURL(new Blob([txt],{type:'text/javascript'})));
  const {Skydive}=await load(flight),{SkydiveAudio}=await load(audio);
  async function run(rate,seed,hardTurn,pauseDuringOpening){
    Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const seconds=17,ctx=new OfflineAudioContext(2,seconds*rate,rate);
    const gain=ctx.createGain();
    gain.gain.value=.38; // SoundEngine.masterLevel at 100%
    gain.connect(ctx.destination);
    const noise=ctx.createBuffer(1,rate*2.5,rate);
    const data=noise.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    // Offline contexts start suspended. Schedule all 60 Hz game updates
    // ahead of rendering. Only the context clock and run state are virtual.
    let now=0;
    const clock=new Proxy(ctx,{get(target,key){
      if(key==='currentTime')return now;
      if(key==='state')return 'running';
      const prop=target[key];
      return typeof prop==='function'?prop.bind(target):prop;
    }});
    const jump=new Skydive(-127,791,34,0),sound=new SkydiveAudio();
    sound.connect(clock,gain,noise);
    const phase={},pauseAt=pauseDuringOpening?9.2:13;
    for(let i=0;i<seconds*60;i++){
      now=i/60;
      if(i===Math.round(60*pauseAt))sound.pause(true);
      if(i===Math.round(60*(pauseAt+1)))sound.pause(false);
      if(now>=pauseAt && now<pauseAt+1)continue;
      jump.step(1/60,hardTurn && now>3 && now<8.6?1:0,0,i===9*60,()=>11);
      phase[jump.phase]??=now;
      sound.update(jump,1/60);
    }
    const out=await ctx.startRendering();
    sound.dispose();
    const l=out.getChannelData(0),r=out.getChannelData(1);
    function section(a,b){
      let peak=0,ll=0,rr=0,lr=0,diff=0,clips=0;
      const begin=Math.round(a*rate),end=Math.round(b*rate),n=end-begin;
      for(let i=begin;i<end;i++){
        const x=l[i],y=r[i];
        if(!Number.isFinite(x+y))throw Error('Non-finite sample');
        peak=Math.max(peak,Math.abs(x),Math.abs(y));
        clips+=Number(Math.abs(x)>=1)+Number(Math.abs(y)>=1);
        ll+=x*x;rr+=y*y;lr+=x*y;diff+=(x-y)**2;
      }
      const rms=Math.sqrt((ll+rr)/(2*n));
      return {peak,clips,rms,dbFS:20*Math.log10(Math.max(1e-12,rms)),
        left:Math.sqrt(ll/n),right:Math.sqrt(rr/n),lrDifference:Math.sqrt(diff/n),
        correlation:lr/Math.sqrt(ll*rr)||0};
    }
    return {rate,hardTurn,pauseAt,phase,all:section(0,seconds),exit:section(0,.4),
      early:section(1,2),late:section(6.5,8.9),deploy:section(9,9.2),
      glide:section(12.25,13),pause:section(pauseAt+.25,pauseAt+.95),
      resumed:section(pauseAt+1.12,pauseAt+1.3),settled:section(15,17)};
  }
  return [await run(48000,78,false,false),await run(44100,735,true,false),
          await run(48000,717,true,true)];
}"""

with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge', headless=True,
                                args=['--disable-gpu', '--mute-audio','--disable-background-networking'])
    try:
        page = browser.new_page()
        page.set_default_timeout(15000)
        result = page.evaluate(test, modules)
        (folder/'skydive_audio.json').write_text(json.dumps(dict(edge=browser.version, measurements=result), indent=2))
    finally:
        browser.close()
for m in result:
    print(m['rate'], 'turn',m['hardTurn'], 'pause',m['pauseAt'], m['phase'],
          'peak',round(m['all']['peak'],4), 'clips',m['all']['clips'],
          'L-R rms',round(m['late']['lrDifference'],4), 'corr',round(m['late']['correlation'],3))
    print('RMS dBFS', {k:round(m[k]['dbFS'],1) for k in ['exit','early','late','deploy','glide','pause','resumed','settled']})
    assert m['all']['clips']==0 and m['all']['peak']<1
    assert m['late']['rms']>m['early']['rms']>m['glide']['rms']>0
    assert m['deploy']['rms']>m['glide']['rms']
    assert m['late']['lrDifference']>.01 and m['late']['correlation']<.98
    assert m['pause']['dbFS']<-90 and m['resumed']['dbFS']>-65
    assert m['settled']['rms']<m['late']['rms']*.5
