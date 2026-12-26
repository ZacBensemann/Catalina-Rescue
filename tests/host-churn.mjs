import assert from 'node:assert/strict';
import {once} from 'node:events';
import test from 'node:test';
import {createRelayServer} from '../server/relay.mjs';

// Keep the relay's real WebSockets and 20 Hz scheduler. Advance only game
// time, after a pong confirms the preceding inputs arrived on each socket.
test('Repeated host migrations retain one score per pilot and reject delayed combat inputs',
  {timeout:20000},async t=>{
  let now=Date.now(),nonce=0;
  t.mock.method(Date,'now',()=>now);
  const server=createRelayServer({serveGame:(_,res)=>res.end()});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const sockets=[];
  t.after(()=>{
    for(const socket of sockets)socket.close();
    server.close();
  });
  let code;
  async function connect(name,scoreTicket){
    const socket=new WebSocket('ws://127.0.0.1:'+server.address().port);
    sockets.push(socket);
    await once(socket,'open');
    function wait(type,accept=()=>true){
      return new Promise((resolve,reject)=>{
        function receive(e){
          const m=JSON.parse(e.data);
          if(m.t==='closed'||m.t==='error'){
            reject(Error(name+' received '+JSON.stringify(m)));
          }else if(m.t===type && accept(m))resolve(m);
          else return;
          socket.removeEventListener('message',receive);
        }
        socket.addEventListener('message',receive);
      });
    }
    const send=m=>socket.send(JSON.stringify(m));
    const event=(kind,data)=>send({t:'evt',kind,data});
    const state=async check=>(await wait('evt',m=>m.kind==='arenaState' && check(m.data))).data;
    const flush=()=>{
      const ts=++nonce;
      send({t:'ping',ts});
      return wait('pong',m=>m.ts===ts);
    };
    send(code?{t:'join',name,code,scoreTicket}:{t:'host',name,mode:'wingman'});
    const hello=await wait('welcome');
    code??=hello.code;
    assert.equal(hello.code,code);
    if(!hello.host)send({t:'ready',ready:true});
    await flush();
    return {name,socket,wait,event,state,flush,id:hello.id,ticket:hello.scoreTicket};
  }
  const group=[];
  for(const name of ['Alpha','Bravo','Charlie','Delta'])group.push(await connect(name));
  const [lead,victim]=group;
  lead.event('arenaOpen',{map:'lagoon',teams:true,killLimit:10,manualRespawn:true});
  let snapshot=await lead.state(s=>s.rows.length===4);
  const id=snapshot.id;
  const row=(p,s=snapshot)=>s.rows.find(r=>r.id===p.id);
  const life=p=>({id,life:row(p).life});
  const oldLead=life(lead),oldVictim=life(victim);
  const pose=z=>[0,520,z,0,0,0,1,0,0,0];
  const shot=[0,520,35,0,0,-1];
  async function engage(shooter,target,hits){
    for(let i=1;i<=hits;i++){
      now+=120;
      shooter.event('arenaPose',{...life(shooter),pose:pose(40)});
      target.event('arenaPose',{...life(target),pose:pose(0)});
      shooter.event('arenaShot',{...life(shooter),shot});
      shooter.event('arenaShot',{...life(shooter),shot}); // duplicate in the same burst
      await Promise.all([shooter.flush(),target.flush()]);
      now+=100;
      snapshot=await shooter.state(s=>row(shooter,s)?.gunHits>=i);
      assert.equal(row(shooter).gunHits,i);
    }
  }
  now+=2200;
  await engage(lead,victim,8);
  assert.equal(row(victim).hp,0);
  assert.equal(row(lead).kills,1);
  victim.event('arenaCrash',oldVictim);
  victim.event('arenaCrash',oldVictim);
  await victim.flush();

  // Promote all four pilots, then promote a returned pilot a second time.
  // Bravo is still waiting for a manual respawn, even when hosting.
  for(let turn=0;turn<5;turn++){
    const out=group.shift(),next=group[0];
    const departed=row(out),successor=row(next);
    const transfer=next.wait('room',m=>m.hostId===next.id && m.players.length===3);
    out.socket.close();
    const promoted=await transfer;
    assert.equal(promoted.seats.pilot,next.id);
    assert.ok(!promoted.players.some(p=>p.id===out.id));
    await next.state(s=>s.rows.length===3 && !row(out,s));
    const roster=next.wait('room',m=>m.players.length===4 && m.players.every(p=>p.ready));
    const back=await connect(out.name,out.ticket);
    group.push(back);
    const room=await roster;
    assert.equal(room.code,code);
    assert.equal(room.hostId,next.id);
    assert.equal(room.players.filter(p=>p.host).length,1);
    assert.equal(room.players.find(p=>p.id===back.id).seat,'wingman');
    assert.equal(new Set(room.players.map(p=>p.scoreId)).size,4);
    assert.notEqual(back.id,out.id);
    assert.notEqual(back.ticket,out.ticket);
    // A late stop from the former host must not cancel the successor's match.
    back.event('arenaStop',{id});
    await back.flush();
    const states=await Promise.all(group.map(p=>p.state(s=>s.rows.length===4 && row(back,s))));
    for(const s of states){
      assert.equal(s.id,id);
      assert.equal(new Set(s.rows.map(r=>r.slot)).size,4);
      assert.equal(row(next,s).life,successor.life);
      for(const key of ['hp','team','kills','deaths','assists','gunHits'])
        assert.equal(row(back,s)[key],departed[key],out.name+' '+key);
      assert.deepEqual(s.teams,{red:1,blue:0});
      assert.equal(s.rows.reduce((n,r)=>n+r.kills,0),1);
      assert.equal(s.rows.reduce((n,r)=>n+r.deaths,0),1);
    }
    snapshot=states[0];
  }
  const alpha=group.find(p=>p.name==='Alpha'),bravo=group.find(p=>p.name==='Bravo');
  assert.equal(row(bravo).hp,0);
  assert.equal(row(bravo).life,oldVictim.life);
  now+=3100;
  const kit={...life(bravo),model:'catalina',weapon:'fifty_cal'};
  bravo.event('arenaRespawn',kit);
  bravo.event('arenaRespawn',kit);
  snapshot=await bravo.state(s=>row(bravo,s)?.hp===100);
  assert.notEqual(row(bravo).life,oldVictim.life);
  assert.notEqual(row(alpha).life,oldLead.life);

  // Deliver old packets after protection expires, with a fresh valid shot
  // geometry so a mistakenly accepted packet would change the scoreboard.
  now+=2200;
  alpha.event('arenaPose',{...life(alpha),pose:pose(40)});
  bravo.event('arenaPose',{...life(bravo),pose:pose(0)});
  await Promise.all([alpha.flush(),bravo.flush()]);
  now+=100;
  alpha.event('arenaShot',{...oldLead,shot});
  alpha.event('arenaPose',{...oldLead,pose:pose(900)});
  bravo.event('arenaCrash',oldVictim);
  bravo.event('arenaCrash',{...life(bravo),id:'earlier-round'});
  bravo.event('arenaRespawn',kit);
  await Promise.all([alpha.flush(),bravo.flush()]);
  now+=100;
  snapshot=await bravo.state(s=>!!row(alpha,s)?.pose);
  assert.deepEqual(row(alpha).pose,pose(40));
  assert.equal(row(alpha).gunHits,8);
  assert.equal(row(bravo).hp,100);
  assert.equal(row(bravo).deaths,1);
  await engage(bravo,alpha,8);
  assert.equal(snapshot.id,id);
  assert.deepEqual(snapshot.teams,{red:1,blue:1});
  for(const p of [alpha,bravo]){
    assert.equal(row(p).kills,1);
    assert.equal(row(p).deaths,1);
    assert.equal(row(p).gunHits,8);
  }
});
