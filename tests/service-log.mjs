import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBackup} from '../server/backup.mjs';

const storage=new Map();
let full=false;
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:key=>storage.get(key)??null,
  setItem(key,value){
    if(full)throw Error('Storage full');
    storage.set(key,String(value));
  },
  removeItem:key=>storage.delete(key)
}});
const {recordFlight,readFlights,readCareer,exportLog}=await import('../src/game/PilotLog.ts');
const {createProfile,profileKey}=await import('../src/game/Profiles.ts');
const {serializeProfile,restoreProfile}=await import('../src/game/ProfileBackup.ts');
const {normalizeService,mergeService}=await import('../src/game/ServiceRecord.ts');

const flight={aircraft:'PBY Catalina',mode:'Rescue',at:1800000000000,result:'Victory',
  seconds:90,score:250,kills:0,assists:0,deaths:0,rescued:1};
const match='e4d9834b-61d2-49c4-af3b-69c2aed5c780:abcdef123456';
const log=(index,service)=>recordFlight({...flight,at:flight.at+index,service});
const awards=(actual,expected)=>assert.deepEqual([...actual].sort(),[...expected].sort());

test('Service totals award low flying at exactly 10 km, add landings and retain the highest altitude',()=>{
  createProfile('Skimmer');
  const first=log(0,{lowMetres:9999,landings:2,peakMetres:3100,awards:['guardian']});
  assert.deepEqual(first.newAwards,['guardian']);
  const next=log(1,{lowMetres:1,landings:1,peakMetres:1800,awards:['guardian','deck']});
  awards(next.newAwards,['low','deck']);
  const repeated=log(2,{lowMetres:100,awards:['deck']});
  assert.equal(Object.hasOwn(repeated,'newAwards'),false);
  const s=readCareer().service;
  assert.equal(s.lowMetres,10100);
  assert.equal(s.landings,3);
  assert.equal(s.peakMetres,3100);
  awards(s.awards,['guardian','deck','low']);
});

test('Reconnect merges local observations once while the relay scoreboard replaces earlier totals',()=>{
  createProfile('Returning flight');
  const departure={...flight,match,result:'Departed',kills:2,
    service:{lowMetres:6000,landings:1,peakMetres:500,awards:['wing']}};
  recordFlight(departure);
  assert.equal(recordFlight(departure),undefined);
  recordFlight({...departure,seconds:10,at:flight.at+1,service:{lowMetres:300}});
  assert.equal(recordFlight(departure),undefined);
  const final={...flight,match,at:flight.at+2,kills:5,seconds:30,
    service:{lowMetres:4700,landings:2,peakMetres:900,awards:['wing','crew']}};
  const change=recordFlight(final);
  awards(change.newAwards,['crew','low']);
  assert.equal(recordFlight(final),undefined);
  const c=readCareer();
  assert.equal(c.flights,1);
  assert.equal(c.kills,5);
  assert.equal(c.seconds,130);
  assert.equal(c.service.lowMetres,11000);
  assert.equal(c.service.landings,3);
  assert.equal(c.service.peakMetres,900);
  awards(c.service.awards,['wing','crew','low']);
  assert.equal(readFlights()[0].service.lowMetres,11000);
  assert.ok(!serializeProfile().includes(match));
});

test('Late debrief credits only the pilot who flew and leaves legacy flight rows unchanged',()=>{
  const owner=createProfile('On the wing');
  createProfile('At base');
  recordFlight(flight);
  assert.equal(Object.hasOwn(readFlights()[0],'service'),false);
  assert.equal(Object.hasOwn(readCareer(),'service'),false);
  const change=recordFlight({...flight,service:{awards:['survivor'],landings:2}},owner.id);
  assert.deepEqual(change.newAwards,['survivor']);
  assert.equal(readCareer(owner.id).service.landings,2);
  assert.equal(readCareer().service,undefined);
  assert.ok(!serializeProfile().includes('"service"'));
  assert.deepEqual(log(1,{awards:['survivor']}).newAwards,['survivor']);
});

test('Archived medals and flight metrics survive the 100-row rollover, server validation and restore',()=>{
  const original=createProfile('Long patrol');
  log(0,{awards:['prayer','ditch'],peakMetres:4800,lowMetres:6000,landings:3});
  log(1,{lowMetres:3999,peakMetres:2400,landings:2});
  for(let i=2;i<102;i++)recordFlight({...flight,at:flight.at+i});
  assert.equal(readFlights().length,100);
  const change=log(102,{awards:['ditch','glide','storm'],lowMetres:1,landings:1,peakMetres:3200});
  awards(change.newAwards,['glide','storm','low']);
  const career=readCareer();
  assert.equal(career.flights,103);
  assert.equal(career.service.peakMetres,4800);
  assert.equal(career.service.landings,6);
  assert.equal(career.service.lowMetres,10000);
  awards(career.service.awards,['prayer','ditch','glide','storm','low']);
  const backup=JSON.parse(serializeProfile());
  assert.equal(backup.log.archived.flights,3);
  assert.equal(backup.log.archived.service.lowMetres,9999);
  assert.equal(backup.log.flights[0].service.lowMetres,1);
  const clean=validateBackup(backup);
  assert.deepEqual(clean,backup);
  const copy=restoreProfile(JSON.stringify(clean));
  assert.notEqual(copy.id,original.id);
  assert.deepEqual(readCareer(),career);
  assert.deepEqual(JSON.parse(serializeProfile()).log,backup.log);
  assert.equal(log(103,{lowMetres:1,awards:['ditch','storm']}).newAwards,undefined);
  assert.deepEqual(readCareer(original.id),career);
});

test('Corrupt local service rows cannot grant medals or obscure valid flights',()=>{
  const owner=createProfile('Validation');
  recordFlight(flight);
  const before=new Map(storage),bad=[];
  for(const service of [null,[],{},'crew',{awards:'wing'},{awards:[]},{awards:['crew','crew']},
    {awards:['invented']},{awards:['constructor']},{awards:['deck'],xp:9999},
    {lowMetres:-1},{lowMetres:1e12+1},{peakMetres:100001},{peakMetres:1.25},
    {landings:'1'},{landings:1e7+1}]){
    assert.equal(normalizeService(service),undefined);
    assert.equal(recordFlight({...flight,service}),undefined);
    bad.push({...flight,service});
  }
  assert.deepEqual(storage,before);
  storage.set(profileKey('mayday.pilotLog.v1',owner.id),JSON.stringify([...bad,flight]));
  const malformed={...readCareer(),service:{awards:['invalid']}};
  storage.set(profileKey('mayday.pilotArchive.v1',owner.id),JSON.stringify(malformed));
  assert.deepEqual(readFlights(),[flight]);
  assert.equal(readCareer().flights,1);
  assert.equal(readCareer().service,undefined);
});

test('Aggregate counters saturate at portable limits while preserving medals',()=>{
  const capped=mergeService({lowMetres:1e12,landings:1e7,peakMetres:100000},
    {lowMetres:1,landings:1,peakMetres:200,awards:['glide']});
  assert.equal(capped.lowMetres,1e12);
  assert.equal(capped.landings,1e7);
  assert.equal(capped.peakMetres,100000);
  awards(capped.awards,['glide','low']);
});

test('Quota fallback keeps a private copy of nested awards even when callers mutate returned objects',()=>{
  createProfile('In memory');
  full=true;
  try{
    const service={awards:['deck'],landings:1};
    const change=log(0,service);
    assert.equal(change.sessionOnly,true);
    service.awards.push('wing');
    readFlights()[0].service.awards.push('prayer');
    readCareer().service.awards.push('storm');
    exportLog().flights[0].service.awards.push('guardian');
    assert.deepEqual(readCareer().service.awards,['deck']);
    assert.deepEqual(readFlights()[0].service.awards,['deck']);
  }finally{full=false;}
});
