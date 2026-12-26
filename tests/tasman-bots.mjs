import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {flyBot} from '../server/bots.mjs';
import {createFlags} from '../server/flags.mjs';
import {createControl,reinforcement} from '../server/control.mjs';
import {coastalHeights} from '../src/world/CoastalHeights.ts';

const bytes=readFileSync(new URL('../public/tasman.bin',import.meta.url));
const grid=coastalHeights(new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2),601);
function ground(x,z){
  const u=(x+24000)/80,v=(z+40000)/80;
  const k=Math.floor(v)*601+Math.floor(u);
  // Bound both triangles including the apron and the runway feather.
  return Math.max(11,grid[k],grid[k+1],grid[k+601],grid[k+602]);
}

test('The Tasman climb envelope covers the real elevation grid with a lower approach over the bay',()=>{
  assert.equal(grid.length,601*801);
  for(let j=0;j<=800;j++)for(let i=0;i<=600;i++){
    const x=i*80-24000,z=j*80-40000,h=grid[j*601+i];
    if(h>Math.min(1486,11+Math.max(-.13*x,.03*x,.08*Math.abs(z)))){
      assert.fail('Uncovered terrain '+[x,z,h]);
    }
  }
});

const models=['catalina','corsair','mustang','zero','spitfire'];
const pilot=(slot,team)=>({slot,team,bot:true,id:'pilot-'+slot,life:1,at:0,shield:0,next:0,
  map:'lagoon',tasmanArena:true,hp:100,model:models[slot%models.length],skill:'veteran'});

test('All 16 solo and team slots spawn apart and clear of terrain including flag and reinforcement lanes',()=>{
  for(const mode of ['ffa','teams','flags','control']){
    const rows=new Map(),flags=mode==='flags'?createFlags('lagoon'):undefined;
    const zone=mode==='control'?createControl('lagoon',true):undefined;
    for(let i=0;i<16;i++){
      const bot=pilot(i,mode==='ffa'?undefined:i%2?'blue':'red');
      if(zone)bot.reinforce=reinforcement(zone,bot,rows,'lagoon');
      flyBot(bot,rows,0,0,zone,true,undefined,false,flags);
      const [x,y,z]=bot.pose;
      assert.ok(y-ground(x,z)>300);
      for(const {pose:p} of rows.values())assert.ok(Math.hypot(x-p[0],y-p[1],z-p[2])>100);
      rows.set(bot.id,bot);
    }
  }
});

function pursuit(team,model,skill,x,z,engines){
  const bot={...pilot(0,team),model,skill,engines};
  const length=Math.hypot(x,z),u=x/length,w=z/length;
  const target={id:'lead',team:team==='red'?'blue':'red',hp:100,at:0,
    pose:[x+2000*u,10,z+2000*w,0,0,0,1,0,0,0]};
  const rows=new Map([[bot.id,bot],[target.id,target]]);
  flyBot(bot,rows,0,0);
  bot.pose.splice(0,3,u*460,395,w*460);
  Object.assign(bot.flight,{yaw:Math.atan2(-u,-w),pitch:-.42,speed:79});
  let progress=0,minimum=Infinity,peak=0;
  for(let now=100;now<=360000 && progress<length;now+=100){
    target.at=now;
    flyBot(bot,rows,.1,now);
    const [px,y,pz]=bot.pose;
    progress=px*u+pz*w;
    minimum=Math.min(minimum,y-ground(px,pz));
    peak=Math.max(peak,y);
  }
  assert.ok(minimum>=80,'Clearance '+[model,skill,team,minimum]);
  return {reached:progress>=length,peak};
}

test('Low pursuit clears the west ranges and northwest ridges for all airframes, teams and skills',()=>{
  for(const team of ['red','blue',undefined])for(const skill of ['cadet','veteran','ace']){
    for(const model of models){
      assert.ok(pursuit(team,model,skill,-11360,0).reached);
      assert.ok(pursuit(team,model,skill,-7360,-15680).reached);
    }
  }
});

test('An open-water chase stays low, and a damaged Catalina abandons a low mountain pursuit',()=>{
  const bay=pursuit('blue','corsair','ace',6500,0);
  assert.ok(bay.reached && bay.peak<650);
  for(const engines of [[0,100],[100,0]]){
    assert.equal(pursuit('red','catalina','cadet',-11360,0,engines).reached,false);
  }
});
