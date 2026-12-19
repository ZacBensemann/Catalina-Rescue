import test from 'node:test';
import assert from 'node:assert/strict';
import {contactPairs} from '../server/contacts.mjs';

function pair(offset,relative=0){
  return [0,1].map(i=>({
    id:String(i),life:i+1,hp:100,shield:0,at:1000,
    pose:[i*offset,500,0,0,0,0,1,0,0,-45-i*relative]
  }));
}

function strike(rows){
  const hits=contactPairs(rows,rows[0].at);
  assert.equal(hits.length,1);
  return hits[0];
}

test('Outer wing grazes identify the damaged sides in either flight order',()=>{
  for(const sign of [-1,1]){
    const hit=strike(pair(sign*28,10));
    assert.equal(hit.glance,true);
    assert.deepEqual(hit.slice(2),sign>0?[1,0]:[0,1]);
  }
});

test('A swept overtaking graze becomes destructive at 65 m/s relative speed',()=>{
  for(const speed of [64,65]){
    const rows=pair(28,speed);
    rows[1].pose[2]=3;
    assert.deepEqual(contactPairs(rows,1000),[]);
    for(const row of rows){
      row.at+=100;
      row.pose[2]+=row.pose[9]*.1;
    }
    const hit=strike(rows);
    assert.equal(Boolean(hit.glance),speed<65);
  }
});

test('Inner wing, hull and opposing strikes remain destructive at low relative speed',()=>{
  for(const offset of [0,18])assert.ok(!strike(pair(offset)).glance);
  const rows=pair(28);
  rows[0].pose[9]=-30;
  rows[1].pose=[28,500,-2.6,0,1,0,0,0,0,30];
  assert.ok(!strike(rows).glance);
});
