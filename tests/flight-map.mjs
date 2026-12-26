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
  const fills=[],strokes=[],symbols=[],labels=[],tiles=[];
  const noop=()=>{};
  const ctx={
    drawImage(...args){tiles.push(args);},
    createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},
    putImageData(image){this.canvas.pixels=image.data;},
    save:noop,restore:noop,moveTo:noop,lineTo:noop,setTransform:noop,fillRect:noop,
    translate:noop,rotate:noop,rect:noop,closePath:noop,strokeText:noop,
    fillText(text){labels.push([this.fillStyle,text]);},
    beginPath(){this.path=null;},
    arc(...args){this.path=args;},
    fill(rule){if(this.path)fills.push([this.fillStyle,...this.path]);else symbols.push([this.fillStyle,rule]);},
    stroke(){if(this.path)strokes.push([this.strokeStyle,...this.path]);}
  };
  const createElement=()=>({clientWidth:width,clientHeight:height,getContext(){return Object.assign(Object.create(ctx),{canvas:this});},
    append:noop,setAttribute:noop,classList:{add:noop,toggle:noop},remove:noop});
  globalThis.window={addEventListener:noop};
  globalThis.document={createElement,documentElement:{dataset:{}}};
  const map=new FlightMap(createElement());
  t.after(()=>{map.dispose();delete globalThis.window;delete globalThis.document;});
  function draw(sortie,region='reach',enemies=[],extra={}){
    fills.length=strokes.length=symbols.length=labels.length=tiles.length=0;
    const islands=pacificMaps[region].islands.map(({x,z,r})=>({x,z,radius:r}));
    map.update({missionTime:time/1000,missionState:'playing',headingDeg:0,shipX:0,shipZ:130,
      pacificMap:region,sortie,objectives:[],enemies,...extra},islands);
    return map.scale.textContent;
  }
  return {draw,fills,strokes,map,symbols,labels,tiles};
}

for(const region of ['fjord','rift'])test(region+' shows local terrain, a regional overview and precise combat contacts',t=>{
  const {draw,map,tiles,fills}=setup(t,128,68);
  assert.equal(draw('free',region),'8 km');
  assert.ok(tiles.length>=2 && tiles.length<8);
  const first=tiles[0][0];
  map.minus.onclick();
  map.minus.onclick();
  assert.equal(draw('free',region),'32 km');
  assert.equal(tiles.length,8);
  assert.ok(tiles.some(([tile])=>tile===first),'reuses shaded relief');
  tiles.forEach(([tile,x,y,w,h],i)=>{
    const island=pacificMaps[region].islands[i];
    assert.ok(Math.abs(x+w/2-(64+island.x/250))<.01);
    assert.ok(Math.abs(y+h/2-(34+(island.z-130)/250))<.01);
    const alpha=tile.pixels.filter((_,j)=>j%4===3);
    assert.ok(alpha.includes(0) && alpha.includes(255));
    assert.ok(new Set(tile.pixels.filter((_,j)=>j%4===0)).size>20,'terrain relief');
  });
  const allies=[{x:250,z:130,slot:1,friendly:false}];
  assert.equal(draw('dogfight',region,[],{arena:{},allies}),'2 km');
  assert.ok(fills.some(([color,x,y])=>color==='#ff4052' && x===80 && y===34));
  assert.equal(draw('circuit',region),'8 km');
});

test('15 pilots keep exact chart positions with no extra copy from the gunsight',t=>{
  const {draw,fills,symbols}=setup(t,116,84);
  const allies=Array.from({length:15},(_,i)=>({x:(i-7)*75,z:-370,slot:i,friendly:i===0}));
  const enemies=allies.slice(1).map(p=>({...p,hpRatio:1}));
  draw('dogfight','lagoon',enemies,{arena:{},allies});
  assert.deepEqual(fills.filter(([color])=>color==='#ff4052').map(([,x,y])=>[x,y]),
    enemies.map(p=>[58+p.x*(116/2000),42-500*(116/2000)]));
  assert.equal(fills.filter(([color])=>color==='#ff6863').length,0);
  assert.ok(symbols.some(([color,rule])=>color==='#41deff' && rule==='evenodd'));
});

test('edge counts are per team, reset on each draw and leave close threats intact',t=>{
  const {draw,fills,labels,symbols,strokes}=setup(t);
  const allies=[{x:60,z:130},...Array.from({length:9},(_,i)=>({x:i,z:-2200,friendly:i<3}))];
  draw('dogfight','lagoon',[],{arena:{},allies});
  assert.ok(labels.some(([color,text])=>color==='#9af5ff' && text==='3'));
  assert.ok(labels.some(([color,text])=>color==='#ffd6d4' && text==='6'));
  assert.equal(symbols.filter(([color])=>color==='#ff4052'||color==='#41deff').length,2);
  assert.equal(fills.filter(([color])=>color==='#ff4052').length,1);
  assert.ok(strokes.some(([color])=>color==='#ff4052'));
  draw('dogfight','lagoon',[],{arena:{},allies:[]});
  assert.deepEqual(labels.map(([,text])=>text),['N']);
  assert.ok(!symbols.some(([color])=>color==='#ff4052'||color==='#41deff'));
});

test('Storm Reach starts with land in view, preserves pilot zoom and restores the combat scale',t=>{
  const {draw,tiles,map}=setup(t);
  assert.equal(draw('free'),'4 km');
  assert.ok(tiles.some(([,x,,w])=>x+w/2<102) && tiles.some(([,x,,w])=>x+w/2>102));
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

test('Team flight map labels are colored by carrier and retire after the sortie',t=>{
  const {draw,labels}=setup(t);
  draw('dogfight','lagoon',[],{teamCarriers:{
    red:{x:0,z:450,reverse:false},blue:{x:0,z:-250,reverse:true}}});
  assert.deepEqual(labels.filter(([,id])=>id.startsWith('CV-')),[['#ff8080','CV-47'],['#6cdcff','CV-48']]);
  draw('free','lagoon');
  assert.ok(!labels.some(([,id])=>id.startsWith('CV-')));
});

for(const region of ['lagoon','spires','reach','coral'])test(region+' draws eight terrain tiles at overview zoom and a metric grid on expansion',t=>{
  const {draw,tiles,map,labels}=setup(t,400,315);
  draw('free',region);
  map.toggle();
  for(let i=0;i<5;i++)map.minus.onclick();
  assert.equal(draw('free',region),'64 km');
  assert.equal(tiles.length,8);
  assert.ok(labels.some(([,label])=>label==='8 km'));
  const cached=tiles.map(([tile])=>tile);
  draw('free',region);
  tiles.forEach(([tile,x,y,w,h],i)=>{
    assert.equal(tile,cached[i]);
    const island=pacificMaps[region].islands[i];
    assert.ok(Math.abs(x+w/2-200-island.x/160)<.001);
    assert.ok(Math.abs(y+h/2-157.5-(island.z-130)/160)<.001);
  });
});
