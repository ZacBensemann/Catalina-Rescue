import assert from 'node:assert/strict';
import test from 'node:test';
import {arenaEvent,tickArena} from '../server/arena.mjs';

function open(options,local=false){
  const host={id:'lead',name:'Lead',sendJson:error=>assert.fail(error.message),sendRawText(wire){
    const msg=JSON.parse(wire);
    if(msg.kind==='arenaState')room.state=msg.data;
  }};
  const room={local,hostId:host.id,players:new Map([[host.id,host]])};
  arenaEvent(room,host,'arenaOpen',{map:'fjord',enemies:3,...options},1000);
  return room;
}

function models(room,team){
  return room.state.rows.filter(r=>r.bot && r.team===team).map(r=>{
    assert.equal(r.weapon,'fifty_cal');
    assert.equal(room.arena.rows.get(r.id).model,r.model);
    return r.model;
  });
}

test('each side cycles its own valid aircraft in selection order, keeping skills and pilot kit separate',()=>{
  const room=open({teams:true,enemies:5,allies:3,enemySkill:'ace',allySkill:'cadet',
    enemyModels:['zero','mustang','zero',null,'mitchell','corsair'],allyModels:['spitfire','catalina'],
    model:'corsair',weapon:'heavy'},true);
  assert.deepEqual(models(room,'blue'),['zero','mustang','zero','corsair','zero']);
  assert.deepEqual(models(room,'red'),['spitfire','catalina','spitfire']);
  for(const row of room.state.rows){
    if(row.bot)assert.equal(row.skill,row.team==='blue'?'ace':'cadet');
    else assert.deepEqual([row.model,row.weapon],['corsair','heavy']);
  }
});

test('FFA ignores ally lists and falls back to Catalina for absent, malformed or empty enemy lists',()=>{
  for(const enemyModels of [undefined,null,'zero',{},[],['bad','cessna',1,['zero']]]){
    const room=open({enemyModels,allies:2,allyModels:['mustang']});
    assert.deepEqual(models(room),['catalina','catalina','catalina']);
  }
  assert.deepEqual(models(open({enemyModels:['zero','corsair']})),['zero','corsair','zero']);
});

test('a displaced bot reclaims its assigned model and flies the same type on respawn',()=>{
  const room=open({enemies:15,enemyModels:['spitfire','zero']});
  const bot=room.arena.bots.at(-1);
  const life=bot.life;
  const guest={id:'wing',seat:'wingman',ready:true,sendRawText(){}};
  room.players.set(guest.id,guest);
  tickArena(room,1050);
  assert.ok(!room.arena.rows.has(bot.id));
  room.players.delete(guest.id);
  tickArena(room,1100);
  assert.equal(models(room).length,15);
  assert.equal(room.arena.rows.get(bot.id).model,'spitfire');
  assert.notEqual(bot.life,life);
  const newLife=bot.life;
  bot.hp=0;
  bot.back=1200;
  tickArena(room,1200);
  assert.notEqual(bot.life,newLife);
  assert.equal(models(room).at(-1),'spitfire');
});

test('rematch reuses sanitized selections even after the original arrays change',()=>{
  const enemyModels=['corsair','mustang'],allyModels=['zero'];
  const room=open({teams:true,enemies:3,allies:1,killLimit:1,enemyModels,allyModels});
  const host=room.players.get(room.hostId);
  const {id,bots,bullets}=room.arena;
  enemyModels.reverse();
  allyModels[0]='spitfire';
  tickArena(room,3100);
  const [x,y,z]=bots[0].pose;
  for(let i=0;i<8;i++)bullets.push({owner:host.id,x,y,z,u:0,v:0,w:-1,start:3100,at:3100});
  tickArena(room,3101);
  assert.equal(room.state.winner,'red');
  arenaEvent(room,host,'arenaRematch',{id,enemyModels:['catalina'],allyModels:[]},3200);
  assert.notEqual(room.state.id,id);
  assert.deepEqual(models(room,'blue'),['corsair','mustang','corsair']);
  assert.deepEqual(models(room,'red'),['zero']);
});
