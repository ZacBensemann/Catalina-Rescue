import assert from 'node:assert/strict';
import test from 'node:test';
import {formationEngines,formationEngineHint} from '../src/game/FormationEngines.ts';

test('Healthy, damaged and failed radial thresholds are inclusive and recover on repair',()=>{
  for(const [hull,loss] of [[1,0],[.65,0],[.64999,1],[.475,50],[.30001,99],[.30,100],
    [0,100],[.37,80],[.58,20],[.65,0]]){
    assert.deepEqual(formationEngines(hull,false),{left:loss,right:0});
    assert.deepEqual(formationEngines(hull,true),{left:0,right:loss});
  }
});

test('Lead and wing damage mirror each other and never disable a second engine',()=>{
  let previous=100;
  for(let i=0;i<=1000;i++){
    const lead=formationEngines(i/1000,false),wing=formationEngines(i/1000,true);
    assert(lead.left>=0 && lead.left<=previous);
    assert.equal(lead.left,wing.right);
    assert.equal(lead.right,0);
    assert.equal(wing.left,0);
    previous=lead.left;
  }
});

test('Invalid snapshots cannot inject NaN or spurious engine failures',()=>{
  for(const hull of [NaN,Infinity,-Infinity,null,undefined,'0.2',{},1.5]){
    assert.deepEqual(formationEngines(hull,false),{left:0,right:0});
    assert.equal(formationEngineHint(hull,true,false),'');
  }
  assert.deepEqual(formationEngines(-.12,true),{left:0,right:100});
});

test('Only failure calls for opposite rudder, and only co-op offers repair',()=>{
  for(const duel of [false,true]){
    const suffix=duel?'':' · Repair';
    for(const wing of [false,true]){
      const side=wing?'Right':'Left',opposite=wing?'Left':'Right';
      assert.equal(formationEngineHint(.65,wing,duel),'');
      assert.equal(formationEngineHint(.4,wing,duel),side+' engine damaged'+suffix);
      assert.equal(formationEngineHint(.3,wing,duel),side+' engine out · '+opposite+' rudder'+suffix);
    }
  }
});
