import assert from 'node:assert/strict';
import test from 'node:test';
import {Vector3} from 'three';
import {advanceFire} from '../server/fire.mjs';
import {DamageContact,damagePoint} from '../src/game/DamageContact.ts';
import {scarMounts} from '../src/graphics/ScarMounts.ts';

test('only actual loss and a fresh section change confirm one impact',()=>{
  const contact=new DamageContact();
  const row={life:1,hp:100,surfaces:[0,0,0],engines:[0,0]};
  assert.equal(contact.update(row),-1);
  for(let part=0;part<6;part++){
    row.hp-=14;
    if(part<3)row.surfaces[part]+=14;
    else if(part===3)row.leak=true;
    else row.engines[part-4]+=50;
    assert.equal(contact.update(row),part);
    assert.equal(contact.update(row),-1);
  }
  row.hp--;
  assert.equal(contact.update(row),-1);
  row.hp=0;
  row.surfaces[0]+=25;
  assert.equal(contact.update(row),-1);
});

test('repair, hidden aircraft, new lives and grazes only refresh the baseline',()=>{
  const contact=new DamageContact();
  function check(hp,left,expected,life=2,graze){
    assert.equal(contact.update({hp,life,surfaces:[left,0,0],graze}),expected);
  }
  check(100,0,-1);
  check(75,45,-1,2,1);
  check(75,45,-1);
  check(61,59,0);
  check(100,0,-1);
  check(86,14,0);
  check(86,28,-1);
  check(72,28,-1);
  check(58,42,-1,3);
  contact.reset();
  check(44,56,-1,3);
  check(30,70,0,3);
});

test('real server fire spread and extinction do not imitate impacts',()=>{
  const contact=new DamageContact();
  const row={life:1,hp:92,fire:{age:11.9,mask:3,idle:0},throttle:.8,at:0};
  contact.update(row);
  for(const dt of [.1,.2,1.4]){
    advanceFire(row,dt,0);
    assert.equal(contact.update(row),-1);
  }
  advanceFire(row,.4,0);
  row.surfaces[1]+=14;
  row.hp-=14;
  assert.equal(contact.update(row),1);
  row.throttle=0;
  advanceFire(row,3,0);
  assert.equal(row.fire,undefined);
  assert.equal(contact.update(row),-1);
});

test('impact positions reuse output on sampled panels and match engine layout',()=>{
  const out=new Vector3();
  for(const model of ['catalina','corsair','spitfire','zero','mustang','mitchell','cessna']){
    for(const [i,part] of ['left','right','tail'].entries()){
      assert.equal(damagePoint(model,i,out),out);
      assert.ok(scarMounts(model).some(m=>m.part===part && out.equals(new Vector3(...m.position))));
    }
    assert.ok(damagePoint(model,3,out).y<0);
    const left=damagePoint(model,4,out).x;
    assert.equal(damagePoint(model,5,out).x+left,0);
    assert.equal(left<0,model==='catalina'||model==='mitchell');
  }
  assert.deepEqual(damagePoint('catalina',4,out).toArray(),[-3.9,3.24,-3.15]);
});
