// node tests/full-room-soak.mjs [minutes=1] [--packed]  (1, 3, 5, 7, 10 or 15)
// Real relay clock and 16 synthetic WebSocket pilots. Loopback only, no rendering.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {createRelayServer} from '../server/relay.mjs';
import {unpackArenaRows} from '../server/arena-codec.mjs';

const packed=process.argv.includes('--packed');
const codec=packed?{arenaCodec:2}:{};

if(!isMainThread){
  const server=createRelayServer({serveGame:(_,res)=>res.end()});
  server.listen(0,'127.0.0.1',()=>parentPort.postMessage(server.address().port));
}else{
  const minutes=Number(process.argv.slice(2).find(arg=>arg!=='--packed')??1);
  assert([1,3,5,7,10,15].includes(minutes),'Expected a supported round length in minutes');
  const relay=new Worker(new URL(import.meta.url));
  const clients=[];
  try{
    const [port]=await once(relay,'message',{signal:AbortSignal.timeout(5000)});
    await run(port,clients,minutes);
  }finally{
    for(const c of clients)c.socket.close();
    await relay.terminate();
  }
}

function pilot(port,index){
  const socket=new WebSocket('ws://127.0.0.1:'+port);
  const send=m=>socket.send(JSON.stringify(m));
  const event=(kind,data)=>send({t:'evt',kind,data});
  const c={socket,send,event,index,name:'Pilot '+index,gaps:[],bytes:0,poses:0,nextShot:0};
  socket.onerror=()=>c.error='Socket error';
  socket.onmessage=e=>{
    const now=performance.now(),m=JSON.parse(e.data);
    if(m.t==='error' || m.t==='closed')c.error=e.data;
    if(m.t==='welcome')Object.assign(c,{id:m.id,code:m.code,ticket:m.scoreTicket});
    if(m.t==='room')c.room=m;
    if(m.t!=='evt' || m.kind!=='arenaState')return;
    // All snapshots in this scenario have at least eight pilots. Measure
    // the original wire text below, even when the decoded rows are larger.
    if(packed){
      assert(m.data.packedRows && !m.data.rows,'Expected negotiated packed arena rows');
      m.data.rows=unpackArenaRows(m.data.packedRows);
      assert(m.data.rows,'Decoder rejected the packed snapshot');
    }else assert(m.data.rows && !m.data.packedRows,'Expected legacy arena rows');
    c.state=m.data;
    c.self=m.data.rows.find(r=>r.id===c.id);
    if(!c.self)c.error='Missing own row';
    if(c.finished)return;
    if(c.last!==undefined){
      c.gaps.push(now-c.last);
      c.bytes+=Buffer.byteLength(e.data);
    }
    c.last=now;
    c.finished=!!m.data.winner;
  };
  return c;
}

function fly(c,elapsed,duel){
  if(!c.self?.hp || c.finished)return;
  const angle=elapsed/10000+c.index*Math.PI/8;
  const x=Math.sin(angle),z=Math.cos(angle),half=angle/2-Math.PI/4;
  // The first two pilots line up for one kill, then join the orbit.
  const pose=duel && c.index<2 ? [0,520,c.index===0?40:0,0,0,0,1,0,0,0] :
    [750*x,520,750*z,0,Math.sin(half),0,Math.cos(half),75*z,0,-75*x];
  const life={id:c.state.id,life:c.self.life};
  c.event('arenaPose',{...life,pose});
  c.poses++;
  if(elapsed<2300 || elapsed<c.nextShot)return;
  if(duel){
    if(c.index!==0)return;
    c.event('arenaShot',{...life,shot:[0,520,35,0,0,-1]});
    c.nextShot=elapsed+160;
  }else{
    // Keep tracers and projectile processing active without changing the result.
    c.event('arenaShot',{...life,shot:[pose[0],pose[1],pose[2],0,1,0]});
    c.nextShot=elapsed+2000;
  }
}

function report(clients,elapsed){
  const gaps=clients.flatMap(c=>c.gaps).sort((a,b)=>a-b);
  const rates=clients.map(c=>1000*c.gaps.length/c.gaps.reduce((a,b)=>a+b,0));
  const fixed=n=>Number(n.toFixed(2));
  const at=p=>fixed(gaps[Math.ceil(p*gaps.length)-1]);
  const bytes=clients.reduce((sum,c)=>sum+c.bytes,0);
  console.log(JSON.stringify({packed,seconds:fixed(elapsed/1000),connections:clients.length,
    poses:clients.reduce((sum,c)=>sum+c.poses,0),snapshotIntervals:gaps.length,
    minClientHz:fixed(Math.min(...rates)),bytesPerSnapshot:Math.round(bytes/gaps.length),
    snapshotMBps:fixed(bytes/elapsed/1000),gapsOver100ms:gaps.filter(g=>g>100).length,
    gapMs:{p50:at(.5),p95:at(.95),p99:at(.99),max:at(1)}}));
  assert(rates.every(hz=>hz>=15),'A pilot received fewer than 15 snapshots/s');
  assert(gaps.at(-1)<2000,'Snapshot gap exceeded two seconds');
}

async function run(port,clients,minutes){
  const duration=minutes*60000;
  const active=Array.from({length:16},(_,i)=>pilot(port,i));
  clients.push(...active);
  const [host,next]=active;
  let start,due,duel=true,progress=60000;
  // Keep the other fifteen pilots sending poses during the entire transfer.
  async function until(check,limit=5000){
    const deadline=performance.now()+limit;
    for(;;){
      const now=performance.now();
      for(const c of active){
        assert(!c.error,c.name+': '+c.error);
        assert(c.socket.readyState<=WebSocket.OPEN,c.name+' disconnected');
        if(c.last && !c.finished)assert(now-c.last<2000,c.name+' missed snapshots for two seconds');
      }
      if(check())return;
      assert(now<deadline,'Timed out waiting for '+check);
      if(start && now>=due){
        for(const c of active)fly(c,now-start,duel);
        due=Math.max(due+50,now+25);
        if(now-start>=progress){
          console.log('Elapsed seconds',Math.round((now-start)/1000),'remaining',next.state.clock.seconds);
          progress+=60000;
        }
      }
      await sleep(start?Math.max(1,due-performance.now()):10);
    }
  }
  await until(()=>active.every(c=>c.socket.readyState===WebSocket.OPEN));
  host.send({t:'host',mode:'wingman',name:host.name,...codec});
  await until(()=>host.code);
  // Join the successor first so promotion order is deterministic.
  next.send({t:'join',code:host.code,name:next.name,...codec});
  await until(()=>next.id);
  for(const c of active.slice(2))c.send({t:'join',code:host.code,name:c.name,...codec});
  await until(()=>active.every(c=>c.id));
  for(const c of active.slice(1))c.send({t:'ready',ready:true});
  const ready=c=>c.room?.players.length===16 && c.room.players.every(p=>p.ready);
  await until(()=>active.every(ready));
  const original=host.room.players.find(p=>p.id===host.id);
  assert(host.ticket && original.scoreId);
  host.event('arenaOpen',{map:'lagoon',teams:true,minutes});
  await until(()=>active.every(c=>c.state));
  start=due=performance.now();
  const match=host.state.id;
  for(const c of active){
    assert.equal(c.state.id,match);
    assert.equal(c.state.rows.length,16);
    assert.equal(c.state.clock.seconds,minutes*60);
  }
  assert.equal(next.self.team,'blue');
  if(packed){
    host.event('arenaLivery',{id:host.state.id,life:host.self.life,livery:'rescue'});
    await until(()=>active.every(c=>c.state.rows.some(row=>row.id===host.id && row.livery==='rescue')));
  }
  await until(()=>host.self.kills===1 && next.self.deaths===1,10000);
  duel=false;
  assert.equal(host.self.gunHits,8);
  await until(()=>performance.now()-start>=duration/3,duration/3+5000);
  const life=next.self.life;
  active.shift();
  host.socket.close();
  await until(()=>host.socket.readyState===WebSocket.CLOSED &&
    active.every(c=>c.room.hostId===next.id && c.state.rows.length===15));
  assert.equal(next.self.life,life);
  assert.equal(next.self.team,'blue');
  assert.equal(next.room.players.find(p=>p.id===next.id).seat,'pilot');
  const back=pilot(port,0);
  clients.push(back);
  active.push(back);
  await until(()=>back.socket.readyState===WebSocket.OPEN);
  back.send({t:'join',name:host.name,code:host.code,scoreTicket:host.ticket,...codec});
  await until(()=>back.id && back.room);
  assert.notEqual(back.id,host.id);
  const restored=back.room.players.find(p=>p.id===back.id);
  assert.equal(restored.scoreId,original.scoreId);
  assert.equal(restored.seat,'wingman');
  back.send({t:'ready',ready:true});
  await until(()=>active.every(c=>ready(c) && c.state?.rows.length===16));
  for(const c of active){
    assert.equal(c.state.id,match);
    assert.equal(c.room.hostId,next.id);
    const r=c.state.rows.find(p=>p.id===back.id);
    assert.equal(r.team,'red');
    assert.equal(r.kills,1);
    if(packed)assert.equal(r.livery,'rescue');
    assert.equal(r.gunHits,8);
  }
  console.log('Host transferred and returned with one kill and eight gun hits');
  await until(()=>active.every(c=>c.finished),duration-(performance.now()-start)+5000);
  const elapsed=performance.now()-start;
  assert(Math.abs(elapsed-duration)<2000,'Unexpected round duration');
  report(clients,elapsed);
  const standings=s=>s.rows.map(({id,team,kills,assists,deaths,gunHits})=>
    ({id,team,kills,assists,deaths,gunHits}));
  for(const c of active){
    assert.equal(c.state.id,match);
    assert.equal(c.state.clock.seconds,0);
    assert.equal(c.state.winner,'red');
    assert.deepEqual(c.state.teams,{red:1,blue:0});
    assert.deepEqual(standings(c.state),standings(next.state));
    assert.equal(c.self.kills,c===back?1:0);
    assert.equal(c.self.deaths,c===next?1:0);
  }
  next.event('arenaRematch',{id:match});
  await until(()=>active.every(c=>c.state.id!==match));
  for(const c of active){
    assert.equal(c.state.id,next.state.id);
    assert.equal(c.state.rows.length,16);
    assert.equal(c.state.clock.seconds,minutes*60);
    assert.deepEqual(c.state.teams,{red:0,blue:0});
    assert(c.state.rows.every(r=>!r.kills && !r.deaths && !r.assists && !r.gunHits));
  }
  console.log('All 16 pilots agreed on Red 1–0 and joined the promoted host’s rematch');
}
