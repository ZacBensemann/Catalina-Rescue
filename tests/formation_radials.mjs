import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {Quaternion,Scene,Vector3} from 'three';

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

function flight(t,{guest=false,duel=false,mode='dogfight',escorts=0}={}){
  net._playerId=guest?'blue':'lead';
  net._room={hostId:'lead',players:[{id:'lead',seat:'pilot'},{id:'blue',seat:'wingman'}]};
  t.after(()=>{net.resetRoomState();net._playerId=null;});
  const pilot={position:new Vector3(0,200,0),quaternion:new Quaternion(),velocity:new Vector3(),telemetry:{}};
  const formation=new Formation(new Scene(),mode,escorts,pilot.position,()=>0,duel);
  const flightId=formation.flightId;
  formation.joinedId=flightId;
  const remote={pos:new Vector3(500,200,0),quat:new Quaternion(),vel:new Vector3(),hull:.25,throttle:1};
  const world={ship:remote,extra:{flightId,sortie:mode},mission:{state:'playing',missionTime:2}};
  const wings=guest?[]:[{id:'blue',flightId,name:mode,pose:remote}];
  t.mock.method(net,'getInterpolatedSnapshot',()=>world);
  t.mock.method(net,'getInterpolatedWingmen',()=>wings);
  t.mock.method(net,'sendWingmanState',()=>true);
  const smoke=[];
  const entities={syncWrecks(){},enemies:[],spawnSoftSmoke(point){smoke.push(point);}};
  function tick(){
    formation.update(.01,pilot,1,entities);
    return formation.models;
  }
  return {formation,remote,world,wings,tick,smoke};
}

const damage=plane=>[plane.leftEngineDamage,plane.rightEngineDamage];

for(const guest of [true,false]){
  test((guest?'Lead port':'Wing starboard')+' prop slows immediately and recovers with hull repairs',t=>{
    const {tick,remote,smoke}=flight(t,{guest});
    const [plane]=tick();
    assert.deepEqual(damage(plane),guest?[100,0]:[0,100]);
    const prop=plane.root.children[guest?1:2];
    const initial=guest?-.43:.43;
    assert.ok(Math.abs(prop.rotation.z-initial-.04)<1e-8);
    assert.equal(Math.sign(smoke[0].x-remote.pos.x),guest?-1:1);
    remote.hull=.5;
    tick();
    assert.deepEqual(damage(plane),guest?[43,0]:[0,43]);
    remote.hull=.65;
    tick();
    assert.deepEqual(damage(plane),[0,0]);
  });
}

test('Host uses referee duel HP instead of the incoming wing pose',t=>{
  const {tick,formation,remote}=flight(t,{duel:true});
  remote.hull=1;
  formation.duel.rival=20;
  assert.deepEqual(damage(tick()[0]),[0,100]);
  remote.hull=.2;
  formation.duel.rival=100;
  assert.deepEqual(damage(tick()[0]),[0,0]);
});

test('Guest uses final duel outcome even while interpolated lead hull remains positive',t=>{
  const {tick,remote,world}=flight(t,{guest:true,duel:true});
  remote.hull=.8;
  world.extra.rivalHull=60;
  world.mission.state='defeat';
  assert.deepEqual(damage(tick()[0]),[100,0]);
});

test('Pooled models lose human engine damage when reassigned to damaged AI escorts',t=>{
  const {formation,tick,wings}=flight(t,{escorts:1});
  formation.escorts.ships[0].integrity=16;
  const [plane,escort]=tick();
  assert.deepEqual(damage(plane),[0,100]);
  assert.deepEqual(damage(escort),[0,0]);
  wings.length=0;
  assert.equal(tick()[0],plane);
  assert.deepEqual(damage(plane),[0,0]);
});

test('Naval combat enables radials while free flight, rescue and fighters stay unaffected',t=>{
  const {formation,tick}=flight(t,{mode:'free'});
  assert.deepEqual(damage(tick()[0]),[0,0]);
  formation.boats=3;
  assert.deepEqual(damage(tick()[0]),[0,100]);
  formation.nature='fire';
  assert.deepEqual(damage(tick()[0]),[0,0]);
  formation.nature=undefined;
  formation.evacCoop={};
  assert.equal(formation.radialCombat,false);
  formation.evacCoop=undefined;
  for(const fighter of ['mitchell','spitfire','mustang','zero','corsair']){
    formation.fighter=fighter;
    assert.equal(formation.radialCombat,false);
  }
});
