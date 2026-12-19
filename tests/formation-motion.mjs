import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks, stripTypeScriptTypes} from 'node:module';
import {Scene, Vector3} from 'three';

// Match Vite's module resolution and TypeScript constructor transform.
const hooks = registerHooks({
  resolve(name,ctx,next) {
    return next(name.startsWith('.') && !/\.[cm]?[jt]s$/.test(name) ? name+'.ts' : name,ctx);
  },
  load(url,ctx,next) {
    if (!url.endsWith('.ts')) return next(url,ctx);
    return {format:'module',shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})};
  },
});
const {MultiplayerClient, SnapshotBuffer, multiplayer} = await import('../src/net/MultiplayerClient.ts');
const {packWorldSnapshot,unpackWorldSnapshot} = await import('../src/net/MultiplayerProtocol.ts');
const {Formation} = await import('../src/game/Formation.ts');
const {FormationHold} = await import('../src/game/FormationHold.ts');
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

test('Relay stats persist during a hold but aim requires recent valid timing on this connection', t => {
  let time=100;
  t.mock.method(performance,'now',()=>time);
  const net=new MultiplayerClient();
  const pong=ms=>net.handle({t:'pong',ts:time-ms});
  net.setStatus('connected');
  assert.equal(net.aimRttMs,0);
  pong(50);
  assert.equal(net.aimRttMs,50);
  time+=2000;
  pong(100);
  assert.equal(net.aimRttMs,65);
  time+=4999;
  assert.equal(net.aimRttMs,65);
  time++;
  assert.equal(net.aimRttMs,0);
  assert.equal(net.rttMs,65);
  for(const ms of [NaN,Infinity,-1,0])pong(ms);
  assert.equal(net.aimRttMs,0);
  assert.equal(net.rttMs,65);
  pong(30);
  assert.equal(net.aimRttMs,30);
  time+=2000;
  pong(1500);
  assert.equal(net.aimRttMs,0);
  assert.ok(net.rttMs>30);
  time+=2000;
  pong(40);
  assert.equal(net.aimRttMs,40);
  net.disconnect();
  assert.equal(net.rttMs,0);
  assert.equal(net.aimRttMs,0);
  net.setStatus('connected');
  time+=2000;
  pong(120);
  assert.equal(net.aimRttMs,120);
});

test('A background tab waits for a new foreground ping before aiming', t => {
  let time=100;
  t.mock.method(performance,'now',()=>time);
  const net=new MultiplayerClient();
  const original=globalThis.document;
  const page=globalThis.document=new EventTarget();
  t.after(()=>{
    net.disconnect();
    if(original===undefined)delete globalThis.document;
    else globalThis.document=original;
  });
  const visibility=hidden=>{
    page.hidden=hidden;
    page.dispatchEvent(new Event('visibilitychange'));
  };
  net.setStatus('connected');
  net.startHeartbeat();
  time=2100;
  net.handle({t:'pong',ts:2000});
  assert.equal(net.aimRttMs,100);
  visibility(true);
  assert.equal(net.aimRttMs,0);
  time=4200;
  net.handle({t:'pong',ts:4000});
  assert.equal(net.aimRttMs,0);
  time=6200;
  visibility(false);
  net.handle({t:'pong',ts:6000});
  assert.equal(net.aimRttMs,0);
  time=8030;
  net.handle({t:'pong',ts:8000});
  assert.equal(net.aimRttMs,30);
});

test('A silent lead holds the wing at 800 ms until a matching fresh snapshot', () => {
  for(const mode of ['free','dogfight']){
    const hold=new FormationHold();
    hold.snapshot(mode,100);
    assert.equal(hold.message(mode,899),'');
    assert.match(hold.message(mode,900),/Waiting/);
    hold.announce(mode,false);
    assert.match(hold.message(mode,950),/Waiting/);
    hold.snapshot(mode,1000);
    assert.equal(hold.message(mode,1000),'');
  }
});

test('A joining wingman avoids live traffic but ignores stale poses and wrecks', t => {
  let now=1000;
  t.mock.method(performance,'now',()=>now);
  multiplayer._playerId='joining';
  multiplayer._room={hostId:'lead',players:[{id:'joining',seat:'wingman'},{id:'other',seat:'wingman'}]};
  t.after(()=>{multiplayer.resetRoomState();multiplayer._playerId=null;});
  const world=unpackWorldSnapshot(snap(0,[]));
  world.extra.sortie='free';
  const floor=()=>0;
  const spawn=()=>{
    const formation=new Formation(new Scene(),'free',0,new Vector3(),floor);
    const pilot={velocity:new Vector3(),reset(pos){this.pos=pos;}};
    formation.join(pilot,world,floor);
    return pilot.pos;
  };
  const empty=spawn();
  const occupy=hull=>multiplayer.handle({t:'wing',from:'other',flightId:7,n:'free',ts:now,
    s:[...empty.toArray(),0,0,0,1,0,0,0,1,hull,0],u:[]});
  occupy(1);
  now+=500;
  assert.ok(spawn().distanceTo(empty)>=45);
  now+=1;
  assert.deepEqual(spawn(),empty);
  occupy(0);
  assert.deepEqual(spawn(),empty);
  now+=50;
  occupy(1);
  assert.ok(spawn().distanceTo(empty)>=45);
});

test('Shared AI velocity and attitude follow IDs and hold steady through a late packet', t => {
  const {net,receive}=client(t);
  const packet=ts=>{
    const world=unpackWorldSnapshot(snap(ts,[]));
    const enemy={id:'fighter',kind:'fighter',pos:{x:ts/10,y:100,z:0},yaw:.25,hpRatio:1,
      vel:{x:ts?110:90,y:ts?6:2,z:-1.23},pitch:ts?.3:.1,bank:ts?-3:3};
    const boat={id:'boat',kind:'gunboat',pos:{x:10,y:0,z:0},yaw:0,hpRatio:1};
    world.enemies=ts?[boat,enemy]:[enemy,boat];
    return packWorldSnapshot(world,ts);
  };
  const first=packet(0);
  assert.deepEqual(first.e[0],['fighter',0,0,100,0,.25,1,90,2,-1.2,.1,3]);
  assert.deepEqual(first.e[1],['boat',1,10,0,0,0,1]);
  receive(first);
  receive(packet(50));
  const [boat,fighter]=net.getInterpolatedSnapshot(sampleAt(25)).enemies;
  assert.equal(boat.vel,undefined);
  assert.equal(fighter.pos.x,2.5);
  assert.deepEqual(fighter.vel,{x:100,y:4,z:-1.2});
  assert.equal(fighter.pitch,.2);
  assert.equal(fighter.bank,Math.PI);
  for(const time of [50,85,200]){
    const held=net.getInterpolatedSnapshot(sampleAt(time)).enemies[1];
    assert.equal(held.pos.x,5);
    assert.deepEqual(held.vel,{x:110,y:6,z:-1.2});
  }
});

test('A missing or incomplete velocity extension keeps the legacy position fallback', () => {
  const row=['f',0,5,100,0,.25,1];
  for(const suffix of [[],[20],[5,null,10],[0,NaN,4]]){
    const world=unpackWorldSnapshot({...snap(0,[]),e:[[...row,...suffix]]});
    assert.equal(world.enemies[0].vel,undefined);
    assert.deepEqual(packWorldSnapshot(world,0).e[0],row);
  }
});

test('Congestion drops replaceable arena poses while preserving shots and crashes', () => {
  const net=new MultiplayerClient();
  const sent=[];
  net._status='in_room';
  net._room={};
  net.ws={readyState:1,bufferedAmount:100000,send:raw=>sent.push(JSON.parse(raw).kind)};
  assert.equal(net.sendGameEvent('arenaPose'),false);
  net.ws.bufferedAmount=1200;
  assert.equal(net.sendGameEvent('arenaPose'),false);
  assert.equal(net.sendGameEvent('arenaShot'),true);
  assert.equal(net.sendGameEvent('arenaCrash'),true);
  net.ws.bufferedAmount=0;
  assert.equal(net.sendGameEvent('arenaPose'),true);
  assert.deepEqual(sent,['arenaShot','arenaCrash','arenaPose']);
});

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

test('Only sustained clean traffic trims the delay, gradually, and pauses reset it', () => {
  const buffer=new SnapshotBuffer((a,b,t)=>a+(b-a)*t,v=>v);
  for(let i=0;i<=70;i++){
    buffer.push(i*50,i*50+5,i);
    assert.equal(buffer.delayMs,83-Math.max(0,i-60)*2);
  }
  // A skipped packet breaks the streak. Allow ten arrivals for the margin to return.
  for(let i=72;i<=82;i++)buffer.push(i*50,i*50+5,i);
  assert.ok(buffer.delayMs>=83);
  for(let i=83;i<=160;i++)buffer.push(i*50,i*50+5,i);
  assert.ok(buffer.delayMs<64);
  buffer.push(9000,9005,180);
  assert.equal(buffer.delayMs,83);
  assert.equal(buffer.size,1);
});

// Replay 120 s of ordered WebSocket delivery at a virtual 60 fps. Use the
// sender timestamp as position so sample age measures actual displayed lag.
// AI holds between unbracketed packets, unlike the extrapolated lead aircraft.
function replay({base,jitter=0,spikeEvery=0,dropEvery=0,fps=60}){
  let seed=42,last=-1000,received=0,count=0;
  const packets=[];
  for(let frame=0;frame<120*fps;frame++){
    const sent=Math.round(frame*1000/fps);
    if(sent-last<48)continue;
    last=sent;
    count++;
    if(dropEvery && count%dropEvery===0)continue;
    seed=seed*16807%2147483647;
    const spike=spikeEvery && count%spikeEvery===0 ? 100 : 0;
    received=Math.max(received,sent+base+Math.round(seed/2147483647*jitter)+spike);
    packets.push({sent,received});
  }
  const buffer=new SnapshotBuffer((a,b,t)=>a+(b-a)*t,v=>v);
  let next=0,age=0,frames=0,held=0,prev=-1;
  for(let frame=0;frame<120*60;frame++){
    const now=11+frame*1000/60;
    while(next<packets.length && packets[next].received<=now){
      const {sent,received}=packets[next++];
      buffer.push(sent,received,sent);
    }
    const value=buffer.sample(now);
    if(now<=2000)continue;
    assert.ok(value!==null && value>=prev,'motion should never reverse');
    if(value===prev)held++;
    prev=value;
    frames++;
    age+=now-value;
  }
  return {age:age/frames,held:held/frames};
}

test('Clean LAN and WAN links reduce mean display age without frozen AI frames', () => {
  // Before trimming, these traces averaged 88, 132.6 and 157.6 ms.
  for(const [trace,limit] of [[{base:5},69],[{base:40,jitter:10},120],[{base:40,jitter:10,fps:30},145]]){
    const {age,held}=replay(trace);
    assert.ok(age<limit,`average age ${age} ms`);
    assert.equal(held,0);
  }
});

test('Jitter, repeated delivery stalls and skipped packets retain the normal buffer', () => {
  // Baseline age and held fractions for these traces without any delay trim.
  for(const [trace,baseline,maxHeld] of [
    [{base:60,jitter:45},185.34,0],
    [{base:40,jitter:10,spikeEvery:17},149.23,.05],
    [{base:40,jitter:10,dropEvery:20},136.55,0],
    [{base:40,jitter:10,dropEvery:50},134.17,0],
  ]){
    const {age,held}=replay(trace);
    assert.ok(Math.abs(age-baseline)<.1,`average age ${age} ms`);
    assert.ok(held<=maxHeld,`held ${held*100}% of frames`);
  }
});
