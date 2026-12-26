import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceControl,createControl,reinforcement} from '../server/control.mjs';
import {arenaEvent,tickArena} from '../server/arena.mjs';

const red={slot:0,hp:100,team:'red',pose:[0,550,0]};
const blue={...red,slot:1,team:'blue'};
const distance=(z,p)=>Math.hypot(p[0]-z.x,p[2]-z.z);

test('Control requires six continuous seconds, blocks on incursion and transfers on recapture',()=>{
  const z=createControl('lagoon');
  const radius=r=>Math.round(distance(z,reinforcement(z,r,[],'lagoon')));
  advanceControl(z,[red],5);
  advanceControl(z,[red,blue],.1);
  assert.equal(z.claim,undefined);
  advanceControl(z,[red],2);
  advanceControl(z,[red,{...red}],5.99,7);
  assert.equal(z.airfield,undefined);
  assert.equal(z.claim,5.99);
  advanceControl(z,[red],.01);
  assert.equal(z.airfield,'red');
  advanceControl(z,[],1);
  assert.equal(radius(red),980);
  advanceControl(z,[red,blue],.1);
  assert.equal(radius(red),1350);
  advanceControl(z,[blue],5.9);
  assert.equal(radius(red),1350);
  assert.equal(radius(blue),1350);
  advanceControl(z,[blue],.1);
  assert.equal(z.airfield,'blue');
  assert.equal(radius(blue),980);
  assert.equal(radius(red),1350);
});

for(const map of ['lagoon','coral','reach','fjord','rift','spires']){
  test(map+' Island Hop resets airfields and separates 16 simultaneous reinforcements',()=>{
    const z=createControl(map,true);
    for(let sector=1;sector<=3;sector++){
      assert.equal(z.sector,sector);
      assert.equal(z.airfield,undefined);
      assert.equal(z.claim,undefined);
      advanceControl(z,[{...red,pose:[z.x,550,z.z]}],6);
      const pilots=[];
      for(let slot=0;slot<16;slot++){
        const row={hp:100,slot,team:slot%2?'blue':'red'};
        const p=reinforcement(z,row,pilots,map);
        assert.ok(Math.abs(distance(z,p)-(slot%2?1350:980))<1);
        assert.ok(p[1]>=(['reach','fjord','rift'].includes(map)?790:550));
        assert.ok(Math.abs(p[0]-z.x-distance(z,p)*Math.sin(p[3]))<1);
        assert.ok(Math.abs(p[2]-z.z-distance(z,p)*Math.cos(p[3]))<1);
        for(const {reinforce:q} of pilots)assert.ok(Math.hypot(q[0]-p[0],q[2]-p[2])>=240);
        pilots.push({...row,reinforce:p});
      }
      advanceControl(z,[],0,24);
    }
  });
}

test('Reinforcements avoid aircraft crossing the launch path during protection',()=>{
  const z=createControl('lagoon');
  const traffic={hp:100,pose:[0,550,1050,0,0,0,1,0,0,90]};
  assert.equal(reinforcement(z,red,[],'lagoon')[3],0);
  assert.notEqual(reinforcement(z,red,[traffic],'lagoon')[3],0);
});

function setup(settings={},local=false){
  const room={local,hostId:'lead',players:new Map()};
  for(const id of local?['lead']:['lead','wing']){
    const p={id,name:id,seat:id==='lead'?'pilot':'wingman',ready:true,sendRawText(raw){
      const msg=JSON.parse(raw);
      if(msg.kind==='arenaState')p.state=msg.data;
    }};
    room.players.set(id,p);
  }
  const lead=room.players.get('lead');
  arenaEvent(room,lead,'arenaOpen',{teams:true,control:true,map:'lagoon',...settings},1000);
  const row=p=>lead.state.rows.find(r=>r.id===p.id);
  const send=(p,kind,t,data={})=>arenaEvent(room,p,kind,{id:lead.state.id,life:row(p).life,...data},t);
  return {room,lead,row,send};
}

for(const manualRespawn of [true,false]){
  test((manualRespawn?'Manual':'Automatic')+' room respawns publish shared lanes until first pose',()=>{
    const {room,lead,row,send}=setup({manualRespawn});
    const wing=room.players.get('wing');
    assert.equal(lead.state.zone.lanes,undefined);
    const pose=[0,550,0,0,0,0,1,0,0,0];
    for(let t=3000;t<=9050;t+=50){
      send(lead,'arenaPose',t,{pose});
      tickArena(room,t);
    }
    assert.equal(lead.state.zone.airfield,'red');
    for(const p of [lead,wing])send(p,'arenaCrash',9100);
    tickArena(room,9100);
    const now=manualRespawn?12100:14100;
    if(manualRespawn)for(const p of [lead,wing])send(p,'arenaRespawn',now,{model:'mustang',weapon:'heavy'});
    tickArena(room,now);
    tickArena(room,now+50);
    const z=lead.state.zone;
    assert.deepEqual(z,wing.state.zone);
    for(const p of [lead,wing]){
      const lane=z.lanes[row(p).slot];
      assert.ok(Math.abs(distance(z,lane)-(p===lead?980:1350))<1);
      send(p,'arenaPose',now+100,{pose:[...lane.slice(0,3),...pose.slice(3)]});
    }
    tickArena(room,now+100);
    assert.equal(lead.state.zone.lanes,undefined);
  });
}

test('Initial carrier assignments remain intact and only field owners bypass the deck on return',()=>{
  const {room,lead,row,send}=setup({carrierStart:true});
  const wing=room.players.get('wing');
  for(const p of [lead,wing]){
    assert.equal(row(p).deck,true);
    send(p,'arenaPose',1100,{pose:[0,550,0,0,0,0,1,0,0,0]});
  }
  tickArena(room,1100);
  for(const p of [lead,wing])send(p,'arenaCrash',1200);
  tickArena(room,1200);
  room.arena.zone.airfield='blue';
  tickArena(room,6200);
  assert.equal(row(lead).deck,true);
  assert.equal(row(wing).deck,undefined);
  const z=lead.state.zone;
  assert.equal(z.lanes[row(lead).slot],undefined);
  assert.ok(Math.abs(distance(z,z.lanes[row(wing).slot])-980)<1);
});

test('Local enemy and friendly bots use the same field rules on respawn',()=>{
  const {room}=setup({enemies:1,allies:1},true);
  const {zone,bots}=room.arena;
  assert.equal(bots.length,2);
  zone.airfield='blue';
  for(const bot of bots){bot.hp=0;bot.deaths++;bot.back=1100;}
  tickArena(room,1100);
  for(const bot of bots){
    assert.ok(Math.abs(distance(zone,bot.pose)-(bot.team==='blue'?980:1350))<9);
    assert.equal(bot.reinforce,undefined);
  }
});
