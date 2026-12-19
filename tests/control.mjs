import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceControl,createControl} from '../server/control.mjs';
import {arenaEvent,tickArena} from '../server/arena.mjs';

test('Only airborne occupants inside the circular boundary count, including bots',()=>{
  const z=createControl('reach');
  const red={team:'red',hp:100,pose:[0,500,0]};
  const excluded=[{hp:0},{bailed:true},{pose:null},{pose:[0,9,0]},
    {pose:[0,z.ceiling+1,0]},{pose:[z.radius,500,1]}].map(fields=>({...red,...fields}));
  advanceControl(z,excluded,.1);
  assert.equal(z.status,'open');
  const bot={team:'blue',hp:1,bot:true,pose:[z.radius,z.ceiling,0]};
  advanceControl(z,[bot,...excluded],.1);
  assert.equal(z.status,'blue');
  assert.equal(z.blue,.1);
  assert.equal(z.red,0);
});

test('Wingmen never accelerate control and contesting pauses both clocks',()=>{
  const z=createControl('coral');
  const red={team:'red',hp:100,pose:[0,10,0]}, blue={...red,team:'blue'};
  for(let n=0;n<599;n++)assert.equal(advanceControl(z,[red,{...red}],.1),undefined);
  advanceControl(z,[blue,red],.1);
  assert.equal(z.status,'contested');
  assert.equal(z.red,59.9);
  assert.equal(z.blue,0);
  advanceControl(z,[blue],.1);
  assert.equal(advanceControl(z,[red],.1),'red');
  assert.equal(advanceControl(z,[blue],.1),'red');
  assert.deepEqual([z.red,z.blue],[60,.1]);
});

function open(options={}){
  const room={hostId:'lead',players:new Map()};
  function join(id,seat){
    const player={id,scoreId:id,name:id,seat,ready:true,sendRawText(raw){
      const msg=JSON.parse(raw);
      if(msg.kind==='arenaState')player.state=msg.data;
    }};
    room.players.set(id,player);
    return player;
  }
  const lead=join('lead','pilot'), rival=join('rival','wingman');
  arenaEvent(room,lead,'arenaOpen',{map:'reach',teams:true,control:true,killLimit:1,...options},1000);
  function fly(player,now){
    const {id,rows}=player.state;
    const {life}=rows.find(row=>row.id===player.id);
    arenaEvent(room,player,'arenaPose',{id,life,pose:[0,500,0,0,0,0,1,0,0,0]},now);
    tickArena(room,now);
  }
  return {room,lead,rival,fly};
}

test('Hold the Sky requires opt-in and team combat',()=>{
  assert.equal(open({teams:false}).lead.state.zone,undefined);
  const {lead}=open({control:'true'});
  assert.equal(lead.state.zone,undefined);
  assert.equal(lead.state.killLimit,1);
});

test('Protected and stale poses cannot score, both pilots see the result and rematch resets it',()=>{
  const {room,lead,rival,fly}=open();
  const {id}=lead.state;
  assert.equal(lead.state.killLimit,0);
  fly(lead,2000);
  assert.equal(lead.state.zone.red,0);
  tickArena(room,4000);
  assert.equal(lead.state.zone.red,0);
  fly(rival,8000);
  assert.equal(lead.state.zone.blue,.1);
  for(let n=1;n<600;n++)fly(rival,8000+n*100);
  for(const p of [lead,rival]){
    assert.equal(p.state.winner,'blue');
    assert.equal(p.state.zone.blue,60);
    assert.deepEqual(p.state.teams,{red:0,blue:0});
  }
  arenaEvent(room,lead,'arenaRematch',{id},70000);
  assert.notEqual(rival.state.id,id);
  assert.equal(rival.state.winner,undefined);
  assert.deepEqual(rival.state.zone,createControl('reach'));
});
