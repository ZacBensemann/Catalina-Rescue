import test from 'node:test';
import assert from 'node:assert/strict';
import {activeOrder,issueOrder,orderSnapshot} from '../server/orders.mjs';

function setup(){
  const pilot=(id,team,z,shield=0)=>({
    id,team,shield,hp:100,life:1,at:1000,pose:[0,550,z,0,0,0,1,0,0,-72]
  });
  const leader=pilot('leader','red',0);
  const wing={...pilot('wing','red',50),bot:true};
  const front=pilot('front','blue',-200,1500);
  const rear={...pilot('rear','blue',300),bot:true};
  const arena={teams:true,rows:new Map([leader,wing,front,rear].map(r=>[r.id,r]))};
  return {arena,leader,front,rear};
}

test('Attack skips a shielded forward contact and releases the order if its target gains protection',()=>{
  const {arena,leader,rear}=setup();
  issueOrder(arena,leader,'attack',1000);
  assert.equal(activeOrder(arena,'red',1000)?.target,rear.id);
  rear.shield=1300;
  assert.equal(activeOrder(arena,'red',1050),undefined);
  assert.equal(orderSnapshot(arena,1300),undefined);
});

test('An attack with no exposed contacts preserves the last order and allows retry at shield expiry',()=>{
  const {arena,leader,front,rear}=setup();
  rear.shield=Infinity;
  issueOrder(arena,leader,'cover',1000);
  front.shield=1501;
  issueOrder(arena,leader,'attack',1500);
  assert.equal(activeOrder(arena,'red',1500)?.order,'cover');
  issueOrder(arena,leader,'attack',1501);
  assert.equal(orderSnapshot(arena,1501)?.red.target,front.id);
});
