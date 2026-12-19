import test from 'node:test';
import assert from 'node:assert/strict';
import {contactPairs} from '../server/contacts.mjs';

function parallel(){
  return [0,28].map((x,i)=>({life:i+1,hp:100,at:1000,
    pose:[x,500,0,0,0,0,1,0,0,-72]}));
}

test('Accelerating clear of a slow brush preserves its original severity',()=>{
  const rows=parallel();
  rows[1].pose[7]=64;
  assert.equal(contactPairs(rows,1000)[0].glance,true);
  for(const row of rows)row.at=1050;
  rows[1].pose[0]=31.3;
  rows[1].pose[7]=66;
  assert.equal(contactPairs(rows,1050)[0].glance,true);
  assert.equal(contactPairs(rows,1100).length,0);
});

test('Further penetration during an existing tip overlap breaks the wings immediately',()=>{
  const rows=parallel();
  rows[1].pose[7]=-40;
  assert.equal(contactPairs(rows,1000)[0].glance,true);
  for(const row of rows)row.at=1100;
  rows[1].pose[0]=24;
  assert.equal(contactPairs(rows,1100)[0].glance,false);
});

test('An overlapping banked inner wing takes priority in either roster order',()=>{
  for(const reverse of [false,true]){
    const rows=parallel();
    const half=Math.PI/24;
    rows[1].pose.splice(0,7,23.6,501,0,0,0,Math.sin(half),Math.cos(half));
    assert.equal(contactPairs(reverse?rows.reverse():rows,1000)[0].glance,false);
  }
});
