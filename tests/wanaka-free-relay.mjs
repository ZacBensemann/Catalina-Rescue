import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRelayServer} from '../server/relay.mjs';

const capable={queenstown:true,alpineFlight:true,wanaka:true};
const plan={choice:'coop-wanaka',map:'wanaka',wanaka:true,selectable:false,wingMode:'locked'};
const flight={sortie:'free',map:'lagoon',wanaka:true,alpineFlight:true,alpineSpawn:'hawea',alpineModel:'catalina',alpineStart:'air'};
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

test('a pre-Wānaka peer blocks only the new region before launch',async t=>{
  const {host,wing,join}=await setup(t);
  const blocked=host.wait('room',m=>m.players.length===2);
  await wing.request({...join,wanaka:undefined},'welcome');
  const room=await blocked;
  assert.equal(room.wanakaBlocked,true);
  assert.ok(!room.alpineFlightBlocked && !room.queenstownBlocked);
  const err=await host.request(snap(flight),'error');
  assert.equal(err.code,'NOT_READY');
  const fallback={map:'lagoon',sortie:'free',queenstown:true,alpineFlight:true};
  const next=wing.wait('snap');
  host.send(snap(fallback));
  assert.deepEqual((await next).x,fallback);
});

test('Wānaka requires a locked Free Flight plan and excludes mixed terrain, rescue and arena snapshots',async t=>{
  const {host,wing,join}=await setup(t);
  await wing.request(join,'welcome');
  const first=wing.wait('evt',m=>m.kind==='flightPlan');
  for(const patch of [{choice:'coop-alpine'},{map:'queenstown'},{wanaka:false},{queenstown:true},
    {tasmanArena:true},{selectable:true},{wingMode:'free'}]){
    host.send(evt('flightPlan',{...plan,...patch}));
  }
  host.send(evt('flightPlan',plan));
  assert.deepEqual((await first).data,plan);
  const rescue={phase:'search',practice:true,routeIndex:0};
  const received=wing.wait('snap');
  for(const patch of [{nature:'tag'},{tasmanArena:true},{map:'wanaka'},{sortie:'rescue'},
    {queenstown:true},{alpineRescue:rescue},{alpineFlight:false},{wanaka:false},
    {alpineSpawn:'abel'},{wanaka:false,queenstown:true}]){
    host.send(snap({...flight,...patch}));
  }
  host.send(snap(flight));
  assert.deepEqual((await received).x,flight);
  for(const spawn of ['bay','peaks',undefined]){
    const next=wing.wait('snap');
    host.send(snap({...flight,alpineSpawn:spawn}));
    assert.equal((await next).x.alpineSpawn,spawn);
  }
});

test('Wānaka public preview, lone host, late access, debrief and lobby reset',async t=>{
  const {host,wing,join,open}=await setup(t);
  const visitor=await open();
  host.send(evt('flightPlan',plan));
  await host.request({t:'publish',listed:true},'room',m=>m.listed);
  const browse=async()=>(await visitor.request({t:'browse'},'directory')).rooms;
  const rooms=await browse();
  const listing=rooms[0].listing;
  const summary={listing,players:1,capacity:16,active:false,mode:'free',map:'wanaka'};
  assert.deepEqual(rooms,[summary]);
  host.send(snap(flight));
  await host.request({t:'browse'},'directory');
  assert.deepEqual(await browse(),[{...summary,active:true}]);
  const stale={t:'join',listing,queenstown:true,alpineFlight:true};
  assert.equal((await visitor.request(stale,'error')).code,'NOT_READY');
  assert.equal((await visitor.request({...join,alpineFlight:undefined},'error')).code,'NOT_READY');
  await wing.request({t:'join',listing,wanaka:true,alpineFlight:true},'welcome');
  const arrival=wing.wait('snap');
  host.send(snap(flight));
  assert.deepEqual((await arrival).x,flight);
  const end=wing.wait('snap');
  host.send({...snap(flight),m:[2,42,0,0,0,0]});
  await end;
  assert.deepEqual(await browse(),[]);
  assert.equal((await visitor.request({...stale,wanaka:true},'error')).code,'ROOM_NOT_FOUND');
  await host.request(evt('returnToLobby'),'evt',m=>m.kind==='returnToLobby');
  assert.deepEqual(await browse(),[{...summary,players:2}]);
  await visitor.request(stale,'welcome');
});
