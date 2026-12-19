import test from 'node:test';
import assert from 'node:assert/strict';
import {contactPairs} from '../server/contacts.mjs';

function flight(){
  return [
    {id:'a',slot:0,hp:100,life:1,at:1000,shield:0,pose:[0,500,9,0,0,0,1,0,0,-180]},
    {id:'b',slot:1,hp:100,life:2,at:1000,shield:0,pose:[25,500,-9,0,1,0,0,0,0,180]}
  ];
}

function pass(rows,change=()=>{}){
  assert.deepEqual(contactPairs(rows.values(),1000),[]);
  for(const r of rows){
    r.at+=100;
    r.pose=r.pose.slice();
    r.pose[2]+=r.pose[9]*.1;
  }
  change(...rows);
  return contactPairs(rows.values(),1100);
}

test('A swept wingtip hit identifies each pilot’s right wing on opposite headings',()=>{
  const rows=flight();
  const hits=pass(rows);
  assert.equal(hits.length,1);
  const [a,b,partA,partB]=hits[0];
  assert.ok(rows.includes(a) && rows.includes(b) && a!==b);
  assert.deepEqual([partA,partB],[1,1]);
});

test('Rolling the wings vertical changes which passes clip a wing',()=>{
  const k=Math.SQRT1_2;
  function rolled(){
    const rows=flight();
    rows[0].pose.splice(3,4,0,0,k,k);
    rows[1].pose.splice(3,4,-k,k,0,0);
    return rows;
  }
  assert.deepEqual(pass(rolled()),[]);
  const vertical=rolled();
  vertical[1].pose.splice(0,2,0,525);
  assert.equal(pass(vertical).length,1);
  const separated=flight();
  separated[1].pose[0]=32;
  assert.deepEqual(pass(separated),[]);
});

test('Protected, allied, stale, downed and newly spawned planes cannot cause a swept kill',()=>{
  for(const change of [
    a=>a.shield=1200,
    (a,b)=>a.team=b.team='red',
    a=>a.at=100,
    a=>a.hp=0,
    a=>a.life=3,
    a=>a.pose[2]=-500
  ])assert.deepEqual(pass(flight(),change),[],String(change));
});

test('Slow water taxi and a full room in separated flight produce no collisions',()=>{
  const rows=flight();
  for(const r of rows){
    r.pose[1]=2;
    r.pose[2]=0;
    r.pose[9]/=30;
  }
  assert.deepEqual(contactPairs(rows.values(),1000),[]);
  const room=Array.from({length:16},(_,slot)=>{
    const row=flight()[0];
    row.pose[0]=slot*40;
    return {...row,id:String(slot),slot,life:slot+1};
  });
  assert.deepEqual(pass(room),[]);
});
