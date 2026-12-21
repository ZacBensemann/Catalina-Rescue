import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaEvent, tickArena} from '../server/arena.mjs';

function battle(settings = {}) {
  const room = {hostId:'lead', players:new Map()};
  function join(id, scoreId = id) {
    const player = {
      id, scoreId, name:id, seat:id === room.hostId ? 'pilot' : 'wingman', ready:true,
      sendJson(msg) { player.error = msg.code; },
      sendRawText(raw) {
        const msg = JSON.parse(raw);
        if (msg.kind === 'arenaState') player.state = msg.data;
      }
    };
    room.players.set(id, player);
    return player;
  }
  const lead = join('lead'), rival = join('rival'), wing = join('wing');
  const open = (now, options = settings) => arenaEvent(room, room.players.get(room.hostId),
    'arenaOpen', {map:'reach', teams:true, ...options}, now);
  open(1000);
  const row = p => p.state.rows.find(r => r.id === p.id);
  function send(p, kind, now, data = {}) {
    arenaEvent(room, p, kind, {id:p.state.id, life:row(p).life, ...data}, now);
  }
  // Cross 15 metres in 80 ms. Space the two firing positions apart so that
  // either shooter can finish the other pilot's attack even in free-for-all.
  function fire(shooter, target, now, count) {
    const x = shooter === wing ? 30 : 0;
    for (let n=0; n<count; n++, now+=100) {
      send(target, 'arenaPose', now, {pose:[x,550,-15,0,0,0,1,0,0,0]});
      send(shooter, 'arenaPose', now, {pose:[x,550,0,0,0,0,1,0,0,0]});
      send(shooter, 'arenaShot', now, {shot:[x,550,0,0,0,-1]});
      tickArena(room, now+80);
    }
  }
  return {room, lead, rival, wing, join, open, row, send, fire};
}

test('Repeated hits refresh one assist per teammate, never crediting the finisher or victim', () => {
  const {lead, rival, wing, fire, row} = battle();
  fire(wing, rival, 3000, 1);
  fire(wing, rival, 14000, 2);
  fire(lead, rival, 22000, 5);
  assert.equal(row(lead).kills, 1);
  assert.equal(row(wing).assists, 1);
  assert.equal(row(lead).assists, 0);
  assert.equal(row(rival).assists, 0);
  assert.deepEqual(lead.state.teams, {red:1, blue:0});
  assert.equal(lead.state.killLimit, 0);
  assert.equal(lead.state.winner, undefined);
});

test('Hits older than ten seconds and hits from a previous victim life earn no assists', () => {
  const {room, lead, rival, wing, row, fire, send} = battle();
  fire(wing, rival, 3000, 1);
  fire(lead, rival, 12401, 7); // last impact 10,001 ms after the helper's hit
  assert.equal(row(lead).kills, 1);
  assert.equal(row(wing).assists, 0);
  tickArena(room, 18100);
  fire(wing, rival, 20200, 1);
  send(rival, 'arenaCrash', 20300);
  tickArena(room, 25300);
  fire(lead, rival, 27300, 8);
  assert.equal(row(rival).deaths, 3);
  assert.equal(row(lead).kills, 2);
  assert.equal(row(wing).assists, 0);
});

test('Winning freezes combat and respawns across migration, late join and reconnect until a fresh battle', () => {
  const {room, lead, rival, wing, row, join, fire, send, open} = battle({killLimit:1});
  const blue = join('blue');
  tickArena(room, 1100);
  const id = lead.state.id;
  fire(wing, rival, 3000, 1);
  fire(lead, rival, 3100, 7);
  const life = row(rival).life;
  const final = p => {
    assert.equal(p.state.winner, 'red');
    assert.deepEqual(p.state.teams, {red:1, blue:0});
    assert.equal(p.state.id, id);
    assert.equal(row(rival).life, life);
    assert.equal(row(rival).hp, 0);
    assert.equal(row(rival).seconds, 0);
  };
  final(lead);
  send(lead, 'arenaCrash', 4000);
  fire(blue, lead, 4100, 8);
  tickArena(room, 11000);
  final(wing);
  assert.equal(row(lead).hp, 100);
  assert.equal(row(wing).assists, 1);
  room.players.delete(lead.id);
  room.hostId = rival.id;
  rival.seat = 'pilot';
  const late = join('late');
  tickArena(room, 11100);
  final(late);
  assert.equal(row(late).kills, 0);
  assert.equal(row(rival).team, 'blue');
  room.players.delete(wing.id);
  tickArena(room, 11200);
  const returningLead = join('lead2', lead.scoreId);
  const returningWing = join('wing2', wing.scoreId);
  tickArena(room, 11300);
  final(returningLead);
  final(returningWing);
  assert.equal(row(returningLead).kills, 1);
  assert.equal(row(returningWing).assists, 1);
  open(12000, {killLimit:3});
  assert.notEqual(rival.state.id, id);
  assert.equal(rival.state.winner, undefined);
  assert.equal(rival.state.killLimit, 3);
  assert.deepEqual(rival.state.teams, {red:0, blue:0});
  for (const r of rival.state.rows) assert.deepEqual([r.hp,r.kills,r.deaths,r.assists], [100,0,0,0]);
});

test('Only the host can rematch a completed battle using the same map, limits and AI', () => {
  const {room, lead, rival, wing, fire} = battle({
    killLimit:1, allies:1, enemies:2, allySkill:'cadet', enemySkill:'ace'
  });
  const {id} = lead.state;
  const roster = () => lead.state.rows.filter(r => r.bot).map(r => [r.team,r.skill]);
  const before = roster();
  arenaEvent(room, lead, 'arenaRematch', {id}, 1200);
  assert.equal(lead.state.id, id);
  fire(wing, rival, 3000, 1);
  fire(lead, rival, 3100, 7);
  assert.equal(lead.state.winner, 'red');
  arenaEvent(room, wing, 'arenaRematch', {id}, 4000);
  arenaEvent(room, lead, 'arenaRematch', {id:'stale'}, 4100);
  assert.equal(lead.state.id, id);
  arenaEvent(room, lead, 'arenaRematch', {id, map:'coral', killLimit:10, enemies:0}, 4200);
  assert.notEqual(lead.state.id, id);
  assert.equal(lead.state.map, 'reach');
  assert.equal(lead.state.killLimit, 1);
  assert.equal(lead.state.winner, undefined);
  assert.deepEqual(roster(), before);
  assert.deepEqual(lead.state.teams, {red:0, blue:0});
  for (const r of lead.state.rows) {
    assert.equal(room.arena.rows.get(r.id).assists,0);
    assert.deepEqual([r.hp,r.kills,r.deaths,r.assists], [100,0,0,r.bot ? undefined : 0]);
  }
});

test('A rematch without any remaining opponents keeps the final result', () => {
  const {room, lead, rival, wing, fire} = battle({killLimit:1});
  fire(lead, rival, 3000, 8);
  const {id} = lead.state;
  room.players.delete(rival.id);
  room.players.delete(wing.id);
  tickArena(room, 4000);
  arenaEvent(room, lead, 'arenaRematch', {id}, 4100);
  assert.equal(lead.error, 'NOT_READY');
  assert.equal(lead.state.id, id);
  assert.equal(lead.state.winner, 'red');
});

test('Team limits accept only lobby presets, and blue can win', () => {
  for (const killLimit of [0,1,3,5,10,20,30,50])
    assert.equal(battle({killLimit}).lead.state.killLimit, killLimit);
  for (const killLimit of [true,'1',-1,2,3.5,100])
    assert.equal(battle({killLimit}).lead.state.killLimit, 0);
  const {lead, rival, fire} = battle({killLimit:1});
  fire(rival, lead, 3000, 8);
  assert.equal(lead.state.winner, 'blue');
  assert.deepEqual(lead.state.teams, {red:0, blue:1});
});

test('Free-for-all ignores team limits and never grants team assists', () => {
  const {room, lead, rival, wing, fire, row} = battle({teams:false, killLimit:1});
  fire(wing, rival, 3000, 1);
  fire(lead, rival, 3100, 7);
  assert.equal(row(lead).kills, 1);
  assert.equal(row(wing).assists ?? 0, 0);
  assert.equal(lead.state.teams, undefined);
  assert.equal(lead.state.killLimit ?? 0, 0);
  assert.equal(lead.state.winner, undefined);
  tickArena(room, 8800);
  assert.equal(row(rival).hp, 100);
});
