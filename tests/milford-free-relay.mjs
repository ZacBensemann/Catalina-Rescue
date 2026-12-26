import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRelayServer} from '../server/relay.mjs';

const capable={queenstown:true,wanaka:true,alpineFlight:true,milford:true};
const plan={choice:'coop-milford',map:'milford',milford:true,selectable:false,wingMode:'locked'};
const flight={sortie:'free',map:'lagoon',milford:true,alpineFlight:true,alpineSpawn:'falls',alpineModel:'catalina',alpineStart:'air'};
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

test('a pre-Milford peer blocks only the new region before launch',async t=>{
  const {host,wing,join}=await setup(t);
  const blocked=host.wait('room',m=>m.players.length===2);
  await wing.request({...join,milford:undefined},'welcome');
  const room=await blocked;
  assert.equal(room.milfordBlocked,true);
  assert.ok(!room.alpineFlightBlocked && !room.queenstownBlocked && !room.wanakaBlocked);
  const err=await host.request(snap(flight),'error');
  assert.equal(err.code,'NOT_READY');
  const fallback={map:'lagoon',sortie:'free',queenstown:true,alpineFlight:true};
  const next=wing.wait('snap');
  host.send(snap(fallback));
  assert.deepEqual((await next).x,fallback);
});

test('Milford requires a locked Free Flight plan and excludes mixed terrain, rescue and arena snapshots',async t=>{
  const {host,wing,join}=await setup(t);
  await wing.request(join,'welcome');
  const first=wing.wait('evt',m=>m.kind==='flightPlan');
  for(const patch of [{choice:'coop-alpine'},{wanaka:true},{map:'queenstown'},{milford:false},{queenstown:true},
    {tasmanArena:true},{selectable:true},{wingMode:'free'}]){
    host.send(evt('flightPlan',{...plan,...patch}));
  }
  host.send(evt('flightPlan',plan));
  assert.deepEqual((await first).data,plan);
  const rescue={phase:'search',practice:true,routeIndex:0};
  const received=wing.wait('snap');
  for(const patch of [{nature:'tag'},{tasmanArena:true},{map:'milford'},{sortie:'rescue'},
    {queenstown:true},{wanaka:true},{alpineRescue:rescue},{skydive:true},{duelist:true},
    {alpineSpawn:'hawea'},{alpineStart:'runway'},{alpineStart:'unknown'},
    {alpineStart:undefined,alpineSpawn:undefined},{alpineModel:undefined},{alpineModel:'unknown'},
    {alpineModel:['corsair']},{alpineStart:'cold',alpineSpawn:'bay'},
    {milfordQueue:4},{milfordQueue:16},{milfordQueue:5.5},{milfordQueue:'5'},
    {milford:false,wanaka:true,alpineSpawn:'bay',milfordQueue:5},
    {tasmanArena:true,nature:'tag',alpineFlight:undefined},{alpineFlight:false},{milford:false},
    {alpineSpawn:'abel'},{milford:false,queenstown:true}]){
    host.send(snap({...flight,...patch}));
  }
  host.send(snap(flight));
  assert.deepEqual((await received).x,flight);
  for(const alpineModel of ['cessna','mitchell','mustang','corsair','zero','spitfire']){
    const next=wing.wait('snap');
    host.send(snap({...flight,alpineModel}));
    assert.equal((await next).x.alpineModel,alpineModel);
  }
  for(const [alpineStart,spawn] of [['air','bay'],['air','peaks'],['air'],['runway'],['cold']]){
    const next=wing.wait('snap');
    const x={...flight,alpineStart,alpineSpawn:spawn,milfordQueue:alpineStart==='air'?15:5};
    if(!spawn)delete x.alpineSpawn;
    host.send(snap(x));
    assert.deepEqual((await next).x,x);
  }
});

test('Milford public preview, lone host, late access, debrief and lobby reset',async t=>{
  const {host,wing,join,open}=await setup(t);
  const visitor=await open();
  host.send(evt('flightPlan',plan));
  await host.request({t:'publish',listed:true},'room',m=>m.listed);
  const browse=async()=>(await visitor.request({t:'browse'},'directory')).rooms;
  const rooms=await browse();
  const listing=rooms[0].listing;
  const summary={listing,players:1,capacity:16,active:false,mode:'free',map:'milford'};
  assert.deepEqual(rooms,[summary]);
  host.send(snap(flight));
  await host.request({t:'browse'},'directory');
  assert.deepEqual(await browse(),[{...summary,active:true}]);
  const stale={t:'join',listing,queenstown:true,alpineFlight:true};
  assert.equal((await visitor.request(stale,'error')).code,'NOT_READY');
  assert.equal((await visitor.request({...join,alpineFlight:undefined},'error')).code,'NOT_READY');
  await wing.request({t:'join',listing,milford:true,alpineFlight:true},'welcome');
  const arrival=wing.wait('snap');
  host.send(snap(flight));
  assert.deepEqual((await arrival).x,flight);
  const end=wing.wait('snap');
  host.send({...snap(flight),m:[2,42,0,0,0,0]});
  await end;
  assert.deepEqual(await browse(),[]);
  assert.equal((await visitor.request({...stale,milford:true},'error')).code,'ROOM_NOT_FOUND');
  await host.request(evt('returnToLobby'),'evt',m=>m.kind==='returnToLobby');
  assert.deepEqual(await browse(),[{...summary,players:2}]);
  await visitor.request(stale,'welcome');
});
