import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaEvent,tickArena} from '../server/arena.mjs';

function setup(options={},online=true){
  const room={hostId:'h',local:!online,players:new Map()};
  function join(id){
    const p={id,name:id,ready:true,seat:id==='h'?'pilot':'wingman',sendRawText(raw){
      const {kind,data}=JSON.parse(raw);
      if(kind==='arenaState')p.state=data;
    }};
    room.players.set(id,p);
    return p;
  }
  const host=join('h'),wing=online?join('w'):undefined;
  const settings={quickPlay:true,map:'lagoon',minutes:1,enemies:5,enemySkill:'ace',allySkill:'cadet',
    enemyModels:['mustang','zero','corsair','spitfire','catalina'],...options};
  arenaEvent(room,host,'arenaOpen',settings,1000);
  const tick=now=>tickArena(room,now);
  const vote=(p,choice,now=6100,id=room.arena.id)=>arenaEvent(room,p,'arenaVote',{id,choice},now);
  function finish(){
    room.arena.winner='draw';
    tick(2000);
  }
  return {room,host,wing,join,tick,finish,vote};
}

test('Quick Play gives a complete 15s after replay and rejects forced rematch, bad or stale votes',()=>{
  const {room,host,wing,tick,vote,finish}=setup();
  const {id,clock,quickPlay}=host.state;
  assert.equal(clock.seconds,300);
  assert.equal(quickPlay.round,1);
  finish();
  tick(5999);
  assert.equal(host.state.quickPlay.vote,undefined);
  vote(host,1,5999);
  tick(6000);
  const {options,seconds,ballots}=host.state.quickPlay.vote;
  assert.equal(seconds,15);
  assert.deepEqual(ballots,{});
  for(const field of ['mode','map'])assert.equal(new Set(options.map(o=>o[field])).size,3);
  for(const bad of [-1,3,1.1,'0',null])vote(wing,bad);
  vote(wing,1,6100,'old');
  vote(room.arena.bots[0],1);
  vote(host,1);
  vote(host,2);
  tick(6700);
  assert.deepEqual(wing.state.quickPlay.vote.ballots,{h:2});
  arenaEvent(room,host,'arenaRematch',{id},7000);
  arenaEvent(room,host,'arenaOpen',{map:'rift'},7200);
  tick(20999);
  assert.equal(room.arena.id,id);
  wing.arenaLoadout={model:'catalina',weapon:'heavy'};
  vote(host,0,21000);
  tick(21000);
  assert.notEqual(room.arena.id,id);
  assert.equal(host.state.quickPlay.round,2);
  assert.equal(host.state.quickPlay.vote,undefined);
  assert.equal(host.state.quickPlay.weather,options[2].weather);
  assert.equal(host.state.map,options[2].map);
  assert.ok(host.state.zone);
  assert.equal(host.state.rows[0].model,options[2].model);
  const returning=host.state.rows.find(r=>r.id===wing.id);
  assert.equal(returning.model,options[2].model);
  assert.equal(returning.weapon,'heavy');
  assert.equal(host.state.clock.seconds,300);
});

test('Automatic rotation covers all six maps and all modes, retaining bot count, aircraft and skills',()=>{
  const {room,host,tick}=setup({},false);
  const maps=new Set(),modes=new Set();
  let now=1000;
  for(let round=1;round<=6;round++){
    const {quickPlay,map,rows,teams}=host.state;
    assert.equal(quickPlay.round,round);
    maps.add(map);
    modes.add(quickPlay.mode);
    const bots=rows.filter(r=>r.bot);
    assert.deepEqual(bots.map(r=>r.model),['mustang','zero','corsair','spitfire','catalina']);
    for(const r of bots)assert.equal(r.skill,r.team==='red'?'cadet':'ace');
    if(teams)assert.equal(bots.filter(r=>r.team==='red').length,2);
    if(quickPlay.mode==='carrier')assert.equal(rows[0].deck,true);
    if(quickPlay.mode==='hop')assert.ok(host.state.zone.sector);
    room.arena.winner='draw';
    tick(now+=100);
    tick(now+=4000);
    tick(now+=15000);
  }
  assert.equal(maps.size,6);
  assert.equal(modes.size,5);
});

test('Ties rotate among leaders. Departed ballots vanish and late pilots can vote under the new host',()=>{
  const {room,host,wing,tick,vote,join,finish}=setup();
  finish();
  tick(9000);
  assert.equal(host.state.quickPlay.vote.seconds,15);
  vote(host,2,9100);
  vote(wing,2,9100);
  const late=join('late');
  room.players.delete(host.id);
  room.hostId=wing.id;
  tick(9500);
  const {options,ballots}=late.state.quickPlay.vote;
  assert.deepEqual(ballots,{w:2});
  vote(late,1,9600);
  tick(24000);
  assert.equal(wing.state.map,options[1].map);
  assert.equal(late.state.map,wing.state.map);
});

test('Quick Play breaks timed draws and restores an opponent after the only rival leaves',()=>{
  const {room,host,wing,tick}=setup({enemies:0});
  tick(301000);
  assert.equal(host.state.winner,'draw');
  tick(305000);
  room.players.delete(wing.id);
  tick(320000);
  assert.equal(host.state.rows.filter(r=>r.bot).length,1);
  assert.equal(host.state.quickPlay.round,2);
});

test('Normal rooms never rotate and hosted trial stops override voting',()=>{
  const normal=setup({quickPlay:false});
  normal.finish();
  normal.tick(31000);
  assert.equal(normal.host.state.quickPlay,undefined);
  assert.equal(normal.host.state.winner,'draw');
  const {room,host,tick,finish}=setup();
  room.betaEndsAt=12000;
  finish();
  tick(6000);
  tick(21000);
  assert.equal(host.state.quickPlay.round,1);
  assert.equal(host.state.quickPlay.vote,undefined);
});
