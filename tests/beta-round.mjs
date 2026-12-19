import test from 'node:test';
import assert from 'node:assert/strict';
import { arenaEvent, settleArenaDeadline, tickArena } from '../server/arena.mjs';
import { LocalArena } from '../src/game/LocalArena.ts';

const start = 1_800_000_000_000;
function open(options={}, betaEndsAt=start+10000) {
  const room = {hostId:'host',players:new Map()};
  if (betaEndsAt !== null) room.betaEndsAt = betaEndsAt;
  function join(id) {
    const player = {
      id, name:id, scoreId:'score-'+id, ready:true, seat:id===room.hostId?'pilot':'wingman',
      errors:[],
      sendJson(msg) { player.errors.push(msg); },
      sendRawText(raw) {
        const packet = JSON.parse(raw);
        if (packet.kind==='arenaState') player.state = packet.data;
      }
    };
    room.players.set(id,player);
    return player;
  }
  const host = join('host'), wing = join('wing');
  const settings = {map:'coral',...options};
  const send = (kind, data, now) => arenaEvent(room,host,kind,data,now);
  send('arenaOpen',settings,start);
  const tick = now => tickArena(room,now);
  return {room,host,wing,join,send,tick,settings};
}

test('the room deadline counts down across late joins and awards the highest FFA score', () => {
  const {host,wing,room,tick,join} = open({},start+10001);
  assert.equal(host.state.betaSeconds,11);
  const late = join('late');
  tick(start+10000);
  for (const player of [host,wing,late]) {
    assert.equal(player.state.betaSeconds,1);
    assert.equal(player.state.winner,undefined);
  }
  const rows = room.arena.rows;
  rows.get(host.id).kills = 2;
  Object.assign(rows.get(wing.id),{kills:2,assists:1,deaths:4});
  tick(start+10001);
  for (const player of [host,wing,late]) {
    assert.equal(player.state.betaSeconds,0);
    assert.equal(player.state.betaEnded,true);
    assert.equal(player.state.winner,'ffa');
    assert.equal(player.state.winnerId,wing.id);
    assert.equal(player.state.winnerName,wing.name);
  }
});

test('a host drop between cutoff and tick preserves the FFA winner or tie exactly once', () => {
  for (const tied of [false,true]) {
    const {room,host,wing,tick} = open();
    const end = room.betaEndsAt;
    room.arena.rows.get(host.id).kills = 4;
    room.arena.rows.get(wing.id).kills = tied ? 4 : 0;
    tick(end-1);
    const live = wing.state;
    settleArenaDeadline(room,end-1);
    assert.equal(wing.state,live);
    settleArenaDeadline(room,end);
    const final = wing.state;
    assert.equal(final.betaSeconds,0);
    assert.equal(final.winner,tied ? 'draw' : 'ffa');
    assert.equal(final.winnerId,tied ? undefined : host.id);
    assert.equal(final.winnerName,tied ? undefined : host.name);
    assert.deepEqual(final.rows.map(r=>r.kills),[4,tied ? 4 : 0]);
    room.players.delete(host.id);
    room.hostId = wing.id;
    wing.seat = 'pilot';
    settleArenaDeadline(room,end+1);
    assert.equal(wing.state,final);
    tick(end+49);
    assert.equal(wing.state.rows.length,1);
    assert.equal(wing.state.winner,final.winner);
    assert.equal(wing.state.winnerId,final.winnerId);
    assert.equal(wing.state.winnerName,final.winnerName);
  }
});

test('FFA ties include zero scores and do not depend on deaths or arrival order', () => {
  for (const kills of [0,3]) {
    const {host,room,tick} = open();
    for (const row of room.arena.rows.values()) row.kills = kills;
    room.arena.rows.get('host').deaths = 5;
    tick(start+10000);
    assert.equal(host.state.winner,'draw');
    assert.equal(host.state.winnerId,undefined);
    assert.equal(host.state.winnerName,undefined);
    assert.equal(host.state.betaEnded,true);
  }
});

test('a bot can win an online FFA at the deadline', () => {
  const {host,room,tick} = open({enemies:1});
  const bot = room.arena.bots[0];
  bot.kills = 1;
  tick(start+10000);
  assert.equal(host.state.winner,'ffa');
  assert.equal(host.state.winnerId,bot.id);
  assert.equal(host.state.winnerName,bot.name);
});

test('a delayed relay tick can credit occupation only up to the exact cutoff', () => {
  const {host,room,send,tick} = open({teams:true,control:true});
  const end = room.betaEndsAt;
  tick(end-25);
  const {life} = room.arena.rows.get(host.id);
  send('arenaPose',{id:host.state.id,life,pose:[0,500,0,0,0,0,1,0,0,0]},end-20);
  tick(end+200);
  assert.equal(host.state.zone.red,.025);
  assert.equal(host.state.winner,'red');
  tick(end+5000);
  assert.equal(host.state.zone.red,.025);
});

test('team battles use team kills and both control variants use cumulative occupation', () => {
  for (const options of [{},{control:true},{control:true,rotating:true}]) {
    const {host,wing,room,tick} = open({teams:true,minutes:3,...options});
    room.arena.teams.red = 5;
    if (options.control) room.arena.zone.blue = .1;
    tick(start+10000);
    for (const player of [host,wing]) {
      assert.equal(player.state.winner,options.control?'blue':'red');
      assert.equal(player.state.winnerId,undefined);
      assert.equal(player.state.betaEnded,true);
      assert.equal(player.state.clock.overtime,false);
    }
  }
});

test('ties never extend the room deadline, including existing overtime and simultaneous expiry', () => {
  for (const duration of [10000,60000,61000]) {
    const {host,tick} = open({teams:true,minutes:1},start+duration);
    if (duration>60000) {
      tick(start+60000);
      assert.equal(host.state.clock.overtime,true);
    }
    tick(start+duration);
    assert.equal(host.state.betaEnded,true);
    assert.equal(host.state.winner,'draw');
    assert.equal(host.state.clock.overtime,false);
  }
});

test('late input cannot change the result before the next tick, reopen or rematch', () => {
  const {host,room,send,tick,settings} = open();
  const {id} = host.state;
  const {life} = room.arena.rows.get(host.id);
  send('arenaCrash',{id,life},room.betaEndsAt);
  tick(room.betaEndsAt+40);
  assert.equal(host.state.rows.find(row=>row.id===host.id).deaths,0);
  assert.equal(host.state.winner,'draw');
  send('arenaRematch',{id},room.betaEndsAt+50);
  send('arenaOpen',settings,room.betaEndsAt+60);
  assert.equal(host.errors.length,2);
  assert.ok(host.errors.every(msg=>msg.t==='error'));
  assert.equal(room.arena.id,id);
  tick(room.betaEndsAt+5000);
  assert.equal(host.state.winner,'draw');
  assert.equal(host.state.betaSeconds,0);
});

test('a room already out of time cannot launch a first match', () => {
  const {room,host} = open({},start);
  assert.ok(!room.arena);
  assert.equal(host.errors[0]?.t,'error');
});

test('a regular win stands, and a pre-deadline rematch inherits only the remaining time', () => {
  for (const rematch of [false,true]) {
    const {room,host,send,tick} = open({teams:true,minutes:1},start+90000);
    room.arena.teams.blue = 2;
    tick(start+60000);
    const {id} = host.state;
    assert.equal(host.state.winner,'blue');
    assert.equal(host.state.betaSeconds,30);
    assert.equal(host.state.betaEnded,undefined);
    if (rematch) {
      send('arenaRematch',{id},start+65000);
      assert.notEqual(host.state.id,id);
      assert.equal(host.state.betaSeconds,25);
      assert.equal(host.state.winner,undefined);
    }
    tick(start+90000);
    assert.equal(host.state.winner,rematch?'draw':'blue');
    assert.equal(host.state.betaEnded,rematch?true:undefined);
  }
});

test('ordinary online rooms and the offline referee never acquire a beta deadline from launch options', () => {
  const options = {map:'lagoon',teams:true,minutes:1,betaEndsAt:start+1};
  const {host,tick} = open(options,null);
  const ordinary = state => {
    assert.equal(state.betaSeconds,undefined);
    assert.equal(state.betaEnded,undefined);
    assert.equal(state.winner,undefined);
  };
  tick(start+3600000);
  ordinary(host.state);
  assert.equal(host.state.clock.overtime,true);
  let latest;
  const local = new LocalArena({...options,enemies:1}, state=>{latest=state;}, ()=>{});
  ordinary(local.initial);
  local.update(.05);
  ordinary(latest);
  local.dispose();
});
