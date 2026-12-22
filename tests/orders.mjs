import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaEvent,tickArena} from '../server/arena.mjs';

function setup(settings={},local=false){
  let state;
  const host={id:'p',name:'Pilot',sendRawText:s=>state=JSON.parse(s).data};
  const blue={id:'b',name:'Blue',seat:'wingman',ready:true,sendRawText(){}};
  const room={hostId:'p',local,players:new Map([['p',host]])};
  if(!local)room.players.set('b',blue);
  arenaEvent(room,host,'arenaOpen',{map:'lagoon',teams:true,allies:1,enemies:2,...settings},1000);
  const {id,rows}=room.arena;
  const send=(kind,data,at=1050,p=host)=>arenaEvent(room,p,kind,{id,life:rows.get(p.id).life,...data},at);
  const order=(order,at,p)=>send('arenaOrder',{order},at,p);
  const pose=(x,z,at,p)=>send('arenaPose',{pose:[x,550,z,0,0,0,1,0,0,-72]},at,p);
  pose(0,0);
  if(!local)pose(0,200,1050,blue);
  return {room,rows,order,send,pose,blue,step(at=1100){tickArena(room,at);return state.orders;}};
}

test('Team attack uses an authoritative forward contact and ends at target death',()=>{
  const {rows,send,step}=setup();
  const front=rows.get('bot-1'),near=rows.get('bot-3');
  front.shield=near.shield=1050; // Both contacts are exposed when the order arrives.
  front.pose.splice(0,3,0,550,-700);
  near.pose.splice(0,3,0,550,70);
  send('arenaOrder',{order:'attack',target:near.id,leader:near.id});
  assert.deepEqual(step(),{red:{leader:'p',order:'attack',seconds:30,target:front.id}});
  assert.equal(rows.get('bot-2').flight.focus,front.id);
  front.hp=0;front.back=6200;
  assert.equal(step(1150),undefined);
});

test('Teams command independently and repeated inputs respect the team cooldown',()=>{
  const {rows,order,step,blue}=setup();
  order('regroup');
  order('cover',1050,blue);
  order('defend',1080);
  const both=step();
  assert.equal(both.red.order,'regroup');
  assert.equal(both.blue.order,'cover');
  assert.equal(rows.get('bot-2').flight.focus,undefined);
  order('auto',1550);
  assert.deepEqual(Object.keys(step(1550)),['blue']);
  blue.ready=false;
  assert.equal(step(1600),undefined);
});

test('Cover intercepts a tail and defend ignores contacts outside the sector',()=>{
  const {rows,order,step,pose}=setup({control:true},true);
  const threat=rows.get('bot-1'),other=rows.get('bot-3'),wing=rows.get('bot-2');
  threat.pose.splice(0,3,0,550,250);
  threat.pose.splice(7,3,0,0,-72);
  other.pose.splice(0,3,0,550,-250);
  order('cover');
  step();
  assert.equal(wing.flight.focus,threat.id);
  pose(0,0,1550);
  threat.pose[2]=other.pose[2]=1400;
  order('defend',1550);
  assert.equal(step(1550).red.order,'defend');
  assert.equal(wing.flight.focus,undefined);
});

test('Reject bad order, stale life, wrong match, free-for-all and missing allies',()=>{
  for(const opts of [{teams:false},{allies:0}]){
    const {order,step}=setup(opts);
    order('attack');
    assert.equal(step(),undefined);
  }
  const {order,send,step}=setup();
  order('constructor');
  send('arenaOrder',{order:'cover',life:-1});
  send('arenaOrder',{order:'cover',id:'stale'});
  assert.equal(step(),undefined);
  order('defend',1150);
  assert.ok(step(1150).red);
  send('arenaCrash',{},1200);
  assert.equal(step(1200),undefined);
  order('defend',1750);
  assert.equal(step(1750),undefined);
});

test('Solo orders expire even with live poses',()=>{
  const {order,pose,step}=setup({},true);
  order('regroup');
  pose(0,0,31000);
  assert.equal(step(31000).red.seconds,1);
  assert.equal(step(31050),undefined);
});

test('Two friendly pilots share the 500 ms cooldown, including cancellation',()=>{
  const {room,rows,order,pose,step}=setup();
  const ally={id:'ally',name:'Heron',seat:'wingman',ready:true,sendRawText(){}};
  room.players.set(ally.id,ally);
  step(1100);
  assert.equal(rows.get(ally.id).team,rows.get('p').team);
  pose(80,0,1100,ally);
  order('cover',1100);
  order('auto',1250,ally);
  order('regroup',1599,ally);
  assert.deepEqual(step(1599).red,{order:'cover',leader:'p',seconds:30});
  order('regroup',1600,ally);
  assert.deepEqual(step(1600).red,{order:'regroup',leader:'ally',seconds:30});
  pose(80,0,1800,ally);
  pose(0,0,1800);
  order('auto',2099);
  assert.equal(step(2099).red.leader,'ally');
  order('auto',2100);
  assert.equal(step(2100),undefined);
});
