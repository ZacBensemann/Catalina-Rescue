import test from 'node:test';
import assert from 'node:assert/strict';
import {flyBot} from '../server/bots.mjs';

function approach(engines,seconds=5,throttle){
  const bot={id:'pilot',slot:0,life:1,hp:100,engines,throttle};
  const target={id:'target',hp:100,pose:[0,550,-4000,0,0,0,1,0,0,0]};
  const rows=new Map([[bot.id,bot],[target.id,target]]);
  for(let t=50;t<=1000*seconds;t+=50){
    target.at=t;
    flyBot(bot,rows,.05,t);
  }
  return bot;
}

test('Undamaged engines preserve patrol flight, individual failures pull toward the stopped prop',()=>{
  const normal=approach();
  assert.deepEqual(approach([0,0]).pose,normal.pose);
  const left=approach([100,0]),right=approach([0,100]);
  assert.ok(left.pose[0]<0 && right.pose[0]>0);
  assert.ok(left.flight.speed<approach([50,0]).flight.speed);
  assert.ok(right.flight.speed<normal.flight.speed);
  assert.equal(left.pose[1],550);
});

test('A pilot idling for suppression loses airspeed and asymmetric yaw',()=>{
  const idle=approach([100,0],3,0);
  assert.ok(idle.flight.speed<approach([100,0],3,1).flight.speed);
  assert.deepEqual(idle.pose,approach([100,100],3).pose);
});

test('A powerless bot glides below its terrain recovery floor and reaches the water',()=>{
  const partial=approach([100,100],40);
  assert.ok(partial.pose[1]<395 && partial.pose[1]>100);
  assert.ok(partial.pose[8]<0 && partial.flight.speed>40);
  assert.ok(approach([100,100],110).pose[1]<=2);
});
