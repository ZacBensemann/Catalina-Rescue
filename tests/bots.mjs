import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaEvent, tickArena} from '../server/arena.mjs';

function open(settings) {
  const room = {hostId:'lead', players:new Map()};
  const lead = {
    id:room.hostId, name:'Lead',
    sendJson(msg) { room.error = msg.code; },
    sendRawText(raw) {
      const msg = JSON.parse(raw);
      if (msg.kind === 'arenaState') room.state = msg.data;
    }
  };
  room.players.set(lead.id, lead);
  arenaEvent(room, lead, 'arenaOpen', {map:'reach', ...settings}, 1000);
  return room;
}

test('A lone pilot can fight a moving FFA bot without creating a fake room member', () => {
  const room = open({enemies:1, enemySkill:'ace'});
  assert.equal(room.players.size, 1);
  assert.equal(room.state.rows.length, 2);
  const bot = room.state.rows.find(r => r.bot);
  assert.match(bot.name, /^AI \d+/);
  assert.equal(bot.skill, 'ace');
  assert.equal(bot.team, undefined);
  assert.equal(room.state.teams, undefined);
  tickArena(room, 1100);
  const pose = room.state.rows.find(r => r.id === bot.id).pose;
  assert.equal(pose.length, 10);
  assert.ok(pose.every(Number.isFinite));
  const exact = room.arena.rows.get(bot.id).pose;
  assert.notDeepEqual(pose, exact);
  pose.forEach((v,i) => assert.ok(Math.abs(v-exact[i]) <= (i>=3 && i<=6 ? .0000051 : .00501)));
  tickArena(room, 1200);
  assert.notDeepEqual(room.state.rows.find(r => r.id === bot.id).pose.slice(0,3), pose.slice(0,3));
  // A stationary pilot on the initial attack run should be downed by real AI fire.
  const lead = room.players.get(room.hostId);
  const {id, rows} = room.arena;
  const host = rows.get(lead.id);
  for (let now=3000; now<=5800 && host.hp; now+=50) {
    arenaEvent(room, lead, 'arenaPose', {id, life:host.life, pose:[0,550,-160,0,0,0,1,0,0,0]}, now);
    tickArena(room, now);
  }
  assert.equal(host.deaths, 1);
  assert.equal(rows.get(bot.id).kills, 1);
});

test('Invalid bot counts do not unlock solo play, and invalid skills fall back to veteran', () => {
  for (const enemies of [-1, 0, 1.5, '3', true, null, {}, [2]]) {
    const room = open({teams:true, allies:1, enemies});
    assert.equal(room.error, 'NOT_READY');
    assert.ok(!room.arena);
  }
  const room = open({teams:true, enemies:1, allies:1, enemySkill:'expert', allySkill:5});
  assert.deepEqual(room.state.rows.filter(r => r.bot).map(r => r.skill), ['veteran','veteran']);
});

test('Arriving humans replace bots at capacity, and vacated slots refill', () => {
  const room = open({teams:true, allies:99, enemies:99});
  function check() {
    const {rows} = room.state;
    assert.equal(rows.length, 16);
    assert.deepEqual(rows.map(r => r.slot).sort((a,b) => a-b), Array.from({length:16}, (_,i) => i));
    assert.equal(new Set(rows.map(r => r.id)).size, 16);
    assert.deepEqual(rows.filter(r => !r.bot).map(r => r.id).sort(), [...room.players.keys()].sort());
  }
  check();
  assert.equal(room.state.rows.filter(r => r.bot && r.team === 'blue').length, 8);
  for (let i=1; i<16; i++) {
    const id = 'wing'+i;
    room.players.set(id, {id, name:id, seat:'wingman', ready:true, sendRawText(){}});
    tickArena(room, 1000+50*i);
    check();
  }
  room.players.delete('wing4');
  tickArena(room, 1800);
  check();
  assert.equal(room.state.rows.filter(r => r.bot).length, 1);
});

test('A promoted host starts the next team battle on red ahead of older crew', () => {
  const room = open({teams:true, enemies:1});
  const crew = {id:'crew', name:'Crew', seat:'gunner', ready:true, sendRawText(){}};
  const next = {id:'next', name:'Next', seat:'wingman', ready:true, sendRawText(){}};
  room.players.set(crew.id, crew);
  room.players.set(next.id, next);
  tickArena(room, 1100);
  assert.equal(room.arena.rows.get(next.id).team, 'blue');
  room.players.delete(room.hostId);
  room.hostId = next.id;
  next.seat = 'pilot';
  tickArena(room, 1200);
  assert.equal(room.arena.rows.get(next.id).team, 'blue', 'migration keeps the ongoing match intact');
  arenaEvent(room, next, 'arenaStop', {}, 1300);
  crew.seat = 'wingman';
  arenaEvent(room, next, 'arenaOpen', {map:'reach', teams:true, allies:1, enemies:1}, 1400);
  assert.equal(room.arena.rows.get(next.id).team, 'red');
  assert.equal(room.arena.rows.get(crew.id).team, 'blue');
});

test('Team bots obey friendly fire, score kills and retain scores across respawns and rotation', () => {
  const room = open({teams:true, allies:1, enemies:1, allySkill:'cadet', enemySkill:'ace'});
  const {rows} = room.arena;
  const host = rows.get(room.hostId);
  assert.equal(host.team, 'red');
  const ally = [...rows.values()].find(r => r.bot && r.team === 'red');
  const enemy = [...rows.values()].find(r => r.bot && r.team === 'blue');
  assert.equal(ally.skill, 'cadet');
  assert.equal(enemy.skill, 'ace');
  tickArena(room, 3100);
  const life = enemy.life;
  // Put incoming rounds at the target to isolate scoring from AI aim randomness.
  function volley(shooter, target) {
    const [x,y,z] = target.pose;
    for (let n=0; n<8; n++) room.arena.bullets.push({
      owner:shooter.id, x,y,z, u:0,v:0,w:-1, start:3100, at:3100
    });
  }
  volley(host, ally);
  volley(ally, enemy);
  tickArena(room, 3101);
  assert.equal(ally.hp, 100);
  assert.equal(host.kills, 0);
  assert.equal(ally.kills, 1);
  assert.equal(enemy.deaths, 1);
  assert.deepEqual(room.state.teams, {red:1, blue:0});
  tickArena(room, 8100);
  assert.equal(enemy.hp, 0);
  tickArena(room, 8101);
  assert.equal(enemy.hp, 100);
  assert.notEqual(enemy.life, life);
  assert.equal(enemy.deaths, 1);
  assert.equal(enemy.team, 'blue');
  assert.deepEqual(room.state.teams, {red:1, blue:0});
  for (let i=1; i<16; i++) {
    const id = 'wing'+i;
    room.players.set(id, {id, name:id, seat:'wingman', ready:true, sendRawText(){}});
  }
  tickArena(room, 8200);
  assert.equal(room.state.rows.some(r => r.bot), false);
  room.players.delete('wing1');
  room.players.delete('wing2');
  tickArena(room, 8300);
  assert.equal(room.state.rows.find(r => r.id === ally.id).kills, 1);
  assert.equal(room.state.rows.find(r => r.id === enemy.id).deaths, 1);
  assert.deepEqual(room.state.teams, {red:1, blue:0});
});
