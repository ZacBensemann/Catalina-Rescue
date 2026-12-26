import test from 'node:test';
import assert from 'node:assert/strict';
import {flyBot} from '../server/bots.mjs';
import {rescueGround} from '../server/rescue-ground.mjs';

const ground=(x,z)=>Math.max(0,rescueGround('queenstown',x,z));
const models=['catalina','zero','spitfire','corsair','mustang'];
function pilot(slot,skill='veteran',team){
  return {id:'bot'+slot,slot,team,bot:true,model:models[slot%5],skill,hp:100,life:1,
    at:0,shield:0,next:0,map:'lagoon',tasmanArena:true,queenstown:true};
}

test('Queenstown team and free-for-all starts keep the shared altitude and fire in close combat',()=>{
  for(const teams of [true,false]){
    const rows=new Map();
    for(let i=0;i<16;i++){
      const bot=pilot(i,'veteran',teams?(i%2?'red':'blue'):undefined);
      flyBot(bot,rows,0,0);
      const [x,y,z]=bot.pose;
      assert.equal(y,550);
      assert.ok(y-ground(x,z)>370);
      for(const {pose:p} of rows.values())assert.ok(Math.hypot(x-p[0],z-p[2])>100);
      rows.set(bot.id,bot);
    }
    let shots=0;
    for(let now=100;now<=45000;now+=100)for(const bot of rows.values()){
      bot.at=now;
      if(flyBot(bot,rows,.1,now,undefined,true))shots++;
      const [x,y,z]=bot.pose;
      assert.ok(y-ground(x,z)>80);
    }
    assert.ok(shots>0);
  }
});

test('Any relocated launch and respawn clears real Queenstown terrain',()=>{
  const bot=pilot(0),rows=new Map([[bot.id,bot]]);
  for(const [x,z] of [[5440,5600],[-9760,-1600],[0,-11680]]){
    assert.ok(ground(x,z)>900);
    bot.reinforce=[x,550,z,0];
    bot.life++;
    flyBot(bot,rows,0,0);
    assert.ok(bot.pose[1]-ground(x,z)>=379);
  }
});

// Begin diving away from the airfield. A low human target past the ridge
// must not induce a dive into rock or a permanent orbit inside the valley.
function chase(slot,skill,angle,engines){
  const bot=pilot(slot,skill,slot%2?'red':undefined);
  const u=Math.sin(angle),w=Math.cos(angle);
  bot.engines=engines;
  const target={id:'lead',team:'blue',hp:100,slot:15,at:0,
    pose:[12000*u,10,12000*w,0,0,0,1,0,0,0]};
  const rows=new Map([[bot.id,bot],[target.id,target]]);
  flyBot(bot,rows,0,0);
  bot.pose.splice(0,3,u*460,375,w*460);
  Object.assign(bot.flight,{yaw:Math.atan2(-u,-w),pitch:-.42,speed:79});
  let min=Infinity,peak=0,progress=0,deviation=0;
  for(let now=100;now<=300000 && progress<10000;now+=100){
    target.at=now;
    flyBot(bot,rows,.1,now);
    const [x,y,z]=bot.pose;
    progress=x*u+z*w;
    min=Math.min(min,y-ground(x,z));
    peak=Math.max(peak,y);
    deviation=Math.max(deviation,Math.abs(x*w-z*u));
  }
  return {min,peak,progress,deviation};
}

test('All skill levels and aircraft climb or divert around the ranges while keeping a low lake pursuit',()=>{
  for(const skill of ['cadet','veteran','ace'])for(let slot=0;slot<models.length;slot++){
    for(const angle of [Math.PI/4,Math.PI/2,-Math.PI/2,-Math.PI/4]){
      const {min,peak,progress,deviation}=chase(slot,skill,angle);
      const info=[models[slot],skill,angle,min,peak,progress,deviation].join(' ');
      assert.ok(min>=80 && progress>=10000,info);
      if(angle===Math.PI/4)assert.ok(peak>1300 && deviation>100,info);
    }
    const lake=chase(slot,skill,-Math.PI*3/8);
    assert.ok(lake.min>=80 && lake.peak<600 && lake.progress>=10000);
  }
});

test('A damaged Catalina diverts instead of attempting a full-power climb',()=>{
  for(const engines of [[0,100],[100,0]]){
    const race=chase(0,'cadet',Math.PI/4,engines);
    assert.ok(race.min>60 && race.deviation>300,JSON.stringify(race));
  }
});
