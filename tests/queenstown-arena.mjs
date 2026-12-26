import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {readFileSync} from 'node:fs';
import {createRelayServer} from '../server/relay.mjs';
import {arenaEvent,tickArena} from '../server/arena.mjs';
import {rescueGround} from '../server/rescue-ground.mjs';
import {queenstownGrid,queenstownHeight} from '../src/world/QueenstownGrid.ts';

const alpine={map:'lagoon',tasmanArena:true,queenstown:true,manualRespawn:true};
const packet=(kind,data={})=>({t:'evt',kind,data});
const row=(state,id)=>state.rows.find(r=>r.id===id);
const pose=(x,y,z)=>[x,y,z,0,0,0,1,0,0,0];

test('Queenstown floor uses both NZQN triangles without replacing Motueka or Pacific ground',()=>{
  const raw=readFileSync(new URL('../public/queenstown.bin',import.meta.url));
  const grid=queenstownGrid(new Int16Array(raw.buffer,raw.byteOffset,raw.length/2));
  for(let i=0;i<600;i+=9)for(let j=0;j<800;j+=9)for(const d of [0,13,63]){
    const x=i*80-24000+d,z=j*80-40000+d;
    assert.equal(rescueGround('queenstown',x,z),queenstownHeight(grid,x,z)??-10);
  }
  assert.equal(rescueGround('queenstown',0,0),47);
  assert.ok(rescueGround('queenstown',-3200,1200)<0);
  assert.equal(rescueGround('tasman',0,0),11);
  assert.ok(rescueGround('lagoon',0,0)<0);
  assert.equal(rescueGround('queenstown',0,0),47);
});

function open(settings){
  const room={hostId:'lead',players:new Map()};
  for(const id of ['lead','wing'])room.players.set(id,{
    id,name:id,scoreId:id,seat:id==='lead'?'pilot':'wingman',ready:true,
    sendRawText(text){
      const m=JSON.parse(text);
      if(m.kind==='arenaState')this.state=m.data;
    }
  });
  const [host,wing]=room.players.values();
  arenaEvent(room,host,'arenaOpen',settings,1000);
  const send=(pilot,kind,data,at=3100)=>arenaEvent(room,pilot,kind,
    {id:host.state.id,life:row(host.state,pilot.id).life,...data},at);
  return {room,host,wing,send};
}

test('only explicit Queenstown on the NZ wire map selects the alpine referee',()=>{
  const {room,host}=open({...alpine,teams:true,carrierStart:true,flags:true,quickPlay:true,
    control:true,rotating:true,enemies:1});
  for(const shape of [room.arena,room.arena.settings,host.state]){
    assert.equal(shape.map,'lagoon');
    assert.equal(shape.tasmanArena,true);
    assert.equal(shape.queenstown,true);
    assert.ok(!shape.carrierStart && !shape.flags && !shape.quickPlay && !shape.control && !shape.rotating);
  }
  assert.equal(room.arena.bots[0].queenstown,true);
  for(const patch of [{map:'rift'},{tasmanArena:false},{queenstown:'true'}]){
    const {room,host}=open({...alpine,...patch});
    assert.ok(!room.arena.settings.queenstown && !host.state.queenstown);
    assert.equal(!!host.state.tasmanArena,patch.queenstown==='true');
  }
});

test('a ridge above 1500 m blocks a delayed shot only in the alpine district',()=>{
  // Both endpoints clear the slope. The old Tasman fast path assumed no
  // terrain above 1500 m, letting bullets pass through this entire crest.
  const x=9120,z=12960;
  assert.ok(rescueGround('queenstown',x,z)>1800);
  for(const d of [-160,160])assert.ok(rescueGround('queenstown',x,z+d)<1747);
  for(const [queenstown,y,blocked] of [[true,1747,true],[true,1860,false],[false,1747,false]]){
    const {room,host,wing,send}=open({...alpine,queenstown});
    send(host,'arenaPose',{pose:pose(x,y,z+160)});
    send(wing,'arenaPose',{pose:pose(x,y,z-160)});
    send(host,'arenaShot',{shot:[x,y,z+160,0,0,-1]});
    assert.equal(room.arena.bullets.length,1);
    for(const at of [3800,4450]){
      send(wing,'arenaPose',{pose:pose(x,y,z-160)},at);
      tickArena(room,at);
    }
    assert.equal(row(host.state,wing.id).hp,blocked?100:86);
    assert.equal(row(wing.state,host.id).gunHits,blocked?0:1);
  }
});

test('alpine bailout touches the runway instead of the lower Motueka field',()=>{
  const {room,host,wing,send}=open(alpine);
  send(host,'arenaPose',{pose:pose(0,110,15)});
  send(wing,'arenaPose',{pose:pose(0,110,0)});
  send(host,'arenaShot',{shot:[0,110,15,0,0,-1]});
  tickArena(room,3200);
  send(wing,'arenaBail',{},3200);
  for(let now=3250;now<=18500;now+=50)tickArena(room,now);
  const s=row(host.state,wing.id).rescue;
  assert.equal(s.onLand,true);
  assert.equal(s.y,47);
  assert.equal(row(wing.state,host.id).kills,1);
});

// Exercise actual hosted WebSocket routing. Never assume host and guests
// receive a particular snapshot in the same network tick.
async function relay(t){
  const server=createRelayServer({serveGame:(_,res)=>res.writeHead(404).end()});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const sockets=[];
  t.after(async()=>{
    await Promise.all(sockets.map(async socket=>{
      if(socket.readyState===WebSocket.CLOSED)return;
      const closed=once(socket,'close');
      socket.close();
      await closed;
    }));
    await new Promise(resolve=>server.close(resolve));
  });
  return async()=>{
    const socket=new WebSocket('ws://127.0.0.1:'+server.address().port);
    sockets.push(socket);
    await once(socket,'open');
    const send=msg=>socket.send(JSON.stringify(msg));
    const wait=(type,match=()=>true)=>new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>finish(Error('No matching '+type+' from relay')),4500);
      function finish(error,message){
        clearTimeout(timer);
        socket.removeEventListener('message',receive);
        if(error)reject(error);else resolve(message);
      }
      function receive(event){
        const msg=JSON.parse(event.data);
        if(msg.t===type && match(msg))finish(null,msg);
        else if(msg.t==='error'||msg.t==='closed')finish(Error(event.data));
      }
      socket.addEventListener('message',receive);
    });
    const request=(msg,type,match)=>{
      const answer=wait(type,match);
      send(msg);
      return answer;
    };
    const state=async match=>(await wait('evt',m=>m.kind==='arenaState'&&match(m.data))).data;
    return {send,request,state,wait};
  };
}

test('older clients block Queenstown launches but can still fly together over Tasman',{timeout:10000},async t=>{
  const connect=await relay(t),host=await connect(),wing=await connect();
  const lead=await host.request({t:'host',name:'Lead',mode:'wingman',queenstown:true},'welcome');
  const blocked=host.wait('room',m=>m.queenstownBlocked===true);
  const {id}=await wing.request({t:'join',code:lead.code,name:'Legacy'},'welcome');
  await blocked;
  await wing.request({t:'ready',ready:true},'room',m=>m.players.some(r=>r.id===id&&r.ready));
  const rejected=await host.request(packet('arenaOpen',alpine),'error');
  assert.equal(rejected.code,'NOT_READY');
  const started=wing.state(s=>s.rows.length===2);
  host.send(packet('arenaOpen',{map:'lagoon',tasmanArena:true}));
  const s=await started;
  assert.ok(s.tasmanArena&&!s.queenstown);
});

test('hosted NZQN scoring, late joining and same-room return to Tasman',{timeout:20000},async t=>{
  const connect=await relay(t),host=await connect(),wing=await connect();
  const lead=await host.request({t:'host',name:'Lead',mode:'wingman',queenstown:true},'welcome');
  const join={t:'join',code:lead.code,queenstown:true};
  async function ready(p,name){
    const {id}=await p.request({...join,name},'welcome');
    await p.request({t:'ready',ready:true},'room',m=>m.players.some(r=>r.id===id&&r.ready));
    return id;
  }
  const wingId=await ready(wing,'Wing');
  const incompatible=await connect();
  const listing=async(active,map)=>{
    const {rooms}=await incompatible.request({t:'browse'},'directory');
    assert.equal(rooms.length,1);
    assert.equal(rooms[0].active,active);
    assert.equal(rooms[0].map,map);
    assert.equal(rooms[0].mode,'ffa');
  };
  host.send(packet('flightPlan',{...alpine,choice:'arena'}));
  await host.request({t:'publish',listed:true},'room',m=>m.listed);
  await listing(false,'queenstown');
  const start=Promise.all([host,wing].map(p=>p.state(s=>s.rows.length===2)));
  host.send(packet('arenaOpen',alpine));
  const [a,b]=await start;
  assert.equal(a.id,b.id);
  for(const s of [a,b]){
    assert.equal(s.map,'lagoon');
    assert.equal(s.tasmanArena,true);
    assert.equal(s.queenstown,true);
    assert.equal(s.manualRespawn,true);
  }
  await listing(true,'queenstown');
  assert.equal((await incompatible.request({t:'join',code:lead.code,name:'Old'},'error')).code,'NOT_READY');
  await delay(2100); // actual spawn shield
  const command=(p,id,kind,data={})=>p.send(packet(kind,{id:a.id,life:row(a,id).life,...data}));
  command(wing,wingId,'arenaPose',{pose:pose(0,110,0)});
  command(host,lead.id,'arenaPose',{pose:pose(0,110,15)});
  await host.state(s=>s.rows.every(r=>r.pose));
  command(host,lead.id,'arenaShot',{shot:[0,110,15,0,0,-1]});
  await wing.state(s=>row(s,wingId).hp<100);
  command(wing,wingId,'arenaBail');
  const scored=await host.state(s=>row(s,lead.id).kills===1);
  assert.equal(row(scored,wingId).deaths,1);
  const late=await connect(),lateId=await ready(late,'Late');
  const pilots=[host,wing,late];
  for(const s of await Promise.all(pilots.map(p=>p.state(s=>s.rows.length===3)))){
    assert.equal(s.id,a.id);
    assert.equal(s.queenstown,true);
    assert.equal(row(s,lead.id).kills,1);
    assert.equal(row(s,lateId).hp,100);
  }
  const stop=Promise.all(pilots.flatMap(p=>[
    p.wait('evt',m=>m.kind==='returnToLobby'&&m.from===lead.id),
    p.wait('evt',m=>m.kind==='arenaClosed'&&m.data.id===a.id)
  ]));
  host.send(packet('returnToLobby'));
  await stop;
  const next=Promise.all(pilots.map(p=>p.state(s=>s.id!==a.id&&s.rows.length===3)));
  host.send(packet('arenaOpen',{map:'lagoon',tasmanArena:true}));
  for(const s of await next){
    assert.equal(s.tasmanArena,true);
    assert.ok(!s.queenstown);
    assert.deepEqual(s.rows.map(r=>r.id).sort(),[lead.id,wingId,lateId].sort());
    assert.ok(s.rows.every(r=>r.hp===100&&!r.kills&&!r.deaths&&!r.rescue));
  }
  await listing(true,'tasman');
});
