import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {createRelayServer} from '../server/relay.mjs';

const leadKit={model:'corsair',weapon:'autocannon'};
const wingKit={model:'mustang',weapon:'heavy'};
const reserve={model:'zero',weapon:'fifty_cal'};
const player=(room,id)=>room.players.find(p=>p.id===id);
const row=(state,id)=>state.rows.find(r=>r.id===id);

async function relay(t){
  const server=createRelayServer({serveGame:(_,res)=>res.end()});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const sockets=[];
  t.after(()=>{
    for(const socket of sockets)socket.close();
    server.close();
  });
  return async function connect(){
    const socket=new WebSocket('ws://127.0.0.1:'+server.address().port);
    sockets.push(socket);
    await once(socket,'open');
    const send=message=>socket.send(JSON.stringify(message));
    const wait=(type,match=()=>true)=>new Promise(resolve=>{
      function receive(event){
        const message=JSON.parse(event.data);
        if(message.t!==type || !match(message))return;
        socket.removeEventListener('message',receive);
        resolve(message);
      }
      socket.addEventListener('message',receive);
    });
    const state=async (check=()=>true)=>
      (await wait('evt',m=>m.kind==='arenaState' && check(m.data))).data;
    const event=(kind,data)=>send({t:'evt',kind,data});
    return {send,wait,state,event,close:()=>socket.close()};
  };
}

function checkKit(state,id,expected){
  const {model,weapon}=row(state,id);
  assert.deepEqual({model,weapon},expected);
}

test('After full time each pilot can change the next kit without changing the final flight',
  {timeout:5000},async t=>{
  const connect=await relay(t);
  const host=await connect(),wing=await connect();
  host.send({t:'host',mode:'wingman'});
  const {code,id:lead}=await host.wait('welcome');
  wing.send({t:'join',code});
  const {id:mate}=await wing.wait('welcome');
  wing.send({t:'ready',ready:true});
  await host.wait('room',r=>player(r,mate)?.ready);
  host.event('arenaOpen',{map:'lagoon',teams:true,flags:true});
  const {id}=await host.state();
  const realNow=Date.now;
  t.mock.method(Date,'now',()=>realNow()+301000);
  await host.state(s=>s.winner==='draw');
  host.send({t:'arenaLoadout',...leadKit});
  await wing.wait('room',r=>player(r,lead)?.arenaLoadout);
  wing.send({t:'arenaLoadout',...wingKit});
  const room=await host.wait('room',r=>player(r,mate)?.arenaLoadout);
  assert.deepEqual(player(room,lead).arenaLoadout,leadKit);
  assert.deepEqual(player(room,mate).arenaLoadout,wingKit);
  const final=await host.state(s=>s.id===id);
  for(const pilot of [lead,mate])checkKit(final,pilot,{model:'catalina',weapon:'fifty_cal'});
  const rematch=[host,wing].map(p=>p.state(s=>s.id!==id));
  host.event('arenaRematch',{id,hostLoadout:reserve});
  for(const state of await Promise.all(rematch)){
    checkKit(state,lead,leadKit);
    checkKit(state,mate,wingKit);
  }
});

test('Only an accepted host launch commits the host kit, including a replacement match',
  {timeout:5000},async t=>{
  const connect=await relay(t);
  const host=await connect(),wing=await connect();
  host.send({t:'host',mode:'wingman'});
  const {code,id:lead}=await host.wait('welcome');
  host.event('arenaOpen',{map:'reach',hostLoadout:reserve});
  await host.wait('error',m=>m.code==='NOT_READY');
  wing.send({t:'join',code});
  const {id:mate}=await wing.wait('welcome');
  wing.send({t:'arenaLoadout',...wingKit});
  wing.send({t:'ready',ready:true});
  const ready=await host.wait('room',r=>player(r,mate)?.ready);
  assert.equal(player(ready,lead).arenaLoadout,undefined);
  host.event('arenaOpen',{map:'reach',hostLoadout:{...leadKit,id:mate,localBoost:true}});
  const first=await host.state();
  checkKit(first,lead,leadKit);
  checkKit(first,mate,wingKit);
  wing.event('arenaOpen',{map:'coral',hostLoadout:reserve});
  wing.send({t:'rename',name:'Kea'});
  const unchanged=await host.wait('room',r=>player(r,mate)?.name==='Kea');
  assert.deepEqual(player(unchanged,lead).arenaLoadout,leadKit);
  const broadcast=wing.wait('room',r=>player(r,lead)?.arenaLoadout?.model===reserve.model);
  const opening=wing.state(s=>s.id!==first.id);
  host.event('arenaOpen',{map:'lagoon',hostLoadout:reserve});
  const second=await opening;
  checkKit(second,lead,reserve);
  checkKit(second,mate,wingKit);
  assert.deepEqual(player(await broadcast,lead).arenaLoadout,reserve);
  let previous=second.id;
  for(const invalid of [{...leadKit,weapon:'invalid'},{model:'spitfire'}]){
    host.event('arenaOpen',{map:'fjord',hostLoadout:invalid});
    const state=await host.state(s=>s.id!==previous);
    checkKit(state,lead,reserve);
    previous=state.id;
  }
});

test('Quick Play locks launch kits during the vote and replay',{timeout:5000},async t=>{
  const connect=await relay(t);
  const host=await connect();
  host.send({t:'host',mode:'wingman'});
  const {id}=await host.wait('welcome');
  host.send({t:'arenaLoadout',...leadKit});
  host.event('arenaOpen',{map:'lagoon',quickPlay:true,enemies:1});
  await host.state();
  const realNow=Date.now;
  let offset=301000;
  t.mock.method(Date,'now',()=>realNow()+offset);
  await host.state(s=>s.winner);
  for(const name of ['Kea','Tui']){
    if(name==='Tui'){
      offset+=5000;
      await host.state(s=>s.quickPlay.vote);
    }
    host.send({t:'arenaLoadout',...reserve});
    host.send({t:'rename',name});
    const room=await host.wait('room',r=>player(r,id)?.name===name);
    assert.deepEqual(player(room,id).arenaLoadout,leadKit);
  }
});

test('Each pilot launches with their own kit, uses online damage and keeps their draft on reconnect',
  {timeout:12000},async t=>{
  const connect=await relay(t);
  const host=await connect(),wing=await connect();
  host.send({t:'host',mode:'wingman'});
  const {code,id:lead}=await host.wait('welcome');
  wing.send({t:'join',code});
  const {id:mate,scoreTicket}=await wing.wait('welcome');
  host.send({t:'arenaLoadout',...leadKit,localBoost:true});
  await wing.wait('room',r=>player(r,lead)?.arenaLoadout);
  // An extra id must never change the other pilot's choice.
  wing.send({t:'arenaLoadout',...wingKit,id:lead,localBoost:true});
  await host.wait('room',r=>player(r,mate)?.arenaLoadout);
  for(const invalid of [{model:'zero'}, {weapon:'fifty_cal'},
      {model:'unknown',weapon:'heavy'}, {model:'zero',weapon:'unknown'}]){
    wing.send({t:'arenaLoadout',...invalid});
  }
  // A fresh ready broadcast is an ordered barrier after the invalid selections.
  const ready=[host,wing].map(p=>p.wait('room',r=>player(r,mate)?.ready));
  wing.send({t:'ready',ready:true});
  for(const room of await Promise.all(ready)){
    assert.deepEqual(player(room,lead).arenaLoadout,leadKit);
    assert.deepEqual(player(room,mate).arenaLoadout,wingKit);
  }
  const opening=[host.state(),wing.state()];
  host.event('arenaOpen',{map:'lagoon',teams:true,manualRespawn:true,...reserve,localBoost:true});
  const [a,b]=await Promise.all(opening);
  assert.equal(a.id,b.id);
  for(const state of [a,b]){
    checkKit(state,lead,leadKit);
    checkKit(state,mate,wingKit);
  }
  wing.send({t:'arenaLoadout',...reserve});
  wing.send({t:'rename',name:'Tui'});
  const room=await host.wait('room',r=>player(r,mate)?.name==='Tui');
  assert.deepEqual(player(room,mate).arenaLoadout,wingKit);

  // Wait out the real spawn shields, then fire one 20 mm round at centre mass.
  await delay(2050);
  const mine={id:a.id,life:row(a,lead).life},theirs={id:a.id,life:row(a,mate).life};
  host.event('arenaPose',{...mine,pose:[0,500,15,0,0,0,1,0,0,0]});
  wing.event('arenaPose',{...theirs,pose:[0,500,0,0,0,0,1,0,0,0]});
  await host.state(s=>s.rows.every(r=>r.pose));
  const hits=[host,wing].map(p=>p.state(s=>row(s,mate).hp<100));
  host.event('arenaShot',{...mine,shot:[0,500,0,0,0,-1],localBoost:true});
  for(const state of await Promise.all(hits)){
    assert.equal(row(state,mate).hp,75);
    checkKit(state,mate,wingKit);
  }

  wing.event('arenaCrash',theirs);
  wing.event('arenaKit',{...theirs,...reserve});
  await host.state(s=>row(s,mate).nextModel===reserve.model);
  wing.close();
  await host.state(s=>!row(s,mate));
  const back=await connect();
  back.send({t:'join',code,scoreTicket});
  const {id}=await back.wait('welcome');
  assert.notEqual(id,mate);
  const resumed=[host,back].map(p=>p.state(s=>row(s,id)));
  back.send({t:'arenaLoadout',...leadKit});
  back.send({t:'ready',ready:true});
  for(const state of await Promise.all(resumed)){
    checkKit(state,id,wingKit);
    const saved=row(state,id);
    assert.equal(saved.hp,0);
    assert.equal(saved.nextModel,reserve.model);
    assert.equal(saved.nextWeapon,reserve.weapon);
  }
});

test('Crew cannot pick launch kits and an unconfigured wingman starts stock',{timeout:5000},async t=>{
  const connect=await relay(t);
  const host=await connect(),guest=await connect();
  host.send({t:'host',mode:'multi_crew'});
  const {code,id:lead}=await host.wait('welcome');
  guest.send({t:'join',code});
  const {id}=await guest.wait('welcome');
  guest.send({t:'arenaLoadout',...wingKit});
  guest.send({t:'ready',ready:true});
  const room=await host.wait('room',r=>player(r,id)?.ready);
  assert.equal(player(room,id).seat,'gunner');
  assert.equal(player(room,id).arenaLoadout,undefined);
  guest.send({t:'claim',role:'wingman'});
  await host.wait('room',r=>player(r,id)?.seat==='wingman');
  host.send({t:'arenaLoadout',...leadKit});
  host.event('arenaOpen',{map:'reach',...reserve});
  const state=await guest.state();
  checkKit(state,lead,leadKit);
  checkKit(state,id,{model:'catalina',weapon:'fifty_cal'});
});
