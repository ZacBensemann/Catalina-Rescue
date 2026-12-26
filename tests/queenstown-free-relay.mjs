import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRelayServer} from '../server/relay.mjs';

const capable={queenstown:true,alpineFlight:true};
const plan={choice:'coop-queenstown',map:'queenstown',queenstown:true,selectable:false,wingMode:'locked'};
const flight={sortie:'free',map:'lagoon',...capable};
const evt=(kind,data={})=>({t:'evt',kind,data});
const snap=x=>({t:'snap',x});

async function setup(t){
  const server=createRelayServer({serveGame:(_,res)=>res.writeHead(404).end()});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const sockets=[];
  t.after(async()=>{
    await Promise.all(sockets.map(async ws=>{
      if(ws.readyState===WebSocket.CLOSED)return;
      const closed=once(ws,'close');
      ws.close();
      await closed;
    }));
    await new Promise(resolve=>server.close(resolve));
  });
  async function open(){
    const ws=new WebSocket('ws://127.0.0.1:'+server.address().port);
    sockets.push(ws);
    await once(ws,'open');
    const send=m=>ws.send(JSON.stringify(m));
    const wait=(type,match=()=>true)=>new Promise((resolve,reject)=>{
      const receive=e=>{
        const m=JSON.parse(e.data);
        if(m.t===type&&match(m))finish(null,m);
        else if(m.t==='error'||m.t==='closed')finish(Error(e.data));
      };
      const timer=setTimeout(()=>finish(Error('Missing '+type)),4000);
      function finish(err,m){
        clearTimeout(timer);
        ws.removeEventListener('message',receive);
        if(err)reject(err);else resolve(m);
      }
      ws.addEventListener('message',receive);
    });
    const request=(msg,...args)=>{
      const response=wait(...args);
      send(msg);
      return response;
    };
    return {send,wait,request};
  }
  const host=await open(),wing=await open();
  const {code}=await host.request({t:'host',mode:'wingman',...capable},'welcome');
  return {open,host,wing,join:{t:'join',code,...capable}};
}

test('Queenstown free flight blocks v110 room members without blocking Air Tag',async t=>{
  const {host,wing,join}=await setup(t);
  const blocked=host.wait('room',m=>m.players.length===2);
  await wing.request({...join,alpineFlight:undefined},'welcome');
  const state=await blocked;
  assert.equal(state.alpineFlightBlocked,true);
  assert.ok(!state.queenstownBlocked);
  assert.equal((await host.request(snap(flight),'error')).code,'NOT_READY');
  const tag={map:'lagoon',sortie:'free',nature:'tag',tasmanArena:true,queenstown:true};
  const first=wing.wait('snap');
  host.send(snap(tag));
  assert.deepEqual((await first).x,tag);
});

test('Queenstown validates locked plan and scenery markers before relaying to wingmen',async t=>{
  const {host,wing,join}=await setup(t);
  await wing.request(join,'welcome');
  const first=wing.wait('evt',m=>m.kind==='flightPlan');
  for(const patch of [{map:'lagoon'},{selectable:true},{wingMode:'free'},{queenstown:false}]){
    host.send(evt('flightPlan',{...plan,...patch}));
  }
  host.send(evt('flightPlan',plan));
  assert.deepEqual((await first).data,plan);
  const received=wing.wait('snap');
  for(const patch of [{nature:'tag'},{tasmanArena:true},{map:'queenstown'},{sortie:'rescue'},
    {queenstown:false},{alpineFlight:false}]){
    host.send(snap({...flight,...patch}));
  }
  host.send(snap(flight));
  assert.deepEqual((await received).x,flight);
});

test('Queenstown public preview, late join guard and lobby reset work with a lone host',async t=>{
  const {host,wing,join,open}=await setup(t);
  const visitor=await open();
  host.send(evt('flightPlan',plan));
  await host.request({t:'publish',listed:true},'room',m=>m.listed);
  async function browse(players,active){
    const {rooms}=await visitor.request({t:'browse'},'directory');
    const listing=rooms[0]?.listing;
    assert.deepEqual(rooms,[{listing,players,capacity:16,active,mode:'free',map:'queenstown'}]);
    return listing;
  }
  const listing=await browse(1,false);
  host.send(snap(flight));
  // An ordered response on the same socket confirms the launch was processed.
  await host.request({t:'browse'},'directory');
  await browse(1,true);
  const stale={t:'join',listing,queenstown:true};
  assert.equal((await visitor.request(stale,'error')).code,'NOT_READY');
  await wing.request(join,'welcome');
  const arrival=wing.wait('snap');
  host.send(snap(flight));
  assert.deepEqual((await arrival).x,flight);
  const back=wing.wait('evt',m=>m.kind==='returnToLobby');
  await host.request(evt('returnToLobby'),'evt',m=>m.kind==='returnToLobby');
  await back;
  await browse(2,false);
  await visitor.request(stale,'welcome');
});

test('end frames reach wings but close public entry until restart or lobby return',async t=>{
  const {host,wing,join,open}=await setup(t);
  const visitor=await open();
  await wing.request(join,'welcome');
  await host.request({t:'publish',listed:true},'room',m=>m.listed);
  const browse=async()=>(await visitor.request({t:'browse'},'directory')).rooms;
  async function frame(id,state){
    const packet={...snap({...flight,flightId:id}),m:[state,42,0,0,0,0]};
    const next=wing.wait('snap');
    host.send(packet);
    assert.deepEqual(await next,packet);
  }
  await frame(1,0);
  const [{listing}]=await browse();
  await frame(1,2);
  assert.deepEqual(await browse(),[]);
  assert.equal((await visitor.request({t:'join',listing,...capable},'error')).code,'ROOM_NOT_FOUND');
  assert.equal((await visitor.request({...join,alpineFlight:false},'error')).code,'NOT_READY');
  await frame(2,0);
  assert.deepEqual(await browse(),[{listing,players:2,capacity:16,active:true,mode:'free',map:'queenstown'}]);
  await frame(2,1);
  assert.deepEqual(await browse(),[]);
  await host.request(evt('returnToLobby'),'evt',m=>m.kind==='returnToLobby');
  assert.deepEqual(await browse(),[{listing,players:2,capacity:16,active:false}]);
});
