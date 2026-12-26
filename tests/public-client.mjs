import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
import {createRelayServer} from '../server/relay.mjs';
import {decodeMsg,encodeMsg} from '../src/net/MultiplayerProtocol.ts';
import {modeLabel} from '../src/game/FlightLabels.ts';

const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.\w+$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('/MultiplayerClient.ts'))return next(url,ctx);
    return {format:'module',shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})};
  },
});
const {MultiplayerClient}=await import('../src/net/MultiplayerClient.ts');
hooks.deregister();

const listing='a'.repeat(32);
const entry={listing,players:3,capacity:16,active:true,mode:'control',map:'reach'};
test('Coastal Strike has a separate flight log label from Breakwater and naval practice',()=>{
  const config={sortie:'free',enemyGunboats:3,coastalStrike:true};
  assert.equal(modeLabel(config),'Naval Practice');
  assert.equal(modeLabel({...config,breakwater:true}),'Coastal Strike');
  assert.equal(modeLabel({...config,breakwater:true,coastalStrike:false}),'Operation Breakwater');
});

test('The public directory and existing private list remain distinct on the wire',()=>{
  for(const message of [{t:'browse'},{t:'directory',rooms:[entry]},{t:'publish',listed:true},
    {t:'list'},{t:'rooms',rooms:[]},{t:'join',listing,name:'Pilot',v:1}]){
    assert.deepEqual(decodeMsg(encodeMsg(message)),message);
  }
});

test('A host can publish and unpublish, and a public join receives its first code only after acceptance',
  {timeout:5000},async t=>{
    const relay=createRelayServer({serveGame:(_,res)=>res.end()});
    relay.listen(0,'127.0.0.1');
    await once(relay,'listening');
    const host=new MultiplayerClient(),guest=new MultiplayerClient();
    t.after(()=>{guest.disconnect();host.disconnect();relay.close();});
    const url='ws://127.0.0.1:'+relay.address().port;
    for(const net of [host,guest])assert.equal(await net.connect(url),true);
    const initial=await host.hostRoom('Private','multi_crew');
    assert.equal(initial.listed,false);
    assert.deepEqual(await guest.browseRooms(),[]);
    async function publish(listed){
      const changed=new Promise(resolve=>{
        const off=host.on('room',r=>{if(r.listed===listed){off();resolve();}});
      });
      assert.equal(host.setRoomListed(listed),true);
      await changed;
    }
    await publish(true);
    const [first]=await guest.browseRooms();
    assert.match(first.listing,/^[0-9a-f]{32}$/);
    assert.deepEqual(first,{listing:first.listing,players:1,capacity:16,active:false});
    for(const [choice,mode] of [['coastal','coastal'],['coop-coastal','coastal'],['breakwater','breakwater']]){
      assert.ok(host.sendGameEvent('flightPlan',{choice,map:'lagoon',brief:'Private',fields:{'naval-count':mode}}));
      await publish(true);
      assert.deepEqual(await guest.browseRooms(),[{...first,mode,map:'lagoon'}]);
    }
    assert.equal(guest.roomCode,null);
    await publish(false);
    assert.equal(await guest.joinListing(first.listing,'Crew'),null);
    assert.equal(guest.roomCode,null);
    assert.equal(guest.joiningRoom,false);
    assert.equal(guest.scoreReturns.size,0);
    await publish(true);
    const [next]=await guest.browseRooms();
    assert.notEqual(next.listing,first.listing);
    const pending=guest.joinListing(next.listing,'Crew');
    assert.equal(guest.joiningRoom,true);
    assert.equal(await guest.joinRoom(initial.code,'Crew'),null);
    const accepted=await pending;
    assert.equal(accepted.code,initial.code);
    assert.equal(guest.roomCode,initial.code);
    assert.equal(guest.mySeat,'none');
    assert.equal(guest.setRoomListed(false),false);
    assert.equal(guest.scoreReturns.size,1);
    const scoreId=guest.players.find(p=>p.id===guest.playerId).scoreId;
    guest.leaveRoom();
    assert.ok(await guest.joinRoom(initial.code,'Crew'));
    assert.equal(guest.players.find(p=>p.id===guest.playerId).scoreId,scoreId);
  });

test('A listing request cannot carry an existing ticket, private code or profile ID',async()=>{
  const net=new MultiplayerClient();
  net.ensureConnected=async()=>true;
  const messages=[];
  net.send=request=>{
    if(request.t==='join'){
      messages.push(request);
      if(request.listing)net.handle({t:'error',message:'Expired',code:'ROOM_NOT_FOUND'});
      else {
        net.handle({t:'welcome',code:'12345',id:'guest',scoreTicket:'private'});
        net.handle({t:'room',code:'12345',players:[]});
      }
    }
    return true;
  };
  await net.joinRoom('12345','Crew');
  net.leaveRoom();
  assert.equal(await net.joinListing('12345','Crew'),null);
  assert.equal(await net.joinListing(listing,'Crew'),null);
  assert.deepEqual(messages[1],{t:'join',listing,name:'Crew',v:1,arenaCodec:2,queenstown:true});
  await net.joinRoom('12345','Crew');
  assert.equal(messages[2].scoreTicket,'private');
});

test('Search uses the existing socket, strips unexpected fields, and rejects failures instead of showing empty rooms',async()=>{
  const net=new MultiplayerClient({timeoutMs:25});
  await assert.rejects(net.browseRooms(),/connect/i);
  net._status='connected';
  net.send=packet=>{
    assert.deepEqual(packet,{t:'browse'});
    net.handle({t:'rooms',rooms:[{code:'12345'}]});
    net.handle({t:'directory',rooms:[{...entry,hostName:'Private',code:'12345',ticket:'secret'}]});
    return true;
  };
  assert.deepEqual(await net.browseRooms(),[entry]);
  for(const invalid of [null,[null],[{...entry,listing:'12345'}],[{...entry,players:20}]]){
    net.send=()=>{net.handle({t:'directory',rooms:invalid});return true;};
    await assert.rejects(net.browseRooms(),/Invalid/);
  }
  net.send=()=>{net.handle({t:'error',message:'No directory'});return true;};
  await assert.rejects(net.browseRooms(),/No directory/);
  net.send=()=>true;
  const first=net.browseRooms(), reopened=net.browseRooms();
  net.handle({t:'directory',rooms:[entry]});
  net.handle({t:'directory',rooms:[]});
  assert.deepEqual(await first,[entry]);
  assert.deepEqual(await reopened,[]);
  await assert.rejects(net.browseRooms(),/timed out/);
  const search=net.browseRooms();
  net.disconnect();
  await assert.rejects(search,/disconnected/);
  assert.equal(net.waiters.length,0);
});
