import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadAlpineGrid,paintAlpineChart} from '../src/world/AlpineChart.ts';
import {loadAlpineRelief} from '../src/world/AlpineRelief.ts';
import {drawAlpineOpsChart} from '../src/ui/AlpineOpsChart.ts';
import {milfordCourse,milfordLandmarks,milfordRunway} from '../src/world/MilfordGrid.ts';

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
  const pixel=(x,z,source=chart)=>{
    const i=4*((x+24000)/80+601*(z+40000)/80);
    return Array.from(source.data.slice(i,i+4));
  };
  assert.deepEqual(pixel(2400,-24000),[21,115,134,255]);
  assert.deepEqual(pixel(-8000,-24000),[17,85,114,255]);
  const other=paintAlpineChart(await loadAlpineGrid(false),false,color=>{color.set(0xffffff)});
  assert.equal(other.chart,await loadAlpineRelief(false));
  assert.notEqual(chart,other.chart);
  assert.equal(paints,2);
  const [sound,terrain]=await Promise.all([loadAlpineRelief(false,true),loadAlpineGrid(false,true)]);
  assert.notEqual(sound,chart);
  assert.notEqual(sound,other.chart);
  assert.equal(terrain[300+500*601],3);
  assert.notDeepEqual(pixel(0,0,sound),[17,85,114,255]);
  assert.deepEqual(pixel(-17040,-16480,sound),[17,85,114,255]);
  assert.equal(paintAlpineChart(terrain,false,c=>c.set(0xffffff)).chart,sound);
  assert.equal(paints,3);
  assert.deepEqual(requests,['/wanaka.bin','/wanaka.bin','/queenstown.bin','/milford.bin']);
});

test('Milford Ops tracks every destination and aligns its one-way final with the pilot chart',()=>{
  const relief={width:601,height:801};
  const start=milfordRunway(0,3400);
  for(const [i,[name,x,z]] of milfordLandmarks.entries()){
    const labels=[],angles=[],poses=[],rings=[];
    const ctx=new Proxy({
      measureText:text=>({width:13*text.length}),fillText:(...args)=>labels.push(args),
      rotate:a=>angles.push(a),translate:(...args)=>poses.push(args),arc:(...args)=>rings.push(args)
    },{get:(obj,key)=>obj[key]??(()=>{})});
    const output={getContext:()=>ctx};
    drawAlpineOpsChart(output,relief,false,start.x,start.z,140,i,true);
    assert.equal(output.width,1000);
    assert.equal(output.height,565);
    assert.ok(labels.some(([text,,top])=>top===54 && text===(i===0?'NZMF · RWY 11':name)));
    assert.equal(angles[0],-milfordCourse);
    assert.equal(angles[1],140*Math.PI/180);
    const [field,pilot]=poses;
    const [u,v]=rings[0];
    const px=(field[0]-pilot[0])/-start.x;
    assert.ok(Math.abs(u-field[0]-x*px)<.001 && Math.abs(v-field[1]-z*px)<.001);
    for(const [left,top] of [pilot,rings[0]])assert.ok(left>=136 && left<=864 && top>=132 && top<=472);
  }
});

test('Phone Ops chart separates range, bearing and heading and hides the runway 11 cue on departure',()=>{
  const relief={width:601,height:801};
  for(const [along,heading,expected,bearing] of [
    [-350,320,'NZMF','320°'],[3400,320,'NZMF','140°'],[3400,140,'NZMF · RWY 11','140°'],
    [0,359.8,'NZMF','—']
  ]){
    const labels=[];
    const ctx=new Proxy({
      measureText:text=>({width:15*text.length}),
      fillText:(text,x,y,max)=>labels.push({text,x,y,max,font:ctx.font})
    },{get:(obj,key)=>obj[key]??(()=>{})});
    const point=milfordRunway(0,along);
    drawAlpineOpsChart({clientWidth:354,getContext:()=>ctx},relief,false,point.x,point.z,heading,0,true);
    const columns=labels.filter(label=>label.y===54);
    assert.deepEqual(columns.map(label=>label.text),[
      expected,along===3400?'3.4 km':along===0?'0 m':'350 m',bearing,heading===359.8?'000°':heading+'°'
    ]);
    for(const [i,label] of columns.entries()){
      assert.ok(label.x+label.max<=(columns[i+1]?.x??1000));
      assert.match(label.font,/36px/);
    }
  }
});
