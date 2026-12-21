import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaEvent,tickArena} from '../server/arena.mjs';

const kit={model:'spitfire',weapon:'autocannon'};
const alternate={model:'mustang',weapon:'heavy'};

function setup(settings={}){
  const host={id:'a',name:'Lead',sendRawText(){}};
  const pilot={id:'b',scoreId:'wing',name:'Wing',seat:'wingman',ready:true,sendRawText(){}};
  const room={hostId:host.id,players:new Map([[host.id,host],[pilot.id,pilot]])};
  let state;
  host.sendRawText=wire=>{
    const msg=JSON.parse(wire);
    if(msg.kind==='arenaState')state=msg.data;
  };
  arenaEvent(room,host,'arenaOpen',{map:'lagoon',manualRespawn:true,...settings},1000);
  const snapshot=()=>state.rows.find(r=>r.id===pilot.id);
  function send(kind,t,data={}){
    arenaEvent(room,pilot,kind,{id:state.id,life:snapshot().life,...data},t);
  }
  function step(t){tickArena(room,t);return snapshot();}
  function reconnect(t){
    room.players.delete(pilot.id);
    step(t);
    pilot.id+='2';
    room.players.set(pilot.id,pilot);
    return step(t+50);
  }
  return {room,host,pilot,send,step,reconnect,get state(){return state;}};
}

for(const teams of [true,false]){
  test((teams?'Team':'FFA')+' requires an explicit launch after the minimum wait, once per life',()=>{
    const battle=setup({teams});
    const {step,send}=battle;
    assert.equal(battle.state.manualRespawn,true);
    const first=step(1050);
    send('arenaRespawn',1100,kit);
    send('arenaCrash',2000);
    assert.equal(step(2000).seconds,3);
    send('arenaKit',2100,kit);
    send('arenaRespawn',4999,alternate);
    assert.equal(step(4999).seconds,1);
    assert.equal(step(5000).seconds,0);
    assert.equal(step(65500).hp,0);
    assert.equal(step(65550).nextModel,kit.model);
    for(const invalid of [{...kit,life:first.life+1},{...kit,id:'old'},{model:'zero'}, {weapon:'heavy'},
      {...kit,model:'mitchell'},{...kit,weapon:'invalid'},{}]){
      send('arenaRespawn',65600,invalid);
    }
    assert.equal(step(65700).hp,0);
    send('arenaRespawn',65701,alternate);
    send('arenaRespawn',65702,kit);
    send('arenaKit',65703,kit);
    const launched=step(65750);
    assert.equal(launched.hp,100);
    assert.notEqual(launched.life,first.life);
    assert.equal(launched.deaths,1);
    assert.equal(launched.model,alternate.model);
    assert.equal(launched.weapon,alternate.weapon);
    assert.equal(launched.nextModel,undefined);
    send('arenaCrash',67000);
    step(67050);
    send('arenaRespawn',70000,{...kit,life:first.life});
    assert.equal(step(70100).hp,0);
    send('arenaRespawn',70101,kit);
    assert.equal(step(70150).model,kit.model);
  });
}

test('A reconnect preserves draft, life and cooldown but discards any pending press',()=>{
  const {send,step,reconnect}=setup();
  send('arenaCrash',2000);
  const {life}=step(2000);
  send('arenaKit',2200,kit);
  const waiting=reconnect(3000);
  assert.equal(waiting.seconds,2);
  assert.equal(waiting.life,life);
  assert.equal(waiting.nextWeapon,kit.weapon);
  send('arenaRespawn',5000,alternate);
  const replacement=reconnect(5010);
  assert.equal(replacement.hp,0);
  assert.equal(replacement.life,life);
  assert.equal(replacement.nextModel,alternate.model);
  send('arenaKit',6200,kit);
  assert.equal(step(6250).nextModel,kit.model);
  send('arenaRespawn',6300,kit);
  assert.equal(step(6350).hp,100);
});

test('Manual matches keep bot auto-spawn and carry the rule into rematches',()=>{
  const battle=setup({teams:true,enemies:1});
  const {room,host,step}=battle;
  const bot=room.arena.bots[0];
  const first=bot.life;
  bot.hp=0;
  bot.back=6500;
  step(6499);
  assert.equal(bot.hp,0);
  step(6500);
  assert.ok(bot.hp && bot.life!==first);
  room.arena.winner='blue';
  arenaEvent(room,host,'arenaRematch',{id:battle.state.id},7000);
  assert.equal(battle.state.manualRespawn,true);
});

test('Older arena hosts keep automatic respawn at five seconds',()=>{
  const battle=setup({manualRespawn:undefined});
  const {step,send}=battle;
  assert.equal(battle.state.manualRespawn,undefined);
  send('arenaCrash',2000);
  assert.equal(step(2000).seconds,5);
  send('arenaRespawn',5500,kit);
  assert.equal(step(6999).hp,0);
  assert.equal(step(7000).model,'catalina');
});
