import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Quaternion,Vector3} from 'three';
import {validateBackup} from '../server/backup.mjs';

const rows=new Map();
globalThis.localStorage={
  getItem:key=>rows.get(key)??null,
  setItem:(key,value)=>rows.set(key,String(value)),
  removeItem:key=>rows.delete(key)
};
const {CircuitTrial}=await import('../src/game/CircuitTrial.ts');
const {createProfile,selectProfile,profileKey,listProfiles}=await import('../src/game/Profiles.ts');
const {serializeProfile,restoreProfile}=await import('../src/game/ProfileBackup.ts');
const {readBest,recordBest,exportBests,bestsSessionOnly}=await import('../src/game/PersonalBests.ts');

function start(){
  return new CircuitTrial('rift',{
    nature:'canyon',natureSeed:21,cloudBase:500,difficulty:'veteran',weather:'dynamic',
    loadout:{airframe:'rescue',engines:'standard',opsGear:'fast_winch'}
  },2,new Vector3(0,140,0),new Group());
}

test('The launch pilot owns Canyon splits, ghost and best even after the active pilot changes',()=>{
  const owner=createProfile('Cliff');
  recordBest('circuit','rift',40);
  const lap=start();
  const second=createProfile('Sound');
  lap.step(15,new Vector3(0,120,-800),new Quaternion(),false,undefined,1);
  lap.step(31.25,new Vector3(80,160,-1600),new Quaternion(),false,undefined,1);
  const key='mayday.canyon.v1.rift';
  assert.deepEqual(JSON.parse(rows.get(profileKey(key,owner.id)))[0].times,[15000,31250]);
  assert.equal(rows.has(profileKey('mayday.trial.v1.rift',owner.id)),false);
  assert.equal(rows.has(profileKey(key,second.id)),false);
  assert.equal(readBest('canyon','rift'),undefined);
  selectProfile(owner.id);
  assert.equal(readBest('circuit','rift'),40);
  assert.equal(readBest('canyon','rift'),31.25);
  const again=start();
  again.step(.1,new Vector3(0,140,-5),new Quaternion(),false);
  assert.equal(again.hud.ghost,true);
});

test('Canyon-only saves carry best times through account validation without replay data',()=>{
  const owner=createProfile('Falls');
  const lap=start();
  lap.step(20,new Vector3(0,120,-800),new Quaternion(),false,undefined,1);
  lap.step(45,new Vector3(80,160,-1600),new Quaternion(),false,undefined,1);
  recordBest('canyon','lagoon',23.1);
  recordBest('canyon','rift',80);
  const raw=serializeProfile(),save=JSON.parse(raw);
  assert.deepEqual(save.bests,{orangeSmoke:{},circuit:{},canyon:{lagoon:23.1,rift:45}});
  assert.ok(!raw.includes(owner.id) && !raw.includes('poses'));
  const copy=restoreProfile(JSON.stringify(validateBackup(save)));
  assert.deepEqual(exportBests(),save.bests);
  assert.equal(rows.has(profileKey('mayday.canyon.v1.rift',copy.id)),false);
  recordBest('canyon','rift',41);
  assert.equal(readBest('canyon','rift',owner.id),45);
  assert.equal(readBest('canyon','rift',copy.id),41);
});

test('Legacy backups omit Canyon and invalid times fail before creating a pilot',()=>{
  createProfile('Legacy');
  recordBest('circuit','coral',83);
  const save=JSON.parse(serializeProfile());
  assert.deepEqual(save.bests,{orangeSmoke:{},circuit:{coral:83}});
  const before=listProfiles();
  for(const canyon of [[],null,{rift:0},{rift:-1},{fjord:'50'},{unknown:87}]){
    const invalid={...save,bests:{...save.bests,canyon}};
    assert.throws(()=>validateBackup(invalid));
    assert.throws(()=>restoreProfile(JSON.stringify(invalid)));
  }
  assert.deepEqual(listProfiles(),before);
});

test('Canyon quota failure rolls back staged disk writes and keeps the restored copy in session',t=>{
  createProfile('Valley');
  recordBest('circuit','rift',45);
  recordBest('canyon','rift',53);
  const raw=serializeProfile(),before=new Map(rows);
  const write=localStorage.setItem;
  t.mock.method(localStorage,'setItem',(key,value)=>{
    if(key.startsWith('mayday.canyon.best.rift.'))throw Error('Quota exceeded');
    write(key,value);
  });
  const copy=restoreProfile(raw);
  assert.equal(bestsSessionOnly(copy.id),true);
  assert.deepEqual(exportBests(),JSON.parse(raw).bests);
  assert.deepEqual(rows,before);
});
