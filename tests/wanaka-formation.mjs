import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {Scene} from 'three';
import {FlightDynamics} from '../src/physics/FlightDynamics.ts';
import {alpineLeadStart} from '../src/game/AlpineJoin.ts';
import {wanakaStart,wanakaHeight,wanakaGrid,haweaLevel,wanakaStrip} from '../src/world/WanakaGrid.ts';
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

const raw=readFileSync(new URL('../public/wanaka.bin',import.meta.url));
const grid=wanakaGrid(new Int16Array(raw.buffer,raw.byteOffset,raw.byteLength/2));
const ground=(x,z)=>wanakaHeight(grid,x,z);
const lake=(x,z)=>haweaLevel(grid,x,z);
const sea=()=>0;

function pair(t,model,start,spawn){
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
  const {position,heading}=start==='air'?wanakaStart(start,spawn):alpineLeadStart(true);
  const make=()=>Object.assign(new Formation(new Scene(),'free',0,position,sea),
    {alpineFlight:true,wanaka:true,alpineModel:model,alpineStart:start,alpineSpawn:spawn});
  const host=make(),f=new FlightDynamics(),g=new FlightDynamics();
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
  return {guest,host,world,g,publish,sent:()=>sent};
}

for(const spawn of ['hawea','peaks','bay',undefined]){
  test('Wānaka guests mirror the host start and transmit gear · '+(spawn??'final'),t=>{
    const {guest,g,world,sent}=pair(t,'corsair','air',spawn);
    assert.equal(world.extra.map,'lagoon');
    assert.equal(world.extra.wanaka,true);
    assert.equal(world.extra.alpineSpawn,spawn);
    assert.equal(world.extra.alpineRescue,undefined);
    assert.equal(world.extra.queenstown,undefined);
    assert.equal(guest.join(g,world,sea,ground,lake),'air');
    assert.ok(g.position.y>(ground(g.position.x,g.position.z)??lake(g.position.x,g.position.z))+80);
    g.gearExtension=.4;
    assert.equal(guest.update(.05,g,1,{}),world);
    assert.equal(sent().pose.gear,.4);
    assert.equal(guest.allies[0].pilotName,'Lead');
    const sync=t.mock.method(guest.models[0],'sync');
    world.ship.gear=.6;
    guest.update(.05,g,1,{});
    assert.equal(sync.mock.calls[0].arguments[9],.6);
  });
}

test('NZWF cold formation uses the sealed strip and keeps engines stopped',t=>{
  const {guest,g,world,sent}=pair(t,'cessna','cold');
  assert.equal(guest.join(g,world,sea,ground,lake),'cold');
  assert.ok(wanakaStrip(g.position.x,g.position.z).sealed);
  assert.equal(g.groundHeight,71);
  assert.equal(g.engineRunning,false);
  guest.update(.05,g,1,{});
  assert.equal(sent().pose.throttle,0);
  assert.equal(sent().pose.gear,1);
});

test('Catalina wing over Hāwea uses the upper lake datum at join and recovery',t=>{
  const {guest,g,world}=pair(t,'catalina','air','hawea');
  world.ship.pos={x:2400,y:67,z:-24000};
  world.ship.vel={x:0,y:0,z:-4};
  assert.equal(lake(2400,-24000),65);
  const water=t.mock.fn(lake);
  assert.equal(guest.join(g,world,sea,ground,water),'air');
  assert.ok(water.mock.callCount()>0);
  assert.ok(g.position.y>=175);
  const before=water.mock.callCount();
  assert.equal(guest.recoverWing(g,sea,ground,water).result,'waiting');
  world.mission.missionTime+=6;
  assert.equal(guest.recoverWing(g,sea,ground,water).alpineStart,'air');
  assert.ok(water.mock.callCount()>before);
  assert.ok(g.position.y>=175);
});

test('stale Queenstown and rescue snapshots cannot start or redirect Wānaka',t=>{
  const {guest,g,world,host,publish}=pair(t,'catalina','air','hawea');
  for(const patch of [{wanaka:false},{queenstown:true},{alpineRescue:{routeIndex:0}},
    {alpineSpawn:'abel'},{map:'rift'},{nature:'tag'},{tasmanArena:true}]){
    guest.join(g,{...world,extra:{...world.extra,...patch}},sea,ground,lake);
    assert.equal(guest.joinedId,undefined);
  }
  guest.join(g,world,sea,ground,lake);
  world.extra.queenstown=true;
  assert.equal(guest.update(.05,g,1,{}),null);
  assert.equal(guest.recoverWing(g,sea,ground,lake),undefined);
  net._playerId='h';
  host.queenstown=true;
  publish();
  host.queenstown=false;
  host.alpineRescue={snapshot:()=>({})};
  publish();
  assert.equal(net.broadcastWorldSnapshot.mock.callCount(),1);
});
