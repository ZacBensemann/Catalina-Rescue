import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRelayServer} from '../server/relay.mjs';

const capable={queenstown:true,alpineFlight:true,wanaka:true,wanakaBattle:true};
const arena={map:'lagoon',tasmanArena:true,wanaka:true};
const tag={...arena,sortie:'free',nature:'tag'};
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

async function ready(p,join){
  const {id}=await p.request(join,'welcome');
  await p.request({t:'ready',ready:true},'room',m=>m.players.some(r=>r.id===id&&r.ready));
}
const state=async(p,n)=>(await p.wait('evt',m=>m.kind==='arenaState'&&m.data.rows.length===n)).data;
const browse=async p=>(await p.request({t:'browse'},'directory')).rooms;

test('v114 pilots block Wānaka battles and tag but can still fly Wānaka Free Flight',async t=>{
  const {host,wing,join}=await setup(t);
  const blocked=host.wait('room',m=>m.players.length===2);
  await ready(wing,{...join,wanakaBattle:undefined});
  const room=await blocked;
  assert.ok(room.wanakaBattleBlocked && !room.wanakaBlocked && !room.queenstownBlocked);
  for(const packet of [evt('arenaOpen',arena),snap(tag)]){
    assert.equal((await host.request(packet,'error')).code,'NOT_READY');
  }
  const next=wing.wait('snap');
  host.send(snap(flight));
  assert.deepEqual((await next).x,flight);
});

test('Wānaka tag rejects mixed plans, blocks incompatible late joins, resets after return',async t=>{
  const {host,wing,join,open}=await setup(t);
  const visitor=await open();
  await ready(wing,join);
  const plan={...arena,choice:'coop-tag'};
  const first=wing.wait('evt',m=>m.kind==='flightPlan');
  for(const patch of [{choice:'coop-wanaka'},{choice:'flags'},{map:'rift'},{tasmanArena:false},
                       {queenstown:true},{alpineFlight:true}])host.send(evt('flightPlan',{...plan,...patch}));
  host.send(evt('flightPlan',plan));
  assert.deepEqual((await first).data,plan);
  await host.request({t:'publish',listed:true},'room',m=>m.listed);
  const rooms=await browse(visitor);
  const listing=rooms[0].listing;
  const summary={listing,players:2,capacity:16,active:false,mode:'tag',map:'wanaka'};
  assert.deepEqual(rooms,[summary]);
  const firstSnap=wing.wait('snap');
  for(const patch of [{nature:'fire'},{queenstown:true},{map:'rift'},{alpineFlight:true},
                       {sortie:'rescue'},{tasmanArena:false}])host.send(snap({...tag,...patch}));
  host.send(snap(tag));
  assert.deepEqual((await firstSnap).x,tag);
  assert.deepEqual(await browse(visitor),[{...summary,active:true}]);
  const old={t:'join',listing,...capable,wanakaBattle:undefined};
  assert.equal((await visitor.request(old,'error')).code,'NOT_READY');
  const late=await open();
  await ready(late,join);
  const next=late.wait('snap');
  host.send(snap(tag));
  assert.deepEqual((await next).x,tag);
  await host.request(evt('returnToLobby'),'evt',m=>m.kind==='returnToLobby');
  assert.deepEqual(await browse(visitor),[{...summary,players:3}]);
  await visitor.request(old,'welcome');
});

for(const teams of [false,true]){
  const mode=teams?'teams':'ffa';
  test('Wānaka '+mode+' preview, active arena, late admission and region switch',async t=>{
    const {host,wing,join,open}=await setup(t);
    const visitor=await open();
    await ready(wing,join);
    host.send(evt('flightPlan',{...arena,choice:teams?'teams':'arena'}));
    await host.request({t:'publish',listed:true},'room',m=>m.listed);
    const rooms=await browse(visitor);
    const listing=rooms[0].listing;
    const summary={listing,players:2,capacity:16,active:false,mode,map:'wanaka'};
    assert.deepEqual(rooms,[summary]);
    const start=state(wing,2);
    for(const patch of [{queenstown:true},{tasmanArena:false},{map:'rift'},{alpineFlight:true}]){
      host.send(evt('arenaOpen',{...arena,...patch}));
    }
    host.send(evt('arenaOpen',{...arena,teams}));
    const first=await start;
    assert.equal(!!first.teams,teams);
    assert.ok(first.wanaka && !first.queenstown && !first.alpineFlight && first.tasmanArena);
    assert.equal(first.map,'lagoon');
    assert.deepEqual(await browse(visitor),[{...summary,active:true}]);
    for(const key of ['wanaka','wanakaBattle','alpineFlight']){
      assert.equal((await visitor.request({...join,[key]:undefined},'error')).code,'NOT_READY');
    }
    const late=await open();
    await ready(late,{t:'join',listing,...capable});
    const joined=await state(late,3);
    assert.equal(joined.id,first.id);
    assert.ok(joined.wanaka && !joined.queenstown);
    await host.request(evt('returnToLobby'),'evt',m=>m.kind==='returnToLobby');
    await ready(visitor,{...join,wanakaBattle:undefined});
    const next=state(wing,4);
    host.send(evt('arenaOpen',{map:'lagoon',tasmanArena:true,queenstown:true}));
    const second=await next;
    assert.ok(second.queenstown && !second.wanaka);
    assert.notEqual(second.id,first.id);
  });
}
