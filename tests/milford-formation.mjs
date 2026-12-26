import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {Scene} from 'three';
import {FlightDynamics} from '../src/physics/FlightDynamics.ts';
import {alpineLeadStart,milfordQueue} from '../src/game/AlpineJoin.ts';
import {milfordStart,milfordHeight,milfordGrid,milfordStrip} from '../src/world/MilfordGrid.ts';
import {packWorldSnapshot,unpackWorldSnapshot} from '../src/net/MultiplayerProtocol.ts';

const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.\w+$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('.ts'))return next(url,ctx);
    return {format:'module',shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})};
  }
});
const {Formation}=await import('../src/game/Formation.ts');
const {multiplayer:net}=await import('../src/net/MultiplayerClient.ts');
hooks.deregister();

const raw=readFileSync(new URL('../public/milford.bin',import.meta.url));
const grid=milfordGrid(new Int16Array(raw.buffer,raw.byteOffset,raw.byteLength/2));
const ground=(x,z)=>milfordHeight(grid,x,z);
const sea=()=>0;

function pair(t,model,start,spawn,queue=15){
  const gradient=()=>({addColorStop(){}});
  const ctx=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient},
    {get:(obj,key)=>obj[key]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  net._room={hostId:'h',players:[{id:'h',host:true,name:'Lead',seat:'pilot',ready:true},
    {id:'w',host:false,name:'Wing',seat:'wingman',ready:true}]};
  net._playerId='h';
  let world,sent;
  t.mock.method(net,'broadcastWorldSnapshot',msg=>{
    world=unpackWorldSnapshot(packWorldSnapshot({...msg,tick:1},1));return true;
  });
  t.mock.method(net,'sendWingmanState',msg=>{sent=msg;return true;});
  t.mock.method(net,'getLatestSnapshot',()=>world);
  t.mock.method(net,'getInterpolatedSnapshot',()=>world);
  t.mock.method(net,'getInterpolatedWingmen',()=>[]);
  const {position,heading}=start==='air'?milfordStart(start,spawn):alpineLeadStart(false,true,queue);
  const make=()=>Object.assign(new Formation(new Scene(),'free',0,position,sea),
    {alpineFlight:true,milford:true,alpineModel:model,alpineStart:start,alpineSpawn:spawn});
  const host=make(),f=new FlightDynamics(),g=new FlightDynamics();
  host.milfordQueue=queue;
  f.configureLand(model,start,position,heading);
  const publish=()=>host.publish(f,1,{}, {missionTime:1,state:'playing',score:0},
    {formationSample:()=>({})});
  publish();
  net._playerId='w';
  const guest=make();
  t.after(()=>{
    guest.dispose();host.dispose();net.resetRoomState();net._playerId=null;
    delete globalThis.document;
  });
  return {guest,host,world,g,publish,make,sent:()=>sent};
}

const models=['cessna','catalina','spitfire','mustang','corsair','zero','mitchell'];
for(const [start,spawn] of [['cold'],['runway'],['air'],['air','peaks'],['air','bay'],['air','falls']]){
  test('NZMF 16 simultaneous pilots · '+(spawn??start),t=>{
    const {world,make}=pair(t,'cessna',start,spawn);
    assert.equal(world.extra.map,'lagoon');
    assert.equal(world.extra.milford,true);
    assert.equal(world.extra.milfordQueue,15);
    assert.equal(world.extra.alpineSpawn,spawn);
    assert.equal(world.extra.alpineStart,start);
    for(const key of ['queenstown','wanaka','alpineRescue'])assert.equal(world.extra[key],undefined);
    // Simultaneous joins have not yet received poses for other wingmen.
    for(let i=1;i<15;i++)net.players.push({id:'w'+i,seat:'wingman',ready:true});
    for(const model of models){
      world.extra.alpineModel=model;
      const poses=[world.ship.pos];
      for(const p of net.players.slice(1)){
        net._playerId=p.id;
        const flight=new FlightDynamics(),wing=make();
        wing.alpineModel=model;
        assert.equal(wing.join(flight,world,sea,ground),start);
        assert.equal(wing.joinedId,world.extra.flightId);
        const pos=flight.position;
        for(const other of poses)assert.ok(pos.distanceTo(other)>=(start==='air'?64:21));
        poses.push(pos);
        if(start==='air')assert.ok(pos.y>(ground(pos.x,pos.z)??0)+80);
        else {
          assert.ok(milfordStrip(pos.x,pos.z).sealed);
          assert.equal(flight.engineRunning,start==='runway');
          assert.equal(flight.groundHeight,3);
        }
        wing.dispose();
      }
    }
  });
}

test('Milford arrival waits for real terrain, rejects mixed plans and ignores stale smoothing',t=>{
  const {guest,host,world,g,publish,sent}=pair(t,'corsair','air','falls');
  const bad=extra=>({...world,extra:{...world.extra,...extra}});
  for(const extra of [{milford:undefined},{wanaka:true},{queenstown:true},{alpineRescue:{}},
    {alpineSpawn:'hawea'},{alpineSpawn:undefined},{alpineStart:'runway'},{alpineModel:'cessna'},
    {map:'fjord'},{nature:'tag'},{tasmanArena:true},{flightId:NaN},{milfordQueue:'5'},
    {milfordQueue:5.5},{milfordQueue:4},{milfordQueue:16}]){
    assert.equal(guest.join(g,bad(extra),sea,ground),undefined);
    assert.equal(guest.joinedId,undefined);
  }
  assert.equal(guest.join(g,world,sea),undefined);
  assert.equal(guest.join(g,world,sea,ground),'air');
  const stale=bad({wanaka:true,milford:undefined});
  stale.ship={...world.ship,pos:{x:0,y:0,z:0}};
  net.getInterpolatedSnapshot.mock.mockImplementation(()=>stale);
  g.gearExtension=.4;
  assert.equal(guest.update(.05,g,1,{}),world);
  assert.equal(sent().pose.gear,.4);
  assert.equal(guest.allies[0].pilotName,'Lead');
  assert.equal(guest.allies[0].x,world.ship.pos.x);
  net._playerId='h';
  host.wanaka=true;
  publish();
  host.wanaka=false;
  host.alpineSpawn='hawea';
  publish();
  host.alpineSpawn='falls';
  host.alpineRescue={snapshot:()=>({})};
  publish();
  assert.equal(net.broadcastWorldSnapshot.mock.callCount(),1);
});

test('Milford late join and recovery avoid a cliff and an occupied slot',t=>{
  const {guest,g,world,sent}=pair(t,'catalina','runway');
  // Host flew north after departure and is approaching Mitre Peak.
  world.ship.pos={x:-4700,y:1200,z:-4530};
  world.ship.vel={x:-50,y:-10,z:0};
  assert.equal(guest.join(g,world,sea,ground),'air');
  const first=g.position.clone();
  for(let d=0;d<=1000;d+=10)assert.ok(first.y>(ground(first.x-d,first.z)??0)+70);
  assert.equal(guest.recoverWing(g,sea,ground).result,'waiting');
  assert.equal(sent().pose.hull,0);
  world.mission.missionTime+=6;
  net.getInterpolatedWingmen.mock.mockImplementation(()=>[
    {id:'other',flightId:world.extra.flightId,name:'free',pose:{hull:1,pos:first}}
  ]);
  assert.equal(guest.recoverWing(g,sea),undefined);
  assert.equal(guest.recoverWing(g,sea,ground).alpineStart,'air');
  assert.ok(g.position.distanceTo(first)>=65);
});

test('A promoted pilot preserves the queue while a reconnect ignores the old flight',t=>{
  const {guest,world,g,make}=pair(t,'cessna','cold',undefined,milfordQueue(1));
  assert.equal(world.extra.milfordQueue,5);
  assert.equal(guest.join(g,world,sea,ground),'cold');
  assert.equal(guest.milfordQueue,5);
  net._room.hostId='w';
  net._room.players=[{id:'w',name:'Wing',seat:'pilot',ready:true,host:true}];
  // Model a later promotion even if both clients were created in the same millisecond.
  guest.flightId=world.extra.flightId+1;
  guest.publish(g,1,{},{missionTime:1,state:'playing',score:0},{formationSample:()=>({})});
  const calls=net.broadcastWorldSnapshot.mock.calls;
  assert.equal(calls.length,2);
  assert.equal(calls[1].arguments[0].extra.milford,true);
  assert.equal(calls[1].arguments[0].extra.milfordQueue,5);
  assert.equal(calls[1].arguments[0].extra.flightId,guest.flightId);
  net._playerId='new';
  net.players.push({id:'new',name:'Reconnected',seat:'wingman',ready:true});
  const returning=make(),flight=new FlightDynamics();
  t.after(()=>returning.dispose());
  assert.equal(returning.join(flight,net.getLatestSnapshot(),sea,ground),'cold');
  assert.equal(returning.milfordQueue,5);
  assert.ok(flight.position.distanceTo(g.position)>21);
  assert.equal(returning.joinedId,guest.flightId);
  net.getLatestSnapshot.mock.mockImplementation(()=>world);
  assert.equal(returning.update(.05,flight,1,{}),null);
  assert.equal(returning.recoverWing(flight,sea,ground),undefined);
  assert.equal(net.sendWingmanState.mock.callCount(),0);
});

test('Milford frozen queue fills spare stations then keeps late pilots off the active runway',t=>{
  const {world,make}=pair(t,'mitchell','runway',undefined,milfordQueue(1));
  const lead=milfordStrip(world.ship.pos.x,world.ship.pos.z);
  assert.ok(Math.abs(lead.along+263)<.1);
  const traffic=[];
  // First overflow pilot joins before any wing poses arrive on their client.
  net.getInterpolatedWingmen.mock.mockImplementation(()=>traffic.length===5?[]:traffic);
  for(let slot=0;slot<15;slot++){
    if(slot)net.players.push({id:'late'+slot,seat:'wingman',ready:true});
    net._playerId=net.players.at(-1).id;
    const wing=make(),flight=new FlightDynamics();
    const start=wing.join(flight,world,sea,ground);
    assert.equal(wing.milfordQueue,5);
    assert.equal(start,slot<5?'runway':'air');
    const pos=flight.position;
    if(start==='runway')assert.ok(milfordStrip(pos.x,pos.z).along<lead.along-21);
    else assert.ok(pos.y>(ground(pos.x,pos.z)??0)+80);
    for(const {pose} of traffic)assert.ok(pos.distanceTo(pose.pos)>21);
    traffic.push({id:net._playerId,flightId:world.extra.flightId,name:'free',pose:{hull:1,pos}});
    wing.dispose();
  }
});

test('Older Milford snapshots with no queue preserve the original 15 wing stations',t=>{
  const {guest,world,g}=pair(t,'cessna','runway');
  delete world.extra.milfordQueue;
  guest.milfordQueue=5;
  assert.equal(guest.join(g,world,sea,ground),'runway');
  assert.equal(guest.milfordQueue,15);
  assert.ok(Math.abs(milfordStrip(g.position.x,g.position.z).along+65)<.1);
});
