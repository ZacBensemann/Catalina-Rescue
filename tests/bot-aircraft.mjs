import test from 'node:test';
import assert from 'node:assert/strict';
import {flyBot} from '../server/bots.mjs';

const models=['catalina','zero','spitfire','corsair','mustang'];
function chase(model,skill='veteran'){
  const bot={id:'bot',life:1,slot:0,skill,model,hp:100};
  const foe={id:'target',life:1,slot:1,hp:100,pose:[0,550,-3600,0,0,0,1,0,0,0]};
  const rows=new Map([[bot.id,bot],[foe.id,foe]]);
  let now=0;
  function step(dt=.05){
    now+=dt*1000;
    foe.at=now;
    return flyBot(bot,rows,dt,now);
  }
  step(0);
  return {bot,foe,step};
}

test('unassigned model follows the original Catalina behaviour through a full pass',()=>{
  const a=chase(),b=chase('catalina');
  for(let i=0;i<400;i++){
    const x=150*Math.sin(i*.03);
    for(const {foe} of [a,b])foe.pose.splice(0,3,x,500,200-i*2);
    assert.deepEqual(a.step(),b.step());
    assert.deepEqual(a.bot.pose,b.bot.pose);
  }
});

test('fighters accelerate after a level spawn and trade speed for turn authority',()=>{
  const speeds=[],turns=[];
  for(const model of models){
    const {bot,foe,step}=chase(model);
    assert.deepEqual(bot.pose.slice(0,3),[0,550,460]);
    assert.equal(bot.flight.speed,72);
    for(let i=0;i<200;i++)step();
    speeds.push(bot.flight.speed);
    foe.pose.splice(0,3,2000,550,bot.pose[2]);
    for(let i=0;i<30;i++)step();
    turns.push(Math.abs(bot.flight.yaw));
    assert.ok(bot.pose.every(Number.isFinite));
  }
  assert.deepEqual(speeds,[...speeds].sort((a,b)=>a-b));
  assert.equal(new Set(speeds).size,models.length);
  assert.ok(speeds[0]<77 && speeds[4]>90 && speeds[4]<100);
  const [,zero,spitfire,corsair,mustang]=turns;
  assert.ok(zero>spitfire && spitfire>mustang && mustang>corsair);
});

test('crossing fire stays normalized and maintains the same ace intercept',()=>{
  function cross(model,skill){
    const {foe,step}=chase(model,skill);
    foe.pose.splice(0,3,0,550,80);
    foe.pose[7]=16;
    let shot;
    for(let i=0;i<20 && !shot;i++)shot=step();
    assert.ok(shot,model+' '+skill);
    assert.ok(Math.abs(Math.hypot(...shot.slice(3))-1)<1e-8);
    return shot[3];
  }
  const ace=models.map(model=>cross(model,'ace'));
  assert.ok(Math.max(...ace)-Math.min(...ace)<.001);
  assert.ok(cross('mustang','veteran')>cross('zero','veteran'));
});

test('every fighter recovers from a fast dive before reaching the highland slope',()=>{
  for(const model of models.slice(1)){
    const {bot,foe,step}=chase(model);
    bot.map='fjord';
    bot.pose.splice(0,3,0,396,-640);
    Object.assign(bot.flight,{pitch:-.42,speed:98});
    foe.pose.splice(0,3,0,10,-10000);
    for(let i=0;i<1200;i++){
      step(.1);
      const [x,y,z]=bot.pose;
      const radius=Math.hypot(x,z);
      if(radius>900)assert.ok(y>Math.min(1650,300+.19*(radius-900))+60,model);
    }
    assert.ok(bot.pose[1]>1650,model);
  }
});
