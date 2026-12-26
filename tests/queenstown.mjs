import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {queenstownFinal,queenstownGrid,queenstownHeight,queenstownLandmarks,queenstownRunway,queenstownStrip,queenstownStart} from '../src/world/QueenstownGrid.ts';

const bytes=readFileSync(new URL('../public/queenstown.bin',import.meta.url));
const raw=new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2);
const grid=queenstownGrid(raw);
const course=-78*Math.PI/180;
function ground(x,z){
  const height=queenstownHeight(grid,x,z);
  assert.ok(Number.isFinite(height),`No terrain at ${x}, ${z}`);
  return height;
}
function near(actual,expected,tolerance=1e-5){
  assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} expected near ${expected}`);
}
// Height is null for open water. Check bounds before treating it as lake level.
function surface(x,z){
  assert.ok(x>=-24000 && x<24000 && z>=-40000 && z<24000);
  return queenstownHeight(grid,x,z)??0;
}

test('Queenstown uses the full 48 × 64 km DEM and clips beyond the chart edge',()=>{
  assert.equal(bytes.length,601*801*2);
  assert.throws(()=>queenstownGrid(raw.subarray(1)),/grid/i);
  assert.ok(grid instanceof Float32Array);
  assert.equal(grid.length,raw.length);
  assert.ok(grid.every(Number.isFinite));
  for(const x of [-23999,23999])for(const z of [-39999,23999])ground(x,z);
  for(const [x,z] of [[-24001,0],[24001,0],[0,-40001],[0,24001]]){
    assert.equal(queenstownHeight(grid,x,z),null);
  }
});

test('Wakatipu stays connected through Frankton Arm while Lake Hayes and mountain ridges remain above it',()=>{
  let lake=0;
  for(const metres of raw){
    if(metres===-4)lake++;
    else assert.ok(metres>0 && metres<2500);
  }
  const area=lake*80*80/1e6;
  assert.ok(area>150 && area<185,`Lake area ${area} km²`);
  for(const [x,z] of [[-3200,1200],[-12000,6400],[-800,14400],[-23990,-6800]]){
    assert.equal(queenstownHeight(grid,x,z),null,`Missing lake at ${x}, ${z}`);
  }
  near(ground(5600,-5280),19,3);
  assert.ok(ground(7200,3800)>1450);
  assert.ok(grid.subarray(0,300*601).some(h=>h>1900));
});

test('The airfield, lake and alpine chart labels point to the correct terrain',()=>{
  const heights=new Map(queenstownLandmarks.map(([name,x,z])=>[name,surface(x,z)]));
  assert.equal(heights.get('NZQN'),47);
  assert.equal(heights.get('Lake Wakatipu'),0);
  assert.equal(heights.get('Queenstown Bay'),0);
  assert.ok(heights.get('Ben Lomond')>1300);
  assert.ok(heights.get('Coronet Peak')>1200);
  assert.ok(heights.get('The Remarkables')>1800);
  for(const name of ['Arrowtown','Kelvin Heights','Walter Peak']){
    assert.ok(heights.get(name)>0,`${name} should be on land`);
  }
});

test('NZQN runway is level along heading 078 and has finite shoulders and thresholds',()=>{
  const end=queenstownRunway(0,800);
  near(Math.atan2(-end.x,-end.z),course);
  for(let along=-945;along<=945;along+=35){
    for(const cross of [-22,0,22]){
      const {x,z}=queenstownRunway(cross,along);
      const strip=queenstownStrip(x,z);
      near(strip.cross,cross);
      near(strip.along,along);
      assert.equal(strip.sealed,true);
      near(ground(x,z),47);
    }
  }
  for(const [cross,along] of [[-65,0],[65,0],[0,1300],[0,-1300]]){
    const {x,z}=queenstownRunway(cross,along);
    assert.equal(queenstownStrip(x,z).sealed,false);
  }
});

test('Both ground starts use the wheel datum and face the available takeoff roll',()=>{
  for(const start of ['cold','runway']){
    const {position:{x,y,z},heading}=queenstownStart(start);
    const strip=queenstownStrip(x,z);
    assert.ok(strip.sealed && strip.along<0);
    near(heading,course);
    near(y,ground(x,z)+1.5);
  }
});

test('Final approach lines up with the strip and clears the terrain down to touchdown',()=>{
  const {position:{x,y,z},heading}=queenstownStart('air');
  const {cross,along}=queenstownStrip(x,z);
  near(heading,course);
  near(cross,0);
  assert.ok(along<-1300 && y>100);
  for(let i=0;i<=80;i++){
    const t=i/80;
    const p=queenstownRunway(0,along*(1-t)-800*t);
    const altitude=y*(1-t)+48.5*t;
    assert.ok(altitude-surface(p.x,p.z)>1,`Approach blocked at ${p.x}, ${p.z}`);
  }
});

test('Queenstown Bay and Remarkables sightseeing starts have room to fly ahead',()=>{
  for(const spawn of ['bay','peaks']){
    const {position:{x,y,z},heading}=queenstownStart('air',spawn);
    assert.ok(spawn==='bay'?x<0:x>0);
    for(let distance=0;distance<=1000;distance+=40){
      const floor=surface(x-distance*Math.sin(heading),z-distance*Math.cos(heading));
      assert.ok(y-floor>100,`${spawn} only ${y-floor} m clear at ${distance} m`);
    }
  }
});

test('NZQN glide indications correct toward both centre lines, never during climb out',()=>{
  for(const d of [-1,1]){
    const v=queenstownRunway(0,d*55,0);
    const inbound=(cross,h)=>queenstownFinal(queenstownRunway(d*cross,-d*2800,h),v);
    assert.match(inbound(0,164.5),d>0?/05 · CENTRED · ON SLOPE/:/23 · CENTRED · ON SLOPE/);
    assert.match(inbound(50,220),/STEER LEFT · HIGH/);
    assert.match(inbound(-50,120),/STEER RIGHT · LOW/);
    assert.equal(inbound(0,800),undefined);
    assert.equal(queenstownFinal(queenstownRunway(0,d*1650,110),v),undefined);
    assert.match(queenstownFinal(queenstownRunway(0,-d*850,51),v),/FLARE/);
  }
});
