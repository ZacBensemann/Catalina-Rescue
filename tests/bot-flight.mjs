import test from 'node:test';
import assert from 'node:assert/strict';
import {Quaternion,Vector3} from 'three';
import {arenaPosition} from '../src/game/JoinPosition.ts';
import {flyBot} from '../server/bots.mjs';
import {arenaEvent,tickArena} from '../server/arena.mjs';

const pilot=(slot,skill='veteran')=>({id:'p'+slot,slot,skill,life:1,hp:100,at:0,shield:0,next:0});
const roster=(...rows)=>new Map(rows.map(r=>[r.id,r]));
const target=()=>({...pilot(1),pose:[0,550,60,0,0,0,1,0,0,0]});

test('AI waits for crossing wingmen without spending its burst or blocking on stale traffic',()=>{
  function encounter(override={}){
    const bot={...pilot(0,'ace'),team:'red'},foe={...target(),team:'blue'};
    const ally={...pilot(2),team:'red',pose:[-60,550,210,0,0,0,1,60,0,0],...override};
    const rows=roster(bot,foe,ally);
    flyBot(bot,rows,0,0);
    const shot=flyBot(bot,rows,0,300);
    return {bot,rows,shot,ally};
  }
  const {bot,rows,shot,ally}=encounter();
  assert.equal(shot,undefined);
  assert.equal(bot.flight.shots,0);
  ally.pose[7]=-60;
  assert.ok(flyBot(bot,rows,0,350));
  assert.equal(bot.flight.shots,1);
  assert.ok(encounter({at:-500}).shot);
  assert.ok(encounter({hp:0}).shot);
  assert.ok(encounter({pose:[0,550,-120,0,0,0,1,0,0,0]}).shot);
});

test('Arena wing hits slow bot roll and elevator damage limits pursuit pitch',()=>{
  function pursue(surfaces){
    const bot={...pilot(0),surfaces},foe=target(),rows=roster(bot,foe);
    flyBot(bot,rows,0,0);
    foe.pose.splice(0,3,bot.pose[0]+300,950,bot.pose[2]-300);
    for(let i=1;i<=16;i++){
      foe.at=i*50;
      flyBot(bot,rows,.05,foe.at);
      if(i===1)bot.initialRoll=Math.abs(bot.flight.roll);
    }
    return [bot.initialRoll,bot.flight.pitch];
  }
  const [roll,pitch]=pursue(undefined);
  assert.ok(roll>0 && pitch>0);
  assert.ok(pursue([70,0,0])[0]<roll);
  assert.ok(pursue([0,0,70])[1]<pitch);
});

test('A low chase clears the Pacific summits even when starting in a steep dive',()=>{
  // Highest vertices from PacificWorld.buildVolcanicIslands (89×89 per
  // island, rounded up in metres), plus the first high ridge out of the bay.
  for(const [map,x,z,height,runIn=360,altitude=396] of [
    ['lagoon',-175,-765,201],['spires',407,17,276],['coral',782,-206,37],
    ['reach',706,-1461,541,1023],['reach',-1957,-2850,608,360,780]
  ]){
    const bot={...pilot(0,'ace'),map},foe=target(),rows=roster(bot,foe);
    const radius=Math.hypot(x,z);
    // Chase an aircraft flying low beyond the peak. Approach the first
    // Storm Reach ridge from the bay and the tallest from a high dive.
    const start=radius-runIn;
    foe.pose.splice(0,3,x*(1+900/radius),10,z*(1+900/radius));
    flyBot(bot,rows,0,0);
    bot.pose.splice(0,3,x*start/radius,altitude,z*start/radius);
    Object.assign(bot.flight,{yaw:Math.atan2(-x,-z),pitch:-.42,speed:77});
    let clearance=Infinity;
    for(let now=100;now<=16000;now+=100){
      foe.at=now;
      flyBot(bot,rows,.1,now);
      if(Math.hypot(bot.pose[0]-x,bot.pose[2]-z)<35){
        clearance=Math.min(clearance,bot.pose[1]-height);
      }
    }
    assert.ok(Number.isFinite(clearance) && clearance>=60,map+' summit clearance '+clearance);
  }
});

test('Equal-skill wingmen break prolonged turning fights and re-engage over five minutes',()=>{
  for(const skill of ['cadet','veteran','ace']){
    // The host never sends a pose, leaving just two opposing bots in play.
    const host={id:'host',name:'Host',sendRawText(){}};
    const room={hostId:host.id,players:roster(host)};
    arenaEvent(room,host,'arenaOpen',{
      map:'lagoon',teams:true,allies:1,enemies:1,allySkill:skill,enemySkill:skill
    },0);
    const bots=room.arena.bots;
    let lastShot=0;
    for(let now=50;now<=300000;now+=50){
      tickArena(room,now);
      if(room.arena.bullets.length)lastShot=now;
      assert.ok(now-lastShot<90000,skill+' stopped engaging');
      for(const b of bots)if(b.hp)assert.ok(Math.hypot(b.pose[0],b.pose[2])<2500);
    }
    assert.ok(bots.some(b=>b.kills>0),skill+' never scored');
  }
});

test('All sixteen AI starts and respawns match human starts and keep nose aligned with velocity',()=>{
  const rows=roster(...Array.from({length:16},(_,i)=>pilot(i)));
  for(let now=0;now<=20000;now+=50){
    for(const bot of rows.values()){
      flyBot(bot,rows,now===0?0:.05,now);
      bot.at=now;
      const p=bot.pose;
      assert.ok(p.every(Number.isFinite));
      assert.ok(p[1]>300 && p[1]<1500);
      const q=new Quaternion().fromArray(p,3);
      assert.ok(Math.abs(q.length()-1)<1e-8);
      const v=new Vector3().fromArray(p,7);
      assert.ok(v.length()>55 && v.length()<80);
      assert.ok(new Vector3(0,0,-1).applyQuaternion(q).dot(v.normalize())>.99999);
      if(!now)assert.deepEqual(p.slice(0,3),arenaPosition(bot.slot).pos.toArray());
    }
  }
  for(const bot of rows.values()){
    bot.life++;
    flyBot(bot,rows,0,20050);
    assert.deepEqual(bot.pose.slice(0,3),arenaPosition(bot.slot).pos.toArray());
  }
});

test('AI skill increases reaction speed and burst volume, with normalised projectiles',()=>{
  const runs=['cadet','veteran','ace'].map(skill=>{
    const bot=pilot(0,skill),foe=target(),rows=roster(bot,foe),times=[];
    for(let now=0;now<=2000;now+=50){
      foe.at=now;
      const shot=flyBot(bot,rows,.05,now);
      if(!shot)continue;
      assert.deepEqual(shot.slice(0,3),bot.pose.slice(0,3));
      assert.ok(Math.abs(Math.hypot(...shot.slice(3))-1)<1e-8);
      if(times.length)assert.ok(now-times.at(-1)>=65);
      times.push(now);
    }
    return times;
  });
  const [cadet,veteran,ace]=runs;
  assert.ok(cadet[0]>veteran[0] && veteran[0]>ace[0]);
  assert.ok(cadet.length<veteran.length && veteran.length<ace.length);
});

test('AI holds fire for teammates, protected, stale, absent and downed opponents',()=>{
  for(const change of [{team:'red'},{shield:5000},{at:-1000},{pose:null},{hp:0}]){
    const bot={...pilot(0),team:'red'},foe={...target(),team:'blue',...change};
    const rows=roster(bot,foe);
    for(let now=0;now<2400;now+=50){
      if(!change.at)foe.at=now;
      assert.equal(flyBot(bot,rows,.05,now),undefined);
    }
  }
});

test('AI leads crossing aircraft and breaks away from an imminent friendly collision',()=>{
  const bot=pilot(0,'ace'),foe=target(),rows=roster(bot,foe);
  foe.pose[7]=45;
  let fired=false;
  for(let now=0;now<2000;now+=50){
    foe.at=now;
    foe.pose[0]=now*.045;
    const shot=flyBot(bot,rows,.05,now);
    if(shot){
      assert.ok(shot[3]>(foe.pose[0]-shot[0])/Math.hypot(foe.pose[0]-shot[0],foe.pose[2]-shot[2]));
      fired=true;
      break;
    }
  }
  assert.ok(fired);
  const wing=pilot(0),lead=target();
  wing.team=lead.team='blue';
  lead.pose[2]=255;
  lead.pose[9]=70;
  const pair=roster(wing,lead);
  for(let now=0;now<=800;now+=50){
    lead.at=now;
    lead.pose[2]+=3.5;
    assert.equal(flyBot(wing,pair,.05,now),undefined);
  }
  assert.ok(wing.pose[7]>0 && wing.pose[8]>0);
});
