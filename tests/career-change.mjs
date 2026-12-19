import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBackup} from '../server/backup.mjs';
import {arenaWeapon,localBoostXp} from '../server/weapons.mjs';

const storage=new Map();
let blocked=false;
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:key=>storage.get(key)??null,
  setItem(key,value){
    if(blocked)throw new Error('Quota exceeded');
    storage.set(key,String(value));
  },
  removeItem:key=>storage.delete(key),
}});
const {recordFlight,readCareer,readFlights,logSessionOnly}=await import('../src/game/PilotLog.ts');
const {careerRank}=await import('../src/game/Career.ts');
const {createProfile}=await import('../src/game/Profiles.ts');
const {serializeProfile,restoreProfile}=await import('../src/game/ProfileBackup.ts');
const {setLivery}=await import('../src/game/Livery.ts');

const flight={aircraft:'PBY Catalina',mode:'Team battle',at:1800000000000,result:'Victory',
  seconds:10,score:0,kills:0,assists:0,deaths:0,rescued:0};

test('300 seconds of frame time earn Pilot, Lagoon and the local gun boost',()=>{
  createProfile('Pacific');
  let seconds=0;
  for(let i=0;i<36000;i++)seconds+=1/120;
  assert.ok(seconds<300 && seconds>299.9995);
  const change=recordFlight({...flight,seconds});
  assert.equal(change.sessionOnly,false);
  assert.equal(change.before.title,'Cadet');
  assert.equal(change.before.xp,0);
  assert.equal(change.after.title,'Pilot');
  assert.equal(change.after.xp,30);
  assert.equal(localBoostXp,change.after.xp);
  assert.equal(setLivery('lagoon',change.after.xp),true);
  const save=JSON.parse(serializeProfile());
  assert.equal(save.livery,'lagoon');
  const clean=validateBackup({...save,localBoost:true});
  assert.deepEqual(clean,save);
  restoreProfile(JSON.stringify(clean));
  const restored=careerRank(readCareer());
  assert.deepEqual(restored,change.after);
  assert.equal(arenaWeapon('fifty_cal',restored.xp>=localBoostXp).damage,16.1);
  assert.equal(arenaWeapon('fifty_cal').damage,14);
});

test('round only the total to milliseconds before checking both paint thresholds',()=>{
  for(const [seconds,livery] of [[300,'lagoon'],[1200,'night']]){
    createProfile(livery);
    recordFlight({...flight,seconds:seconds/2-.0004});
    const early=recordFlight({...flight,seconds:seconds/2-.0004,at:flight.at+1});
    assert.equal(early.after.xp,seconds/10-1);
    assert.equal(setLivery(livery,early.after.xp),false);
    assert.throws(()=>validateBackup({...JSON.parse(serializeProfile()),livery}),/Invalid pilot backup/);
    const earned=recordFlight({...flight,seconds:.0004,at:flight.at+2});
    assert.deepEqual(earned.before,early.after);
    assert.equal(earned.after.xp,seconds/10);
    assert.equal(setLivery(livery,earned.after.xp),true);
    assert.equal(validateBackup(JSON.parse(serializeProfile())).livery,livery);
  }
});

test('a rejoin adds only new time and cumulative combat progress, once',()=>{
  createProfile('Rejoin');
  const match='e4d9834b-61d2-49c4-af3b-69c2aed5c780:abcdef123456';
  const first=recordFlight({...flight,match,result:'Departed',seconds:100,kills:1});
  assert.equal(first.after.xp,13);
  assert.equal(readCareer().bestKills,1);
  assert.equal(readCareer().assists,0);
  const final={...flight,match,at:flight.at+1,seconds:100,kills:5,assists:1};
  const change=recordFlight(final);
  assert.deepEqual(change.before,first.after);
  assert.equal(change.after.xp,30);
  assert.equal(change.after.title,'Pilot');
  assert.equal(recordFlight(final),undefined);
  assert.equal(recordFlight({...flight,seconds:-1}),undefined);
  assert.deepEqual(readFlights(),[{...final,seconds:200}]);
  assert.equal(readCareer().bestKills,5);
  assert.equal(readCareer().assists,1);
});

test('first flight and rescue milestones stay with the pilot who flew',()=>{
  const owner=createProfile('Rescuer');
  createProfile('Other');
  const before=readCareer(owner.id);
  assert.equal(before.flights,0);
  assert.equal(before.rescued,0);
  const change=recordFlight({...flight,mode:'Rescue',seconds:120,rescued:1},owner.id);
  const after=readCareer(owner.id);
  assert.equal(after.flights,1);
  assert.equal(after.rescued,1);
  assert.equal(change.after.xp,18);
  assert.deepEqual(readCareer(),before);
});

test('blocked writes still report consecutive in-memory career changes',t=>{
  createProfile('Session only');
  blocked=true;
  t.after(()=>{blocked=false;});
  const first=recordFlight({...flight,seconds:290});
  assert.equal(first.sessionOnly,true);
  assert.equal(first.after.xp,29);
  const next=recordFlight({...flight,at:flight.at+1});
  assert.equal(next.sessionOnly,true);
  assert.deepEqual(next.before,first.after);
  assert.equal(next.after.xp,30);
  assert.equal(logSessionOnly(),true);
  assert.deepEqual(careerRank(readCareer()),next.after);
});
