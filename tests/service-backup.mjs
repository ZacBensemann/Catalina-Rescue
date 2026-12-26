import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBackup} from '../server/backup.mjs';

const storage = new Map();
Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
  getItem:key=>storage.get(key) ?? null,
  setItem:(key,value)=>storage.set(key,String(value)),
  removeItem:key=>storage.delete(key)
}});
const {restoreProfile,serializeProfile} = await import('../src/game/ProfileBackup.ts');
const {validateLog} = await import('../src/game/PilotLog.ts');

const awards=['prayer','wing','ditch','guardian','glide','storm','deck','low','crew','survivor'];
const limits={lowMetres:1e12,landings:1e7,peakMetres:100000};
function backup(){
  const stats={seconds:60,score:0,kills:0,assists:0,deaths:0,rescued:0};
  return {format:'mayday.pilot',version:1,name:'Pacific',livery:'stock',log:{
    archived:{...stats,flights:1,bestKills:0},
    flights:[{...stats,aircraft:'PBY Catalina',mode:'Flag Run',result:'Completed',at:1700000000000}]
  }};
}
function reject(save){
  assert.throws(()=>validateBackup(save),/Invalid pilot backup/);
  assert.throws(()=>validateLog(save.log));
}

test('v1 service and Flag Run captures survive account validation, profile restore and export',()=>{
  const save=backup();
  save.log.archived.service={awards:awards.slice(0,5),lowMetres:3200,peakMetres:2600};
  const flight=save.log.flights[0];
  flight.captures=2;
  flight.service={awards:awards.slice(5),landings:1};
  const clean=validateBackup(save);
  assert.deepEqual(clean,save);
  flight.service.awards.pop();
  save.log.archived.service.lowMetres=0;
  assert.deepEqual(clean.log.flights[0].service.awards,awards.slice(5));
  assert.equal(clean.log.archived.service.lowMetres,3200);
  restoreProfile(JSON.stringify(clean));
  assert.deepEqual(JSON.parse(serializeProfile()),clean);
});

test('legacy records stay sparse and optional service fields accept inclusive bounds',()=>{
  const save=backup();
  assert.deepEqual(validateBackup(save),save);
  for(const row of [save.log.archived,save.log.flights[0]]){
    for(const service of [{awards},limits,{lowMetres:0},{landings:0},{peakMetres:0}]){
      row.service=service;
      assert.deepEqual(validateBackup(save),save);
      assert.deepEqual(validateLog(save.log),save.log);
    }
    delete row.service;
  }
});

test('archive and recent records reject unknown fields, duplicate awards and invalid measurements',()=>{
  const save=backup();
  const invalid=[{},null,[],'wing',{landings:1,room:'private'},JSON.parse('{"__proto__":1}'),
    {constructor:1},{awards:[]},{awards:'wing'},{awards:[null]},{awards:[['wing']]},
    {awards:['wing','wing']},{awards:['Wing']},{awards:['crew','unknown']},{awards:[...awards,'crew']}];
  for(const [field,max] of Object.entries(limits)){
    for(const n of [-1,1.5,Infinity,NaN,'10',true,null,max+1])invalid.push({[field]:n});
  }
  for(const row of [save.log.archived,save.log.flights[0]]){
    for(const service of invalid){
      row.service=service;
      reject(save);
    }
    delete row.service;
  }
  Object.assign(save.log.archived,{flights:0,seconds:0,service:{awards:['deck']}});
  reject(save);
});

test('optional captures require a nonnegative safe integer even without service records',()=>{
  const save=backup();
  for(const captures of [-1,0.1,'2',null,Number.MAX_SAFE_INTEGER+1]){
    save.log.flights[0].captures=captures;
    reject(save);
  }
  save.log.flights[0].captures=0;
  assert.deepEqual(validateBackup(save),save);
});

test('invalid service data cannot create a pilot or replace an active save',()=>{
  const before=new Map(storage);
  const raw=serializeProfile();
  for(const section of ['archived','flights']){
    const save=backup();
    const row=section==='archived'?save.log.archived:save.log.flights[0];
    row.service={awards:['prayer','prayer']};
    assert.throws(()=>restoreProfile(JSON.stringify(save)));
    assert.deepEqual(storage,before);
    assert.equal(serializeProfile(),raw);
  }
});
