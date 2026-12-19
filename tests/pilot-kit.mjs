import test from 'node:test';
import assert from 'node:assert/strict';

const storage=new Map();
const blockedReads=new Set(), blockedWrites=new Set();
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem(key){
    if(blockedReads.has(key))throw new Error('Storage unavailable');
    return storage.get(key)??null;
  },
  setItem(key,value){
    if(blockedWrites.has(key))throw new Error('Quota exceeded');
    storage.set(key,String(value));
  },
}});
const {createProfile,renameProfile,selectProfile,profileKey}=await import('../src/game/Profiles.ts');
const {readPilotKit,savePilotKit,pilotKitSessionOnly}=await import('../src/game/PilotKit.ts');
const key='mayday.dogfightKit.v1';
const defaults={model:'catalina',weapon:'fifty_cal'};

test('each pilot retains starting equipment across a rename, switch and reload',async()=>{
  selectProfile('default');
  assert.deepEqual(readPilotKit(),defaults);
  const first=savePilotKit('corsair','heavy');
  assert.deepEqual(JSON.parse(storage.get(key)),{model:'corsair',weapon:'heavy'});
  const other=createProfile('Wing Two');
  assert.deepEqual(readPilotKit(),defaults);
  const second=savePilotKit('zero','autocannon');
  renameProfile('Sunrise');
  assert.deepEqual(readPilotKit(),second);
  selectProfile('default');
  const reload=await import('../src/game/PilotKit.ts?reload');
  assert.deepEqual(reload.readPilotKit(),first);
  assert.deepEqual(reload.readPilotKit(other.id),second);
});

test('a solo launch remembers the Mitchell without overwriting arena guns',()=>{
  createProfile('Bomber');
  savePilotKit('spitfire','heavy');
  savePilotKit('mitchell');
  assert.deepEqual(readPilotKit(),{model:'mitchell',weapon:'heavy'});
  assert.equal(pilotKitSessionOnly(),false);
});

test('damaged or obsolete preferences fall back per field and remain editable',()=>{
  createProfile('Fallback');
  const pilotKey=profileKey(key);
  for(const raw of ['{','null','42','[]']){
    storage.set(pilotKey,raw);
    assert.deepEqual(readPilotKit(),defaults);
  }
  storage.set(pilotKey,JSON.stringify({model:'constructor',weapon:'heavy',localBoost:true}));
  assert.deepEqual(readPilotKit(),{model:'catalina',weapon:'heavy'});
  assert.deepEqual(savePilotKit('mustang','flak'),{model:'mustang',weapon:'fifty_cal'});
  assert.deepEqual(savePilotKit('cessna','__proto__'),defaults);
  assert.deepEqual(JSON.parse(storage.get(pilotKey)),defaults);
  assert.equal(pilotKitSessionOnly(),false);
});

test('blocked writes retain new choices only in the affected tab and pilot',async()=>{
  const owner=createProfile('Quota');
  savePilotKit('spitfire','autocannon');
  blockedWrites.add(profileKey(key));
  const changed=savePilotKit('zero','heavy');
  changed.model='mustang';
  readPilotKit().weapon='fifty_cal';
  assert.equal(pilotKitSessionOnly(),true);
  assert.deepEqual(readPilotKit(),{model:'zero',weapon:'heavy'});
  const fresh=await import('../src/game/PilotKit.ts?fresh');
  assert.deepEqual(fresh.readPilotKit(),{model:'spitfire',weapon:'autocannon'});
  createProfile('Other');
  assert.equal(pilotKitSessionOnly(),false);
  assert.deepEqual(readPilotKit(),defaults);
  assert.equal(readPilotKit(owner.id).weapon,'heavy');
});

test('blocked reads keep the last known kit and protect existing storage',()=>{
  createProfile('Read only');
  const original=savePilotKit('zero','heavy');
  const pilotKey=profileKey(key);
  blockedReads.add(pilotKey);
  assert.deepEqual(readPilotKit(),original);
  savePilotKit('mustang');
  assert.deepEqual(readPilotKit(),{model:'mustang',weapon:'heavy'});
  assert.equal(pilotKitSessionOnly(),true);
  assert.deepEqual(JSON.parse(storage.get(pilotKey)),original);
});
