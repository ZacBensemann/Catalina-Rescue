import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaEvent,tickArena} from '../server/arena.mjs';
import {unpackArenaRows} from '../server/arena-codec.mjs';

// Exercise the real volley, hull breach, sinking and rescue clocks. Never
// inject damage, a fabricated raft or an award into the referee's state.
function sinking({manual=true,teams=true,packed=false,legacy=false,x=0,z=0}={}){
  const room={hostId:'lead',players:new Map()};
  let state,compact,now=1000;
  function join(id,scoreId=id){
    const player={id,scoreId,name:id,ready:true,seat:id==='lead'?'pilot':'wingman',
      arenaCodec:packed && id==='boat'?2:undefined,
      sendRawText(raw){
        if(id!==room.hostId && !player.arenaCodec)return;
        const event=JSON.parse(raw);
        if(event.kind!=='arenaState')return;
        if(id===room.hostId)state=event.data;
        else if(event.data.packedRows){
          compact=unpackArenaRows(event.data.packedRows);
          assert.ok(compact);
        }
      }};
    room.players.set(id,player);
    return player;
  }
  const lead=join('lead'),target=join('target','ticket');
  join('rival'); // Balance the crew so the next wing pilot is on target's team.
  const boat=join('boat','boat-ticket');
  if(packed)for(let i=0;i<4;i++)join('extra'+i);
  arenaEvent(room,lead,'arenaOpen',{map:'coral',teams,manualRespawn:manual},now);
  const row=(p=target)=>state.rows.find(r=>r.id===p.id);
  function send(p,kind,data={}){
    arenaEvent(room,p,kind,{id:state.id,life:row(p).life,...data},now);
  }
  function step(ticks,action){
    for(let i=0;i<ticks;i++){
      now+=100;
      action?.();
      tickArena(room,now);
    }
  }
  function approach(p=boat){
    send(p,'arenaPose',{pose:[x+12,2,z,0,0,0,1,0,0,0],onWater:true});
  }
  function reconnect(p){
    room.players.delete(p.id);
    step(1);
    assert.equal(row(p),undefined);
    const back=join(p.id+'-back',p.scoreId);
    step(1);
    return back;
  }
  now=3100;
  send(lead,'arenaPose',{pose:[x,500,z-20,0,0,0,1,0,0,0]});
  send(lead,'arenaShot',{shot:[x,500,z-20,0,0,1]});
  send(target,'arenaPose',{pose:[x,500,z,0,0,0,1,0,0,0]});
  step(1);
  assert.equal(row().leak,true);
  assert.equal(row().hp,86);
  assert.equal(row().rescue,undefined);
  const wet=()=>send(target,'arenaPose',{pose:[x,2,z,0,0,0,1,0,0,0],onWater:legacy?undefined:true});
  step(199,wet);
  assert.equal(row().flood,99.5);
  assert.equal(row().rescue,undefined);
  step(1,wet);
  assert.equal(row().sunk,true);
  assert.equal(row().hp,0);
  assert.equal(row().bailed,undefined);
  assert.equal(row().shotDown,undefined);
  assert.equal(row().deaths,1);
  assert.equal(row(lead).kills,1);
  assert.equal(state.wrecks.find(w=>w[0]===row().life)?.[3],2);
  return {lead,target,boat,row,step,send,approach,reconnect,
    get state(){return state;},get compact(){return compact;}};
}

test('A sunk Catalina needs an SOS and three seconds beside a friendly flying boat',()=>{
  const g=sinking({packed:true});
  const {lead,target,boat,row,send,step,approach}=g;
  const life=row().life;
  const raft=()=>row().rescue;
  assert.equal(raft().signal,0);
  assert.equal(raft().progress,0);
  const {x,y,z}=raft();
  assert.equal(y,0);
  assert.ok(Math.hypot(x,z)>=23 && Math.hypot(x,z)<=25,'The raft clears the wreck in open water');
  assert.deepEqual(g.compact.find(r=>r.id===target.id).rescue,raft());
  send(target,'arenaSignal',{life:life+1});
  send(target,'arenaSignal',{id:'old-flight'});
  send(target,'arenaSteer',{turn:1});
  step(35,approach);
  assert.equal(raft().signal,0);
  assert.deepEqual([raft().x,raft().z],[x,z]);
  assert.equal(row(boat).rescues,undefined);
  send(target,'arenaSignal');
  step(35,()=>approach(lead));
  assert.ok(raft().signal>0);
  assert.equal(raft().progress,0);
  assert.equal(row(lead).rescues,undefined);
  step(30,approach);
  assert.equal(raft().by,boat.id);
  assert.ok(raft().progress>.9 && raft().progress<1);
  step(1,approach);
  assert.equal(raft().savedBy,boat.id);
  assert.equal(raft().signal,0);
  assert.equal(row(boat).rescues,1);
  assert.equal(g.compact.find(r=>r.id===boat.id).rescues,1);
  assert.match(g.state.feed,/rescued/);
  step(40,approach);
  assert.equal(row().seconds,0);
  assert.equal(row().hp,0,'Manual pilots choose when to return');
  send(target,'arenaRespawn',{model:'mustang',weapon:'heavy'});
  step(1);
  assert.equal(row().model,'mustang');
  assert.equal(row().weapon,'heavy');
  assert.equal(row().hp,100);
  assert.notEqual(row().life,life);
  send(target,'arenaSignal',{life});
  step(1);
  for(const field of ['rescue','sunk','flood','leak','bailed'])assert.equal(row()[field],undefined);
  assert.equal(row(boat).rescues,1);
  assert.equal(row(lead).kills,1);
  assert.equal(row().deaths,1);
  assert.deepEqual(g.state.teams,{red:1,blue:0});
});

test('In free-for-all even the original attacker can answer an SOS, with no second kill',()=>{
  const {lead,target,row,send,step,approach}=sinking({teams:false,manual:false});
  const life=row().life;
  send(target,'arenaSignal');
  step(55);
  assert.equal(row().hp,0);
  step(31,()=>approach(lead));
  assert.equal(row(lead).rescues,1);
  step(1);
  assert.equal(row().hp,100);
  assert.notEqual(row().life,life);
  assert.equal(row().rescue,undefined);
  assert.equal(row(lead).kills,1);
  assert.equal(row().deaths,1);
});

test('Ticket recovery restores the same raft but restarts interrupted pickups and never duplicates credit',()=>{
  const {target,boat,row,send,step,approach,reconnect}=sinking();
  send(target,'arenaSignal');
  step(20,approach);
  const {life,rescue}=row();
  assert.ok(rescue.progress>.5);
  const back=reconnect(target);
  assert.equal(row(back).life,life);
  assert.equal(row(back).sunk,true);
  assert.equal(row(back).bailed,undefined);
  assert.ok(row(back).rescue.signal>0);
  assert.ok(row(back).rescue.progress<.1);
  step(16,approach);
  assert.equal(row(back).rescue.savedBy,undefined);
  step(16,approach);
  assert.equal(row(back).rescue.savedBy,boat.id);
  const rescuer=reconnect(boat);
  assert.equal(row(rescuer).rescues,1);
  send(back,'arenaSignal');
  step(40,()=>approach(rescuer));
  assert.equal(row(rescuer).rescues,1);
  assert.equal(row(back).deaths,1);
});

test('No SOS keeps the ordinary five-second auto return, including legacy calm-water poses',()=>{
  const {row,step}=sinking({manual:false,legacy:true});
  assert.equal(row().rescue.signal,0);
  step(49);
  assert.equal(row().hp,0);
  assert.equal(row().seconds,1);
  step(1);
  assert.equal(row().hp,100);
  assert.equal(row().rescue,undefined);
});

test('SOS expires two minutes after sinking and a manual launch can bypass it',()=>{
  const g=sinking({manual:false});
  g.send(g.target,'arenaSignal');
  g.step(1199);
  assert.equal(g.row().rescue.signal,1);
  g.step(1);
  assert.equal(g.row().hp,100);
  assert.equal(g.row().rescue,undefined);
  const m=sinking();
  m.send(m.target,'arenaSignal');
  m.step(30);
  m.send(m.target,'arenaRespawn',{model:'corsair',weapon:'fifty_cal'});
  m.step(1);
  assert.equal(m.row().model,'corsair');
  assert.equal(m.row().rescue,undefined);
});

test('An onWater claim at the centre of a dry Coral Crown island cannot create a raft',()=>{
  const {row,send,target,step}=sinking({x:37,z:585});
  send(target,'arenaSignal');
  step(1);
  assert.equal(row().rescue,undefined);
});
