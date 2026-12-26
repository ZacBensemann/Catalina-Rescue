// Optional loopback diagnostic: node --test tests/milford-crowd.mjs
// Count JSON payload bytes only. Timings include the local Node event loop,
// sockets and protocol decoding, not rendering or internet transit.
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {createRelayServer} from '../server/relay.mjs';
import {
  SNAPSHOT_SEND_HZ,WINGMAN_SEND_HZ,encodeMsg,decodeMsg,
  packWorldSnapshot,packWingmanState,unpackWorldSnapshot,unpackWingmanState
} from '../src/net/MultiplayerProtocol.ts';

const extra={flightId:118,milford:true,milfordQueue:15,alpineFlight:true,map:'lagoon',sortie:'free',
  alpineStart:'air',alpineSpawn:'falls',alpineModel:'cessna',alpineRunning:true,difficulty:'veteran'};
const turret={yaw:0,pitch:0,firing:false};
function frame(index,tick){
  const sec=tick/SNAPSHOT_SEND_HZ;
  const lane=(index%2?1:-1)*Math.ceil(index/2);
  const x=-5140+lane*45+37*sec,z=-7050-Math.abs(lane)*60+31*sec;
  const pose={pos:{x,y:320+index*3+2*Math.sin(sec),z},
    quat:{x:.01,y:-.9059,z:.005,w:.4234},vel:{x:37,y:2*Math.cos(sec),z:31},
    throttle:.54,hull:1,flaps:0,gear:1};
  const ts=1000*sec;
  if(index)return packWingmanState({name:'free',airframe:'rescue',flightId:extra.flightId,
    pose,turret,livery:index%2?'lagoon':'night'},ts);
  return packWorldSnapshot({tick,ship:pose,turret,objectives:[],enemies:[],
    mission:{state:'playing',missionTime:sec,score:0,rescued:0,defused:0,enemiesDestroyed:0},
    extra:{...extra,sky:[sec,14,true,true,'golden_clear',0,0,0,0,.15,0,.35,.8,.00004]}},ts);
}

test('Milford 16-pilot formation delivers each moving pose to 15 peers across a rejoin',
  {timeout:20000},async t=>{
    assert.equal(SNAPSHOT_SEND_HZ,WINGMAN_SEND_HZ);
    const relay=createRelayServer({serveGame:(_,res)=>res.writeHead(404).end()});
    relay.listen(0,'127.0.0.1');
    await once(relay,'listening');
    const url='ws://127.0.0.1:'+relay.address().port;
    const sockets=[],pilots=[],sent=new Map(),elapsed=[];
    let incoming=0,outgoing=0,error;
    t.after(async()=>{
      for(const ws of sockets)ws.close();
      await new Promise(resolve=>relay.close(resolve));
    });
    async function until(check,label){
      const deadline=performance.now()+3500;
      while(!check()){
        if(error)throw error;
        if(performance.now()>deadline)assert.fail('Timed out waiting for '+label);
        await sleep(5);
      }
      if(error)throw error;
    }
    async function connect(index,scoreTicket){
      const ws=new WebSocket(url);
      sockets.push(ws);
      const p={ws,seen:new Set()};
      ws.addEventListener('message',e=>{
        try{
          const msg=decodeMsg(e.data);
          if(msg.t==='welcome')p.welcome=msg;
          if(msg.t==='room')p.room=msg;
          if(msg.t==='error'||msg.t==='closed')throw Error(e.data);
          if(msg.t!=='snap' && msg.t!=='wing')return;
          const lead=msg.t==='snap';
          const id=lead?pilots[0].welcome.id:msg.from;
          const key=id+'/'+msg.ts;
          const launch=sent.get(key);
          assert.ok(launch && !p.seen.has(key) && id!==p.welcome.id,key);
          const packet=lead?unpackWorldSnapshot(msg):unpackWingmanState(msg);
          if(lead)assert.equal(packet.extra.milford,true);
          assert.equal(lead?packet.extra.flightId:packet.flightId,extra.flightId);
          assert.equal((lead?packet.ship:packet.pose).pos.x,launch.x);
          p.seen.add(key);
          outgoing+=Buffer.byteLength(e.data);
          elapsed.push(performance.now()-launch.at);
        }catch(err){error??=err;}
      });
      await once(ws,'open');
      const request=index?{t:'join',code:pilots[0].welcome.code,scoreTicket}:{t:'host',mode:'wingman'};
      ws.send(encodeMsg({...request,name:'Pilot '+index,v:1,alpineFlight:true,milford:true}));
      await until(()=>p.welcome && p.room,'welcome');
      if(index)ws.send(encodeMsg({t:'ready',ready:true}));
      pilots[index]=p;
    }
    await connect(0);
    await Promise.all(Array.from({length:15},(_,i)=>connect(i+1)));
    const ready=()=>pilots.every(p=>p.room.players.length===16 && p.room.players.every(r=>r.ready));
    await until(ready,'full formation');
    const hz=SNAPSHOT_SEND_HZ;
    async function fly(round){
      const start=performance.now();
      const prior=pilots.map(p=>p.seen.size);
      for(let i=0;i<hz;i++){
        await sleep(Math.max(0,start+i*1000/hz-performance.now()));
        pilots.forEach((p,index)=>{
          const msg=frame(index,round*hz+i);
          const wire=encodeMsg(msg);
          incoming+=Buffer.byteLength(wire);
          sent.set(p.welcome.id+'/'+msg.ts,{at:performance.now(),x:msg.s[0]});
          p.ws.send(wire);
        });
      }
      await until(()=>pilots.every((p,i)=>p.seen.size===prior[i]+hz*15),'all peer frames');
    }
    await fly(0);
    const host=pilots[0],old=pilots[9];
    const scoreId=host.room.players.find(r=>r.id===old.welcome.id).scoreId;
    old.ws.close();
    await until(()=>host.room.players.length===15,'disconnection');
    await connect(9,old.welcome.scoreTicket);
    await until(ready,'rejoined formation');
    assert.notEqual(old.welcome.id,pilots[9].welcome.id);
    assert.equal(host.room.players.find(r=>r.id===pilots[9].welcome.id).scoreId,scoreId);
    await fly(1);
    assert.equal(elapsed.length,2*hz*16*15);
    elapsed.sort((a,b)=>a-b);
    const percentile=p=>elapsed[Math.floor(elapsed.length*p)].toFixed(2);
    t.diagnostic(`${sent.size} frames, ${elapsed.length} deliveries, ${hz} Hz, `+
      `${incoming} B in, ${outgoing} B out, p50 ${percentile(.5)} ms, p95 ${percentile(.95)} ms`);
  });
