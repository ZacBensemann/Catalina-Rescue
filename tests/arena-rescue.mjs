import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaEvent,tickArena} from '../server/arena.mjs';
import {unpackArenaRows} from '../server/arena-codec.mjs';

// Start through the ordinary host event. Exercise the wire in both
// directions without editing the referee's rows or inventing a score.
function match({manual=true,teams=true,packed=false,model='catalina',map='coral'}={}){
  const room={hostId:'lead',players:new Map()};
  let now=1000,state,compact;
  function join(id,scoreId=id){
    const p={id,scoreId,name:id,ready:true,seat:id==='lead'?'pilot':'wingman',
      arenaCodec:packed && id==='enemy'?2:undefined,
      sendRawText(raw){
        if(id!=='lead' && !p.arenaCodec)return;
        const {kind,data}=JSON.parse(raw);
        if(kind!=='arenaState')return;
        if(id==='lead')state=data;
        else {
          assert.ok(data.packedRows);
          compact=unpackArenaRows(data.packedRows);
          assert.ok(Array.isArray(compact));
        }
      }};
    room.players.set(id,p);
    return p;
  }
  const lead=join('lead'),enemy=join('enemy'),victim=join('wing','wing-ticket');
  join('blue');
  const spare=join('spare');
  if(packed)for(const id of ['six','seven','eight'])join(id);
  arenaEvent(room,lead,'arenaOpen',{map,manualRespawn:manual,teams,
    hostLoadout:{model,weapon:'fifty_cal'}},now);
  const row=(p=victim)=>state.rows.find(r=>r.id===p.id);
  const beacon=(p=victim)=>row(p)?.rescue;
  function send(p,kind,extra={}){
    arenaEvent(room,p,kind,{id:state.id,life:row(p)?.life,...extra},now);
  }
  function advance(ms,action){
    for(let left=ms;left>0;left-=50){
      now+=Math.min(left,50);
      action?.();
      tickArena(room,now);
    }
  }
  function bail(alt=100,x=0,z=-15){
    now=3100;
    send(victim,'arenaPose',{pose:[x,alt,z,0,0,0,1,0,0,0]});
    send(enemy,'arenaPose',{pose:[x,alt,z+15,0,0,0,1,0,0,0]});
    send(enemy,'arenaShot',{shot:[x,alt,z+15,0,0,-1]});
    advance(100);
    assert.ok(row().hp>0 && row().hp<100);
    send(victim,'arenaBail');
    advance(50);
    if(alt>=100){
      assert.equal(row().bailed,true);
      assert.equal(row(enemy).kills,1);
      assert.equal(row().deaths,1);
    }
  }
  const signal=()=>send(victim,'arenaSignal');
  const drift=()=>{
    bail();
    signal();
    advance(22000);
    assert.equal(beacon().y,0);
    assert.ok(beacon().signal>0);
  };
  function boat(p=lead,{distance=12,y=2,vx=0,vy=0,vz=0,onWater=true}={}){
    const {x,z}=beacon()??{x:0,z:0};
    send(p,'arenaPose',{pose:[x+distance,y,z,0,0,0,1,vx,vy,vz],onWater});
  }
  return {room,lead,enemy,victim,spare,row,beacon,join,send,advance,bail,boat,signal,drift,
    get compact(){return compact;},get state(){return state;}};
}

test('A real hit and bailout produce one rescue on both packed and plain standings',()=>{
  const g=match({packed:true});
  g.drift();
  g.advance(2800,()=>g.boat());
  assert.equal(g.beacon().by,g.lead.id);
  assert.ok(g.beacon().progress>.8 && g.beacon().progress<1);
  assert.deepEqual(g.compact.find(r=>r.id===g.victim.id).rescue,g.beacon());
  g.advance(400,()=>g.boat());
  assert.equal(g.beacon().savedBy,g.lead.id);
  assert.equal(g.row(g.lead).rescues,1);
  assert.equal(g.compact.find(r=>r.id===g.lead.id).rescues,1);
  assert.equal(g.compact.find(r=>r.id===g.victim.id).rescue.savedBy,g.lead.id);
  g.signal();
  g.send(g.victim,'arenaBail');
  g.advance(5000,()=>{g.boat();g.boat(g.spare);});
  assert.equal(g.row(g.lead).rescues,1);
  assert.equal(g.row(g.spare).rescues??0,0);
  assert.equal(g.row(g.enemy).kills,1);
  assert.equal(g.row().hp,0);
  const life=g.row().life;
  g.send(g.victim,'arenaRespawn',{model:'corsair',weapon:'fifty_cal'});
  g.advance(50);
  assert.notEqual(g.row().life,life);
  assert.equal(g.row().model,'corsair');
  assert.equal(g.beacon(),undefined);
  g.send(g.victim,'arenaSignal',{life});
  g.send(g.victim,'arenaSteer',{life,turn:1});
  g.advance(100);
  assert.equal(g.beacon(),undefined);
});

test('No beacon on an intact plane, below bailout height or after a crash',()=>{
  const g=match();
  g.send(g.victim,'arenaPose',{pose:[0,600,0,0,0,0,1,0,0,0]});
  g.send(g.victim,'arenaBail');
  g.signal();
  g.advance(100);
  assert.equal(g.beacon(),undefined);
  g.bail(99);
  assert.ok(g.row().hp>0);
  g.send(g.victim,'arenaCrash');
  g.signal();
  g.send(g.victim,'arenaSteer',{turn:1});
  g.advance(100);
  assert.equal(g.row().hp,0);
  assert.equal(g.beacon(),undefined);
});

test('A signal cannot be forged from another seat, a previous life or a previous match',()=>{
  const g=match();
  g.bail();
  const life=g.row().life;
  for(const bad of [{life:life+1},{id:'old'},{life:null},{life:String(life)},{life:NaN}]){
    g.send(g.victim,'arenaSignal',bad);
    g.send(g.victim,'arenaSteer',{...bad,turn:1});
    g.advance(50);
    assert.equal(g.beacon().signal,0);
  }
  g.send(g.enemy,'arenaSignal',{life,target:g.victim.id,signal:120,progress:1,savedBy:g.enemy.id});
  g.send(g.victim,'arenaPose',{pose:[200,0,500,0,0,0,1,0,0,0],onWater:true});
  g.advance(100);
  assert.equal(g.beacon().signal,0);
  assert.ok(g.beacon().y>0);
  assert.equal(g.beacon().savedBy,undefined);
  assert.equal(g.row(g.enemy).rescues??0,0);
});

test('Turning moves a descending pilot, malformed commands have no effect, and touchdown ends steering',()=>{
  const a=match(),b=match(),bad=match();
  for(const g of [a,b,bad]){g.bail();g.signal();}
  for(const turn of [NaN,Infinity,'1',null,undefined,{},[],2,-2]){
    a.send(a.victim,'arenaSteer',{turn:1});
    bad.send(bad.victim,'arenaSteer',{turn});
    for(const g of [a,b,bad])g.advance(300);
  }
  assert.deepEqual(bad.beacon(),b.beacon());
  assert.ok(a.beacon().y>0 && a.beacon().y<100);
  assert.ok(Math.hypot(a.beacon().x-b.beacon().x,a.beacon().z-b.beacon().z)>1);
  a.advance(22000);
  const {x,y,z}=a.beacon();
  assert.equal(y,0);
  a.advance(2000,()=>a.send(a.victim,'arenaSteer',{turn:-1}));
  assert.deepEqual([a.beacon().x,a.beacon().z],[x,z]);
});

test('Landing on Twin Spires cuts the beacon and stops the pilot above sea level',()=>{
  const g=match({map:'spires',packed:true});
  g.bail(325,346,12);
  g.signal();
  g.advance(30000);
  const landed=g.beacon();
  assert.ok(landed.onLand && landed.y>0 && landed.y<325);
  assert.equal(landed.signal,0);
  assert.deepEqual(g.compact.find(r=>r.id===g.victim.id).rescue,landed);
  g.signal();
  g.advance(4000,()=>{g.boat();g.send(g.victim,'arenaSteer',{turn:1});});
  assert.deepEqual(g.beacon(),landed);
  assert.equal(g.row(g.lead).rescues??0,0);
});

test('Airborne pilot, missing signal and opponents cannot contribute to a team pickup',()=>{
  const g=match();
  g.bail();
  g.signal();
  g.advance(4500,()=>g.boat());
  assert.equal(g.beacon().progress,0);
  g.signal();
  g.advance(18000,()=>g.boat());
  assert.equal(g.beacon().y,0);
  assert.equal(g.beacon().progress,0);
  g.signal();
  g.advance(4000,()=>g.boat(g.enemy));
  assert.equal(g.beacon().progress,0);
  assert.equal(g.row(g.enemy).rescues??0,0);
});

test('Only fresh slow water contact inside 60 m counts, and interruptions restart the hold',()=>{
  const g=match();
  g.drift();
  for(const bad of [{distance:60.1},{y:7.1},{y:-3.1},{onWater:false},{onWater:1},{vx:9,vz:9},{vy:-4.1},{vy:4.1}]){
    g.advance(700,()=>g.boat());
    assert.ok(g.beacon().progress>0);
    g.advance(100,()=>g.boat(g.lead,bad));
    assert.equal(g.beacon().progress,0,JSON.stringify(bad));
  }
  g.advance(1100,()=>g.boat());
  g.advance(600);
  assert.equal(g.beacon().progress,0);
  g.advance(1400,()=>g.boat());
  g.signal();
  g.advance(100);
  assert.equal(g.beacon().progress,0);
  g.signal();
  g.advance(2700,()=>g.boat(g.lead,{distance:60,y:7,vy:4,vx:12}));
  assert.ok(g.beacon().progress>0 && !g.beacon().savedBy);
  g.advance(600,()=>g.boat());
  assert.equal(g.beacon().savedBy,g.lead.id);
});

test('A fighter cannot collect a pilot, but a friendly flying boat can',()=>{
  const g=match({model:'corsair'});
  g.drift();
  assert.equal(g.row(g.lead).model,'corsair');
  g.advance(4000,()=>g.boat());
  assert.equal(g.beacon().progress,0);
  g.advance(3300,()=>g.boat(g.spare));
  assert.equal(g.beacon().savedBy,g.spare.id);
});

test('An interrupted pickup does not transfer progress to another boat or reconnect',()=>{
  const g=match();
  g.drift();
  g.advance(1600,()=>g.boat(g.spare));
  assert.equal(g.beacon().by,g.spare.id);
  g.room.players.delete(g.spare.id);
  g.advance(100);
  assert.equal(g.beacon().progress,0);
  g.advance(1700,()=>g.boat());
  assert.equal(g.beacon().by,g.lead.id);
  assert.equal(g.beacon().savedBy,undefined);
  const before=g.beacon(),life=g.row().life;
  g.room.players.delete(g.victim.id);
  g.advance(150);
  assert.equal(g.row(),undefined);
  const back=g.join('rejoined','wing-ticket');
  g.advance(100);
  assert.equal(g.row(back).life,life);
  assert.equal(g.beacon(back).x,before.x);
  assert.ok(g.beacon(back).signal>0);
  assert.ok(g.beacon(back).progress<.1);
  assert.equal(g.row(g.lead).rescues??0,0);
});

test('A pilot can abandon an active pickup by launching manually or cancelling an automatic hold',()=>{
  for(const manual of [true,false]){
    const g=match({manual});
    g.drift();
    g.advance(2500,()=>g.boat());
    assert.ok(g.beacon().progress>.7);
    if(manual)g.send(g.victim,'arenaRespawn',{model:'catalina',weapon:'fifty_cal'});
    else g.signal();
    g.advance(1200);
    assert.equal(g.row().hp,100);
    assert.equal(g.beacon(),undefined);
    assert.equal(g.row(g.lead).rescues??0,0);
  }
});

test('Automatic return waits for an active beacon, then FFA rescue releases the pilot',()=>{
  const g=match({manual:false,teams:false});
  g.drift();
  const life=g.row().life;
  g.advance(3300,()=>g.boat());
  assert.equal(g.row(g.lead).rescues,1);
  assert.notEqual(g.row().life,life);
  assert.equal(g.row().hp,100);
  assert.equal(g.beacon(),undefined);
});

test('No signal retains automatic respawn, and beacon toggles cannot extend a rescue past two minutes',()=>{
  const g=match({manual:false});
  g.bail();
  g.advance(4800);
  assert.equal(g.row().hp,0);
  g.advance(200);
  assert.equal(g.row().hp,100);
  const m=match();
  m.drift();
  m.advance(93000);
  m.signal();
  m.advance(100);
  m.signal();
  m.advance(100);
  assert.ok(m.beacon().signal>0 && m.beacon().signal<=5);
  m.advance(5000);
  m.signal();
  m.advance(100);
  assert.equal(m.beacon()?.signal??0,0);
  assert.equal(m.row().hp,0);
});
