import test from 'node:test';
import assert from 'node:assert/strict';
import {once,on} from 'node:events';
import {createRelayServer} from '../server/relay.mjs';

const free={sortie:'free',map:'lagoon',alpineModel:'catalina',queenstown:true,alpineFlight:true};
const capability={queenstown:true,alpineFlight:true,alpineRescue:true};
const rescue={routeIndex:2,practice:false,phase:'search'};
const plan={choice:'coop-alpine',map:'queenstown',queenstown:true,selectable:false,wingMode:'locked',
  fields:{'alpine-route':'2','alpine-entry':'search'}};
const evt=(kind,data={})=>({t:'evt',kind,data});
const snap=(patch={},extra={})=>({t:'snap',x:{...free,alpineRescue:{...rescue,...patch},...extra}});

// Buffer messages in WebSocket order. Reject an unexpected forwarded frame
// rather than only checking the first matching message after a send.
async function relay(t){
  const server=createRelayServer({serveGame:(_,res)=>res.writeHead(404).end()});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const clients=[];
  t.after(async()=>{
    await Promise.all(clients.map(async ({ws,messages})=>{
      await messages.return();
      if(ws.readyState===WebSocket.CLOSED)return;
      const closed=once(ws,'close');
      ws.close();
      await closed;
    }));
    await new Promise(resolve=>server.close(resolve));
  });
  async function open(){
    const ws=new WebSocket('ws://127.0.0.1:'+server.address().port);
    const messages=on(ws,'message',{signal:AbortSignal.timeout(6000)});
    clients.push({ws,messages});
    await once(ws,'open');
    const send=message=>ws.send(JSON.stringify(message));
    async function next(type,accept=()=>true){
      for(;;){
        const [event]=(await messages.next()).value;
        const m=JSON.parse(event.data);
        if(m.t===type && accept(m))return m;
        assert.ok(!['error','closed','welcome','snap','evt'].includes(m.t),event.data);
      }
    }
    async function request(message,type,accept){send(message);return next(type,accept);}
    return {send,next,request};
  }
  const host=await open(),wing=await open();
  const {code}=await host.request({t:'host',mode:'wingman',...capability},'welcome');
  return {open,host,wing,join:{t:'join',code,...capability}};
}

test('v111 wing blocks a rescue launch without blocking Queenstown Free Flight',async t=>{
  const {host,wing,join}=await relay(t);
  await wing.request({...join,alpineRescue:undefined},'welcome');
  const room=await host.next('room',r=>r.players.length===2);
  assert.equal(room.alpineRescueBlocked,true);
  assert.ok(!room.alpineFlightBlocked && !room.queenstownBlocked);
  assert.equal((await host.request(snap(),'error')).code,'NOT_READY');
  host.send({t:'snap',x:free});
  assert.deepEqual((await wing.next('snap')).x,free);
});

test('relay forwards only locked Queenstown rescue plans and valid Catalina rescue states',async t=>{
  const {host,wing,join}=await relay(t);
  await wing.request(join,'welcome');
  for(const patch of [{map:'lagoon'},{selectable:true},{wingMode:'choice'},{queenstown:false}]){
    host.send(evt('flightPlan',{...plan,...patch}));
  }
  host.send(evt('flightPlan',plan));
  assert.deepEqual((await wing.next('evt')).data,plan);
  for(const patch of [{routeIndex:-1},{routeIndex:3},{routeIndex:1.5},{practice:1},{phase:'bogus'}])
    host.send(snap(patch));
  for(const patch of [{alpineModel:'cessna'},{alpineFlight:false},{queenstown:false},{map:'rift'},
    {tasmanArena:true},{nature:'tag'},{alpineRescue:null}])host.send(snap({},patch));
  for(const phase of ['search','approach','pickup','saved','lost']){
    const frame=snap({phase});
    host.send(frame);
    assert.deepEqual(await wing.next('snap'),frame);
  }
});

test('public rescue previews omit route details and late entries require rescue support until lobby return',async t=>{
  const {host,wing,join,open}=await relay(t);
  const visitor=await open();
  host.send(evt('flightPlan',plan));
  await host.request({t:'publish',listed:true},'room',m=>m.listed);
  const browse=async()=>(await visitor.request({t:'browse'},'directory')).rooms;
  const preview=await browse();
  const listing=preview[0].listing;
  const summary={listing,players:1,capacity:16,active:false,map:'queenstown',mode:'alpine'};
  assert.deepEqual(preview,[summary]);
  host.send(snap());
  await host.request({t:'browse'},'directory');
  assert.deepEqual(await browse(),[{...summary,active:true}]);
  const stale={t:'join',listing,queenstown:true,alpineFlight:true};
  assert.equal((await visitor.request(stale,'error')).code,'NOT_READY');
  await wing.request(join,'welcome');
  host.send(snap({phase:'saved'}));
  await wing.next('snap');
  assert.deepEqual(await browse(),[]);
  await host.request(evt('returnToLobby'),'evt',m=>m.kind==='returnToLobby');
  await visitor.request(stale,'welcome');
  assert.deepEqual(await browse(),[{...summary,players:3}]);
});
