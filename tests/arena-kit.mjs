import test from 'node:test';
import assert from 'node:assert/strict';
import { arenaEvent, tickArena } from '../server/arena.mjs';
import { arenaWeapon } from '../server/weapons.mjs';
import { LocalArena } from '../src/game/LocalArena.ts';

const stock = {model:'catalina',weapon:'fifty_cal'};
const fighter = {model:'mustang',weapon:'autocannon'};

function battle(settings={}, flags={}) {
  const room = {hostId:'lead',players:new Map(),...flags};
  function join(id, scoreId=id) {
    const pilot = {id,scoreId,name:id,ready:true,seat:id===room.hostId?'pilot':'wingman',
      sendRawText(raw) {
        const msg = JSON.parse(raw);
        if (msg.kind==='arenaState') pilot.state = msg.data;
      }};
    room.players.set(id,pilot);
    return pilot;
  }
  const lead = join('lead'), wing = join('wing');
  arenaEvent(room,lead,'arenaOpen',{map:'reach',teams:true,...settings},1000);
  const tick = now => tickArena(room,now);
  const row = (pilot,viewer=lead) => viewer.state.rows.find(r=>r.id===pilot.id);
  function send(pilot,kind,now,data={}) {
    arenaEvent(room,pilot,kind,{id:lead.state.id,life:row(pilot).life,...data},now);
  }
  function switchAtSpawn(pilot,kit) {
    send(pilot,'arenaCrash',3100);
    tick(3150);
    send(pilot,'arenaKit',3200,kit);
    tick(8100);
  }
  return {lead,wing,room,join,tick,row,send,switchAtSpawn};
}

function checkKit(row,kit,next) {
  assert.deepEqual({model:row.model,weapon:row.weapon},kit);
  assert.equal(row.nextModel,next?.model);
  assert.equal(row.nextWeapon,next?.weapon);
}

test('online initial kit stays stock for human and AI aircraft even when launch options specify upgrades', () => {
  const {lead} = battle({...fighter,enemies:2,allies:1,localBoost:true,local:true});
  assert.equal(lead.state.rows.length,5);
  for (const row of lead.state.rows) checkKit(row,stock);
});

test('a pilot can queue a complete kit only during the current respawn and both seats see the change', () => {
  const {lead,wing,row,send,tick} = battle();
  const {life} = row(wing);
  send(wing,'arenaKit',3000,fighter);
  tick(3050);
  checkKit(row(wing),stock);
  send(wing,'arenaCrash',3100);
  tick(3150);
  for (const invalid of [
    {model:'zero'}, {weapon:'heavy'}, {...fighter,model:'mitchell'}, {...fighter,weapon:'flak'},
    {...fighter,life:life+1}, {...fighter,id:'old-match'},
  ]) send(wing,'arenaKit',3200,invalid);
  tick(3250);
  checkKit(row(wing),stock);
  send(wing,'arenaKit',3300,fighter);
  tick(8099);
  for (const viewer of [lead,wing]) {
    checkKit(row(wing,viewer),stock,fighter);
    checkKit(row(lead,viewer),stock);
  }
  // Even if no server tick has run yet, the selection period has ended.
  send(wing,'arenaKit',8100,{model:'spitfire',weapon:'heavy'});
  tick(8100);
  for (const viewer of [lead,wing]) {
    checkKit(row(wing,viewer),fighter);
    assert.notEqual(row(wing,viewer).life,life);
    assert.equal(row(wing,viewer).hp,100);
    assert.equal(row(wing,viewer).deaths,1);
  }
  send(wing,'arenaCrash',11000);
  tick(11050);
  send(wing,'arenaKit',11100,{...stock,life});
  tick(16000);
  checkKit(row(wing),fighter);
});

test('rejoining while down preserves queued changes and the original respawn deadline', () => {
  const {wing,room,row,join,send,tick} = battle();
  send(wing,'arenaCrash',3100);
  send(wing,'arenaKit',3200,fighter);
  room.players.delete(wing.id);
  tick(3300);
  const back = join('returning',wing.scoreId);
  tick(4200);
  checkKit(row(back),stock,fighter);
  assert.equal(row(back).hp,0);
  assert.equal(row(back).seconds,4);
  tick(8100);
  checkKit(row(back),fighter);
  room.players.delete(back.id);
  tick(8200);
  const again = join('again',wing.scoreId);
  tick(8300);
  checkKit(row(again),fighter);
});

for (const model of ['spitfire','mustang','zero','corsair']) {
  test(model + ' uses compact body-space sections without Catalina leaks or radial engine damage', () => {
    const {lead,wing,row,send,tick,switchAtSpawn} = battle();
    switchAtSpawn(wing,{...stock,model});
    let now = 10200;
    function shot(x,y,reverse=false,rear=false) {
      const sign = reverse ? -1 : 1;
      const dz = rear ? -sign : sign;
      send(wing,'arenaPose',now,{pose:[0,500,0,0,reverse?1:0,0,reverse?0:1,0,0,0]});
      send(lead,'arenaPose',now,{pose:[0,500,-30*dz,0,0,0,1,0,0,0]});
      send(lead,'arenaShot',now,{shot:[x*sign,500+y,-20*dz,0,0,dz]});
      tick(now+100);
      now += 150;
    }
    shot(9,3.24);
    shot(3.9,3.24);
    assert.equal(row(wing).hp,100);
    shot(5,0,true);
    assert.ok(row(wing).surfaces[1]>0);
    assert.equal(row(wing).surfaces[0],0);
    shot(0,0,false,true);
    assert.ok(row(wing).surfaces[2]>0);
    shot(0,0);
    assert.equal(row(lead).gunHits,3);
    assert.equal(row(wing).hp,100-3*arenaWeapon('fifty_cal').damage);
    for (const key of ['leak','flood','engines','fire']) assert.equal(row(wing)[key],undefined);
    const damaged = row(wing).hp;
    for (let i=0; i<=32; i++,now+=250) {
      send(wing,'arenaPose',now,{moored:true,onWater:true,pose:[0,1,0,0,0,0,1,0,0,0]});
      tick(now);
    }
    assert.equal(row(wing).hp,damaged,'fighters cannot use flying-boat repairs');
  });
}

// The relay tolerates short network jitter around the client cadence.
for (const [weapon,minimumMs] of [['fifty_cal',65],['autocannon',200],['heavy',325]]) {
  test(weapon + ' sets damage and cooldown from the spawned kit, ignoring shot overrides', () => {
    const {lead,wing,row,send,tick,switchAtSpawn} = battle({localBoost:true},{localBoost:true});
    switchAtSpawn(lead,{...stock,weapon});
    const {damage} = arenaWeapon(weapon);
    send(wing,'arenaPose',10200,{pose:[0,500,0,0,0,0,1,0,0,0]});
    send(lead,'arenaPose',10200,{pose:[0,500,15,0,0,0,1,0,0,0]});
    const fire = now => send(lead,'arenaShot',now,{shot:[0,500,0,0,0,-1],
      weapon:'heavy',damage:999,local:true,localBoost:true});
    fire(10200);
    tick(10201);
    assert.equal(row(wing).hp,100-damage);
    fire(10200+minimumMs-1);
    tick(10200+minimumMs-1);
    assert.equal(row(lead).gunHits,1);
    fire(10200+minimumMs);
    tick(10201+minimumMs);
    assert.equal(row(lead).gunHits,2);
    assert.equal(row(wing).hp,100-2*damage);
  });
}

for (const localBoost of [false,true]) {
  test('offline battle forwards the selected aircraft, gun and boost '+localBoost+' through respawn', t => {
    let state;
    const arena = new LocalArena({map:'coral',teams:false,enemies:1,...fighter,localBoost},
      snapshot=>{state=snapshot;}, ()=>{});
    t.after(()=>arena.dispose());
    state = arena.initial;
    const mine = () => state.rows.find(r=>r.id===arena.playerId);
    const enemy = () => state.rows.find(r=>r.bot);
    const send = (kind,data={}) => arena.send(kind,{id:state.id,life:mine().life,...data});
    checkKit(mine(),fighter);
    checkKit(enemy(),stock);
    send('arenaCrash');
    arena.update(.05);
    const next = {model:'zero',weapon:'heavy'};
    send('arenaKit',next);
    arena.update(.05);
    checkKit(mine(),fighter,next);
    for (let i=0; i<28; i++) arena.update(.25);
    checkKit(mine(),next);
    const [x,y,z] = enemy().pose;
    send('arenaPose',{pose:[x,y,z+15,0,0,0,1,0,0,0]});
    send('arenaShot',{shot:[x,y,z,0,0,-1]});
    arena.update(.05);
    assert.equal(mine().gunHits,1);
    assert.equal(enemy().hp,100-arenaWeapon(next.weapon,localBoost).damage);
  });
}

test('the offline pilot upgrade never increases enemy bot damage', t => {
  let state;
  const arena = new LocalArena({map:'reach',teams:false,enemies:1,enemySkill:'ace',localBoost:true},
    snapshot=>{state=snapshot;}, ()=>{});
  t.after(()=>arena.dispose());
  state = arena.initial;
  const own = () => state.rows.find(row=>row.id===arena.playerId);
  for (let i=0; i<180 && own().hp===100; i++) {
    arena.send('arenaPose',{id:state.id,life:own().life,pose:[0,550,0,0,0,0,1,0,0,0]});
    arena.update(.05);
  }
  const hits = state.rows.find(row=>row.bot).gunHits;
  assert.ok(hits>0);
  assert.equal(own().hp,100-hits*arenaWeapon(stock.weapon).damage);
});
