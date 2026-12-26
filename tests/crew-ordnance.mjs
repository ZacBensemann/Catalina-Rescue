import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRelayServer} from '../server/relay.mjs';

async function setup(t){
  const relay=createRelayServer({serveGame:(_,res)=>res.end()});
  relay.listen(0,'127.0.0.1');
  await once(relay,'listening');
  const clients=[];
  t.after(()=>{
    for(const c of clients)c.socket.close();
    relay.close();
  });
  let code;
  async function connect(name,seat,aircraftId){
    const socket=new WebSocket('ws://127.0.0.1:'+relay.address().port);
    await once(socket,'open');
    const send=packet=>socket.send(JSON.stringify(packet));
    const events=[];
    const request=(packet,accept)=>new Promise(resolve=>{
      const handle=e=>{
        const data=JSON.parse(e.data);
        if(!accept(data))return;
        socket.removeEventListener('message',handle);
        resolve(data);
      };
      socket.addEventListener('message',handle);
      send(packet);
    });
    socket.onmessage=e=>{
      const m=JSON.parse(e.data);
      if(m.t==='evt' && m.kind!=='barrier')events.push(m);
    };
    const welcome=await request(code?{t:'join',name,code}:{t:'host',name,mode:'multi_crew'},m=>m.t==='welcome');
    code=welcome.code;
    const id=welcome.id;
    const roster=check=>m=>m.t==='room' && m.players.some(p=>p.id===id && check(p));
    const claim=(role,target)=>request({t:'claim',role,aircraftId:target},
      roster(p=>p.seat===role && p.aircraftId===target));
    const ready=value=>request({t:'ready',ready:value},roster(p=>p.ready===value));
    const client={socket,events,id,claim,ready,request,send};
    clients.push(client);
    if(seat){
      const joined=await claim(seat,aircraftId);
      if(!joined.players.find(p=>p.id===id).ready)await ready(true);
    }
    return client;
  }
  const host=await connect('Lead');
  const wing=await connect('Wing','wingman');
  const ops=await connect('Observer','ops',host.id);
  const gun=await connect('Turret','gunner',host.id);
  // One ordered marker from the sender to each other socket. Assertions
  // on dropped requests never depend on a sleep or an inbound packet race.
  async function barrier(sender){
    await Promise.all(clients.filter(c=>c!==sender).map(c=>new Promise(resolve=>{
      const seen=e=>{
        const msg=JSON.parse(e.data);
        if(msg.kind!=='barrier' || msg.from!==sender.id)return;
        c.socket.removeEventListener('message',seen);
        resolve();
      };
      c.socket.addEventListener('message',seen);
      sender.send({t:'evt',kind:'barrier',to:c.id});
    })));
  }
  return {host,wing,ops,gun,barrier};
}

const flightId=123;
const drop=[100,25,60,10,-2,-48];
const torpedo={flightId,ordnance:'torpedo'};
const packet=(kind,data,to)=>({t:'evt',kind,data,to,from:'spoof'});

test('Only the ready bombardier may request the rack on their assigned aircraft',{timeout:5000},async t=>{
  const {host,wing,ops,gun,barrier}=await setup(t);
  const choose=(to,data=torpedo)=>packet('selectOrdnance',data,to);
  gun.send(choose(host.id));
  await barrier(gun);
  ops.send(choose(wing.id));
  ops.send(choose(undefined));
  for(const data of [{flightId},{...torpedo,flightId:0},{...torpedo,flightId:'123'},
    {flightId,ordnance:'invalid'},{...torpedo,pad:'x'.repeat(512)}])ops.send(choose(host.id,data));
  ops.send(choose(host.id,{...torpedo,drop}));
  await barrier(ops);
  assert.deepEqual(host.events,[{...choose(host.id),from:ops.id}]);
  assert.equal(wing.events.length,0);
  await ops.claim('ops',wing.id);
  ops.send(choose(host.id));
  ops.send(choose(wing.id));
  await ops.ready(false);
  ops.send(choose(wing.id));
  await barrier(ops);
  assert.deepEqual(wing.events,[{...choose(wing.id),from:ops.id}]);
  assert.equal(host.events.length,1);
  assert.equal(gun.events.length,0);
});

test('The lead owns the release vector and replicates only valid ordnance to active wing aircraft',{timeout:5000},async t=>{
  const {host,wing,ops,gun,barrier}=await setup(t);
  const propose=packet('wingBomb',{...torpedo,drop},host.id);
  ops.send(propose);
  await barrier(ops);
  wing.send(packet('flightBomb',{...torpedo,drop}));
  wing.send(packet('wingBomb',torpedo,gun.id));
  wing.send(propose);
  await barrier(wing);
  assert.deepEqual(host.events,[{...packet('wingBomb',torpedo,host.id),from:wing.id}]);
  for(const data of [{...torpedo},{...torpedo,drop:[1,2,3]},{...torpedo,drop:[0,0,0,0,null,0]},
    {flightId,drop,ordnance:'invalid'},{...torpedo,drop:[1e7,0,0,0,0,0]}])host.send(packet('flightBomb',data));
  const releases=[packet('flightBomb',{flightId,drop}),packet('flightBomb',{...torpedo,drop})];
  for(const release of releases)host.send(release);
  await barrier(host);
  assert.deepEqual(wing.events,releases.map(({t,kind,data})=>({t,kind,data,from:host.id})));
  await wing.ready(false);
  host.send(releases[1]);
  wing.send(propose);
  await barrier(host);
  await barrier(wing);
  assert.equal(host.events.length,1);
  assert.equal(wing.events.length,2);
  assert.equal(ops.events.length,0);
  assert.equal(gun.events.length,0);
});
