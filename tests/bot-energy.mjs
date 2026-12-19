import test from 'node:test';
import assert from 'node:assert/strict';
import {flyBot} from '../server/bots.mjs';

// Fly straight behind a moving target that maintains the requested angle.
function chase(skill) {
  const bot={id:'bot',slot:0,skill,hp:100,life:1,next:0};
  const target={id:'target',slot:1,hp:100,pose:[0,550,0,0,0,0,1,0,0,0]};
  const rows=new Map([[bot.id,bot],[target.id,target]]);
  let now=0;
  flyBot(bot,rows,0,now);
  return {bot, step(height) {
    target.pose[1]=bot.pose[1]+height;
    target.pose[2]=bot.pose[2]-400;
    target.at=now+=50;
    return flyBot(bot,rows,.05,now);
  }};
}

test('AI trades height for speed and retains dive momentum on levelling out',()=>{
  const speeds=[-200,0,200].map(height=>{
    const {bot,step}=chase('veteran');
    for(let i=0;i<50;i++)step(height);
    const speed=bot.flight.speed;
    for(let i=0;i<25;i++)step(0);
    assert.ok(Math.abs(bot.flight.pitch)<.001);
    return [speed,bot.flight.speed];
  });
  for(const i of [0,1]) {
    assert.ok(speeds[0][i]>speeds[1][i]);
    assert.ok(speeds[1][i]>speeds[2][i]);
  }
});

test('Experienced AI breaks off a steep pursuit earlier and rebuilds speed before firing',()=>{
  const times=['cadet','veteran','ace'].map(skill=>{
    const {bot,step}=chase(skill);
    let ticks=0;
    while(!bot.flight.recovering && ticks<220){step(400);ticks++;}
    assert.ok(bot.flight.recovering,skill);
    const low=bot.flight.speed;
    for(let i=0;i<200 && bot.flight.recovering;i++){
      const shot=step(0);
      if(bot.flight.recovering)assert.equal(shot,undefined);
    }
    assert.ok(!bot.flight.recovering && bot.flight.speed>=72 && bot.flight.speed>low);
    return ticks;
  });
  assert.ok(times[0]>times[1] && times[1]>times[2],times.join(','));
});

test('A slow AI still pulls up over Storm Reach and respawns without recovery state',()=>{
  const {bot,step}=chase('ace');
  bot.map='reach';
  bot.pose[0]=950;
  bot.pose[1]=640;
  bot.flight.speed=56;
  step(300);
  assert.ok(bot.flight.recovering && bot.flight.pitch>0);
  bot.life++;
  step(0);
  assert.ok(!bot.flight.recovering && bot.flight.speed>=72);
});
