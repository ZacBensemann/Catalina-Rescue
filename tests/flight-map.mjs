import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {pacificMaps} from '../src/world/PacificMaps.ts';

const hooks=registerHooks({
  resolve(name,ctx,next){
    if(name==='./flight-map.css')return {url:'data:text/javascript,',shortCircuit:true};
    return next(name.startsWith('.') && !/\.[cm]?[jt]s$/.test(name)?name+'.ts':name,ctx);
  }
});
const {FlightMap}=await import('../src/ui/FlightMap.ts');
hooks.deregister();

function setup(t,width=204,height=161){
  let time=0;
  t.mock.method(performance,'now',()=>time+=100);
  const fills=[],strokes=[];
  const noop=()=>{};
  const ctx={
    save:noop,restore:noop,moveTo:noop,lineTo:noop,setTransform:noop,fillRect:noop,
    translate:noop,rotate:noop,rect:noop,closePath:noop,fillText:noop,
    beginPath(){this.path=null;},
    arc(...args){this.path=args;},
    fill(){if(this.path)fills.push([this.fillStyle,...this.path]);},
    stroke(){if(this.path)strokes.push([this.strokeStyle,...this.path]);}
  };
  const createElement=()=>({clientWidth:width,clientHeight:height,getContext:()=>ctx,
    append:noop,setAttribute:noop,classList:{add:noop},remove:noop});
  globalThis.window={addEventListener:noop};
  globalThis.document={createElement,documentElement:{dataset:{}}};
  const map=new FlightMap(createElement());
  t.after(()=>{map.dispose();delete globalThis.window;delete globalThis.document;});
  function draw(sortie,region='reach',enemies=[]){
    fills.length=strokes.length=0;
    const islands=pacificMaps[region].islands.map(({x,z,r})=>({x,z,radius:r}));
    map.update({missionTime:time/1000,missionState:'playing',headingDeg:0,shipX:0,shipZ:130,
      pacificMap:region,sortie,objectives:[],enemies},islands);
    return map.scale.textContent;
  }
  return {draw,fills,strokes,map};
}

test('Storm Reach starts with land in view, preserves pilot zoom and restores the combat scale',t=>{
  const {draw,fills,map}=setup(t);
  assert.equal(draw('free'),'4 km');
  const visible=fills.filter(([color,x,y,r])=>color==='#648361' && y+r>0 && y-r<161 && x+r>0 && x-r<204);
  assert.ok(visible.some(([,x])=>x<102) && visible.some(([,x])=>x>102));
  map.plus.onclick();
  assert.equal(draw('free'),'2 km');
  map.plus.onclick();
  assert.equal(draw('free'),'1 km');
  assert.equal(draw('dogfight'),'2 km');
  assert.equal(draw('circuit'),'4 km');
  assert.equal(draw('free','lagoon'),'2 km');
});

test('Compact chart gives an obscured threat a bearing cue and retires it when the threat leaves',t=>{
  const {draw,strokes}=setup(t,128,68);
  const display=(x,z,hpRatio=1)=>{
    draw('dogfight','reach',[{x,z,hpRatio}]);
    return strokes.filter(([color])=>color==='#ff6863');
  };
  const [[,x,y,r,start,end]]=display(0,220);
  assert.deepEqual([x,y,r],[64,34,15]);
  assert.ok(Math.abs((start+end)/2-Math.PI/2)<1e-6);
  assert.equal(display(0,220,0).length,0);
  assert.equal(display(0,600).length,0);
});
