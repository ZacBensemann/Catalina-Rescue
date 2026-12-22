"""Render the actual eruption graph in Edge without speakers or a running game."""
from pathlib import Path
from subprocess import check_output
from playwright.sync_api import sync_playwright

source = check_output(['node', '-e', """
const code = require('node:fs').readFileSync('src/audio/Eruption.ts','utf8');
process.stdout.write(require('node:module').stripTypeScriptTypes(code));
"""], cwd=Path(__file__).resolve().parents[1], text=True)

with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge')
    page = browser.new_page()
    measurements = page.evaluate("""async () => {
      """ + source.replace('export function eruption', 'function eruption') + """
      let seed = 777;
      Math.random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
      async function render(distance, pan, cancel=false) {
        const rate = 48000;
        const ctx = new OfflineAudioContext(2, 9*rate, rate);
        const noise = ctx.createBuffer(1, rate*2.5, rate);
        const samples = noise.getChannelData(0);
        for(let i=0; i<samples.length; i++)samples[i] = Math.random()*2-1;
        const master = ctx.createGain();
        master.gain.value = .38;
        master.connect(ctx.destination);
        const stop = eruption(ctx, noise, master, distance, pan);
        if(cancel)stop();
        const out = await ctx.startRendering();
        const [left,right]=[0,1].map(n=>out.getChannelData(n));
        function rms(start,end,channel=left){
          let sum=0;
          for(let i=Math.round(start*rate);i<end*rate;i++)sum+=channel[i]**2;
          return Math.sqrt(sum/((end-start)*rate));
        }
        let peak=0;
        for(let i=0;i<left.length;i++)peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));
        return {peak,first:rms(0,.2),roll:rms(1,3),last:rms(8.8,9),l:rms(0,9),r:rms(0,9,right)};
      }
      return await Promise.all([render(0,-1),render(3100,1),render(1200,0,true)]);
    }""")
    browser.close()
near, far, cancelled = measurements
print(measurements)
assert 0.04 < near['peak'] < .95 and near['first'] > .01
assert near['roll'] > .001 and near['last'] == 0
assert near['l'] > near['r'] and far['l'] < far['r']
assert 0 < far['r'] < near['l'] and far['first'] == far['last'] == 0
assert cancelled['peak'] == 0
