import assert from 'node:assert/strict';
import {once} from 'node:events';
import test from 'node:test';
import {createRelayServer} from '../server/relay.mjs';

const remove=(playerId,lock=false)=>({t:'remove',playerId,lock});
const player=(room,id)=>room.players.find(p=>p.id===id);

async function setup(t){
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
  async function open(){
    const socket=new WebSocket('ws://127.0.0.1:'+server.address().port);
    sockets.push(socket);
    await once(socket,'open');
    function request(packet,type,accept=()=>true){
      return new Promise((resolve,reject)=>{
        function receive(event){
          const msg=JSON.parse(event.data);
          if(msg.t===type && accept(msg))resolve(msg);
          else if(msg.t==='error'||msg.t==='closed')reject(Error(JSON.stringify(msg)));
          else return;
          socket.removeEventListener('message',receive);
        }
        socket.addEventListener('message',receive);
        if(packet)socket.send(JSON.stringify(packet));
      });
    }
    const denied=async(packet,code)=>assert.equal((await request(packet,'error')).code,code);
    const browse=async()=> (await request({t:'browse'},'directory')).rooms;
    return {request,denied,browse};
  }
  const host=await open(),wing=await open();
  const lead=await host.request({t:'host',mode:'wingman'},'welcome');
  const guest=await wing.request({t:'join',code:lead.code},'welcome');
  const initial=await host.request({t:'publish',listed:true},'room',r=>r.listed);
  return {host,wing,open,lead,guest,initial};
}

test('Removal requires the current host, another member of this room and a valid request',
  {timeout:6000},async t=>{
  const {host,wing,open,lead,guest,initial}=await setup(t);
  const other=await open();
  await other.denied(remove(guest.id,true),'HOST_ONLY');
  const stranger=await other.request({t:'host',mode:'wingman'},'welcome');
  await wing.denied(remove(lead.id,true),'HOST_ONLY');
  await wing.denied(remove(guest.id),'HOST_ONLY');
  for(const packet of [
    remove(lead.id,true),remove(stranger.id,true),remove('absent',true),
    {t:'remove'},remove(null),remove([guest.id]),remove(guest.id,'true'),
    remove(guest.id,null),{...remove(guest.id,true),extra:true},
  ])await host.denied(packet,'INVALID_REMOVE');
  assert.deepEqual(await host.request({t:'publish',listed:true},'room'),initial);
  const untouched=await other.request({t:'publish',listed:false},'room');
  assert.equal(untouched.hostId,stranger.id);
  assert.equal(untouched.locked,false);
  assert.equal((await other.browse())[0].players,2);
});

test('Removing a wing pilot releases both crew stations and permits an ordinary ticketed return',
  {timeout:6000},async t=>{
  const {host,wing,open,lead,guest,initial}=await setup(t);
  const crew=[];
  for(const role of ['gunner','ops']){
    const device=await open();
    const {id}=await device.request({t:'join',code:lead.code},'welcome');
    await device.request({t:'claim',role,aircraftId:guest.id},'room',
      r=>player(r,id)?.aircraftId===guest.id && player(r,id).ready);
    crew.push({device,id,role});
  }
  const [listing]=await wing.browse();
  assert.equal(listing.players,4);
  const closed=wing.request(null,'closed');
  const released=crew.map(({device})=>device.request(null,'room',r=>!player(r,guest.id)));
  const room=await host.request(remove(guest.id),'room',r=>!player(r,guest.id));
  assert.deepEqual(await closed,{t:'closed',reason:'removed'});
  assert.equal(room.players.length,3);
  assert.ok(room.listed && !room.locked);
  assert.deepEqual(await wing.browse(),[{...listing,players:3}]);
  for(const state of await Promise.all(released))assert.deepEqual(state,room);
  for(const {id,role,device} of crew){
    const passenger=player(room,id);
    assert.equal(passenger.seat,'none');
    assert.equal(passenger.aircraftId,undefined);
    assert.equal(passenger.ready,false);
    await device.denied({t:'claim',role,aircraftId:guest.id},'NO_AIRCRAFT');
  }
  await wing.denied({t:'claim',role:'wingman'},'NOT_IN_ROOM');
  await host.denied(remove(guest.id,true),'INVALID_REMOVE');
  const roster=host.request(null,'room',r=>r.players.length===4);
  const back=await wing.request({t:'join',code:lead.code,scoreTicket:guest.scoreTicket},'welcome');
  const returned=player(await roster,back.id);
  assert.equal(returned.scoreId,player(initial,guest.id).scoreId);
  assert.notEqual(back.scoreTicket,guest.scoreTicket);
  assert.equal(returned.seat,'wingman');
  assert.equal(returned.ready,false);
});

test('Removing a lead gunner frees the seat without unlocking an already locked room',
  {timeout:6000},async t=>{
  const {host,wing,guest}=await setup(t);
  const seated=await wing.request({t:'claim',role:'gunner'},'room',r=>r.seats.gunner===guest.id);
  assert.equal(seated.seats.gunner,guest.id);
  await host.request({t:'lock',locked:true},'room',r=>r.locked);
  const closed=wing.request(null,'closed');
  const room=await host.request({t:'remove',playerId:guest.id},'room');
  assert.equal((await closed).reason,'removed');
  assert.equal(room.seats.gunner,null);
  assert.ok(room.locked && !room.listed);
});

test('Remove and lock broadcasts a locked roster, delists immediately and blocks rejoin until unlocked',
  {timeout:6000},async t=>{
  const {host,wing,open,lead,guest}=await setup(t);
  const observer=await open();
  const [{listing}]=await observer.browse();
  const closed=wing.request(null,'closed');
  // The first roster after removal must include both changes.
  const room=await host.request(remove(guest.id,true),'room');
  assert.deepEqual(await closed,{t:'closed',reason:'removed'});
  assert.equal(room.locked,true);
  assert.equal(room.listed,false);
  assert.deepEqual(room.players.map(p=>p.id),[lead.id]);
  assert.deepEqual(await observer.browse(),[]);
  const invite={t:'join',code:lead.code,scoreTicket:guest.scoreTicket};
  await wing.denied(invite,'ROOM_LOCKED');
  await observer.denied({t:'join',listing},'ROOM_NOT_FOUND');
  const unlocked=await host.request({t:'lock',locked:false},'room');
  assert.ok(!unlocked.locked && !unlocked.listed);
  await host.request({t:'publish',listed:true},'room',r=>r.listed);
  const [fresh]=await observer.browse();
  assert.notEqual(fresh.listing,listing);
  await observer.denied({t:'join',listing},'ROOM_NOT_FOUND');
  assert.equal((await wing.request(invite,'welcome')).code,lead.code);
});
