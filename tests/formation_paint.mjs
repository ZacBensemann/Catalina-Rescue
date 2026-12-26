import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {Color,Quaternion,Scene,Vector3} from 'three';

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
const {multiplayer:net}=await import('../src/net/MultiplayerClient.ts');
const {Formation}=await import('../src/game/Formation.ts');
hooks.deregister();

const flight={position:new Vector3(0,120,0),quaternion:new Quaternion(),velocity:new Vector3(0,0,-55),
  throttle:.86,flaps:0,telemetry:{isOnWater:false}};
const entities={enemies:[],sunkBoats:[],syncWrecks(){}};
const weather={formationSample:()=>[]};
const mission={state:'playing',missionTime:3};
const shape=(f,index)=>f.models[index].root.children[0].geometry;
function hasPaint(geo,hex){
  const colors=geo.attributes.color,c=new Color();
  for(let i=0;i<colors.count;i++)if(c.fromBufferAttribute(colors,i).getHex()===hex)return true;
  return false;
}

function room(t,id,duel=false){
  net._playerId=id;
  net._room={hostId:'lead',players:[{id:'lead',host:true,seat:'pilot'},
    {id:'wing',seat:'wingman',ready:true},{id:'other',seat:'wingman',ready:true}]};
  const formation=new Formation(new Scene(),duel?'dogfight':'free',0,flight.position,()=>0,duel);
  const outbound=[];
  const wings=[];
  t.mock.method(net,'broadcastWorldSnapshot',msg=>{outbound.push(msg);return true;});
  t.mock.method(net,'sendWingmanState',msg=>{outbound.push(msg);return true;});
  t.mock.method(net,'getInterpolatedWingmen',()=>wings);
  t.after(()=>{
    formation.dispose();
    net.resetRoomState();
    net._playerId=null;
  });
  const publish=()=>formation.publish(flight,1,entities,mission,weather);
  const tick=()=>formation.update(1/60,flight,1,entities);
  return {formation,wings,outbound,publish,tick};
}

function wing(flightId,id,livery,x,name='free'){
  return {id,flightId,name,livery,pose:{pos:new Vector3(x,130,0),quat:new Quaternion(),
    vel:flight.velocity,throttle:.8,hull:1}};
}

test('Lead publishes its own finish, two wingmen retain independent paint as slots are reused',t=>{
  const {formation:f,wings,outbound,publish,tick}=room(t,'lead');
  assert.equal(f.livery,'stock');
  f.livery='night';
  publish();
  assert.equal(outbound[0].extra.livery,'night');
  wings.push(wing(f.flightId,'wing','rescue',100),wing(f.flightId,'other','lagoon',200));
  tick();
  const orange=shape(f,0),green=shape(f,1);
  assert(hasPaint(orange,0xf45c18) && hasPaint(green,0x075b62));
  tick();
  assert.equal(shape(f,0),orange);
  let released=0;
  for(const g of [orange,green])g.addEventListener('dispose',()=>released++);
  wings.shift();
  tick();
  assert.equal(shape(f,0),green);
  assert.equal(f.models[1].root.visible,false);
  assert.equal(released,1);
  f.dispose();
  f.dispose();
  assert.equal(released,2);
});

test('Wing sends its own finish, sees the lead and restores stock on a recycled escort',t=>{
  const {formation:f,wings,outbound,tick}=room(t,'wing');
  f.livery='night';
  f.joinedId=42;
  const lead=wing(42,'lead','rescue',0);
  const extra={flightId:42,sortie:'free',livery:lead.livery,escorts:[]};
  t.mock.method(net,'getInterpolatedSnapshot',()=>({ship:lead.pose,mission,extra}));
  wings.push(wing(42,'other','lagoon',100));
  tick();
  assert.equal(outbound[0].livery,'night');
  assert(hasPaint(shape(f,0),0xf45c18));
  assert(hasPaint(shape(f,1),0x075b62));
  extra.escorts.push([90,120,0,0,0,0,1]);
  delete extra.livery;
  tick();
  assert.equal(shape(f,0),shape(f,1));
  assert(hasPaint(shape(f,1),0x476579));
  assert(hasPaint(shape(f,2),0x075b62));
});

test('Duel snapshots omit paint and ignore remote livery requests',t=>{
  const {formation:f,wings,outbound,publish,tick}=room(t,'lead',true);
  f.livery='rescue';
  publish();
  assert.equal(outbound[0].extra.livery,undefined);
  wings.push(wing(f.flightId,'wing','night',100,'dogfight'));
  tick();
  assert(hasPaint(shape(f,0),0x476579));
  assert(!hasPaint(shape(f,0),0x132348));
});
