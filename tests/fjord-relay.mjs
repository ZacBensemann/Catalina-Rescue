import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRelayServer} from '../server/relay.mjs';

import {FjordPursuit} from '../src/game/FjordPursuit.ts';
import {fjordRoutes} from '../src/game/FjordRoutes.ts';
const capable={queenstown:true,wanaka:true,alpineFlight:true,milford:true,fjord:true};
const plan={choice:'coop-fjord',fjord:true,fields:{'fjord-route':'0','nz-plane':'corsair','nz-start':'air'},map:'milford',milford:true,selectable:false,wingMode:'locked'};
const flight={sortie:'free',map:'lagoon',milford:true,alpineFlight:true,alpineModel:'corsair',alpineStart:'air'};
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

const launch=(index=0)=>new FjordPursuit(index,()=>null);
function pass(pursuit,point){
  return pursuit.update(.1,[{...point,id:'lead',speed:86,onWater:false}],1);
}

test('A v118 wing blocks Pursuit without blocking Milford Free Flight',async t=>{
  const {host,wing,join}=await setup(t);
  const blocked=host.wait('room',m=>m.players.length===2);
  await wing.request({...join,fjord:undefined},'welcome');
  const room=await blocked;
  assert.equal(room.fjordBlocked,true);
  assert.ok(!room.milfordBlocked && !room.alpineFlightBlocked);
  const rejected=await host.request(snap({...flight,fjord:launch().snapshot()}),'error');
  assert.equal(rejected.code,'NOT_READY');
  assert.match(rejected.message,/Fjord Pursuit/);
  const next=wing.wait('snap');
  host.send(snap(flight));
  assert.deepEqual((await next).x,flight);
});

test('Only locked Milford Pursuit plans and air-start Corsair snapshots reach the wing',async t=>{
  const {host,wing,join}=await setup(t);
  await wing.request(join,'welcome');
  const first=wing.wait('evt',m=>m.kind==='flightPlan');
  for(const bad of [{choice:'coop-milford'},{milford:false},{fjord:false},{map:'fjord'},
      {selectable:true},{wingMode:'choice'},{wanaka:true},{tasmanArena:true},
      {fields:{...plan.fields,'nz-plane':'cessna'}},{fields:{...plan.fields,'fjord-route':'3'}}]){
    host.send(evt('flightPlan',{...plan,...bad}));
  }
  host.send(evt('flightPlan',plan));
  assert.deepEqual((await first).data,plan);
  const seen=wing.wait('snap');
  const fjord=launch().snapshot();
  for(const bad of [{alpineStart:'runway'},{alpineModel:'cessna'},{milfordQueue:5},{alpineSpawn:'falls'},
    {milford:false},{queenstown:true},{milford:false,wanaka:true},{tasmanArena:true},{alpineRescue:{}},
    {alpineFlight:false},{nature:'tag'},{fjord:null},{fjord:true},{fjord:{...fjord,routeIndex:3}},
    {fjord:{...fjord,phase:'pickup'}},{fjord:{...fjord,lock:2}},{fjord:{...fjord,hunters:[null]}}]){
    host.send(snap({...flight,fjord,...bad}));
  }
  host.send(snap({...flight,fjord}));
  assert.deepEqual((await seen).x,{...flight,fjord});
});

test('Pursuit directory shows mode only, admits capable late pilots and closes on either outcome',async t=>{
  const {host,wing,join,open}=await setup(t);
  const visitor=await open();
  host.send(evt('flightPlan',plan));
  await host.request({t:'publish',listed:true},'room',m=>m.listed);
  const browse=async()=>(await visitor.request({t:'browse'},'directory')).rooms;
  const rooms=await browse(),listing=rooms[0].listing;
  const summary={listing,players:1,capacity:16,active:false,mode:'fjord',map:'milford'};
  assert.deepEqual(rooms,[summary]);
  const mission=launch();
  const [boat,...points]=fjordRoutes[0].points;
  const escape=pass(mission,boat);
  assert.equal(escape.phase,'escape');
  host.send(snap({...flight,fjord:escape}));
  await host.request({t:'browse'},'directory');
  assert.deepEqual(await browse(),[{...summary,active:true}]);
  const stale={t:'join',listing,milford:true,alpineFlight:true};
  for(const key of ['milford','alpineFlight','fjord']){
    assert.equal((await visitor.request({...join,[key]:undefined},'error')).code,'NOT_READY');
  }
  assert.equal((await visitor.request(stale,'error')).code,'NOT_READY');
  await wing.request({...stale,fjord:true},'welcome');
  async function share(fjord){
    const next=wing.wait('snap');
    host.send(snap({...flight,fjord}));
    assert.deepEqual((await next).x.fjord,JSON.parse(JSON.stringify(fjord)));
  }
  await share(escape);
  for(const point of points)pass(mission,point);
  const safe=mission.snapshot();
  assert.equal(safe.phase,'safe');
  await share(safe);
  assert.deepEqual(await browse(),[]);
  assert.equal((await visitor.request({...stale,fjord:true},'error')).code,'ROOM_NOT_FOUND');
  const second=launch(2);
  await share(second.snapshot());
  assert.deepEqual(await browse(),[{...summary,players:2,active:true}]);
  const lost=second.update(360,[],1);
  assert.equal(lost.phase,'lost');
  await share(lost);
  assert.deepEqual(await browse(),[]);
  await host.request(evt('returnToLobby'),'evt',m=>m.kind==='returnToLobby');
  assert.deepEqual(await browse(),[{...summary,players:2}]);
  await visitor.request(stale,'welcome');
});
