import assert from 'node:assert/strict';
import test from 'node:test';
import {flyBot} from '../server/bots.mjs';
import {rescueGround} from '../server/rescue-ground.mjs';

// Surveyed summits, not island centres. On the volcanic maps the tallest
// mesh vertex can sit tens of metres away from the nominal peak.
const passes={
  spires:[407,17,270],
  reach:[-1957,-2850,600],
  rift:[3980,-6630,1570],
  fjord:[6740,3400,1540],
};

function pursue(map,skill,model){
  const [x,z,height]=passes[map];
  const distance=Math.hypot(x,z),u=x/distance,w=z/distance;
  const bot={id:'pursuer',bot:true,team:'red',slot:0,life:1,hp:100,model,map,skill};
  // A low pilot recedes over open water beyond the ridge. Keep the flight
  // aligned with the summit, including the bot's repeated extension cycles.
  const pilot={id:'pilot',team:'blue',life:1,hp:100,at:0,
    pose:[x+u*3000,45,z+w*3000,0,0,0,1,u*32,0,w*32]};
  const rows=new Map([[bot.id,bot],[pilot.id,pilot]]);
  flyBot(bot,rows,0,0);
  bot.pose.splice(0,3,-1800*u,395,-1800*w);
  Object.assign(bot.flight,{yaw:Math.atan2(-u,-w),pitch:-.42,speed:79});
  const wing=model==='catalina'?16:6;
  let progress=-1800,minimum=Infinity,highest=0,focused=0;
  for(let now=50;now<=240000 && progress<distance+800;now+=50){
    pilot.at=now;
    pilot.pose[0]+=.05*pilot.pose[7];
    pilot.pose[2]+=.05*pilot.pose[9];
    flyBot(bot,rows,.05,now);
    if(bot.flight.focus===pilot.id)focused++;
    const [px,y,pz]=bot.pose;
    progress=px*u+pz*w;
    const ground=Math.max(0,rescueGround(map,px,pz),rescueGround(map,px+w*wing,pz-u*wing),
      rescueGround(map,px-w*wing,pz+u*wing));
    highest=Math.max(highest,ground);
    minimum=Math.min(minimum,y-ground);
  }
  const context=`${map} ${skill} ${model}: peak ${highest.toFixed(1)} m, clearance ${minimum.toFixed(1)} m`;
  assert.ok(focused>=600 && progress>=distance+800,context+' (incomplete pursuit)');
  assert.ok(highest>=height,context+' (missed summit)');
  assert.ok(minimum>=60,context);
  return minimum;
}

for(const map of Object.keys(passes)){
  test(map+' clears the summit in a sustained diving pursuit at all skills',t=>{
    let minimum=Infinity;
    for(const skill of ['cadet','veteran','ace']){
      for(const model of ['catalina','corsair'])minimum=Math.min(minimum,pursue(map,skill,model));
    }
    t.diagnostic('Minimum clearance '+minimum.toFixed(1)+' m');
  });
}
