import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {arenaEvent,tickArena} from '../server/arena.mjs';
import {rescueGround,setTasmanGround} from '../server/rescue-ground.mjs';
import {startRescue} from '../server/rescue.mjs';
import {arenaPosition} from '../src/game/JoinPosition.ts';
import {Scene} from 'three';
import {loadTerrain,Tasman} from '../src/world/Tasman.ts';

let terrain;
test.before(async t=>{
  const image=(w,h)=>({data:new Uint8ClampedArray(w*h*4)});
  const ctx=new Proxy({createImageData:image,getImageData:(x,y,w,h)=>image(w,h)},
    {get:(obj,k)=>obj[k]??(()=>ctx)});
  globalThis.document={baseURI:'https://example.invalid/',createElement:()=>({getContext:()=>ctx})};
  const fetch=globalThis.fetch;
  try{
    globalThis.fetch=async()=>new Response(readFileSync(new URL('../public/tasman.bin',import.meta.url)));
    await loadTerrain();
    terrain=new Tasman(new Scene());
  }finally{
    globalThis.fetch=fetch;
    delete globalThis.document;
  }
});

test('Tasman referee matches corrected flight terrain and both triangle interiors',()=>{
  for(let i=0;i<600;i++)for(let j=0;j<800;j++){
    const x=80*i-24000,z=80*j-40000;
    assert.equal(rescueGround('tasman',x,z),terrain.height(x,z)??-10);
    if(i%8===0 && j%8===0)for(const d of [11,68]){
      assert.equal(rescueGround('tasman',x+d,z+d),terrain.height(x+d,z+d)??-10);
    }
  }
  assert.equal(rescueGround('tasman',0,0),11);
  assert.ok(rescueGround('tasman',4000,0)<0);
  assert.ok(rescueGround('lagoon',0,0)<0);
});

test('all 16 spawn, late join and offset respawn approaches clear Motueka',()=>{
  for(let slot=0;slot<16;slot++){
    const {pos,heading}=arenaPosition(slot);
    for(const yaw of [heading,heading+.16])for(let d=0;d<=920;d+=20){
      const floor=terrain.height(pos.x-d*Math.sin(yaw),pos.z-d*Math.cos(yaw))??0;
      assert.ok(pos.y-floor>500);
    }
  }
});

for(const land of [true,false])test('Tasman firefight, bailout, '+(land?'landfall':'sea rescue')+' and manual respawn',()=>{
  const room={hostId:'host',players:new Map()};
  let now=1000,state;
  function player(id,seat){
    const pilot={id,seat,name:id,scoreId:id,ready:true,sendRawText(raw){
      const {kind,data}=JSON.parse(raw);
      if(kind==='arenaState')state=data;
    }};
    room.players.set(id,pilot);
    return pilot;
  }
  const host=player('host','pilot'),wing=player('wing','wingman');
  arenaEvent(room,host,'arenaOpen',{map:'lagoon',tasmanArena:true,manualRespawn:true},now);
  assert.equal(state.tasmanArena,true);
  const row=p=>state.rows.find(r=>r.id===p.id);
  const send=(p,kind,data)=>arenaEvent(room,p,kind,{id:state.id,life:row(p).life,...data},now);
  const advance=(ms,step)=>{
    for(let i=0;i<ms;i+=50){
      now+=50;
      step?.();
      tickArena(room,now);
    }
  };
  const x=land?0:4000;
  now=3100;
  send(wing,'arenaPose',{pose:[x,110,0,0,0,0,1,0,0,0]});
  send(host,'arenaPose',{pose:[x,110,15,0,0,0,1,0,0,0]});
  send(host,'arenaShot',{shot:[x,110,15,0,0,-1]});
  advance(100);
  assert.ok(row(wing).hp<100 && row(wing).hp>0);
  send(wing,'arenaBail');
  send(wing,'arenaSignal');
  advance(15000);
  const s=row(wing).rescue;
  assert.equal(!!s.onLand,land);
  if(land){
    assert.equal(s.signal,0);
    assert.ok(Math.abs(s.y-terrain.height(s.x,s.z))<.11);
  }else{
    assert.ok(s.signal>0);
    assert.equal(s.y,0);
    advance(3300,()=>send(host,'arenaPose',{pose:[s.x+12,2,s.z,0,0,0,1,0,0,0],onWater:true}));
    assert.equal(row(wing).rescue.savedBy,host.id);
  }
  const {life,slot}=row(wing);
  send(wing,'arenaRespawn',{model:'corsair',weapon:'fifty_cal'});
  advance(100);
  assert.equal(state.tasmanArena,true);
  assert.equal(row(wing).slot,slot);
  assert.notEqual(row(wing).life,life);
  assert.equal(row(wing).model,'corsair');
  assert.equal(row(wing).rescue,undefined);
});

test('local Tasman referee refuses sunken rafts over the runway',()=>{
  setTasmanGround(terrain);
  try{
    for(const x of [0,4000]){
      const row={sunk:true,model:'catalina',onWater:true,pose:[x,2,0,0,0,0,1,0,0,0]};
      startRescue(row,1000,'tasman');
      assert.equal(!!row.rescue,x===4000);
    }
  }finally{setTasmanGround(undefined);}
});
