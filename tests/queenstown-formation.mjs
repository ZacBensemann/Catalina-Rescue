import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {Scene} from 'three';
import {alpineLeadStart} from '../src/game/AlpineJoin.ts';
import {FlightDynamics} from '../src/physics/FlightDynamics.ts';
import {AlpineRescue} from '../src/game/AlpineRescue.ts';
import {alpineRoutes} from '../src/game/AlpineRoutes.ts';
import {queenstownGrid,queenstownHeight} from '../src/world/QueenstownGrid.ts';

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

const ground=()=>47;
function flight(t,model){
  const gradient=()=>({addColorStop(){}});
  const ctx=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient},
    {get:(obj,key)=>obj[key]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  const lead={id:'lead',seat:'pilot',host:true,name:'Alpine',ready:true};
  const wing={id:'wing',seat:'wingman',host:false,name:'Tui',ready:true};
  net._playerId=lead.id;
  net._room={hostId:lead.id,players:[lead,wing]};
  let world,sent;
  const peers=[];
  t.mock.method(net,'broadcastWorldSnapshot',msg=>{world=msg;return true;});
  t.mock.method(net,'sendWingmanState',msg=>{sent=msg;return true;});
  t.mock.method(net,'getLatestSnapshot',()=>world);
  t.mock.method(net,'getInterpolatedSnapshot',()=>world);
  t.mock.method(net,'getInterpolatedWingmen',()=>peers);
  const {position,heading}=alpineLeadStart();
  const make=()=>Object.assign(new Formation(new Scene(),'free',0,position,ground),
    {alpineFlight:true,queenstown:true,alpineModel:model,alpineStart:'runway'});
  const host=make(),f=new FlightDynamics(),g=new FlightDynamics();
  f.configureLand(model,'runway',position,heading);
  host.publish(f,1,{}, {missionTime:1,state:'playing'},{formationSample:()=>({})});
  assert.equal(world.extra.alpineModel,model);
  net._playerId=wing.id;
  const guest=make();
  t.after(()=>{
    guest.dispose();host.dispose();net.resetRoomState();net._playerId=null;
    delete globalThis.document;
  });
  assert.equal(guest.join(g,world,ground,ground),'runway');
  assert.ok(f.position.distanceTo(g.position)>40);
  assert.equal(guest.update(.05,g,1,{}),world);
  assert.equal(sent.pose.gear,1);
  return {host,guest,world,peers,f,g,sent,current:()=>world,lastWing:()=>sent};
}

for(const model of ['cessna','catalina','corsair','mitchell','mustang','zero','spitfire']){
  test('Queenstown formation mirrors '+model+' and returns the wing after six seconds',t=>{
    const {host,guest,peers,f,g,sent,world}=flight(t,model);
    assert.deepEqual(guest.allies.map(a=>[a.pilotId,a.pilotName,a.y,a.lead]),[['lead','Alpine',f.position.y,true]]);
    net._playerId='lead';
    peers.push({...sent,id:'wing'});
    host.update(.05,f,1,{});
    assert.deepEqual(host.allies.map(a=>[a.pilotId,a.pilotName,a.y,a.lead]),[['wing','Tui',g.position.y,false]]);
    assert.equal(host.models[0].constructor.name,model==='catalina'?'FormationPlane':model==='mitchell'?'Mitchell':'LandPlane');
    net._playerId='wing';
    peers.length=0;
    assert.equal(guest.recoverWing(g,ground,ground).result,'waiting');
    world.mission.missionTime+=6;
    assert.equal(guest.recoverWing(g,ground,ground).alpineStart,'runway');
  });
}

test('Lead stays first, callsigns refresh and stale or disconnected pilots leave the map',t=>{
  const {guest,g,world,peers,sent}=flight(t,'catalina');
  const third={id:'third',name:'Kea',seat:'wingman',ready:true,host:false};
  net.players.push(third);
  peers.push({...sent,id:third.id});
  const tick=()=>guest.update(.05,g,1,{});
  tick();
  assert.deepEqual(guest.allies.map(a=>a.pilotId),['lead','third']);
  third.name='Pukeko';
  tick();
  assert.equal(guest.allies[1].pilotName,'Pukeko');
  net.players.pop();
  tick();
  assert.deepEqual(guest.allies.map(a=>a.pilotId),['lead']);
  const returning={...third,id:'new-socket',scoreId:third.id};
  net.players.push(returning);
  peers.push({...sent,id:returning.id});
  tick();
  assert.deepEqual(guest.allies.map(a=>a.pilotId),['lead','new-socket']);
  world.extra.flightId++;
  assert.equal(tick(),null);
  assert.equal(guest.allies.length,0);
  assert.ok(guest.models.every(model=>!model.root.visible));
});

test('A rescue wingman can board on water, with short wave gaps but no dry or stale credit',t=>{
  const {host,guest,peers,f,g,current,lastWing}=flight(t,'catalina');
  let now=1000;
  t.mock.method(performance,'now',()=>now);
  host.alpineRescue=new AlpineRescue(0,true);
  guest.alpineRescue=new AlpineRescue(0,true);
  net._playerId='lead';
  const publish=state=>host.publish(f,1,{}, {missionTime:8,state},{formationSample:()=>({})});
  publish('playing');
  const {x,z}=alpineRoutes[0].raft;
  g.position.set(x,2.15,z);
  g.velocity.set(3,0,4);
  net._playerId='wing';
  g.telemetry.isOnWater=true;
  guest.update(.05,g,1,{});
  assert.ok(lastWing().onWater);
  g.telemetry.isOnWater=false;
  now+=100;
  guest.update(.05,g,1,{});
  const wet=lastWing();
  assert.equal(wet.onWater,true);
  now+=300;
  guest.update(.05,g,1,{});
  assert.ok(!lastWing().onWater);
  net._playerId='lead';
  peers.push({...wet,id:'wing'});
  const pilots=()=>host.rescuePilots(()=>null);
  assert.deepEqual(pilots(),[{id:'wing',x,y:2.15,z,speed:5,onWater:true}]);
  assert.equal(host.rescuePilots(ground)[0].onWater,false);
  g.position.y=30;
  assert.equal(pilots()[0].onWater,false);
  g.position.y=2.15;
  for(const bad of [{id:'outsider'},{flightId:wet.flightId-1},{pose:{...wet.pose,hull:0}},{name:'dogfight'}]){
    peers[0]={...wet,id:'wing',...bad};
    assert.deepEqual(pilots(),[]);
  }
  peers[0]={...wet,id:'wing'};
  net.players[1].ready=false;
  assert.deepEqual(pilots(),[]);
  net.players[1].ready=true;
  host.alpineRescue.update(2,pilots());
  publish('playing');
  net._playerId='wing';
  guest.update(.05,g,1,{});
  assert.equal(guest.alpineRescue.snapshot().progress,.5);
  net._playerId='lead';
  host.alpineRescue.update(2,pilots());
  publish('victory');
  net._playerId='wing';
  guest.recoverWing(g,ground,ground);
  assert.equal(current().extra.alpineRescue.phase,'saved');
  const wire=mission=>JSON.parse(JSON.stringify(mission.snapshot()));
  assert.deepEqual(wire(guest.alpineRescue),wire(host.alpineRescue));
});

test('Late Mountain Rescue joins and recoveries clear real terrain behind a ridge or a stopped seaplane',t=>{
  const {guest,world,g}=flight(t,'catalina');
  const bytes=readFileSync(new URL('../public/queenstown.bin',import.meta.url));
  const grid=queenstownGrid(new Int16Array(bytes.buffer,bytes.byteOffset,bytes.length/2));
  const terrain=(x,z)=>queenstownHeight(grid,x,z);
  for(const [index,route] of alpineRoutes.entries()){
    guest.alpineRescue=new AlpineRescue(index,true);
    world.extra.alpineStart='air';
    world.extra.alpineRescue=guest.alpineRescue.snapshot();
    guest.joinedId=undefined;
    world.ship.pos.set(route.ridge.x,route.ridge.y+80,route.ridge.z);
    world.ship.vel.set(50,0,0);
    assert.equal(guest.join(g,world,ground,terrain),'air');
    assert.ok(g.position.y>terrain(g.position.x,g.position.z)+100);
    world.ship.pos.set(route.raft.x,2.15,route.raft.z);
    world.ship.vel.set(0,0,0);
    assert.equal(guest.recoverWing(g,ground,terrain).result,'waiting');
    world.mission.missionTime+=6;
    assert.equal(guest.recoverWing(g,ground,terrain).alpineStart,'air');
    assert.ok(g.position.y>=110);
    assert.ok(g.position.distanceTo(world.ship.pos)>65);
  }
});
