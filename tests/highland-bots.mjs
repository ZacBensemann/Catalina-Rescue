import test from 'node:test';
import assert from 'node:assert/strict';
import {flyBot} from '../server/bots.mjs';
import {createControl,advanceControl} from '../server/control.mjs';
import {highlands,highlandHeight} from '../server/highlands.mjs';

for(const map of ['fjord','rift']){
  const islands=highlands[map];
  test(map+' keeps the spawn ring and all three control orbits over water',()=>{
    const zone=createControl(map,true);
    const centres=new Set();
    for(let i=0;i<3;i++){
      centres.add([zone.x,zone.z].join(','));
      for(const island of islands){
        const range=Math.hypot(island.x-zone.x,island.z-zone.z);
        assert.ok(range>=zone.radius+1.06*island.r,`sector ${i+1}: ${range} m`);
      }
      const next=[zone.nextX,zone.nextZ];
      advanceControl(zone,[],.1,30);
      assert.deepEqual([zone.x,zone.z],next);
    }
    assert.equal(centres.size,3);
    assert.deepEqual([zone.x,zone.z],[0,0]);
  });

  test(map+' terrain respects the envelope used by the bot climb controller',()=>{
    assert.equal(islands.length,8);
    for(const island of islands){
      for(let i=-44;i<=44;i++)for(let j=-44;j<=44;j++){
        const x=i*island.r/40,z=j*island.r/40;
        const radius=Math.hypot(island.x+x,island.z+z);
        const height=highlandHeight(map,island,x,z);
        assert.ok(height<=Math.min(1650,300+.19*Math.max(0,radius-900))+.001);
      }
    }
  });

  test(map+' all skills pull out of a dive and clear each ridge on low pursuit',()=>{
    for(const skill of ['cadet','veteran','ace'])for(const island of islands){
      const radius=Math.hypot(island.x,island.z),u=island.x/radius,w=island.z/radius;
      const bot={id:'p',slot:0,life:1,hp:100,map,skill};
      const target={id:'q',slot:1,life:1,hp:100,at:0,
        pose:[u*(radius+1800),10,w*(radius+1800),0,0,0,1,0,0,0]};
      const rows=new Map([[bot.id,bot],[target.id,target]]);
      flyBot(bot,rows,0,0);
      bot.pose.splice(0,3,u*640,396,w*640);
      Object.assign(bot.flight,{yaw:Math.atan2(-u,-w),pitch:-.42,speed:79});
      let minimum=Infinity,progress=0;
      for(let now=100;now<=300000 && progress<radius+island.r;now+=100){
        target.at=now;
        flyBot(bot,rows,.1,now);
        const [x,y,z]=bot.pose;
        progress=x*u+z*w;
        for(const ridge of islands){
          const dx=x-ridge.x,dz=z-ridge.z;
          if(dx*dx+dz*dz>(1.06*ridge.r)**2)continue;
          minimum=Math.min(minimum,y-highlandHeight(map,ridge,dx,dz));
        }
      }
      assert.ok(progress>=radius && Number.isFinite(minimum) && minimum>=60,
        `${skill} at ${island.x},${island.z} flew ${progress} m with ${minimum} m clearance`);
    }
  });
}
