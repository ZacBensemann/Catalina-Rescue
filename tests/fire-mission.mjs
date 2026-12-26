import test from 'node:test';
import assert from 'node:assert/strict';
import {FireMission} from '../src/game/FireMission.ts';
import {registerHooks} from 'node:module';
import {Camera} from 'three';
import {createEmptyBindings,saveControlBindings,resetControlBindings} from '../src/input/ControlBindings.ts';

const ground=(x,z)=>x>5000?-10:12;
const create=(skill='veteran')=>new FireMission('lagoon',0,skill,ground);
const plane=(x=0,y=112,z=0,v=40)=>({
  position:{x,y,z},velocity:{x:0,y:0,z:-v},onWater:false,drop:false,windX:0,windZ:0,
});
function advance(m,seconds,p=plane()){
  const count=Math.ceil(seconds*10);
  for(let i=0;i<count;i++)m.update(seconds/count,p);
  return m.hud;
}
function aim(cell,height=100){
  return plane(cell.x,cell.y+height,cell.z+36*Math.sqrt(height/4.905));
}
function drop(m,cell,height){
  const p=aim(cell,height);
  m.update(.01,p);
  assert.equal(m.hud.onTarget,true);
  m.update(.01,{...p,drop:true});
  return structuredClone(m.release);
}

test('Tanker display updates release hints on rebind and withholds green cues for high passes',async t=>{
  const hook=registerHooks({
    resolve(name,ctx,next){
      return next(name==='../input/ControlBindings'?name+'.ts':name,ctx);
    },
    load(url,ctx,next){
      return url.endsWith('/fire-display.css')?{format:'module',source:'',shortCircuit:true}:next(url,ctx);
    }
  });
  t.after(()=>hook.deregister());
  const {FireDisplay}=await import('../src/ui/FireDisplay.ts');
  const nodes=new Map();
  let touch=false;
  function element(){
    const active=new Set();
    return {style:{setProperty(){}},setAttribute(){},set id(id){nodes.set(id,this);},
      querySelector(selector){const el=element();nodes.set(selector.slice(1),el);return el;},
      classList:{toggle(name,on){if(on)active.add(name);else active.delete(name);},contains:name=>active.has(name)}};
  }
  globalThis.document={createElement:element,documentElement:{classList:{contains:()=>touch}}};
  globalThis.window=new EventTarget();
  t.after(()=>{resetControlBindings();delete globalThis.window;delete globalThis.document;});
  const display=new FireDisplay({append(){}});
  const mission=create(),cell=mission.hud.cells[10],camera=new Camera();
  const cue=(height=100)=>{
    display.update(mission.update(.01,aim(cell,height)),camera);
    return nodes.get('fire-cue').textContent;
  };
  const green=id=>nodes.get(id).classList.contains('release');
  assert.equal(cue(),'Drop now · Space');
  assert.ok(green('fire-tank') && green('fire-sight'));
  const bindings=createEmptyBindings();
  bindings.keys.altFire='Space';
  saveControlBindings(bindings);
  assert.equal(cue(),'Drop now · Z');
  bindings.keys.dropBomb='KeyQ';
  saveControlBindings(bindings);
  assert.equal(cue(),'Drop now · Q');
  bindings.keys.fire='KeyY';
  saveControlBindings(bindings);
  assert.equal(cue(),'Drop now · Y');
  touch=true;
  assert.equal(cue(),'Tap Drop now');
  assert.equal(cue(500),'High drop · Reduced effect');
  assert.ok(mission.hud.onTarget && mission.hud.ready);
  assert.ok(!green('fire-tank') && !green('fire-sight'));
  display.update(undefined,camera);
});

test('Water has a real flight time. A second loaded pass can save the village',()=>{
  const m=create(),h=m.hud;
  assert.equal(h.burning,2);
  const first=drop(m,h.cells[10]);
  assert.equal(h.litres,0);
  assert.equal(h.score,0);
  assert.ok(Math.abs(first.to.z-h.cells[10].z)<.05);
  advance(m,first.seconds-.05);
  assert.equal(h.burning,2);
  m.update(.06,plane());
  assert.equal(h.burning,1);
  assert.equal(h.contained,1);
  assert.equal(h.score,200);
  advance(m,4,plane(8000,5));
  assert.equal(h.litres,2000);
  drop(m,h.cells[14]);
  advance(m,5);
  assert.equal(h.phase,'success');
  assert.ok(h.score>1400);
  const terminal=m.snapshot();
  advance(m,10);
  assert.deepEqual(m.snapshot(),terminal);
});

test('Scoop needs controlled flight over the sea. A held trigger cannot empty a refilled tank',()=>{
  const m=create(),h=m.hud;
  const held=p=>({...p,drop:true});
  m.update(.05,held(plane()));
  for(const p of [plane(0,6),plane(7000,10),plane(7000,8,0,60),plane(7000,8,0,5),
    {...plane(7000,8),velocity:{x:2,y:-10,z:-30}}]){
    advance(m,1,held(p));
    assert.equal(h.litres,0);
    assert.equal(h.scooping,false);
  }
  advance(m,2,held(plane(7000,9)));
  assert.equal(h.litres,1000);
  advance(m,4,held(plane(7000,2)));
  assert.equal(h.litres,h.capacity);
  advance(m,1,held(plane()));
  assert.equal(h.litres,2000);
  m.update(.05,plane());
  m.update(.05,held(plane()));
  assert.equal(h.litres,0);
});

test('A high release spreads out, weakens a fire and leaves a temporary firebreak',()=>{
  const m=create(),cell=m.hud.cells[10];
  drop(m,cell,500);
  advance(m,11);
  assert.ok(cell.wet>0 && cell.wet<1);
  assert.ok(cell.heat>0 && cell.heat<.9);
  assert.equal(m.hud.contained,0);
  advance(m,100);
  assert.equal(cell.wet,0);
});

test('The sight leads in wind and collides with the near face of a ridge',()=>{
  const coast=new FireMission('lagoon',0,'cadet',(x,z)=>z<=-60 && z>=-90?120:0);
  const h=coast.update(.05,{...plane(),windX:10});
  assert.ok(h.aim.z>=-61 && h.aim.z<=-60);
  assert.equal(h.aim.y,120);
  assert.ok(h.aim.x>1);
});

test('Fire follows wind, reaches the village, and fails an unattended run',()=>{
  const a=create('ace'),b=create('ace');
  const dir=18*Math.PI/180;
  const wind={...plane(),windX:8*Math.cos(dir),windZ:8*Math.sin(dir)};
  advance(a,27,wind);
  advance(b,27,{...wind,windX:-wind.windX,windZ:-wind.windZ});
  assert.equal(a.hud.burning,3);
  assert.equal(b.hud.burning,3);
  assert.ok(a.hud.cells[5].heat || a.hud.cells[9].heat);
  assert.ok(b.hud.cells[15].heat || b.hud.cells[19].heat);
  advance(a,275,wind);
  assert.equal(a.hud.phase,'failed');
  assert.equal(a.hud.integrity,0);
  assert.ok(a.hud.seconds>0);
  const cadet=create('cadet');
  assert.ok(cadet.hud.seconds>create().hud.seconds);
  cadet.update(0,wind);
  assert.equal(cadet.hud.seconds,420);
});

test('Guest releases cross the wire once. The lead alone scores and ends a shared fire',()=>{
  const host=create(),guest=create();
  guest.guest=true;
  const first=drop(guest,guest.hud.cells[10]);
  assert.equal(host.acceptDrop({...first,id:-1},'two'),false);
  assert.equal(host.acceptDrop({...first,litres:2001},'two'),false);
  assert.equal(host.acceptDrop({...first,seconds:.1},'two'),false);
  assert.equal(host.acceptDrop({...first,to:{...first.to,y:105}},'two'),false);
  assert.equal(host.acceptDrop(first,'two'),true);
  assert.equal(host.acceptDrop(first,'two'),false);
  assert.equal(host.acceptDrop({...first,id:first.id+1},'two'),false);
  const packet=host.snapshot();
  assert.equal(guest.sync(packet),true);
  assert.equal(guest.hud.drops.length,1);
  assert.equal(guest.hud.litres,0);
  assert.equal(host.hud.litres,2000);
  advance(guest,6);
  assert.equal(guest.hud.burning,2);
  advance(host,6);
  assert.equal(host.acceptDrop(first,'two'),false);
  assert.equal(guest.sync(host.snapshot()),true);
  assert.equal(guest.hud.burning,1);
  assert.equal(guest.sync(packet),false);
  assert.equal(guest.sync({state:null}),false);
  drop(host,host.hud.cells[14]);
  advance(host,5);
  assert.equal(guest.sync(host.snapshot()),true);
  assert.equal(guest.hud.phase,'success');
  assert.equal(host.hud.score,guest.hud.score);
  assert.equal(host.sync(packet),false);
});
