import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import {packWingmanState,packWorldSnapshot} from '../src/net/MultiplayerProtocol.ts';

// Use an isolated profile store. Observe real client messages without opening a socket.
const store = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: key => store.get(key) ?? null, setItem: (key,value) => store.set(key,value) },
});

// Match the Vite resolution and parameter-property transform used by crew-sight.mjs.
const hooks = registerHooks({
  resolve(name,ctx,next) {
    return next(name.startsWith('.') && !name.endsWith('.ts') && !name.endsWith('.mjs') ? name+'.ts' : name,ctx);
  },
  load(url,ctx,next) {
    if (!url.endsWith('/MultiplayerClient.ts')) return next(url,ctx);
    return { format:'module', shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'}) };
  },
});
const { MultiplayerClient } = await import('../src/net/MultiplayerClient.ts');
const { createProfile, selectProfile, renameProfile } = await import('../src/game/Profiles.ts');
hooks.deregister();

test('Alpine formation retains Cessna gear and chart-scale poses across interpolation and runway restarts',t=>{
  let clock=600;
  t.mock.method(performance,'now',()=>clock);
  const net=new MultiplayerClient();
  const turret={yaw:0,pitch:0,firing:false};
  function send(ts,extra,pos,gear){
    clock=600+ts;
    const pose={pos,gear,quat:{x:0,y:0,z:0,w:1},vel:{x:80,y:20,z:-80},throttle:.7,hull:1,flaps:0};
    net.handle(packWorldSnapshot({ship:pose,turret,tick:ts,extra,enemies:[],objectives:[],
      mission:{state:'playing',missionTime:ts/1000,score:0,rescued:0,defused:0,enemiesDestroyed:0}},ts));
    net.handle({...packWingmanState({name:'free',airframe:'rescue',flightId:extra.flightId,pose,turret},ts),from:'wing'});
  }
  const extra={sortie:'free',flightId:20,queenstown:true,alpineFlight:true,map:'lagoon',
    alpineModel:'cessna',alpineStart:'air',alpineSpawn:'bay'};
  send(0,extra,{x:23900,y:4100,z:-39900},1);
  send(50,extra,{x:23904,y:4101,z:-39904},1);
  const mid=600+net.worldBuffer.delayMs+25;
  const world=net.getInterpolatedSnapshot(mid);
  assert.deepEqual(world.extra,extra);
  assert.deepEqual(world.ship.pos,{x:23902,y:4100.5,z:-39902});
  assert.equal(world.ship.gear,1);
  assert.deepEqual(net.getInterpolatedWingmen(mid)[0].pose,world.ship);
  let flightId=extra.flightId;
  for(const alpineStart of ['runway','cold']){
    const launch={sortie:'free',flightId:++flightId,queenstown:true,alpineFlight:true,
      map:'lagoon',alpineModel:'spitfire',alpineStart};
    const pos={x:-787.9,y:48.5,z:167.47};
    send(clock-600+50,launch,pos,1);
    const fresh=net.getInterpolatedSnapshot(clock);
    assert.deepEqual(fresh.extra,launch);
    assert.deepEqual(fresh.ship.pos,pos);
    assert.deepEqual(net.getInterpolatedWingmen(clock)[0].pose,fresh.ship);
  }
  // Switching between alpine maps must replace the old world label and
  // position together. Keep the unnamed runway approach sparse on the wire.
  for(const [region,localSpawn,pos] of [
    ['wanaka','hawea',{x:1800,y:510,z:-15800}],
    ['milford','falls',{x:-5140,y:320,z:-7050}]
  ])for(const alpineSpawn of [localSpawn,'bay','peaks',undefined]){
    const launch={sortie:'free',flightId:++flightId,[region]:true,alpineFlight:true,
      map:'lagoon',alpineModel:'catalina',alpineStart:'air',...(alpineSpawn && {alpineSpawn})};
    send(clock-600+50,launch,pos,1);
    const fresh=net.getInterpolatedSnapshot(clock);
    assert.deepEqual(fresh.extra,launch);
    assert.deepEqual(fresh.ship.pos,pos);
    assert.deepEqual(net.getInterpolatedWingmen(clock)[0].pose,fresh.ship);
  }
});

test('Two local pilots sharing a room code and callsign keep separate scores across renames', async () => {
  const net = new MultiplayerClient();
  net.ensureConnected = async () => true;
  let sent, next = 0;
  net.send = request => {
    if (request.t === 'leave') return true;
    sent = request;
    const code = request.code;
    net.handle({ t:'welcome', id:'guest', code, scoreTicket:'mock-return-'+(++next) });
    net.handle({ t:'room', code, players:[] });
    return true;
  };
  async function join(expected,code='12345') {
    const pending = net.joinRoom(code,'Crew');
    assert.equal(net.joiningRoom,true);
    assert.ok(await pending);
    assert.equal(net.joiningRoom,false);
    assert.equal(sent.scoreTicket,expected);
    assert.equal(sent.arenaCodec,2);
    assert.equal(sent.queenstown,true);
    assert.equal(sent.wanaka,true);
    assert.equal(sent.wanakaBattle,true);
    assert.equal(sent.milford,true);
    assert.equal(sent.fjord,true);
    assert.equal(sent.alpineFlight,true);
    assert.equal(sent.alpineRescue,true);
    assert.deepEqual(Object.keys(sent).filter(k => k !== 'scoreTicket').sort(),['alpineFlight','alpineRescue','arenaCodec','code','fjord','milford','name','queenstown','t','v','wanaka','wanakaBattle']);
    assert.equal(sent.name,'Crew');
    net.leaveRoom();
  }
  await join(undefined);
  renameProfile('First pilot');
  await join('mock-return-1');
  const second = createProfile('Second pilot');
  await join(undefined);
  selectProfile('default');
  await join('mock-return-2');
  selectProfile(second.id);
  await join('mock-return-3');
  await join(undefined,'54321');
  for (const value of store.values()) assert.doesNotMatch(value,/mock-return-/);
});

test('A profile change during connection cancels the pending join and releases the lock', async () => {
  selectProfile('default');
  const net = new MultiplayerClient();
  net.ensureConnected = async () => true;
  net.send = () => assert.fail('A join must belong to the pilot who started it');
  const pending = net.joinRoom('12345','Crew');
  assert.equal(net.joiningRoom,true);
  createProfile('Third pilot');
  assert.equal(await pending,null);
  assert.equal(net.joiningRoom,false);
});
