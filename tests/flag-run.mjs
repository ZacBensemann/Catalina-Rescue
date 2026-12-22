import {flagLaunch} from '../server/flag-launch.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRelayServer} from '../server/relay.mjs';
import {arenaEvent,beforeSeatChange,tickArena} from '../server/arena.mjs';
import {unpackArenaRows} from '../server/arena-codec.mjs';
import {createFlags} from '../server/flags.mjs';

function open(settings={},extra=false){
  const room={hostId:'lead',players:new Map()};
  function join(id){
    const p={id,name:id,seat:id===room.hostId?'pilot':'wingman',ready:true,sendRawText(text){
      const msg=JSON.parse(text);
      if(msg.kind==='arenaState')p.state=msg.data;
    }};
    room.players.set(id,p);
    return p;
  }
  const lead=join('lead'),wing=join('wing'),ally=extra && join('ally');
  arenaEvent(room,lead,'arenaOpen',{map:'lagoon',teams:true,flags:true,...settings},1000);
  const a=room.arena;
  const tick=now=>tickArena(room,now);
  function send(p,kind,now,data={}){
    arenaEvent(room,p,kind,{id:a.id,life:a.rows.get(p.id)?.life,...data},now);
  }
  function fly(p,base,now,height=450,dx=0){
    const {x,z}=a.flags.bases[base];
    send(p,'arenaPose',now,{pose:[x+dx,height,z,0,0,0,1,0,0,0]});
  }
  return {room,lead,wing,ally,a,send,fly,tick,join};
}

test('Flag Run is opt-in, exclusive of Quick Play and uses safe opposite sites',()=>{
  for(const options of [{teams:false},{flags:'true'},{flags:false},{quickPlay:true}]){
    assert.equal(open(options).lead.state.flags,undefined);
  }
  for(const map of ['lagoon','coral','reach','spires','fjord','rift']){
    const {lead,wing}=open({map,killLimit:1,minutes:15,control:true,rotating:true});
    const {flags,killLimit,zone,clock,manualRespawn,carrierStart}=lead.state;
    assert.deepEqual(flags,wing.state.flags);
    assert.deepEqual(flags,{red:0,blue:0,goal:3,radius:240,ceiling:1000,bases:
      map==='fjord'?{red:{x:0,z:1300},blue:{x:0,z:-1300}}:
      map==='rift'?{red:{x:-1300,z:0},blue:{x:1300,z:0}}:
      {red:{x:-650,z:1126},blue:{x:650,z:1126}}});
    assert.equal(killLimit,0);
    assert.equal(zone,undefined);
    assert.equal(carrierStart,undefined);
    assert.equal(manualRespawn,true);
    assert.deepEqual(clock,{seconds:300,overtime:false});
  }
});

test('Optional Fjord deck launches start beside home flags and cannot steal under protection',()=>{
  const {a,lead,wing,fly,send,tick}=open({map:'fjord',carrierStart:true});
  assert.equal(lead.state.carrierStart,true);
  for(const p of [lead,wing]){
    const {team}=a.rows.get(p.id);
    const {x,z,reverse}=a.carriers[team];
    const base=a.flags.bases[team];
    assert(Math.hypot(base.x-x,base.z-z)<=a.flags.radius);
    send(p,'arenaPose',4000,{pose:[x,19.5,z+(reverse?-105:105),0,0,0,1,0,0,0]});
  }
  tick(4000);
  assert(lead.state.rows.every(r=>r.deckProtected));
  assert.deepEqual(lead.state.flags,createFlags('fjord'));
  fly(lead,'blue',4300);
  tick(4300);
  assert.equal(wing.state.rows.find(r=>r.id===lead.id).deckProtected,undefined);
  assert.equal(wing.state.flags.bases.blue.carrier,lead.id);
});

test('Pickup and delivery require exposed airborne poses inside the cylinders',()=>{
  const {lead,wing,fly,tick}=open();
  for(const [now,height,dx] of [[2900,500,0],[3050,9,0],[3100,1001,0],[3150,500,241]]){
    fly(lead,'blue',now,height,dx);
    tick(now);
    assert.equal(lead.state.flags.bases.blue.carrier,undefined);
  }
  fly(lead,'blue',3200,1000,240);
  tick(3200);
  assert.equal(wing.state.flags.bases.blue.carrier,lead.id);
  assert.equal(wing.state.flags.captures,undefined);
  assert.match(wing.state.feed,/lead took the Blue flag/);
  fly(lead,'red',3300,1001);
  tick(3300);
  assert.equal(lead.state.flags.red,0);
  fly(lead,'red',3400,10);
  tick(3400);
  assert.match(wing.state.feed,/lead scored for Red/);
  for(let at=3450;at<=4000;at+=50){
    fly(lead,'red',at);
    tick(at);
    assert.equal(wing.state.flags.red,1);
    assert.deepEqual(wing.state.flags.captures,{[lead.id]:1});
    assert.equal(wing.state.flags.bases.blue.carrier,undefined);
  }
});

test('Only the delivering pilots receive capture credit and rematches clear the tally',()=>{
  const {lead,ally,wing,fly,tick,send}=open({},true);
  let at=3200;
  for(const runner of [lead,ally,lead]){
    fly(runner,'blue',at);
    tick(at);
    fly(runner,'red',at+100);
    tick(at+100);
    at+=200;
  }
  for(const p of [lead,ally,wing]){
    assert.equal(p.state.flags.red,3);
    assert.deepEqual(p.state.flags.captures,{[lead.id]:2,[ally.id]:1});
  }
  send(lead,'arenaRematch',at);
  assert.equal(wing.state.flags.red,0);
  assert.equal(wing.state.flags.captures,undefined);
});

test('Both teams can carry and score together, including a simultaneous third capture',()=>{
  const {lead,wing,fly,tick}=open();
  for(let n=0;n<3;n++){
    const at=3200+n*500;
    fly(lead,'blue',at);
    fly(wing,'red',at);
    tick(at);
    assert.equal(lead.state.flags.bases.red.carrier,wing.id);
    assert.equal(lead.state.flags.bases.blue.carrier,lead.id);
    fly(lead,'red',at+250);
    fly(wing,'blue',at+250);
    tick(at+250);
    assert.equal(lead.state.flags.red,n+1);
    assert.deepEqual(lead.state.flags.captures,{[lead.id]:n+1,[wing.id]:n+1});
    assert.deepEqual(lead.state.flags,wing.state.flags);
    assert.equal(wing.state.flags.blue,n+1);
    assert.equal(wing.state.winner,n===2?'draw':undefined);
  }
});

test('A second attacker waiting inside the base cannot instantly steal a returned flag',()=>{
  const {lead,ally,fly,tick}=open({},true);
  fly(lead,'blue',3200);
  fly(ally,'blue',3200);
  tick(3200);
  assert.equal(lead.state.flags.bases.blue.carrier,lead.id);
  fly(lead,'red',3300);
  tick(3300);
  fly(ally,'blue',3350);
  tick(3350);
  assert.equal(lead.state.flags.bases.blue.carrier,undefined);
  fly(ally,'blue',3400,500,300);
  tick(3400);
  fly(ally,'blue',3450);
  tick(3450);
  assert.equal(lead.state.flags.bases.blue.carrier,ally.id);
});

test('Death, bailout, stale positions and a changed life all reset a run',()=>{
  for(const cause of ['arenaCrash','arenaBail','stale','late','life']){
    const {a,lead,wing,fly,tick,send}=open();
    fly(lead,'blue',3200);
    tick(3200);
    const runner=a.rows.get(lead.id);
    assert.equal(wing.state.flags.bases.blue.carrier,lead.id);
    const at=cause==='stale' || cause==='late'?3951:3250;
    if(cause==='arenaBail')runner.hp=90;
    if(cause==='life')runner.life++;
    if(cause!=='stale')fly(lead,'red',at);
    if(cause.startsWith('arena'))send(lead,cause,at);
    tick(at);
    assert.deepEqual(wing.state.flags,createFlags('lagoon'),cause);
    assert.match(wing.state.feed,/Blue flag returned/);
    if(cause.startsWith('arena')){
      tick(at+6000);
      assert.equal(runner.hp,0);
      const oldLife=runner.life;
      send(lead,'arenaRespawn',at+6050,{model:'zero',weapon:'heavy'});
      tick(at+6050);
      assert.notEqual(runner.life,oldLife);
      fly(lead,'red',at+8200);
      tick(at+8200);
      assert.equal(lead.state.flags.red,0);
    }
  }
});

test('Host transfer returns the departing flag, preserves the successor’s run and allows a clean rematch',()=>{
  const {room,lead,wing,ally,fly,tick,a}=open({},true);
  fly(lead,'blue',3100);
  fly(wing,'red',3100);
  tick(3100);
  room.players.delete(lead.id);
  room.hostId=wing.id;
  wing.seat='pilot';
  tick(3150);
  assert.equal(wing.state.flags.bases.blue.carrier,undefined);
  assert.equal(wing.state.flags.bases.red.carrier,wing.id);
  for(let n=0;n<3;n++){
    const at=3200+n*400;
    if(n){fly(wing,'red',at);tick(at);}
    fly(wing,'blue',at+100);
    tick(at+100);
    assert.equal(ally.state.flags.blue,n+1);
  }
  assert.equal(ally.state.winner,'blue');
  assert.deepEqual(ally.state.teams,{red:0,blue:0});
  arenaEvent(room,wing,'arenaRematch',{id:a.id,flags:false},4300);
  assert.notEqual(wing.state.id,a.id);
  assert.equal(wing.state.winner,undefined);
  assert.deepEqual(ally.state.flags,createFlags('lagoon'));
  assert.equal(ally.state.clock.seconds,300);
});

test('An idle carrier loses the flag after 750 ms even when the connection stays open',()=>{
  const {wing,lead,fly,tick,send}=open();
  fly(wing,'red',3200);
  tick(3200);
  tick(3950);
  assert.equal(lead.state.flags.bases.red.carrier,wing.id);
  // Non-position traffic does not renew the pose.
  send(wing,'arenaOrder',3951,{order:'regroup'});
  tick(3951);
  assert.equal(lead.state.flags.bases.red.carrier,undefined);
  assert.equal(wing.state.rows.find(r=>r.id===wing.id).pose,null);
  fly(wing,'blue',4000);
  tick(4000);
  assert.equal(lead.state.flags.blue,0);
});

test('Leaving the pilot seat discards a queued delivery and reclaiming the seat cannot restore it',()=>{
  const {wing,lead,a,fly,tick}=open();
  fly(wing,'red',3200);
  tick(3200);
  const life=a.rows.get(wing.id).life;
  fly(wing,'blue',3210);
  assert(a.rows.get(wing.id).pendingPose);
  wing.seat='gunner';
  tick(3250);
  assert.deepEqual(lead.state.flags,createFlags('lagoon'));
  wing.seat='wingman';
  tick(3300);
  assert.notEqual(a.rows.get(wing.id).life,life);
  assert.equal(a.rows.get(wing.id).team,'blue');
  fly(wing,'blue',3350);
  tick(3350);
  assert.deepEqual(lead.state.flags,createFlags('lagoon'));
});

test('A change of allegiance invalidates the old run even if the flight id is unchanged',()=>{
  const {wing,lead,a,fly,tick}=open();
  fly(wing,'red',3200);
  tick(3200);
  // Team assignment is authoritative. A client cannot request this directly.
  a.rows.get(wing.id).team='red';
  tick(3250);
  assert.deepEqual(lead.state.flags,createFlags('lagoon'));
  assert.match(lead.state.feed,/Red flag returned/);
});

test('Packed and legacy pilots agree through the eight-seat threshold and a carrier reconnect',()=>{
  const {room,lead,wing,ally,join,fly,tick,a}=open({},true);
  lead.arenaCodec=1;
  for(let i=0;i<5;i++)join('pilot-'+i);
  function compare(count){
    const {packedRows,rows,...rest}=lead.state;
    assert.equal(!!packedRows,count>=8);
    assert.equal(!!rows,count<8);
    const decoded=packedRows?unpackArenaRows(packedRows):rows;
    assert.equal(decoded.length,count);
    assert.deepEqual({...rest,rows:decoded},ally.state);
  }
  fly(wing,'red',3200);
  tick(3200);
  compare(8);
  assert.equal(lead.state.flags.bases.red.carrier,wing.id);
  const {life,scoreId}=a.rows.get(wing.id);
  room.players.delete(wing.id);
  tick(3250);
  compare(7);
  assert.deepEqual(lead.state.flags,createFlags('lagoon'));
  const back=join('new-socket');
  back.scoreId=scoreId;
  tick(3300);
  compare(8);
  assert.notEqual(a.rows.get(back.id).life,life);
  assert.equal(a.rows.get(back.id).team,'blue');
  fly(back,'blue',3350);
  tick(3350);
  assert.equal(lead.state.flags.blue,0);
  fly(back,'red',3400);
  tick(3400);
  compare(8);
  assert.equal(lead.state.flags.bases.red.carrier,back.id);
  fly(back,'blue',3450);
  tick(3450);
  compare(8);
  assert.equal(lead.state.flags.blue,1);
  assert.deepEqual(lead.state.flags.captures,{[back.id]:1});
});

test('The timer and hosted cutoff use captures, ignoring kills and ending ties without overtime',()=>{
  for(const trial of [false,true])for(const tied of [false,true]){
    const {room,lead,wing,a,fly,tick}=open({killLimit:1});
    a.teams.blue=4;
    if(!tied){
      fly(lead,'blue',3100);
      tick(3100);
      fly(lead,'red',3200);
      tick(3200);
    }
    const end=trial?15000:301000;
    if(trial)room.betaEndsAt=end;
    tick(end-1);
    assert.equal(lead.state.winner,undefined);
    tick(end);
    assert.equal(wing.state.winner,tied?'draw':'red');
    assert.deepEqual(lead.state.clock,{seconds:0,overtime:false});
  }
});

test('A late tick accepts a last-instant delivery but never a pose after the clock expired',()=>{
  for(const late of [false,true]){
    const {lead,fly,tick}=open();
    fly(lead,'blue',300750);
    tick(300750);
    fly(lead,'red',late?301001:301000);
    tick(301050);
    assert.equal(lead.state.winner,late?'draw':'red');
    assert.equal(lead.state.flags.red,late?0:1);
  }
});

test('Disconnecting after full time clears the absent carrier without changing the result',()=>{
  const {room,lead,wing,fly,tick}=open();
  fly(lead,'blue',3100);
  tick(3100);
  fly(lead,'red',3200);
  tick(3200);
  fly(wing,'red',300950);
  tick(300950);
  assert.equal(lead.state.flags.bases.red.carrier,wing.id);
  tick(301000);
  assert.equal(lead.state.winner,'red');
  room.players.delete(wing.id);
  tick(301050);
  assert.equal(lead.state.flags.bases.red.carrier,undefined);
  assert.equal(lead.state.winner,'red');
  assert.equal(lead.state.flags.red,1);
  assert.equal(lead.state.flags.blue,0);
  assert.equal(lead.state.clock.seconds,0);
});

test('A departure after the deadline cannot erase a valid delivery awaiting the final tick',t=>{
  const {room,lead,wing,fly,tick}=open();
  fly(wing,'red',300900);
  tick(300900);
  fly(wing,'blue',301000);
  t.mock.method(Date,'now',()=>301001);
  beforeSeatChange(room,wing);
  room.players.delete(wing.id);
  tick(301050);
  assert.equal(lead.state.winner,'blue');
  assert.equal(lead.state.flags.blue,1);
  assert.equal(lead.state.flags.bases.red.carrier,undefined);
});

test('Back-to-back seat or readiness changes cancel a run between relay snapshots',{timeout:5000},async t=>{
  const server=createRelayServer({serveGame:(_,res)=>res.end()});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='ws://127.0.0.1:'+server.address().port;
  const host=new WebSocket(url),wing=new WebSocket(url);
  t.after(()=>{wing.close();host.close();server.close();});
  await Promise.all([once(host,'open'),once(wing,'open')]);
  const send=(ws,msg)=>ws.send(JSON.stringify(msg));
  async function wait(ws,type,check=()=>true){
    for(;;){
      const [event]=await once(ws,'message',{signal:t.signal});
      const packet=JSON.parse(event.data);
      if(packet.t===type && check(packet))return packet;
    }
  }
  const state=async check=>(await wait(host,'evt',m=>m.kind==='arenaState' && check(m.data))).data;
  send(host,{t:'host',mode:'wingman'});
  const {code}=await wait(host,'welcome');
  send(wing,{t:'join',code});
  const {id}=await wait(wing,'welcome');
  send(wing,{t:'ready',ready:true});
  await wait(host,'room',m=>m.players.some(p=>p.id===id && p.ready));
  send(host,{t:'evt',kind:'arenaOpen',data:{map:'lagoon',teams:true,flags:true}});
  const initial=await state(()=>true);
  const row=s=>s.rows.find(r=>r.id===id);
  const pose=(base,life)=>{
    const {x,z}=initial.flags.bases[base];
    send(wing,{t:'evt',kind:'arenaPose',data:{id:initial.id,life,pose:[x,500,z,0,0,0,1,0,0,0]}});
  };
  // Use the real relay cadence but skip the opening two-second spawn shield.
  const realNow=Date.now;
  t.mock.method(Date,'now',()=>realNow()+2200);
  let current=initial;
  for(const changes of [
    [{t:'claim',role:'gunner'},{t:'claim',role:'wingman'}],
    [{t:'ready',ready:false},{t:'ready',ready:true}],
  ]){
    pose('red',row(current).life);
    const taken=await state(s=>s.flags.bases.red.carrier===id);
    for(const msg of changes)send(wing,msg);
    pose('blue',row(taken).life);
    current=await state(s=>!s.flags.bases.red.carrier && row(s) &&
      (row(s).life!==row(taken).life || row(s).pose?.[0]===s.flags.bases.blue.x));
    assert.equal(current.flags.blue,0);
  }
});

test('All Flag Run air starts have clear approaches into the opposing gate',()=>{
  for(const map of ['fjord','rift','lagoon','reach','coral','spires']){
    const {bases,ceiling,radius}=createFlags(map);
    for(const team of ['red','blue']){
      const target=bases[team==='red'?'blue':'red'];
      const used=[];
      for(let slot=0;slot<16;slot++){
        const start=flagLaunch(bases,team,slot);
        const {x,y,z,yaw}=start;
        assert.ok(y>=10 && y<ceiling);
        for(const mate of used)assert.ok(Math.hypot(mate.x-x,mate.y-y,mate.z-z)>=160);
        used.push(start);
        const dx=target.x-x,dz=target.z-z;
        const ahead=-Math.sin(yaw)*dx-Math.cos(yaw)*dz;
        assert.ok(ahead>1000);
        assert.ok(Math.abs(dx*Math.cos(yaw)-dz*Math.sin(yaw))<radius);
      }
    }
  }
});
