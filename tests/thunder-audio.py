"""Check simulated lightning propagation and directional thunder off-line."""
from pathlib import Path
from subprocess import check_output
from playwright.sync_api import sync_playwright


source=check_output(['node','-e',"""
  const code=require('node:fs').readFileSync('src/audio/Thunder.ts','utf8');
  process.stdout.write(require('node:module').stripTypeScriptTypes(code));
"""],cwd=Path(__file__).resolve().parents[1],text=True)

with sync_playwright() as driver:
    browser=driver.chromium.launch(channel='msedge')
    try:
        values=browser.new_page().evaluate("""async ()=>{
          """+source.replace('export function thunder','function thunder')+"""
          let seed=12;
          Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
          async function render(distance,pan,cancel=false){
            const rate=44100,ctx=new OfflineAudioContext(2,9*rate,rate);
            const buffer=ctx.createBuffer(1,rate*2,rate);
            const samples=buffer.getChannelData(0);
            for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
            const master=ctx.createGain();
            master.gain.value=.38;
            master.connect(ctx.destination);
            const stop=thunder(ctx,buffer,master,distance,pan);
            if(cancel)stop();
            const out=await ctx.startRendering();
            const energy=(channel,start,end)=>{
              const s=out.getChannelData(channel);
              let total=0;
              for(let i=start*rate;i<end*rate;i++)total+=s[i]*s[i];
              return total/rate;
            };
            return {l:energy(0,0,8),r:energy(1,0,8),early:energy(0,0,1),late:energy(0,8,9)};
          }
          return [await render(34,-.8),await render(686,.8),await render(460,0,true)];
        }""")
    finally:
        browser.close()
near,far,cancelled=values
print(values)
assert near['l']>near['r'] and far['r']>far['l']
assert near['l']>far['r']>0 and near['early']>0
assert near['late']==far['late']==far['early']==cancelled['l']==cancelled['r']==0
