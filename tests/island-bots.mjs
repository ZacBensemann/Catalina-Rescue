import test from 'node:test';
import assert from 'node:assert/strict';
import {flyBot} from '../server/bots.mjs';
import {advanceControl,createControl} from '../server/control.mjs';

function patrol(skill, zone) {
  const bot={id:'patrol',slot:0,team:'blue',life:1,hp:100,skill};
  const rows=new Map([[bot.id,bot]]);
  flyBot(bot,rows,0,0,zone);
  return {bot,rows};
}

for(const skill of ['cadet','veteran','ace']){
  test(skill+' leaves the old island and captures the new one before the next rotation',()=>{
    const zone=createControl('lagoon',true);
    const {bot,rows}=patrol(skill,zone);
    const bait={id:'bait',team:'red',hp:100,pose:[0,550,-700,0,0,0,1,0,0,0]};
    rows.set(bait.id,bait);
    flyBot(bot,rows,0,0,zone);
    assert.equal(bot.flight.focus,bait.id);
    advanceControl(zone,[],30);
    for(let t=50;t<30000;t+=50){
      bait.at=t+30000;
      flyBot(bot,rows,.05,bait.at,zone);
      if(t===50){
        assert.equal(bot.flight.returning,true);
        assert.equal(bot.flight.focus,undefined);
      }
      advanceControl(zone,rows.values(),.05);
      if(zone.blue>0 && !bot.flight.returning)break;
    }
    assert.equal(zone.status,'blue');
    assert.ok(zone.blue>0);
    assert.equal(bot.flight.returning,false);
  });
}

test('an unopposed patrol flies the same circuit relative to each island',()=>{
  const fixed=createControl('lagoon');
  const moving=createControl('lagoon',true);
  for(const sector of [2,3]){
    advanceControl(moving,[],30);
    assert.equal(moving.sector,sector);
    const a=patrol('veteran',fixed), b=patrol('veteran',moving);
    b.bot.pose[0]+=moving.x;
    b.bot.pose[2]+=moving.z;
    for(let t=50;t<=25000;t+=50){
      flyBot(a.bot,a.rows,.05,t,fixed);
      flyBot(b.bot,b.rows,.05,t,moving);
      assert.ok(Math.abs(b.bot.pose[0]-moving.x-a.bot.pose[0])<1e-6);
      assert.ok(Math.abs(b.bot.pose[2]-moving.z-a.bot.pose[2])<1e-6);
    }
  }
});
