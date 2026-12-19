import test from 'node:test';
import assert from 'node:assert/strict';
import {flyBot} from '../server/bots.mjs';
import {createControl} from '../server/control.mjs';

function patrol(zone){
  const bot={id:'patrol',slot:0,team:'blue',life:1,hp:100,skill:'veteran'};
  const bait={id:'bait',team:'red',hp:100,pose:[0,550,-4000,0,0,0,1,0,0,0]};
  const rows=new Map([[bot.id,bot],[bait.id,bait]]);
  flyBot(bot,rows,0,0,zone);
  bot.pose[2]=-950;
  for(let t=50;t<=22000;t+=50){
    bait.at=t;
    flyBot(bot,rows,.05,t,zone);
  }
  return bot;
}

test('control pilots return from outside the cylinder instead of chasing distant bait',()=>{
  const zone=createControl('lagoon');
  const defender=patrol(zone);
  assert.ok(Math.hypot(defender.pose[0],defender.pose[2])<zone.radius);
  assert.equal(defender.flight.returning,false);
  assert.equal(patrol().flight.focus,'bait');
});
