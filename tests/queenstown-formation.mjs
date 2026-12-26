import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {Scene} from 'three';
import {alpineLeadStart} from '../src/game/AlpineJoin.ts';
import {FlightDynamics} from '../src/physics/FlightDynamics.ts';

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
  return {host,guest,world,peers,f,g,sent};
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
