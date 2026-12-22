import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRelayServer} from '../server/relay.mjs';

async function pilot(server,t){
  const socket=new WebSocket('ws://127.0.0.1:'+server.address().port);
  t.after(()=>socket.close());
  await once(socket,'open');
  const stats={frames:0,bytes:0};
  const pending=new Set();
  socket.addEventListener('message',e=>{
    const message=JSON.parse(e.data);
    if(message.t==='evt' && message.kind==='arenaState'){
      stats.frames++;
      stats.bytes+=Buffer.byteLength(e.data);
    }
    for(const callback of pending)callback(message);
  });
  const send=msg=>socket.send(JSON.stringify(msg));
  const wait=(type,check=()=>true)=>new Promise(resolve=>{
    function receive(msg){
      if(msg.t!==type || !check(msg))return;
      pending.delete(receive);
      resolve(msg);
    }
    pending.add(receive);
  });
  const state=async(check=()=>true)=>(await wait('evt',m=>m.kind==='arenaState' && check(m.data))).data;
  const event=(kind,data)=>send({t:'evt',kind,data});
  return {send,event,wait,state,stats};
}

test('Hosted 16-aircraft team match delivers squad orders independently over two sockets',{timeout:12000},async t=>{
  const server=createRelayServer({serveGame:(_,res)=>res.end()});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const [red,blue]=await Promise.all([pilot(server,t),pilot(server,t)]);
  red.send({t:'host',mode:'wingman'});
  const {code,id:host}=await red.wait('welcome');
  blue.send({t:'join',code});
  const {id:wing}=await blue.wait('welcome');
  blue.send({t:'ready',ready:true});
  await blue.wait('room',r=>r.players.some(p=>p.id===wing && p.ready));
  const initial=Promise.all([red.state(),blue.state()]);
  red.event('arenaOpen',{teams:true,map:'fjord',enemies:7,allies:7});
  const [left,right]=await initial;
  assert.equal(left.id,right.id);
  assert.equal(left.rows.length,16);
  assert.equal(left.rows.filter(p=>p.bot).length,14);
  for(const row of left.rows){
    assert.equal(row.assists,row.bot ? undefined : 0);
    assert.equal(row.gunHits,row.bot ? undefined : 0);
  }
  const leader=left.rows.find(p=>p.id===host),opponent=right.rows.find(p=>p.id===wing);
  assert.equal(leader.team,'red');
  assert.equal(opponent.team,'blue');
  const poses=()=>{
    red.event('arenaPose',{id:left.id,life:leader.life,pose:[0,1600,2000,0,0,0,1,0,0,-70]});
    blue.event('arenaPose',{id:left.id,life:opponent.life,pose:[0,1600,-2000,0,1,0,0,0,0,70]});
  };
  poses();
  const timer=setInterval(poses,100);
  t.after(()=>clearInterval(timer));
  // Use cover so spawn protection alone cannot reject this attempted takeover.
  blue.event('arenaOrder',{id:left.id,life:leader.life,leader:host,team:'red',order:'cover'});
  const attempted=await blue.state(s=>!!s.rows.find(p=>p.id===wing).pose);
  assert.equal(attempted.orders,undefined);
  const start=performance.now();
  const ack=Promise.all([red.state(s=>s.orders?.red),blue.state(s=>s.orders?.blue)]);
  red.event('arenaOrder',{id:left.id,life:leader.life,order:'regroup'});
  blue.event('arenaOrder',{id:left.id,life:opponent.life,order:'defend',leader:host,team:'red'});
  const [a,b]=await ack;
  const latency=performance.now()-start;
  assert.equal(a.orders.red.leader,host);
  assert.equal(a.orders.red.order,'regroup');
  assert.equal(b.orders.blue.leader,wing);
  assert.equal(b.orders.blue.order,'defend');
  const frames=red.stats.frames+blue.stats.frames,bytes=red.stats.bytes+blue.stats.bytes;
  const watch=performance.now();
  const [redStatus,blueStatus]=await Promise.all([red.state(()=>performance.now()-watch>=1050),
    blue.state(()=>performance.now()-watch>=1050)]);
  const elapsed=(performance.now()-watch)/1000;
  const count=red.stats.frames+blue.stats.frames-frames;
  t.diagnostic('Loopback order receipt '+latency.toFixed(1)+' ms, '+(count/2/elapsed).toFixed(1)+
    ' snapshots/s/client, '+Math.round((red.stats.bytes+blue.stats.bytes-bytes)/count)+' bytes/snapshot');
  assert.equal(redStatus.orders.red.order,'regroup');
  assert.equal(blueStatus.orders.blue.order,'defend');
  red.event('arenaOrder',{id:left.id,life:leader.life,order:'auto'});
  await red.state(s=>!s.orders?.red);
  const blueStatusAfter=await blue.state();
  assert.equal(blueStatusAfter.orders.blue.order,'defend');
});
