// node tests/arena-soak.mjs [seconds=300] [--packed]
// Real time, hosted relay on a separate event loop. No TLS, WAN or rendering.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {createRelayServer} from '../server/relay.mjs';
import {unpackArenaRows} from '../server/arena-codec.mjs';

const packed=process.argv.includes('--packed');
const codec=packed?{arenaCodec:1}:{};

if(!isMainThread){
  const server=createRelayServer({serveGame:(_,res)=>res.end()});
  server.listen(0,'127.0.0.1',()=>parentPort.postMessage(server.address().port));
}else{
  const seconds=Number(process.argv.slice(2).find(arg=>arg!=='--packed')??300);
  assert(Number.isSafeInteger(seconds) && seconds>=1 && seconds<=3600,'Expected 1–3600 seconds');
  const relay=new Worker(new URL(import.meta.url));
  const clients=[];
  try{
    const [port]=await once(relay,'message');
    clients.push(pilot(port),pilot(port));
    await run(clients,seconds);
  }finally{
    for(const client of clients)client.socket.close();
    await relay.terminate();
  }
}

// Match the relay's centimetre precision. Only count the first receipt of
// each pose by the *other* client. Multiple inputs can share one server tick.
function key(life,p){
  return [life,Math.round(p[0]*100),Math.round(p[2]*100)].join('/');
}

function pilot(port){
  const socket=new WebSocket('ws://127.0.0.1:'+port);
  const send=m=>socket.send(JSON.stringify(m));
  const event=(kind,data)=>send({t:'evt',kind,data});
  const c={socket,send,event,pending:new Map(),gaps:[],lag:[],rtt:[],bytes:0,poses:0};
  socket.onmessage=e=>{
    const now=performance.now(),m=JSON.parse(e.data);
    if(m.t==='welcome')Object.assign(c,{id:m.id,code:m.code});
    if(m.t==='room')c.ready=m.players.some(p=>p.id===c.id && p.ready);
    if(m.t==='error' || m.t==='closed')throw Error(e.data);
    if(m.t==='pong')c.rtt.push(now-m.ts);
    if(m.t!=='evt' || m.kind!=='arenaState')return;
    // All snapshots in this scenario have at least eight pilots. Measure
    // the original wire text below, even when the decoded rows are larger.
    if(packed){
      assert(m.data.packedRows && !m.data.rows,'Expected negotiated packed arena rows');
      m.data.rows=unpackArenaRows(m.data.packedRows);
      assert(m.data.rows,'Decoder rejected the packed snapshot');
    }else assert(m.data.rows && !m.data.packedRows,'Expected legacy arena rows');
    c.state=m.data;
    assert.equal(c.state.rows.length,16);
    assert.equal(c.state.rows.filter(p=>p.bot).length,14);
    assert(!c.state.winner,'Round ended early');
    c.self=c.state.rows.find(p=>p.id===c.id);
    const peer=c.state.rows.find(p=>p.id===c.peer.id);
    assert(c.self && peer);
    if(c.last===undefined)return;
    c.gaps.push(now-c.last);
    c.last=now;
    c.bytes+=Buffer.byteLength(e.data);
    if(peer.pose){
      const k=key(peer.life,peer.pose),sent=c.peer.pending.get(k);
      if(c.peer.pending.delete(k))c.lag.push(now-sent);
    }
  };
  return c;
}

function fly(c,angle,now){
  if(!c.self.hp)return;
  const x=Math.sin(angle),z=Math.cos(angle),half=angle/2-Math.PI/4;
  const pose=[750*x,520,750*z,0,Math.sin(half),0,Math.cos(half),75*z,0,-75*x];
  const life=c.self.life;
  c.pending.set(key(life,pose),now);
  if(c.pending.size>100)c.pending.delete(c.pending.keys().next().value);
  c.event('arenaPose',{id:c.state.id,life,pose});
  c.poses++;
}

async function until(check){
  const deadline=performance.now()+5000;
  while(!check()){
    assert(performance.now()<deadline,'Relay setup timed out at '+check);
    await sleep(10);
  }
}

function stats(samples){
  assert(samples.length,'Missing latency samples');
  samples.sort((a,b)=>a-b);
  const at=p=>Number(samples[Math.ceil(p*samples.length)-1].toFixed(2));
  return {n:samples.length,p50:at(.5),p95:at(.95),p99:at(.99),max:at(1)};
}

async function run(clients,seconds){
  const [host,wing]=clients;
  host.peer=wing;
  wing.peer=host;
  await until(()=>clients.every(c=>c.socket.readyState===WebSocket.OPEN));
  host.send({t:'host',mode:'wingman',...codec});
  await until(()=>host.code);
  wing.send({t:'join',code:host.code,...codec});
  await until(()=>wing.id);
  wing.send({t:'ready',ready:true});
  await until(()=>wing.ready);
  host.event('arenaOpen',{map:'lagoon',teams:true,collisions:true,
    allies:7,enemies:7,allySkill:'ace',enemySkill:'ace'});
  await until(()=>host.state && wing.state);
  assert.equal(host.state.id,wing.state.id);
  const start=performance.now();
  let next=start,ping=start;
  host.last=wing.last=start;
  while(performance.now()-start<seconds*1000){
    const now=performance.now(),angle=(now-start)/10000;
    for(const c of clients){
      assert.equal(c.socket.readyState,WebSocket.OPEN);
      assert(now-c.last<2000,'Arena stopped delivering snapshots');
      fly(c,angle+(c===host?0:Math.PI),now);
      if(now>=ping)c.send({t:'ping',ts:now});
    }
    if(now>=ping)ping=now+1000;
    next=Math.max(next+50,now+25);
    await sleep(Math.max(1,Math.min(next,start+seconds*1000)-performance.now()));
  }
  const elapsed=(performance.now()-start)/1000;
  for(const c of clients){
    const frames=c.gaps.length;
    console.log(JSON.stringify({packed,team:c.self.team,seconds:+elapsed.toFixed(2),score:c.state.teams,
      posesSent:c.poses,snapshotsPerSec:+(frames/elapsed).toFixed(2),bytesPerSnapshot:Math.round(c.bytes/frames),
      gapsOver100ms:c.gaps.filter(v=>v>100).length,snapshotGapMs:stats(c.gaps),
      peerPoseMs:stats(c.lag),pingRttMs:stats(c.rtt)}));
    assert(frames>=15*elapsed,'Snapshot rate fell below 15 Hz');
    assert(c.lag.length>=c.peer.poses/2,'Too few peer inputs reached this client');
  }
}
