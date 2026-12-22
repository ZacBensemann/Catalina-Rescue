import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {Scene,Vector3,Quaternion,PerspectiveCamera} from 'three';
import {LocalArena} from '../src/game/LocalArena.ts';

// As in final-fighter, import the actual browser class with Vite-style paths.
const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.[cm]?[jt]s$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('.ts'))return next(url,ctx);
    return {format:'module',shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})};
  },
});
const {Arena}=await import('../src/game/Arena.ts');
const {multiplayer}=await import('../src/net/MultiplayerClient.ts');
hooks.deregister();

function match(t,options={}){
  const local=new LocalArena({map:'reach',teams:true,enemies:1,allies:2,...options},
    state=>arena.state=state,()=>{});
  const arena=new Arena(new Scene(),local.initial,local);
  t.after(()=>arena.dispose());
  arena.life=arena.own.life;
  const step=()=>{
    local.send('arenaPose',{id:arena.state.id,life:arena.life,pose:[0,550,460,0,0,0,1,0,0,-72]});
    local.update(.05);
  };
  step();
  return {arena,step};
}

test('solo squad orders round-trip through the referee before changing the HUD',t=>{
  const {arena,step}=match(t);
  const initial=arena.hud.squadron;
  assert.equal(initial.count,2);
  assert.equal(initial.order,'auto');
  arena.issueOrder('attack');
  step();
  assert.equal(arena.hud.squadron.order,'auto','the only enemy still has spawn protection');
  for(let i=0;i<40;i++)step(); // Allow the two-second spawn shield to expire.
  for(const mode of ['attack','cover','defend','regroup','auto']){
    const before=arena.hud.squadron;
    arena.issueOrder(mode);
    assert.equal(arena.hud.squadron,before);
    step();
    const after=arena.hud.squadron;
    assert.equal(after.order,mode);
    assert.equal(after.seconds,mode==='auto'?0:30);
    const enemy=arena.state.rows.find(r=>r.team!==arena.own.team);
    assert.equal(after.target,mode==='attack'?enemy.name:undefined);
    for(let i=0;i<10;i++)step();
  }
});

test('solo Quick Play freezes the result, takes one vote per pilot and changes maps on the same referee',t=>{
  let arena;
  const local=new LocalArena({map:'reach',teams:true,quickPlay:true,enemies:2,allies:1},
    state=>{if(state.id===arena.state.id)arena.state=state;},()=>{});
  arena=new Arena(new Scene(),local.initial,local);
  t.after(()=>arena.dispose());
  const start=local.initial;
  assert.equal(arena.hud.quickPlay.round,1);
  assert.equal(arena.hud.playerId,local.playerId);
  // Skip only the score race. Votes and transitions use real referee ticks.
  local.room.arena.winner='red';
  local.update(.05);
  assert.equal(arena.state.winner,'red');
  assert.equal(arena.hud.quickPlay.vote,undefined);
  for(let n=0;n<20;n++)local.update(.25);
  const vote=arena.hud.quickPlay.vote;
  assert.equal(vote.options.length,3);
  arena.vote(0);
  local.update(.25);
  local.update(.25);
  assert.equal(arena.hud.quickPlay.vote.ballots[local.playerId],0);
  arena.vote(2);
  arena.vote(1.5);
  arena.vote(3);
  local.update(.25);
  local.update(.25);
  assert.deepEqual(arena.hud.quickPlay.vote.ballots,{[local.playerId]:2});
  const selected=vote.options[2];
  for(let n=0;n<64 && local.initial===start;n++)local.update(.25);
  const next=local.initial;
  assert.notEqual(next.id,start.id);
  assert.equal(next.map,selected.map);
  assert.equal(next.quickPlay.mode,selected.mode);
  assert.equal(next.quickPlay.weather,selected.weather);
  assert.equal(next.quickPlay.round,2);
  assert.equal(next.quickPlay.vote,undefined);
  assert.equal(next.winner,undefined);
  arena.dispose(true);
  arena=new Arena(new Scene(),next,local);
  local.update(.05);
  assert.notEqual(arena.state,next);
  assert.equal(arena.own.model,selected.model);
  assert.equal(arena.hud.quickPlay.round,2);
});

test('hosted Quick Play sends the round and option only within an open ballot',t=>{
  const choice={map:'reach',mode:'ffa',weather:'dynamic',model:'zero'};
  const vote={seconds:15,options:[choice,choice,choice],ballots:{}};
  const state={id:'flight-7',map:'rift',rows:[],winner:'draw',
    quickPlay:{round:7,mode:'teams',weather:'golden_clear'}};
  const arena=new Arena(new Scene(),state);
  t.after(()=>arena.dispose());
  const send=t.mock.method(multiplayer,'sendGameEvent',()=>true);
  arena.vote(1);
  state.quickPlay.vote=vote;
  for(const invalid of [-1,0.5,3,NaN])arena.vote(invalid);
  arena.vote(1);
  vote.seconds=0;
  arena.vote(2);
  assert.equal(send.mock.callCount(),1);
  assert.deepEqual(send.mock.calls[0].arguments,['arenaVote',{id:'flight-7',choice:1}]);
  assert.deepEqual(vote.ballots,{});
});

test('manual respawn waits for a complete confirmed kit even after the replay expires',t=>{
  const {arena,step}=match(t,{manualRespawn:true});
  const life=arena.own.life;
  const launch=()=>arena.respawn('corsair','autocannon');
  assert.equal(launch(),false);
  arena.crash();
  step();
  assert.ok(arena.hud.waitingForRespawn);
  assert.equal(launch(),false);
  arena.selectKit('zero','fifty_cal');
  for(let i=0;i<130;i++)step();
  assert.equal(arena.own.life,life);
  assert.equal(arena.own.nextModel,'zero');
  assert.equal(arena.own.seconds,0);
  assert.ok(arena.hud.waitingForRespawn);
  assert.ok(launch());
  assert.equal(arena.respawn('mustang','fifty_cal'),false);
  arena.selectKit('spitfire','fifty_cal');
  assert.ok(arena.hud.respawnPending);
  step();
  assert.ok(!arena.respawnPending && !arena.hud.waitingForRespawn);
  assert.notEqual(arena.own.life,life);
  assert.equal(arena.own.model,'corsair');
  assert.equal(arena.own.weapon,'autocannon');
});

test('only a live snapshot for the same lost life can retry an unconfirmed launch',t=>{
  const {arena,step}=match(t,{manualRespawn:true});
  arena.crash();
  for(let i=0;i<61;i++)step();
  const packets=[];
  arena.local.send=(kind,data)=>packets.push({kind,data});
  assert.ok(arena.respawn('corsair','autocannon'));
  step();
  assert.equal(packets.filter(p=>p.kind==='arenaRespawn').length,1);
  arena.pendingLaunch.retryAt=0;
  step();
  const launches=packets.filter(p=>p.kind==='arenaRespawn');
  assert.equal(launches.length,2);
  assert.deepEqual(launches[0],launches[1]);
  arena.state={...arena.state,winner:'red'};
  assert.equal(arena.respawnPending,false);
  assert.equal(arena.respawn('zero','fifty_cal'),false);
});

test('manual camera still follows the attacker after the launch button becomes available',t=>{
  const {arena}=match(t,{manualRespawn:true,model:'corsair'});
  const pilot=arena.own,killer=arena.state.rows.find(r=>r.team!==pilot.team);
  Object.assign(pilot,{hp:0,shotDown:true,seconds:3,killerId:killer.id,deaths:1});
  const camera=new PerspectiveCamera(),world={getIslandCollisionHeight:()=>0};
  const flight={position:new Vector3(),telemetry:{}};
  for(let i=0;i<210;i++){
    pilot.seconds=Math.max(0,3-Math.floor(i/20));
    arena.update(.05,flight,{});
    if(i>=64)arena.lossCamera(.05,camera,world,{},i/20,1,()=>{});
  }
  assert.equal(arena.hud.view,'KILL CAM · '+killer.name);
  assert.equal(arena.hud.seconds,0);
  assert.ok(arena.hud.waitingForRespawn);
});

test('no controls or outgoing orders for solo opposition, free-for-all or unavailable pilots',t=>{
  function unavailable(arena){
    arena.local.send=()=>assert.fail('sent an unavailable command');
    assert.equal(arena.squadron,undefined);
    arena.issueOrder('cover');
  }
  unavailable(match(t,{teams:false}).arena);
  unavailable(match(t,{allies:0}).arena);
  const {arena}=match(t);
  arena.contactsExpired=true;
  unavailable(arena);
  arena.contactsExpired=false;
  arena.own.hp=0;
  unavailable(arena);
  arena.own.hp=100;
  arena.state.winner='red';
  unavailable(arena);
});

test('deck spawn preserves the chocked fighter pose and blocks fire until launch protection ends',t=>{
  const local=new LocalArena({map:'reach',teams:true,carrierStart:true,model:'corsair',enemies:1},
    state=>arena.state=state,()=>{});
  const arena=new Arena(new Scene(),local.initial,local);
  t.after(()=>arena.dispose());
  assert.equal(arena.state.carrierStart,true);
  assert.equal(arena.own.deckProtected,true);
  const flight={position:new Vector3(),quaternion:new Quaternion(),velocity:new Vector3(),throttle:0,
    reset:()=>assert.fail('airborne fallback overwrote the deck launch')};
  arena.update(.05,flight,{},(_pos,_heading,row)=>{
    assert.equal(row.deck,true);
    flight.position.set(-4,19.5,105);
    return true;
  });
  const fire=()=>arena.fire(flight.position,new Vector3(0,0,-1));
  const send=local.send.bind(local);
  let shots=0;
  local.send=(kind,data)=>{if(kind==='arenaShot')shots++;send(kind,data);};
  fire();
  assert.equal(shots,0);
  local.update(.05);
  assert.deepEqual(arena.own.pose,[-4,19.5,105,0,0,0,1,0,0,0]);
  assert.equal(flight.throttle,0);
  send('arenaPose',{id:arena.state.id,life:arena.own.life,pose:[-4,100,-500,0,0,0,1,0,0,-72]});
  local.update(.05);
  assert.ok(!arena.own.deckProtected);
  fire();
  assert.equal(shots,1);
});

test('Squad display refreshes when a teammate takes over an otherwise identical order',t=>{
  const {arena,step}=match(t);
  arena.issueOrder('cover');
  step();
  const initial=arena.squadron;
  assert.equal(initial.leader,'You');
  const wing={...arena.own,id:'ally',name:'Heron',slot:9};
  const active=arena.state.orders[wing.team];
  const snapshot=name=>({...arena.state,rows:[...arena.state.rows.filter(r=>r.id!==wing.id),{...wing,name}],
    orders:{[wing.team]:{...active,leader:wing.id}}});
  arena.state=snapshot(wing.name);
  const reassigned=arena.squadron;
  assert.equal(reassigned.leader,'Heron');
  assert.notEqual(reassigned,initial);
  assert.equal(arena.squadron,reassigned);
  arena.state=snapshot('Peregrine');
  assert.equal(arena.squadron.leader,'Peregrine');
  arena.state={...arena.state,orders:undefined};
  assert.equal(arena.squadron.leader,undefined);
});
