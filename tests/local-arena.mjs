import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { isBuiltin, registerHooks } from 'node:module';

// Exercise the browser's actual simulation without importing the Node relay
// or establishing a connection, even when a bot shoots or a round ends.
let requests = 0;
function offline() {
  requests++;
  throw new Error('Offline matches cannot use a network connection');
}
const {fetch, WebSocket} = globalThis;
globalThis.fetch = globalThis.WebSocket = offline;
after(() => {
  Object.assign(globalThis,{fetch, WebSocket});
  assert.equal(requests,0);
});
const hooks = registerHooks({
  resolve(name, context, next) {
    assert.ok(!isBuiltin(name), 'Browser arena imported '+name);
    return next(name,context);
  }
});
const {LocalArena} = await import('../src/game/LocalArena.ts');
hooks.deregister();

function open(t, options={}) {
  const tracers = [];
  let state, updates = 0;
  const arena = new LocalArena({map:'reach',enemies:1,teams:false,...options},
    snapshot => { state = snapshot; updates++; }, tracer => tracers.push(tracer));
  t.after(() => arena.dispose());
  assert.equal(updates,0);
  state = arena.initial;
  const own = () => state.rows.find(row => !row.bot);
  return {
    arena, tracers,
    get state() { return state; },
    get updates() { return updates; },
    get pilot() { return own(); },
    get bot() { return state.rows.find(row => row.bot); },
    send(kind, data={}) { arena.send(kind, {id:state.id, life:own().life, ...data}); },
    step(n=1) { for (let i=0; i<n; i++) arena.update(.05); },
  };
}

test('FFA contains just one human, ignores ally settings and moves opponents offline', t => {
  const game = open(t,{enemies:3,allies:6,enemySkill:'ace',minutes:1,killLimit:1});
  const {state} = game;
  assert.equal(state.map,'reach');
  assert.equal(state.teams,undefined);
  assert.equal(state.clock,undefined);
  assert.equal(state.killLimit,0);
  assert.equal(game.arena.playerId,'local-pilot');
  assert.deepEqual(state.rows.filter(row=>!row.bot).map(row=>row.id), [game.arena.playerId]);
  const bots = state.rows.filter(row=>row.bot);
  assert.equal(bots.length,3);
  assert.ok(bots.every(row=>!row.team && row.skill==='ace'));
  game.step(2);
  assert.equal(game.updates,2);
  assert.notDeepEqual(game.bot.pose,bots[0].pose);
  assert.equal(game.bot.pose.length,10);
  assert.ok(game.bot.pose.every(Number.isFinite));
  assert.deepEqual(game.arena.initial,state);
});

test('the 16-aircraft cap preserves team assignments, difficulty and selected rules', t => {
  const game = open(t,{map:'coral',teams:true,enemies:15,allies:15,enemySkill:'ace',allySkill:'cadet',
    collisions:true,control:true,rotating:true,minutes:3});
  const {rows,zone,teams,clock,collisions} = game.state;
  assert.equal(rows.length,16);
  assert.equal(new Set(rows.map(row=>row.slot)).size,16);
  assert.equal(new Set(rows.map(row=>row.id)).size,16);
  assert.equal(game.pilot.team,'red');
  assert.equal(rows.filter(r=>r.bot && r.team==='red' && r.skill==='cadet').length,7);
  assert.equal(rows.filter(r=>r.bot && r.team==='blue' && r.skill==='ace').length,8);
  assert.deepEqual(teams,{red:0,blue:0});
  assert.equal(zone.rotating,true);
  assert.equal(zone.sector,1);
  assert.equal(clock.seconds,180);
  assert.equal(collisions,true);
});

test('an empty opposing flight cannot start a solo arena', () => {
  assert.throws(()=>new LocalArena({map:'lagoon',teams:true,allies:1,enemies:0},()=>{},()=>{}));
});

test('reusing a pose buffer and changing a displayed snapshot cannot alter simulation state', t => {
  const game = open(t);
  const pose = [10,550,420,0,0,0,1,0,0,0];
  game.send('arenaPose',{pose});
  pose[0] = 99;
  game.step();
  assert.equal(game.pilot.pose[0],10);
  game.pilot.pose[0] = 88;
  game.pilot.kills = 10;
  game.step();
  assert.equal(game.pilot.pose[0],10);
  assert.equal(game.pilot.kills,0);
});

test('only simulated time advances the 20 Hz clock and a delayed frame cannot fast-forward a match', t => {
  const game = open(t,{teams:true,control:true,rotating:true,minutes:1});
  const {arena} = game;
  for (const dt of [0,-.05,NaN,Infinity]) arena.update(dt);
  arena.update(.025);
  assert.equal(game.updates,0);
  arena.update(.025);
  assert.equal(game.updates,1);
  const snapshot = structuredClone(game.state);
  for (let i=0; i<120; i++) arena.update(0);
  assert.deepEqual(game.state,snapshot);
  assert.equal(game.updates,1);
  arena.update(10);
  assert.equal(game.updates,6);
  assert.equal(game.state.zone.remaining,29.7);
  assert.equal(game.state.clock.seconds,60);
  game.step(14);
  assert.equal(game.state.clock.seconds,59);
});

test('crash, timed respawn and stale packets respect the active match and life', t => {
  const game = open(t);
  const {life} = game.pilot;
  game.send('arenaPose',{pose:[0,550,460,0,0,0,1,0,0,0]});
  game.send('arenaCrash');
  game.step();
  assert.equal(game.pilot.deaths,1);
  assert.equal(game.pilot.hp,0);
  assert.equal(game.state.wrecks[0][0],life);
  game.step(98);
  assert.equal(game.pilot.hp,0);
  game.step();
  assert.notEqual(game.pilot.life,life);
  assert.equal(game.pilot.hp,100);
  game.send('arenaCrash',{life});
  game.send('arenaCrash',{id:'previous-match'});
  game.send('arenaStop');
  game.step();
  assert.equal(game.pilot.hp,100);
  assert.equal(game.pilot.deaths,1);
});

test('direct hits score once, freeze final results and cannot leak into a fresh round', t => {
  const rules = {teams:true,killLimit:1};
  const game = open(t,rules);
  game.step(40);
  // Track the bot and fire from just behind it to isolate scoring from aim.
  for (let i=0; i<8; i++) {
    const [x,y,z] = game.bot.pose;
    game.send('arenaPose',{pose:[x,y,z+15,0,0,0,1,0,0,0]});
    game.send('arenaShot',{shot:[x,y,z,0,0,-1]});
    game.step(2);
  }
  assert.equal(game.pilot.gunHits,8);
  assert.equal(game.pilot.kills,1);
  assert.equal(game.bot.deaths,1);
  assert.equal(game.state.winner,'red');
  assert.deepEqual(game.state.teams,{red:1,blue:0});
  const {updates,state} = game;
  game.send('arenaCrash');
  game.step(100);
  assert.equal(game.updates,updates);
  const next = open(t,rules);
  assert.notEqual(next.state.id,state.id);
  assert.equal(next.state.winner,undefined);
  assert.equal(next.pilot.kills,0);
  assert.equal(next.pilot.gunHits,0);
});

test('bot fire produces tracers for the current match and disposal stops every callback', t => {
  const game = open(t,{enemySkill:'ace'});
  for (let i=0; i<120 && !game.tracers.length; i++) {
    game.send('arenaPose',{pose:[0,550,0,0,0,0,1,0,0,0]});
    game.step();
  }
  assert.ok(game.tracers.length);
  const {id,shot} = game.tracers[0];
  assert.equal(id,game.state.id);
  assert.equal(shot.length,6);
  assert.ok(shot.every(Number.isFinite));
  const {updates} = game, count = game.tracers.length;
  game.arena.dispose();
  game.send('arenaCrash');
  game.step(100);
  assert.equal(game.updates,updates);
  assert.equal(game.tracers.length,count);
});
