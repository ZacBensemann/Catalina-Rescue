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

for(const [map,spawn,pos] of [
  ['queenstown','peaks',{x:1700,y:1580,z:10300}],
  ['wanaka','hawea',{x:1800,y:510,z:-15800}],
  ['milford','falls',{x:-5140,y:320,z:-7050}]
])test(map+' public free flight accepts a late Cessna wingman without exposing the private flight plan',
  {timeout:5000},async t=>{
    const relay=createRelayServer({serveGame:(_,res)=>res.end()});
    relay.listen(0,'127.0.0.1');
    await once(relay,'listening');
    const host=new MultiplayerClient(),guest=new MultiplayerClient();
    t.after(()=>{guest.disconnect();host.disconnect();relay.close();});
    const url='ws://127.0.0.1:'+relay.address().port;
    for(const net of [host,guest])assert.ok(await net.connect(url));
    const initial=await host.hostRoom('Lead','wingman');
    const wait=(net,event,valid=()=>true)=>new Promise(resolve=>{
      const remove=net.on(event,row=>{if(valid(row)){remove();resolve(row);}});
    });
    const listed=wait(host,'room',room=>room.listed);
    assert.ok(host.sendGameEvent('flightPlan',{choice:'coop-'+map,map,[map]:true,
      wingMode:'locked',selectable:false,fields:{'nz-plane':'cessna','nz-start':spawn}}));
    assert.ok(host.setRoomListed(true));
    await listed;
    const [listing]=await guest.browseRooms();
    assert.deepEqual(listing,{listing:listing.listing,players:1,capacity:16,active:false,mode:'free',map});
    const turret={yaw:0,pitch:0,firing:false};
    const ship={pos,quat:{x:0,y:0,z:0,w:1},vel:{x:12,y:0,z:-50},
      throttle:.65,hull:1,flaps:0,gear:1};
    const extra={sortie:'free',map:'lagoon',flightId:81,[map]:true,alpineFlight:true,
      alpineModel:'cessna',alpineStart:'air',alpineSpawn:spawn};
    const snapshot={ship,turret,extra,enemies:[],objectives:[],
      mission:{state:'playing',missionTime:6,score:0,rescued:0,defused:0,enemiesDestroyed:0}};
    assert.equal(host.broadcastWorldSnapshot({...snapshot,extra:{sortie:'free'}},100),false);
    assert.ok(host.broadcastWorldSnapshot(snapshot,100));
    // Use the publish reply as a barrier before the directory request on another socket.
    const refreshed=wait(host,'room',room=>room.listed);
    assert.ok(host.setRoomListed(true));
    await refreshed;
    assert.deepEqual(await guest.browseRooms(),[{...listing,active:true}]);
    const roster=wait(host,'room',r=>r.players.length===2);
    const room=await guest.joinListing(listing.listing,'Wing');
    assert.equal(room.code,initial.code);
    assert.equal((await roster).alpineFlightBlocked,undefined);
    assert.equal(room.wanakaBlocked,undefined);
    assert.equal(room.wanakaBattleBlocked,undefined);
    assert.equal(room.milfordBlocked,undefined);
    assert.equal(room.fjordBlocked,undefined);
    const received=wait(guest,'snapshot');
    assert.ok(host.broadcastWorldSnapshot(snapshot,150));
    const world=await received;
    assert.deepEqual(world.extra,extra);
    assert.deepEqual(world.ship,ship);
    const reply=wait(host,'wingman');
    assert.ok(guest.sendWingmanState({flightId:81,name:'free',airframe:'rescue',pose:ship,turret}));
    assert.deepEqual((await reply).pose,ship);
    if(map==='milford'){
      const fjord={routeIndex:1,phase:'recon',seconds:360,point:0,score:0,lock:0,hunters:[]};
      const pursuit={...extra,flightId:82,alpineModel:'corsair',fjord};
      delete pursuit.alpineSpawn;
      const launched=wait(guest,'snapshot');
      assert.ok(host.broadcastWorldSnapshot({...snapshot,extra:pursuit},250));
      assert.deepEqual((await launched).extra,pursuit);
      assert.deepEqual(await guest.browseRooms(),[{...listing,players:2,active:true,mode:'fjord'}]);
    }
    if(map!=='queenstown')return;
    // Reuse both connections to verify that a rescue has a distinct public
    // identity while its private search route travels only to the wing.
    const rescue={...extra,flightId:82,alpineModel:'catalina',alpineSpawn:'bay',
      alpineRescue:{routeIndex:2,practice:false,phase:'search'}};
    const launched=wait(guest,'snapshot');
    assert.ok(host.broadcastWorldSnapshot({...snapshot,extra:rescue},250));
    assert.deepEqual((await launched).extra,rescue);
    assert.deepEqual(await guest.browseRooms(),[{...listing,players:2,active:true,mode:'alpine'}]);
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
  assert.deepEqual(messages[1],{t:'join',listing,name:'Crew',v:1,arenaCodec:2,queenstown:true,wanaka:true,wanakaBattle:true,milford:true,fjord:true,alpineFlight:true,alpineRescue:true});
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
