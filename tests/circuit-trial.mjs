import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Quaternion,Vector3} from 'three';

const writes=new Map();
let quota=false;
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:key=>writes.get(key)??null,
  setItem:(key,value)=>{if(quota)throw Error('Storage full');writes.set(key,String(value));},
  removeItem:key=>writes.delete(key)
}});

const {LagoonCircuit,start}=await import('../src/game/LagoonCircuit.ts');
const {createProfile,selectProfile}=await import('../src/game/Profiles.ts');
const {readBest}=await import('../src/game/PersonalBests.ts');
const {CircuitTrial,raceTime}=await import('../src/game/CircuitTrial.ts');
const q=new Quaternion();
const sky={weather:'golden_clear',windSpeed:12,windFrom:245,hour:8,timeRate:1};
const config=(overrides={})=>({
  weather:'golden_clear',difficulty:'veteran',model:'catalina',conditions:{...sky},
  loadout:{airframe:'rescue',engines:'standard',opsGear:'fast_winch',turret:'fifty_cal'},
  ...overrides
});
function launch(map='lagoon',cfg=config()){
  const circuit=new LagoonCircuit(map,cfg);
  circuit.advance(start,.01,q,false,cfg.conditions);
  return circuit;
}
function fly(circuit,sector=5,assist=Infinity,conditions=sky){
  for(const [i,g] of circuit.gates.entries()){
    const t=(i+1)*sector;
    const before=g.center.clone().addScaledVector(g.normal,-5);
    const after=g.center.clone().addScaledVector(g.normal,15);
    assert.equal(circuit.advance(before,t-.125,q,i===assist,conditions),0);
    assert.equal(circuit.advance(after,t+.375,q,false,conditions),200);
  }
  return circuit.trial;
}

test('Splits interpolate the crossing instant and finish once, even with uneven frames',()=>{
  const lap=launch();
  const h=fly(lap);
  assert.deepEqual(h.times,[5000,10000,15000,20000,25000,30000,35000,40000,45000,50000]);
  assert.equal(h.elapsed,50000);
  assert.equal(h.summary,'0:50.00 · Personal best');
  assert.equal(readBest('circuit','lagoon'),50);
  const saved=JSON.stringify(h);
  lap.advance(start,75,q,false,sky);
  assert.equal(JSON.stringify(h),saved);
  assert.equal(raceTime(59999),'1:00.00');
  assert.equal(h.leaders.length,1);
  assert.equal(h.replay.best,h.replay.run);
  for(const [i,gate] of lap.gates.entries()){
    const pose=h.replay.run.poses.find(p=>p[0]===h.times[i]);
    assert.deepEqual(pose.slice(1,4),gate.center.toArray().map(n=>Math.round(n*10)));
  }
});

test('Replays interpolate a translucent non-interactive personal ghost and respect Fly alone',()=>{
  const race=launch();
  assert.equal(race.trial.ghost,true);
  const ghost=race.group.getObjectByName('Personal best · Catalina');
  assert.ok(ghost);
  assert.equal(ghost.visible,false);
  race.advance(start,.5,q,false,sky);
  assert.ok(ghost.children[0].material.opacity>.3);
  race.advance(start,2.5,q,false,sky);
  assert.ok(ghost.visible);
  assert.ok(ghost.position.z<100 && ghost.position.z>0);
  assert.ok(ghost.children[0].material.transparent);
  assert.equal(ghost.children[0].material.depthWrite,false);
  const solo=launch('lagoon',config({ghost:false}));
  assert.equal(solo.trial.ghost,false);
  assert.equal(solo.group.getObjectByName('Personal best · Catalina'),undefined);
  assert.equal(solo.trial.previous.at(-1),50000);
  const slow=fly(solo,6);
  assert.equal(slow.summary,'1:00.00 · Best 0:50.00');
  assert.equal(slow.replay.best.poses.at(-1)[0],50000);
  assert.equal(slow.replay.run.poses.at(-1)[0],60000);
  assert.equal(launch().trial.previous.at(-1),50000);
});

test('Every map, wind, clock, weather, engine kit and assist class gets its own reference',()=>{
  for(const map of ['coral','reach','spires','fjord','rift'])assert.equal(launch(map).trial.previous,undefined);
  for(const change of [{windFrom:260},{windSpeed:22},{hour:17},{timeRate:30},{weather:'dynamic'}]){
    const cfg=config({conditions:{...sky,...change}});
    assert.equal(launch('lagoon',cfg).trial.previous,undefined);
  }
  const kit=config();
  kit.loadout.engines='supercharged';
  assert.equal(launch('lagoon',kit).trial.previous,undefined);
  const assisted=fly(launch(),4,3);
  assert.ok(assisted.assisted);
  assert.equal(assisted.previous,undefined);
  assert.equal(assisted.leaders[0].time,40000);
  const second=launch();
  second.advance(start,.1,q,true,sky);
  assert.equal(second.trial.previous.at(-1),40000);
  assert.equal(launch().trial.previous.at(-1),50000);
});

test('Changing and restoring conditions mid-flight permanently retires the lap from comparison',()=>{
  const lap=launch();
  lap.advance(start,.5,q,false,{...sky,windSpeed:25});
  const h=fly(lap,3);
  assert.equal(h.practice,true);
  assert.equal(h.replay,undefined);
  assert.equal(h.previous,undefined);
  assert.equal(h.ghost,false);
  assert.equal(h.leaders.length,0);
  assert.equal(readBest('circuit','lagoon'),40);
  assert.equal(launch().trial.previous.at(-1),50000);
});

test('Device-wide rankings count one best per pilot but each pilot only chases their own track',()=>{
  const other=createProfile('Moa');
  const b=launch();
  assert.equal(b.trial.ghost,false);
  const result=fly(b,4.5);
  assert.deepEqual(result.leaders.map(r=>[r.name,r.time,r.own]),[['Moa',45000,true],['Pilot 1',50000,false]]);
  selectProfile('default');
  assert.equal(launch().trial.previous.at(-1),50000);
  selectProfile(other.id);
  assert.equal(launch().trial.previous.at(-1),45000);
  selectProfile('default');
});

test('Bad traces are ignored and storage quota failures retain an in-tab personal best',()=>{
  const id='mayday.trial.v1.rift';
  fly(launch('rift'),8);
  const broken=JSON.parse(writes.get(id));
  broken[0].poses[1][1]=null;
  writes.set(id,JSON.stringify(broken));
  assert.equal(launch('rift').trial.ghost,false);
  quota=true;
  try{
    const lap=fly(launch('rift'),7);
    assert.ok(lap.sessionOnly);
    assert.equal(launch('rift').trial.previous.at(-1),98000);
  }finally{quota=false;}
});

test('Debrief replaces the reference on a faster lap and keeps assisted classes separate',()=>{
  const original=fly(launch('coral'),8);
  const improved=fly(launch('coral'),7);
  assert.deepEqual(improved.previous,original.times);
  assert.equal(improved.replay.best,improved.replay.run);
  const assist=fly(launch('coral'),5,1);
  assert.equal(assist.replay.best,assist.replay.run);
  const slow=fly(launch('coral'),9);
  assert.deepEqual(slow.replay.best,improved.replay.run);
  assert.deepEqual(slow.replay.run.times,slow.times);
});

test('Subframe gate transforms survive repeated trace compaction and end exactly at the finish',()=>{
  const trial=new CircuitTrial('reach',config(),2,new Vector3(),new Group());
  const turn=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.PI/2);
  trial.step(.125,new Vector3(1,2,3),q,false,sky);
  trial.step(.149,new Vector3(3,4,5),turn,false,sky,.5);
  assert.equal(trial.hud.replay,undefined);
  const p=new Vector3(10,20,30);
  for(let i=2;i<=10000;i++)trial.step(i*.125,p,q,false,sky);
  trial.step(1250.2,new Vector3(18,28,38),turn,false,sky,.25);
  const trace=trial.hud.replay.run;
  assert(trace.poses.length<=1800);
  assert(trace.poses.every(([ms],i)=>!i || ms>trace.poses[i-1][0]));
  assert.equal(trace.poses[0][0],0);
  assert.deepEqual(trace.times,[137,1250050]);
  assert.deepEqual(trace.poses.find(p=>p[0]===137),[137,20,30,40,0,383,0,924]);
  assert.deepEqual(trace.poses.at(-1),[1250050,120,220,320,0,195,0,981]);
});

test('Times-only records still rank the run but never supply a fictitious replay',()=>{
  const id='mayday.trial.v1.spires';
  fly(launch('spires'),4);
  const records=JSON.parse(writes.get(id));
  records[0].poses=[];
  writes.set(id,JSON.stringify(records));
  const h=fly(launch('spires'),6);
  assert.equal(h.replay,undefined);
  assert.equal(h.previous.at(-1),48000);
});
