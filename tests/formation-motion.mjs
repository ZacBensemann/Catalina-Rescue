import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks, stripTypeScriptTypes} from 'node:module';

// Match Vite's module resolution and TypeScript constructor transform.
const hooks = registerHooks({
  resolve(name,ctx,next) {
    return next(name.startsWith('.') && !name.endsWith('.ts') ? name+'.ts' : name,ctx);
  },
  load(url,ctx,next) {
    if (!url.endsWith('/MultiplayerClient.ts')) return next(url,ctx);
    return {format:'module',shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})};
  },
});
const {MultiplayerClient, SnapshotBuffer} = await import('../src/net/MultiplayerClient.ts');
hooks.deregister();

function client(t) {
  const net = new MultiplayerClient();
  let clock = 0;
  t.mock.method(performance, 'now', () => clock);
  return {net, receive(packet) {
    clock = packet.ts + 600; // Distinct sender and receiver clocks.
    net.handle(packet);
  }};
}

const pose = x => [x,100,0,0,0,0,1];
const snap = (ts,escorts,flightId=7) => ({
  t:'snap', ts, s:pose(ts/10), e:[], o:[], u:[], m:[0,0,ts],
  x:{flightId, escorts, escortHealth:[ts===0 ? 100 : 35]},
});
const sampleAt = ts => ts + 600 + 83; // 20 Hz with no jitter.

test('Escort position and shortest-path rotation follow the lead between packets', t => {
  const {net,receive} = client(t);
  const first = snap(0,[pose(20),pose(40)]);
  const second = snap(50,[[25,104,-8,0,-Math.SQRT1_2,0,-Math.SQRT1_2],pose(45)]);
  const originals = structuredClone([first,second]);
  receive(first);
  receive(second);
  for (const ms of [10,25,40]) {
    const world = net.getInterpolatedSnapshot(sampleAt(ms));
    const [escort,other] = world.extra.escorts;
    assert.equal(escort[0]-world.ship.pos.x,20);
    assert.equal(other[0]-world.ship.pos.x,40);
    assert.ok(Math.abs(escort[4]-Math.sin(Math.PI/4*ms/50)) < 1e-8);
    assert.ok(Math.abs(escort[6]-Math.cos(Math.PI/4*ms/50)) < 1e-8);
    if (ms===25) assert.deepEqual(escort.slice(0,3),[22.5,102,-4]);
    assert.deepEqual(world.extra.escortHealth,[35]);
    assert.equal(world.mission.score,50);
  }
  assert.deepEqual([first,second],originals);
  assert.deepEqual(net.getLatestSnapshot().extra,second.x);
  assert.deepEqual(net.getInterpolatedSnapshot(sampleAt(200)).extra,second.x);
});

test('Lost escorts, invalid rows and new flights cannot create cross-slot motion', t => {
  const {net,receive} = client(t);
  receive(snap(0,[pose(-300),pose(20)]));
  receive(snap(50,[pose(25)]));
  assert.deepEqual(net.getInterpolatedSnapshot(sampleAt(25)).extra.escorts,[pose(25)]);
  receive(snap(100,[[1,2,3]]));
  assert.deepEqual(net.getInterpolatedSnapshot(sampleAt(75)).extra.escorts,[[1,2,3]]);
  receive(snap(150,[pose(35)]));
  assert.deepEqual(net.getInterpolatedSnapshot(sampleAt(125)).extra.escorts,[pose(35)]);
  receive(snap(200,[pose(500)],8));
  assert.deepEqual(net.getInterpolatedSnapshot(sampleAt(175)).extra.escorts,[pose(500)]);
});

test('A sender pause resumes from the new position, with normal 20 Hz latency', t => {
  const {net,receive} = client(t);
  const wing = ts => ({t:'wing',ts,from:'pilot',flightId:7,s:pose(ts/10),u:[]});
  for (const ms of [0,50,100,5100]) {
    receive(snap(ms,[pose(ms/10+20)]));
    receive(wing(ms));
  }
  const check = (at,x) => {
    const world = net.getInterpolatedSnapshot(at);
    assert.equal(world.ship.pos.x,x);
    assert.equal(world.extra.escorts[0][0],x+20);
    assert.equal(net.getInterpolatedWingmen(at)[0].pose.pos.x,x);
  };
  check(5700,510);
  receive(snap(5150,[pose(535)]));
  receive(wing(5150));
  check(sampleAt(5125),512.5);
});

test('Ordinary jitter adapts, stale packets are ignored and reset clears old timing', () => {
  const buffer = new SnapshotBuffer((a,b,t)=>a+(b-a)*t, v=>v);
  buffer.push(0,100,1);
  buffer.push(100,225,2);
  assert.ok(buffer.delayMs>83);
  buffer.push(100,230,3);
  buffer.push(50,235,4);
  assert.equal(buffer.size,2);
  assert.equal(buffer.lastRecvMs,225);
  buffer.reset();
  assert.equal(buffer.lastRecvMs,-Infinity);
  assert.equal(buffer.delayMs,83);
  assert.equal(buffer.sample(300),null);
});
