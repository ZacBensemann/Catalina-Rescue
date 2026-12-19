import test from 'node:test';
import assert from 'node:assert/strict';
import {collisionWarning} from '../src/game/Traffic.ts';

const aircraft=(id,x,y,z,u,v,w)=>({id,hp:100,pose:[x,y,z,0,0,0,1,u,v,w]});
const pilot=aircraft('pilot',0,500,0,0,0,-70);
const crossing=aircraft('crossing',140,500,-140,-70,0,0);
const warning='TRAFFIC / BREAK AWAY';

test('Traffic warns on closing head-on, crossing and descending paths',()=>{
  assert.equal(collisionWarning(pilot,[pilot,crossing]),warning);
  assert.equal(collisionWarning(pilot,[aircraft('head',0,500,-410,0,0,70)]),warning);
  assert.equal(collisionWarning(pilot,[aircraft('dive',0,600,-140,0,-50,0)]),warning);
});

test('Traffic ignores separation, parallel flight and passes outside the warning window',()=>{
  assert.equal(collisionWarning(pilot,[
    aircraft('past',0,500,5,0,0,70),
    aircraft('parallel',10,500,0,0,0,-70),
    aircraft('far',0,500,-425,0,0,70),
    aircraft('above',140,531,-140,-70,0,0),
  ]),'');
});

test('Traffic excludes allies, missing poses and downed aircraft',()=>{
  const red={...pilot,team:'red'};
  assert.equal(collisionWarning(red,[{...crossing,team:'red'},{...crossing,hp:0},{...crossing,pose:null}]),'');
  assert.equal(collisionWarning(red,[{...crossing,team:'blue'}]),warning);
  assert.equal(collisionWarning(undefined,[crossing]),'');
  assert.equal(collisionWarning({...pilot,hp:0},[crossing]),'');
});
