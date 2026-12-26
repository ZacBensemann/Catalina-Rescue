import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';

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
    assert.deepEqual(Object.keys(sent).filter(k => k !== 'scoreTicket').sort(),['arenaCodec','code','name','queenstown','t','v']);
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
