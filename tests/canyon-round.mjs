import test from 'node:test';
import assert from 'node:assert/strict';
import {CanyonRound} from '../src/game/CanyonRound.ts';
import {itinerary} from '../src/game/NatureRoutes.ts';

function race(count=2,seed=0,limit=215000){
  const {gates}=itinerary('canyon','rift',seed,()=>-10);
  const pilots=Array.from({length:count},(_,i)=>({id:'p'+i,name:'Pilot '+i}));
  const connected=new Set(pilots.map(p=>p.id));
  const round=new CanyonRound(gates,pilots,limit);
  const step=ms=>round.step(ms,connected);
  const pass=(id,i,ms)=>round.cross(id,i,point(gates[i],-4),point(gates[i],8),ms);
  return {gates,connected,round,step,pass};
}
function point(g,along,across=0,y=g.y){
  return {x:g.x+along*g.nx+across*g.nz,y,z:g.z+along*g.nz-across*g.nx};
}
const pilot=(frame,id)=>frame.rows.find(row=>row.id===id);

test('Only a forward crossing of the next opening by an enrolled pilot scores',()=>{
  const {gates,round,step,pass}=race(2,1);
  const g=gates[0];
  step(-2000);
  assert.equal(pass('p0',0,0),false);
  step(800);
  assert.equal(pass('p0',0,800),false);
  step(12000);
  assert.equal(pass('spectator',0,12000),false);
  assert.equal(pass('p0',1,12000),false);
  for(const [from,to] of [
    [point(g,4),point(g,-8)],
    [point(g,-8),point(g,-2)],
    [point(g,-4,2*g.radius),point(g,8,2*g.radius)],
    [point(g,-4,0,2),point(g,8,0,2)],
    [point(g,-4,0,500),point(g,8,0,500)],
    [point(g,-60),point(g,60)],
    [point(g,-4),point(g,8,0,NaN)]
  ])assert.equal(round.cross('p0',0,from,to,12000),false);
  assert.equal(pass('p0',0,12000),true);
  assert.equal(pass('p0',0,12000),false);
  assert.equal(pilot(step(12001),'p0').gates,1);
});

test('Late updates keep the crossing instant but stale, future, skipped and impossibly fast reports fail',()=>{
  const {step,pass}=race();
  step(13000);
  assert.equal(pass('p0',0,10000),false);
  assert.equal(pass('p0',0,13800),false);
  assert.equal(pass('p0',0,NaN),false);
  assert.equal(pass('p0',0,11000),true);
  assert.equal(pass('p0',1,10900),false);
  assert.equal(pass('p0',1,13000),false);
  step(24000);
  assert.equal(pass('p0',2,24000),false);
  assert.equal(pass('p0',1,23000),true);
  assert.equal(pass('p0',0,23500),false);
  const row=pilot(step(24001),'p0');
  assert.equal(row.gates,2);
  assert.equal(row.ms,23000);
});

test('Rank by progress then distance to the next opening, and retire a missing pilot after grace',()=>{
  const {step,gates,round,connected,pass}=race(3);
  step(11000);
  round.pose('p0',point(gates[0],-550));
  round.pose('p1',point(gates[0],-50));
  assert.equal(pass('p2',0,11000),true);
  round.pose('p2',point(gates[1],-650));
  assert.deepEqual(step(11100).rows.map(r=>r.id),['p2','p1','p0']);
  connected.delete('p2');
  step(11200);
  assert.equal(pilot(step(15000),'p2').state,'racing');
  connected.add('p2');
  step(15100);
  step(22000);
  assert.equal(pass('p2',1,22000),true);
  connected.delete('p2');
  step(22100);
  assert.equal(pilot(step(28000),'p2').state,'out');
  connected.add('p2');
  step(33000);
  assert.equal(pass('p2',2,33000),false);
  assert.equal(pilot(step(33001),'p2').gates,2);
});

test('Referee requires the open gate height band and rejects a pass outside either post',()=>{
  const {step,gates,pass,round}=race(2);
  const index=gates.findIndex(g=>g.maneuver);
  assert.ok(index>0);
  for(let i=0;i<index;i++){
    step((i+1)*12000);
    assert.ok(pass('p0',i,(i+1)*12000));
  }
  const g=gates[index],ms=(index+1)*12000;
  step(ms);
  for(const [dx,y] of [[g.radius+1,g.y],[-g.radius-1,g.y],[0,g.y+43],[0,4]]){
    assert.equal(round.cross('p0',index,point(g,-4,dx,y),point(g,4,dx,y),ms),false);
  }
  assert.ok(pass('p0',index,ms));
});

test('Twelve pilots finish all fourteen gates, ordered by time plus crash penalties, independent of delivery order',()=>{
  const {step,gates,pass,round}=race(12);
  assert.equal(gates.length,14);
  step(5000);
  round.crash('p0',0);
  round.crash('p0',0);
  round.crash('p1',4);
  assert.equal(pilot(step(5100),'p0').penalty,5000);
  assert.equal(pilot(step(5100),'p1').penalty,0);
  for(let i=0;i<gates.length;i++){
    const ms=(i+1)*12000;
    step(ms+1200);
    for(let j=11;j>=0;j--)assert.equal(pass('p'+j,i,ms+j*100),true);
  }
  const frame=step(169300);
  assert.ok(frame.done);
  assert.equal(frame.rows.length,12);
  assert.ok(frame.rows.every(r=>r.state==='finished' && r.gates===14));
  assert.deepEqual(frame.rows.map(r=>r.id),Array.from({length:12},(_,i)=>'p'+((i+1)%12)));
  assert.equal(frame.rows[0].ms,168100);
  assert.equal(frame.rows.at(-1).ms,168000);
  assert.equal(frame.rows.at(-1).penalty,5000);
  const results=structuredClone(frame.rows);
  round.crash('p1',14);
  assert.equal(pass('p0',13,169350),false);
  assert.deepEqual(step(180000).rows,results);
});

test('The first finish leaves a 30 second chase window before closing the results',()=>{
  const {step,gates,pass}=race();
  for(let i=0;i<gates.length;i++){
    const ms=(i+1)*11000;
    step(ms);
    assert.equal(pass('p0',i,ms),true);
  }
  const frame=step(154100);
  assert.equal(frame.done,false);
  assert.equal(frame.limit,184000);
  assert.equal(frame.rows[0].state,'finished');
  assert.equal(step(183000).done,false);
  const result=step(185000);
  assert.equal(result.done,true);
  assert.equal(result.rows[1].state,'out');
  assert.equal(frame.rows[1].state,'racing','previously sent snapshots are immutable');
  assert.equal(pass('p1',0,185000),false);
});

test('The course deadline still closes a race with no finishers',()=>{
  const {step,pass}=race();
  step(11000);
  assert.equal(pass('p1',0,11000),true);
  assert.equal(step(214999).done,false);
  assert.equal(step(215899).done,false);
  const result=step(215900);
  assert.ok(result.done);
  assert.equal(result.rows[0].id,'p1');
  assert.equal(pass('p0',0,214950),false);
});

test('A late tie uses lobby order and cannot extend the original cutoff or rewind host time',()=>{
  const {step,gates,pass}=race(3,1,160000);
  for(let i=0;i<gates.length;i++){
    const ms=(i+1)*11000;
    step(ms);
    assert.equal(pass('p1',i,ms),true);
    assert.equal(step(ms+750).elapsed,ms+750);
    assert.equal(step(ms-100).elapsed,ms+750);
    assert.equal(pass('p0',i,ms),true);
  }
  const result=step(160900);
  assert.equal(result.done,true);
  assert.equal(result.limit,160000);
  assert.deepEqual(result.rows.map(r=>[r.id,r.state]),[
    ['p0','finished'],['p1','finished'],['p2','out']
  ]);
});

for(const chase of [false,true])test(`Delayed finishes at the ${chase?'chase':'course'} deadline have 900 ms to arrive`,()=>{
  const {step,pass,round}=race(3);
  for(let i=0;i<14;i++){
    const t=(i+1)*11000;
    step(t);
    if(chase)assert.ok(pass('p0',i,t));
    if(i<13)assert.ok(pass('p1',i,t));
  }
  const limit=chase?184000:215000;
  const waiting=step(limit+899);
  assert.equal(waiting.elapsed,limit);
  assert.equal(waiting.done,false);
  round.crash('p1',13);
  assert.equal(pass('p1',13,limit+1),false);
  assert.ok(pass('p1',13,limit));
  const result=step(limit+900);
  assert.equal(result.elapsed,limit);
  assert.equal(result.done,true);
  assert.equal(pilot(result,'p1').state,'finished');
  assert.equal(pilot(result,'p1').penalty,0);
  assert.equal(pass('p2',0,limit-10),false);
});
