import test from 'node:test';
import assert from 'node:assert/strict';
import {flyBot} from '../server/bots.mjs';
import {arenaEvent,tickArena} from '../server/arena.mjs';
import {arenaWeapons} from '../server/weapons.mjs';

const {speed,lifeSeconds}=arenaWeapons.fifty_cal;

function chase(range,closing=-95,model='mustang'){
  const bot={id:'ace',slot:0,skill:'ace',model:'mustang',bot:true,life:1,hp:100,next:0};
  const pilot={id:'pilot',slot:1,model,life:2,hp:100,at:0,
    pose:[0,550,460-range,0,0,0,1,0,0,closing]};
  const rows=new Map([[bot.id,bot],[pilot.id,pilot]]);
  flyBot(bot,rows,0,0);
  return {bot,pilot,step(now,dt=0){
    pilot.at=now;
    return flyBot(bot,rows,dt,now);
  }};
}

test('An ace stays in pursuit without wasting bursts beyond projectile reach',()=>{
  const {bot,pilot,step}=chase(630);
  for(let now=50;now<=4000;now+=50){
    pilot.pose[2]-=95*.05;
    assert.equal(step(now,.05),undefined);
    assert.equal(bot.flight.focus,pilot.id);
  }
  assert(bot.pose[2]<180);
  assert(bot.pose[2]-pilot.pose[2]<720,'still within ace engagement range');
  assert.equal(bot.flight.shots,0);
  pilot.pose[9]=-40;
  assert.ok(step(4050,.05),'fires on the first reachable tick');
});

test('Reach includes tail clearance and uses the muzzle after movement',()=>{
  const limit=(speed-95)*lifeSeconds;
  assert.ok(chase(480).step(250));
  assert.ok(chase(limit+4).step(250));
  assert.equal(chase(limit+7).step(250),undefined);
  assert.ok(chase(limit+7).step(250,.05));
  assert.ok(chase(limit+9,-95,'catalina').step(250));
  assert.equal(chase(limit+12,-95,'catalina').step(250),undefined);
});

test('Aircraft as fast as a round or faster can still meet it head-on',()=>{
  for(const closing of [speed,speed*2]){
    assert.ok(chase(480,closing).step(250));
    assert.equal(chase(480,-closing).step(250),undefined);
  }
});

test('The relay sweeps the final lifetime tick and expires the round immediately after',()=>{
  const host={id:'host',seat:'pilot',name:'Lead',sendRawText(){}};
  const wing={id:'wing',seat:'wingman',name:'Wing',ready:true,sendRawText(){}};
  const room={hostId:host.id,players:new Map([[host.id,host],[wing.id,wing]])};
  arenaEvent(room,host,'arenaOpen',{map:'lagoon',teams:true},1000);
  const {id,rows,bullets}=room.arena;
  const life=rows.get(host.id).life;
  arenaEvent(room,host,'arenaPose',{id,life,pose:[0,550,0,0,0,0,1,0,0,-70]},3100);
  arenaEvent(room,host,'arenaShot',{id,life,shot:[0,550,0,0,0,-1]},3100);
  const end=3100+lifeSeconds*1000;
  tickArena(room,end);
  assert.equal(bullets[0].z,-speed*lifeSeconds);
  tickArena(room,end+1);
  assert.equal(bullets.length,0);
});
