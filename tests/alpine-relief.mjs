import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadAlpineGrid,paintAlpineChart} from '../src/world/AlpineChart.ts';
import {loadAlpineRelief} from '../src/world/AlpineRelief.ts';

test('Ops retries missing terrain, shares the pilot raster and never confuses the two lakes',async t=>{
  let paints=0;
  const requests=[];
  globalThis.document={baseURI:'https://example.invalid/',createElement:()=>({
    getContext(){return {
      createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
      putImageData:img=>{this.data=img.data;paints++}
    }}
  })};
  t.after(()=>{delete globalThis.document});
  t.mock.method(globalThis,'fetch',async url=>{
    requests.push(url.pathname);
    return requests.length===1?new Response(null,{status:503}):
      new Response(readFileSync(new URL('../public'+url.pathname,import.meta.url)));
  });
  await assert.rejects(loadAlpineRelief(true),/unavailable/);
  const [chart,grid,second]=await Promise.all([loadAlpineRelief(true),loadAlpineGrid(true),loadAlpineRelief(true)]);
  assert.equal(chart,second);
  const {rgb,chart:pilot}=paintAlpineChart(grid,true,color=>{color.set(0xffffff)});
  assert.equal(chart,pilot);
  assert.equal(rgb[40],1);
  assert.equal(paints,1);
  const pixel=(x,z)=>{
    const i=4*((x+24000)/80+601*(z+40000)/80);
    return Array.from(chart.data.slice(i,i+4));
  };
  assert.deepEqual(pixel(2400,-24000),[21,115,134,255]);
  assert.deepEqual(pixel(-8000,-24000),[17,85,114,255]);
  const other=paintAlpineChart(await loadAlpineGrid(false),false,color=>{color.set(0xffffff)});
  assert.equal(other.chart,await loadAlpineRelief(false));
  assert.notEqual(chart,other.chart);
  assert.equal(paints,2);
  assert.deepEqual(requests,['/wanaka.bin','/wanaka.bin','/queenstown.bin']);
});
