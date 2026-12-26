import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks,stripTypeScriptTypes} from 'node:module';

const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.[cm]?[jt]s$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('.ts'))return next(url,ctx);
    return {format:'module',shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})};
  }
});
const {FireCoop}=await import('../src/game/FireCoop.ts');
const {FireMission}=await import('../src/game/FireMission.ts');
const {MultiplayerClient}=await import('../src/net/MultiplayerClient.ts');
hooks.deregister();

const from={x:120,y:80,z:-350};
const release={from,to:{x:120,y:30,z:-510},seconds:3.2,litres:2000,id:7,elapsed:0};
const flightId=12345;
const packet=(fire,id=flightId)=>({t:'snap',ts:performance.now(),s:[],e:[],o:[],u:[],m:[0,0,0],
  x:{sortie:'free',flightId:id,nature:'fire',fire}});

test('A wing sends one drop per release to its lead, scoped to the joined flight',()=>{
  const sent=[];
  const mission={release};
  const net={mySeat:'wingman',room:{hostId:'lead'},getLatestSnapshot:()=>null,
    sendGameEvent(...args){sent.push(args);return true;}};
  const formation={};
  const coop=new FireCoop(formation,mission,net);
  assert.equal(mission.guest,true);
  coop.update(.02);
  assert.deepEqual(sent,[]);
  formation.joinedId=flightId;
  coop.update(.02);
  coop.update(.02);
  assert.deepEqual(sent,[['waterDrop',{flightId,drop:release},'lead']]);
});

test('Pose-only packets retain the latest fire report but never carry it across launches',()=>{
  const net=new MultiplayerClient();
  net._playerId='guest';
  net._room={hostId:'lead',players:[{id:'guest',seat:'wingman'}]};
  const seen=[];
  const formation={joinedId:flightId};
  const coop=new FireCoop(formation,{sync:f=>seen.push(f)},net);
  const state={state:[1,2,3],drops:[]};
  net.handle(packet(state));
  net.handle(packet(undefined));
  coop.update(.02);
  net.handle(packet(undefined));
  coop.update(.02);
  assert.deepEqual(seen,[state]);
  net.handle(packet(undefined,flightId+1));
  assert.equal(net.getLatestSnapshot().extra.fire,undefined);
  net.handle(packet(structuredClone(state),flightId+1));
  coop.update(.02);
  assert.equal(seen.length,1);
  formation.joinedId++;
  coop.update(.02);
  assert.equal(seen.length,2);
});

test('Host accepts only a ready aircraft releasing near its own recent pose',()=>{
  const accepted=[];
  const pilot={id:'w',seat:'wingman',ready:true};
  const wing={id:'w',name:'free',flightId,pose:{hull:1,pos:from,vel:{x:0,y:0,z:-50}}};
  const net={isHost:true,players:[pilot],getInterpolatedWingmen:()=>[wing]};
  const coop=new FireCoop({flightId},{acceptDrop:(data,sender)=>!!accepted.push([data,sender])},net);
  const receive=drop=>coop.receive('w',{flightId,drop});
  assert.equal(coop.receive('w',{flightId:42,drop:release}),false);
  assert.equal(coop.receive('unknown',{flightId,drop:release}),false);
  for(const invalid of [null,{}, {...release,from:{...from,y:300}},
      {...release,seconds:Infinity},{...release,to:{...from,z:140}}])
    assert.equal(receive(invalid),false);
  wing.pose.hull=0;
  assert.equal(receive(release),false);
  wing.pose.hull=1;
  pilot.ready=false;
  assert.equal(receive(release),false);
  pilot.ready=true;
  pilot.seat='gunner';
  assert.equal(receive(release),false);
  pilot.seat='wingman';
  assert.equal(receive(release),true);
  assert.deepEqual(accepted,[[release,'w']]);
});

test('Throttling retries unsent and terminal reports even with stopped physics',t=>{
  let now=100;
  t.mock.method(performance,'now',()=>now);
  const report={state:[1],drops:[]};
  const coop=new FireCoop({flightId},{snapshot:()=>report},{mySeat:'pilot'});
  assert.equal(coop.snapshot(false),report);
  coop.update(.01);
  assert.equal(coop.snapshot(false),report);
  coop.sent(false);
  coop.update(.24);
  assert.equal(coop.snapshot(false),undefined);
  coop.update(.02);
  assert.equal(coop.snapshot(false),report);
  coop.sent(false);
  assert.equal(coop.snapshot(true),report);
  coop.sent(true);
  assert.equal(coop.snapshot(true),undefined);
  now+=1000;
  assert.equal(coop.snapshot(true),report);
});

test('Two aircraft put out separate hotspots and share victory without sharing tanks',()=>{
  const make=()=>new FireMission('lagoon',42,'cadet',()=>0);
  const lead=make(),guest=make();
  const [left,right]=lead.hud.cells.filter(cell=>cell.heat>0);
  const bomber=cell=>({position:{x:cell.x,y:49.05,z:cell.z+Math.sqrt(10)*36},
    velocity:{x:0,y:0,z:-40},windX:0,windZ:0,drop:true,onWater:false});
  const a=bomber(left),b=bomber(right);
  const world={extra:{nature:'fire',flightId}};
  const referee=new FireCoop({flightId},lead,{
    isHost:true,players:[{id:'g',seat:'wingman',ready:true}],
    getInterpolatedWingmen:()=>[{id:'g',flightId,name:'free',pose:{pos:b.position,vel:b.velocity,hull:1}}]
  });
  const wing=new FireCoop({joinedId:flightId},guest,{
    room:{hostId:'h'},mySeat:'wingman',getLatestSnapshot:()=>world,
    sendGameEvent(kind,data,to){
      assert.equal(to,'h');
      assert.equal(kind,'waterDrop');
      assert.equal(referee.receive('g',structuredClone(data)),true);
      assert.equal(referee.receive('g',structuredClone(data)),false);
      return true;
    }
  });
  guest.update(.01,b);
  wing.update(.01);
  assert.equal(guest.hud.litres,0);
  assert.equal(lead.hud.litres,2000);
  lead.update(.01,a);
  assert.equal(lead.hud.drops.length,2);
  for(let i=0;i<240;i++){
    lead.update(1/60,a);
    referee.update(1/60);
    const done=lead.hud.phase!=='playing';
    const state=referee.snapshot(done);
    if(state){
      world.extra.fire=structuredClone(state);
      referee.sent(done);
    }
    guest.update(1/60,b);
    wing.update(1/60);
    if(done)break;
  }
  assert.equal(lead.hud.phase,'success');
  assert.equal(guest.hud.phase,'success');
  assert.equal(guest.hud.contained,2);
  assert.equal(guest.hud.score,lead.hud.score);
  assert.equal(guest.hud.seconds,lead.hud.seconds);
});
