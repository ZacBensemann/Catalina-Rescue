import assert from 'node:assert/strict';
import test from 'node:test';
import {leadCost,TargetLock} from '../src/ui/TargetLock.ts';

const bandit=(id='one',fields={})=>({id,kind:'fighter',inFront:true,hpRatio:1,distance:500,...fields});
function frame(lock,rows,lead){
  lock.begin();
  for(const row of rows){
    lock.track(row);
    if(row.inFront)lock.consider(row,row.dx??100,row.dy??0);
  }
  lock.finish(lead);
}

test('Lead hysteresis resists crossing jitter but a substantially better solution wins',()=>{
  assert.ok(leadCost(100,true)<leadCost(96,false));
  assert.ok(leadCost(6,true)<leadCost(2,false));
  assert.ok(leadCost(16,true)>leadCost(3,false));
});

test('Explicit lock picks the current lead first then the closest visible aircraft to the sight',()=>{
  const lock=new TargetLock(),near=bandit('near',{dx:2}),lead=bandit('lead',{dx:20});
  const rows=[bandit('aft',{inFront:false,dx:0}),bandit('ship',{kind:'gunboat',dx:0}),
    bandit('dead',{hpRatio:0,dx:0}),bandit('far',{distance:3001,dx:0}),lead,near];
  frame(lock,rows,lead);
  lock.toggle();
  assert.equal(lock.id,'lead');
  frame(lock,rows,near);
  assert.equal(lock.marked,lead);
  lock.toggle();
  assert.equal(lock.id,undefined);
  frame(lock,rows);
  lock.toggle();
  assert.equal(lock.id,'near');
});

test('Marked aircraft survives a camera cut and releases on death, loss, range or restart',()=>{
  const lock=new TargetLock();
  for(const rows of [[],[bandit('one',{hpRatio:0})],[bandit('one',{distance:3001})]]){
    frame(lock,[bandit()]);
    lock.toggle();
    frame(lock,[bandit('one',{inFront:false,distance:3000}),bandit('two')]);
    assert.equal(lock.marked.id,'one');
    frame(lock,rows);
    assert.equal(lock.id,undefined);
    assert.equal(lock.marked,undefined);
  }
  frame(lock,[bandit()]);
  lock.toggle();
  lock.reset();
  lock.toggle();
  assert.equal(lock.id,undefined);
});
