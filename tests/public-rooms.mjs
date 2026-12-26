import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRelayServer} from '../server/relay.mjs';
import {packWorldSnapshot,unpackWorldSnapshot} from '../src/net/MultiplayerProtocol.ts';
import {Breakwater} from '../src/game/Breakwater.ts';

// Use hosted routing on an ephemeral loopback listener. The static handler
// rejects unregistered assets just as hosted.mjs does for /rooms.
async function setup(t,mode='wingman'){
  const server=createRelayServer({serveGame:(_,res)=>res.writeHead(404).end()});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const address='127.0.0.1:'+server.address().port;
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
  async function open(){
    const socket=new WebSocket('ws://'+address);
    sockets.push(socket);
    await once(socket,'open');
    const send=packet=>socket.send(JSON.stringify(packet));
    function request(packet,type,accept=()=>true){
      return new Promise((resolve,reject)=>{
        const receive=e=>{
          const m=JSON.parse(e.data);
          const match=m.t===type && accept(m);
          if(!match && m.t!=='error' && !(m.t==='welcome' && type==='error'))return;
          socket.removeEventListener('message',receive);
          if(match)resolve(m);
          else reject(Error('Expected '+type+', received '+m.t+' '+(m.code??'')));
        };
        socket.addEventListener('message',receive);
        if(packet)send(packet);
      });
    }
    const browse=async()=>{
      const response=await request({t:'browse'},'directory');
      assert.deepEqual(Object.keys(response).sort(),['rooms','t']);
      return response.rooms;
    };
    const denied=async(packet,code)=>{
      const error=await request(packet,'error');
      assert.equal(error.code,code);
      return error;
    };
    const publish=listed=>request({t:'publish',listed},'room',m=>m.listed===listed);
    return {socket,send,request,browse,denied,publish};
  }
  const host=await open(),visitor=await open();
  const room=host.request(null,'room');
  const lead=await host.request({t:'host',mode,name:'Private Pilot'},'welcome');
  assert.equal((await room).listed,false);
  return {host,lead,visitor,open,address};
}

function onlyListing(rows,players=1,active={}){
  assert.equal(rows.length,1);
  const [{listing}]=rows;
  assert.match(listing,/^[0-9a-f]{32}$/);
  // Strictly allow-list public fields, including on an active round. The
  // host, crew, invite code, tickets and flight setup stay inside the room.
  assert.deepEqual(rows,[{listing,players,capacity:16,active:!!active.mode,...active}]);
  return listing;
}

test('Hosted discovery is opt-in, host-controlled and separate from legacy listings',{timeout:8000},async t=>{
  const {host,lead,visitor,open,address}=await setup(t);
  assert.deepEqual(await visitor.browse(),[]);
  await visitor.denied({t:'publish',listed:true},'HOST_ONLY');
  const wing=await open();
  await wing.request({t:'join',code:lead.code,name:'Private Wing'},'welcome');
  await wing.denied({t:'publish',listed:true},'HOST_ONLY');
  assert.deepEqual(await visitor.browse(),[]);
  const changed=wing.request(null,'room',m=>m.listed);
  await host.publish(true);
  assert.equal((await changed).code,lead.code);
  const listing=onlyListing(await visitor.browse(),2);
  await wing.denied({t:'publish',listed:false},'HOST_ONLY');
  await host.publish(true);
  assert.equal(onlyListing(await visitor.browse(),2),listing);
  assert.deepEqual(await visitor.request({t:'list'},'rooms'),{t:'rooms',rooms:[]});
  const response=await fetch('http://'+address+'/rooms');
  assert.equal(response.status,404);
  assert.equal(await response.text(),'');
  const join=await visitor.request({t:'join',listing,name:'Observer'},'welcome');
  assert.equal(join.code,lead.code);
  assert.equal(join.host,false);
  assert.ok(join.scoreTicket && join.scoreTicket!==lead.scoreTicket);
});

test('The lobby preview only shows a host-selected known game and map',async t=>{
  const {host,visitor,open,lead}=await setup(t);
  const wing=await open();
  await wing.request({t:'join',code:lead.code,name:'Secret'},'welcome');
  await host.publish(true);
  const listing=onlyListing(await visitor.browse(),2);
  const plan=(source,choice,map)=>source.send({t:'evt',kind:'flightPlan',data:{choice,map,brief:'Private flight',fields:{name:'Private'}}});
  plan(host,'arena','lagoon');
  await host.publish(true);
  plan(wing,'teams','rift');
  await wing.request({t:'list'},'rooms');
  assert.deepEqual(await visitor.browse(),[{listing,players:2,capacity:16,active:false,mode:'ffa',map:'lagoon'}]);
  plan(host,'coop-canyon','rift');
  await host.publish(true);
  assert.deepEqual(await visitor.browse(),[{listing,players:2,capacity:12,active:false,mode:'canyon',map:'rift'}]);
  for(const choice of ['blackout','coop-blackout']){
    plan(host,choice,'lagoon');
    await host.publish(true);
    assert.deepEqual(await visitor.browse(),[{listing,players:2,capacity:16,active:false,mode:'blackout',map:'lagoon'}]);
  }
  for(const [choice,map] of [['__proto__','rift'],['duel','Secret']]){
    plan(host,choice,map);
    await host.publish(true);
    onlyListing(await visitor.browse(),2);
  }
});

test('Operation Blackout shares the chosen branch and site damage with a late wingman only inside the flight',{timeout:8000},async t=>{
  const {host,visitor,open}=await setup(t);
  host.send({t:'evt',kind:'flightPlan',data:{choice:'coop-blackout',map:'lagoon'}});
  await host.publish(true);
  const [{listing}]=await visitor.browse();
  const boats=[1,2,3].map(n=>({id:'gunboat-'+n,position:{x:500*n,z:0}}));
  let wing;
  for(const firstSite of ['radar','fuel']){
    const strike=firstSite==='radar';
    const mission=new Breakwater(false,true);
    mission.damageRadar(strike?100:25);
    mission.damageFuel(strike?60:100);
    mission.update(45,boats,[]);
    assert.equal(mission.state.route,strike?'strike':'recon');
    const extra={sortie:'free',map:'lagoon',flightId:strike?42:43,boats:3,fighter:'mitchell',breakwater:mission.state};
    if(!wing){
      wing=await open();
      await wing.request({t:'join',listing},'welcome');
    }
    const snap=wing.request(null,'snap');
    host.send(packWorldSnapshot({
      ship:{pos:{x:0,y:320,z:0},quat:{x:0,y:0,z:0,w:1},vel:{x:0,y:0,z:-60},hull:1,throttle:.8,flaps:0},
      tick:1,turret:{yaw:0,pitch:0,firing:false},enemies:[],objectives:[],
      mission:{state:'playing',missionTime:45,score:350,rescued:0,defused:0,enemiesDestroyed:0},extra
    },5000));
    const received=unpackWorldSnapshot(await snap).extra;
    assert.deepEqual(received,extra);
    const remote=new Breakwater(false,received.breakwater.blackout);
    remote.sync(received.breakwater);
    assert.deepEqual(remote.state,mission.state);
    assert.deepEqual(await visitor.browse(),[{listing,players:2,capacity:16,active:false,mode:'blackout',map:'lagoon'}]);
  }
});

test('Public crew visitors choose a seat explicitly while invite codes retain automatic assignment',{timeout:8000},async t=>{
  const {host,lead,visitor,open}=await setup(t,'multi_crew');
  await host.publish(true);
  const listing=onlyListing(await visitor.browse());
  const roster=visitor.request(null,'room');
  const guest=await visitor.request({t:'join',listing,name:'Visitor'},'welcome');
  const room=await roster;
  const row=room.players.find(p=>p.id===guest.id);
  assert.equal(row.ready,false);
  assert.equal(row.seat,'none');
  assert.deepEqual(room.seats,{pilot:lead.id,gunner:null,ops:null});
  const invited=await open();
  const claimed=visitor.request(null,'room',m=>!!m.seats.gunner);
  const gunner=await invited.request({t:'join',code:lead.code},'welcome');
  assert.equal((await claimed).seats.gunner,gunner.id);
  const assigned=await visitor.request({t:'claim',role:'ops'},'room',m=>m.seats.ops===guest.id);
  assert.equal(assigned.players.find(p=>p.id===guest.id).ready,true);
  const closed=visitor.request(null,'closed');
  host.socket.close();
  await closed;
  assert.deepEqual(await visitor.browse(),[]);
  await visitor.denied({t:'join',listing},'ROOM_NOT_FOUND');
});

test('Lock and private transitions revoke old listings without breaking code and ticket rejoin',{timeout:8000},async t=>{
  const {host,lead,visitor,open}=await setup(t);
  await host.publish(true);
  const first=onlyListing(await visitor.browse());
  const wing=await open();
  const welcome=await wing.request({t:'join',listing:first},'welcome');
  const roster=await host.request({t:'lock',locked:true},'room',m=>m.locked);
  const score=roster.players.find(p=>p.id===welcome.id).scoreId;
  assert.ok(score);
  assert.equal(roster.listed,false);
  assert.deepEqual(await visitor.browse(),[]);
  await host.denied({t:'publish',listed:true},'ROOM_LOCKED');
  const stale=await visitor.denied({t:'join',listing:first},'ROOM_NOT_FOUND');
  assert.ok(!JSON.stringify(stale).includes(lead.code));
  const missing=await visitor.denied({t:'join',listing:null,code:lead.code},'ROOM_NOT_FOUND');
  assert.deepEqual(stale,missing);
  await host.request({t:'lock',locked:false},'room',m=>!m.locked);
  assert.deepEqual(await visitor.browse(),[]);
  await host.publish(true);
  const second=onlyListing(await visitor.browse(),2);
  assert.notEqual(first,second);
  await visitor.denied({t:'join',listing:first,code:lead.code},'ROOM_NOT_FOUND');
  await host.publish(false);
  assert.deepEqual(await visitor.browse(),[]);
  const left=host.request(null,'room',m=>m.players.length===1);
  wing.socket.close();
  await left;
  const scoreTicket=welcome.scoreTicket;
  await visitor.denied({t:'join',listing:second,scoreTicket},'ROOM_NOT_FOUND');
  const back=visitor.request(null,'room');
  const restored=await visitor.request({t:'join',code:lead.code,scoreTicket},'welcome');
  assert.notEqual(restored.scoreTicket,scoreTicket);
  assert.equal((await back).players.find(p=>p.id===restored.id).scoreId,score);
});

test('A full room disappears and a stale public join cannot exceed the pilot cap',{timeout:10000},async t=>{
  const {host,lead,visitor,open}=await setup(t);
  await host.publish(true);
  const listing=onlyListing(await visitor.browse());
  const wings=await Promise.all(Array.from({length:15},()=>open()));
  await Promise.all(wings.slice(0,14).map(p=>p.request({t:'join',listing},'welcome')));
  assert.equal(onlyListing(await visitor.browse(),15),listing);
  const full=host.request(null,'room',m=>m.players.length===16);
  await wings[14].request({t:'join',listing},'welcome');
  await full;
  assert.deepEqual(await visitor.browse(),[]);
  const error=await visitor.denied({t:'join',listing},'ROOM_NOT_FOUND');
  assert.ok(!JSON.stringify(error).includes(lead.code));
  await visitor.denied({t:'join',code:lead.code},'ROOM_FULL');
  const vacancy=host.request(null,'room',m=>m.players.length===15);
  wings[14].socket.close();
  await vacancy;
  onlyListing(await visitor.browse(),15);
});

test('Live team battle permits late entry but host migration requires a fresh opt-in',{timeout:10000},async t=>{
  const {host,lead,visitor,open}=await setup(t);
  await host.publish(true);
  const listing=onlyListing(await visitor.browse());
  async function readyPilot(){
    const p=await open();
    const {id}=await p.request({t:'join',listing},'welcome');
    await p.request({t:'ready',ready:true},'room',m=>m.players.some(row=>row.id===id && row.ready));
    return {...p,id};
  }
  const next=await readyPilot();
  const state=(p,n)=>p.request(null,'evt',m=>m.kind==='arenaState' && m.data.rows.length===n);
  const initial=state(next,2);
  host.send({t:'evt',kind:'arenaOpen',data:{map:'lagoon',teams:true}});
  const match=(await initial).data.id;
  const details={map:'lagoon',mode:'teams'};
  assert.equal(onlyListing(await visitor.browse(),2,details),listing);
  const late=await readyPilot();
  assert.equal((await state(late,3)).data.id,match);
  const transfer=next.request(null,'room',m=>m.hostId===next.id);
  host.socket.close();
  assert.equal((await transfer).listed,false);
  assert.equal((await state(late,2)).data.id,match);
  assert.deepEqual(await visitor.browse(),[]);
  await next.publish(true);
  const fresh=onlyListing(await visitor.browse(),2,details);
  assert.notEqual(fresh,listing);
  await visitor.denied({t:'join',listing},'ROOM_NOT_FOUND');
  const back=await visitor.request({t:'join',code:lead.code,scoreTicket:lead.scoreTicket},'welcome');
  assert.equal(back.host,false);
  assert.equal(back.code,lead.code);
});
