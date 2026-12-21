import test from 'node:test';
import assert from 'node:assert/strict';
import {flyBot} from '../server/bots.mjs';
import {contactPairs} from '../server/contacts.mjs';

const skills=['cadet','veteran','ace'];

// Establish a steady tail chase for 1.5 s, then break horizontally for
// one second or shed speed over 1.25 s. No pose jump or instant U-turn.
function chase(skill,{turn=.55,brake=0,distance=166,oncoming=false,newLife=false}={}){
  const bot={id:'hunter',slot:0,life:1,skill,hp:100,shield:0,next:0};
  const target={id:'runner',slot:1,life:1,hp:100,shield:0};
  const rows=new Map([[bot.id,bot],[target.id,target]]);
  const intruder={id:'intruder',slot:2,life:1,hp:100,shield:0};
  if(oncoming)rows.set(intruder.id,intruder);
  const path=[];
  let yaw=0,x=0,z=460-distance;
  for(let t=-1500;t<=4200;t+=50){
    const now=2000+t;
    const speed=70-brake*Math.max(0,Math.min(1,t/1250));
    if(t>0 && t<=1000)yaw+=turn*.05;
    const vx=-Math.sin(yaw)*speed,vz=-Math.cos(yaw)*speed;
    if(t>-1500){x+=.05*vx;z+=.05*vz;}
    target.pose=[x,550,z,0,Math.sin(yaw/2),0,Math.cos(yaw/2),vx,0,vz];
    bot.at=target.at=now;
    if(newLife && t===850)target.life++;
    if(oncoming){
      intruder.at=now;
      intruder.pose=[0,550,-290+(t+1500)*.072,0,1,0,0,0,0,72];
    }
    const shot=flyBot(bot,rows,t===-1500?0:.05,now,undefined,true);
    if(oncoming)assert.equal(contactPairs([bot,intruder],now).length,0);
    path.push({t,yaw:bot.flight.yaw,climb:bot.pose[8],shot:!!shot,
      committed:bot.flight.commitUntil>now,evading:bot.flight.evadeUntil>now});
  }
  return path;
}

function reaction(path){
  const committed=path.filter(frame=>frame.committed);
  assert.ok(committed.length,'close maneuver should throw the pursuer off');
  assert.ok(committed[0].t>0,'steady flight should not trigger a reaction');
  assert.ok(!committed.some(frame=>frame.shot),'no firing down an obsolete track');
  assert.ok(path.some(frame=>frame.shot && frame.t<0),'already shooting before break');
  return committed.length*50;
}

test('A sharp break to either side gives a larger opening against less experienced pilots',()=>{
  for(const turn of [-.55,.55]){
    const passes=skills.map(skill=>chase(skill,{turn}));
    const [cadet,veteran,ace]=passes.map(reaction);
    assert.ok(cadet>veteran && veteran>ace && ace>=100 && cadet<=1500);
    const headings=passes.map(path=>Math.sign(turn)*path.find(f=>f.t===1500).yaw);
    assert.ok(headings[0]<headings[1] && headings[1]<headings[2],headings.join(','));
    for(const path of passes)assert.ok(Math.sign(turn)*path.at(-1).yaw>.2,'turns back into pursuit');
  }
});

test('A defensive break at 280 m disrupts both cadet and veteran pursuit',()=>{
  const cadet=reaction(chase('cadet',{distance:280}));
  const veteran=reaction(chase('veteran',{distance:280}));
  assert.ok(cadet>veteran,'the veteran should recover sooner');
});

test('A braking target interrupts the burst but cannot keep the pursuer from re-engaging',()=>{
  for(const skill of skills){
    const path=chase(skill,{turn:0,brake:14});
    reaction(path);
    const end=path.findLast(f=>f.committed).t;
    assert.ok(path.some(f=>f.t>end && f.shot));
  }
});

test('Steady, gentle and long-range passes retain uninterrupted tracking',()=>{
  for(const skill of skills)for(const options of [{turn:0},{turn:.08},{distance:415}]){
    const path=chase(skill,options);
    assert.ok(!path.some(f=>f.committed));
    assert.ok(path.some(f=>f.shot && f.t>0));
  }
});

test('A head-on attacker takes priority during a cadet’s delayed reaction',()=>{
  const path=chase('cadet',{oncoming:true});
  assert.ok(path.some(f=>f.committed && f.t<1000));
  assert.ok(path.some(f=>f.evading && f.climb>0 && f.t<1550));
  assert.ok(!path.some(f=>f.evading && f.shot));
});

test('A replacement aircraft does not inherit the former target’s overshoot',()=>{
  const path=chase('cadet',{newLife:true});
  assert.ok(path.find(f=>f.t===800).committed);
  assert.ok(!path.find(f=>f.t===850).committed);
});

test('Open combat can chase above patrol altitude while control pilots stay low',()=>{
  const zone={x:0,z:460,radius:500,ceiling:2000};
  function altitude(start,zone){
    const bot={id:'hunter',slot:0,life:1,hp:100,skill:'ace',shield:0,next:0};
    const target={id:'runner',slot:1,hp:100,life:1,at:0,pose:[0,start+100,160,0,0,0,1,0,0,-70]};
    const rows=new Map([[bot.id,bot],[target.id,target]]);
    flyBot(bot,rows,0,0,zone);
    bot.pose[1]=start;
    bot.flight.returning=false;
    for(let t=50;t<=1000;t+=50){
      target.at=t;
      target.pose[2]-=3.5;
      flyBot(bot,rows,.05,t,zone);
    }
    return bot.pose[1];
  }
  assert.ok(altitude(1550)>1550);
  assert.ok(altitude(2450)>2450);
  assert.ok(altitude(2550)>2550);
  assert.ok(altitude(4950)>4950);
  assert.ok(altitude(5050)>5050);
  assert.ok(altitude(9950)>9950);
  assert.ok(altitude(10050)<10050);
  assert.ok(altitude(1550,zone)<1550);
});
