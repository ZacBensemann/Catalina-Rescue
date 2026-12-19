import test from 'node:test';
import assert from 'node:assert/strict';
import { createControl, advanceControl } from '../server/control.mjs';
import { arenaEvent, tickArena } from '../server/arena.mjs';

function occupant(team, x, z) {
  return {team, hp:100, pose:[x,500,z]};
}

for (const map of ['lagoon', 'coral', 'spires', 'reach']) {
  test(map + ' previews each sector and rotates on the exact 30s boundary even when contested', () => {
    const zone = createControl(map, true);
    assert.equal(zone.rotating, true);
    const start = [zone.x,zone.z];
    const visited = new Set();
    for (let sector = 1; sector <= 3; sector++) {
      assert.equal(zone.sector, sector);
      assert.equal(zone.remaining, 30);
      visited.add([zone.x,zone.z].join(','));
      const next = [zone.nextX,zone.nextZ];
      assert.ok(Math.hypot(zone.nextX-zone.x, zone.nextZ-zone.z) > zone.radius);
      const rows = ['red','blue'].map(team => occupant(team,zone.x,zone.z));
      for (let i = 0; i < 299; i++) advanceControl(zone,rows,.1);
      advanceControl(zone,rows,.099);
      assert.equal(zone.status, 'contested');
      assert.equal(zone.sector, sector);
      assert.ok(zone.remaining > 0 && zone.remaining <= 1);
      advanceControl(zone,rows,.001);
      assert.deepEqual([zone.x,zone.z], next);
      assert.equal(zone.status, 'open');
      assert.deepEqual([zone.red,zone.blue], [0,0]);
    }
    assert.equal(visited.size, 3);
    assert.equal(zone.sector, 1);
    assert.deepEqual([zone.x,zone.z], start);
  });
}

test('a tick straddling the switch credits each team only its own half', () => {
  const zone = createControl('coral', true);
  const red = occupant('red',zone.x,zone.z);
  const blue = occupant('blue',zone.nextX,zone.nextZ);
  advanceControl(zone,[],0,29.95);
  advanceControl(zone,[red,{...red},blue],.1);
  assert.deepEqual([zone.red,zone.blue], [.05,.05]);
  assert.equal(zone.status, 'blue');
  advanceControl(zone,[red],.1);
  assert.equal(zone.status, 'open');
  assert.deepEqual([zone.red,zone.blue], [.05,.05]);
});

test('a win on the last millisecond of a sector ends scoring before the next one opens', () => {
  const zone = createControl('spires', true);
  const red = occupant('red',zone.x,zone.z);
  const blue = occupant('blue',zone.nextX,zone.nextZ);
  advanceControl(zone,[],0,29.999);
  zone.red = zone.blue = 59.999;
  assert.equal(advanceControl(zone,[red,blue],.1), 'red');
  assert.deepEqual([zone.red,zone.blue], [60,59.999]);
  assert.equal(advanceControl(zone,[blue],.1), 'red');
});

function open(options={}) {
  const room = {hostId:'lead', players:new Map()};
  function join(id, seat) {
    const pilot = {id, scoreId:id, name:id, seat, ready:true, sendRawText(raw) {
      const packet = JSON.parse(raw);
      if (packet.kind === 'arenaState') pilot.state = packet.data;
    }};
    room.players.set(id,pilot);
    return pilot;
  }
  const lead = join('lead','pilot'), rival = join('rival','wingman');
  arenaEvent(room,lead,'arenaOpen',{map:'reach',teams:true,control:true,rotating:true,...options},1000);
  function fly(player, now, x, z) {
    const {id,rows} = player.state;
    const {life} = rows.find(row=>row.id === player.id);
    arenaEvent(room,player,'arenaPose',{id,life,pose:[x,500,z,0,0,0,1,0,0,0]},now);
  }
  return {room, lead, rival, fly};
}

test('rotation requires team control and explicit opt-in, leaving the static wire format intact', () => {
  for (const options of [{teams:false},{control:false}]) {
    assert.equal(open(options).lead.state.zone, undefined);
  }
  for (const rotating of [undefined,false,'true',1]) {
    const {room,lead} = open({rotating});
    tickArena(room,61000);
    assert.deepEqual(lead.state.zone,
      {x:0,z:0,radius:800,ceiling:1500,red:0,blue:0,goal:60,status:'open'});
  }
});

test('spawn shields and stale poses cannot score, including a stale arrival in the next sector', () => {
  const {room,lead,rival,fly} = open();
  const {x,z,nextX,nextZ} = lead.state.zone;
  fly(lead,2000,x,z);
  tickArena(room,2000);
  assert.equal(lead.state.zone.red, 0);
  tickArena(room,3000);
  assert.equal(lead.state.zone.red, 0);
  fly(rival,30000,nextX,nextZ);
  tickArena(room,30000);
  tickArena(room,31100);
  assert.equal(lead.state.zone.sector, 2);
  assert.equal(lead.state.zone.status, 'open');
  assert.equal(lead.state.zone.blue, 0);
  fly(rival,31200,nextX,nextZ);
  tickArena(room,31200);
  assert.equal(lead.state.zone.blue, .1);
  assert.deepEqual(lead.state.zone, rival.state.zone);
});

test('a long relay pause advances wall time but only the latest 100 ms can score', () => {
  const {room,lead,rival,fly} = open();
  const {x,z,nextX,nextZ} = lead.state.zone;
  fly(lead,121050,x,z);
  fly(rival,121050,nextX,nextZ);
  tickArena(room,121050);
  assert.equal(lead.state.zone.sector, 2);
  assert.deepEqual([lead.state.zone.red,lead.state.zone.blue], [.05,.05]);
});

test('a timed tie enters overtime at the third sector and the new holder wins', () => {
  const {room,lead,rival,fly} = open({minutes:1});
  tickArena(room,61000);
  assert.deepEqual(lead.state.clock, {seconds:0,overtime:true});
  assert.equal(lead.state.zone.sector, 3);
  assert.equal(lead.state.winner, undefined);
  const {x,z} = lead.state.zone;
  fly(rival,61100,x,z);
  tickArena(room,61100);
  assert.equal(lead.state.winner, 'blue');
  assert.equal(rival.state.zone.blue, .1);
});

test('scores carry through sector changes, freeze on victory and reset for a new round', () => {
  const {room,lead,rival,fly} = open();
  const {id,zone:initial} = lead.state;
  tickArena(room,3000);
  for (let now = 3100; now <= 63000; now += 100) {
    const {x,z} = lead.state.zone;
    fly(lead,now,x,z);
    tickArena(room,now);
  }
  for (const pilot of [lead,rival]) {
    assert.equal(pilot.state.winner, 'red');
    assert.equal(pilot.state.zone.red, 60);
    assert.equal(pilot.state.zone.sector, 3);
    assert.deepEqual(pilot.state.teams, {red:0,blue:0});
  }
  const final = lead.state.zone;
  tickArena(room,95000);
  assert.deepEqual(lead.state.zone, final);
  arenaEvent(room,lead,'arenaRematch',{id,rotating:false},96000);
  assert.notEqual(rival.state.id, id);
  assert.equal(rival.state.winner, undefined);
  assert.deepEqual(rival.state.zone, initial);
  assert.deepEqual(lead.state.zone, initial);
});
