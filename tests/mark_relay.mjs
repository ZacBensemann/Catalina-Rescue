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
    for(const c of clients)c.ws.close();
    relay.close();
  });
  let code;
  async function connect(name){
    const ws=new WebSocket('ws://127.0.0.1:'+relay.address().port);
    await once(ws,'open');
    const marks=[];
    ws.onmessage=e=>{
      const m=JSON.parse(e.data);
      if(m.t==='evt' && m.kind==='crewMark')marks.push(m);
    };
    const send=m=>ws.send(JSON.stringify(m));
    const wait=accept=>new Promise(resolve=>{
      const receive=e=>{
        const m=JSON.parse(e.data);
        if(!accept(m))return;
        ws.removeEventListener('message',receive);
        resolve(m);
      };
      ws.addEventListener('message',receive);
    });
    const welcome=wait(m=>m.t==='welcome');
    send(code?{t:'join',name,code}:{t:'host',name,mode:'multi_crew'});
    const joined=await welcome;
    code=joined.code;
    const user={ws,marks,send,wait,id:joined.id};
    clients.push(user);
    return user;
  }
  // Ordered markers travel behind every attempted mark, including rejected
  // ones. This tests non-delivery without guessing a network delay.
  async function flush(sender){
    const pending=clients.filter(c=>c!==sender).map(c=>c.wait(m=>m.kind==='barrier' && m.from===sender.id));
    sender.send({t:'evt',kind:'barrier'});
    await Promise.all(pending);
  }
  const host=await connect('Lead'),gun=await connect('Gun'),ops=await connect('Ops'),wing=await connect('Wing');
  wing.send({t:'claim',role:'wingman'});
  await flush(wing);
  return {host,gun,ops,wing,flush};
}

const mark=to=>({t:'evt',kind:'crewMark',data:{},to});
const ready={t:'ready',ready:true};

test('crew marks are empty, rate limited per sender, and delivered only to the assigned pilot',{timeout:5000},async t=>{
  const {host,gun,ops,wing,flush}=await setup(t);
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  gun.send(mark(host.id)); // still unready
  gun.send(ready);
  for(const data of [undefined,null,false,'',[],{target:'wingman'},{x:1,y:2}]){
    gun.send({...mark(host.id),data});
  }
  gun.send({...mark(host.id),pad:'x'.repeat(256)});
  gun.send(mark());
  gun.send(mark(wing.id));
  await flush(gun);
  assert.deepEqual([host.marks,wing.marks,ops.marks],[[],[],[]]);
  gun.send({...mark(host.id),from:wing.id,extra:'ignored'});
  gun.send(mark(host.id));
  await flush(gun);
  const fromGun={...mark(host.id),from:gun.id};
  assert.deepEqual(host.marks,[fromGun]);
  now+=749;
  gun.send(mark(host.id));
  await flush(gun);
  ops.send(ready);
  ops.send(mark(host.id));
  await flush(ops);
  const fromOps={...mark(host.id),from:ops.id};
  assert.deepEqual(host.marks,[fromGun,fromOps]);
  now++;
  gun.send(mark(host.id));
  await flush(gun);
  assert.deepEqual(host.marks,[fromGun,fromOps,fromGun]);
  assert.deepEqual([wing.marks,ops.marks,gun.marks],[[],[],[]]);
});

test('seat changes, unready pilots and arenas prevent stale or opposing marks',{timeout:5000},async t=>{
  const {host,gun,ops,wing,flush}=await setup(t);
  wing.send(mark(host.id));
  wing.send({t:'ready',ready:false});
  await flush(wing);
  host.send(mark(wing.id));
  await flush(host);
  gun.send({t:'claim',role:'gunner',aircraftId:wing.id});
  gun.send(mark(host.id));
  gun.send(mark(wing.id));
  await flush(gun);
  assert.deepEqual([host.marks,wing.marks],[[],[]]);
  wing.send(ready);
  await flush(wing);
  gun.send(mark(wing.id));
  await flush(gun);
  assert.deepEqual(wing.marks,[{...mark(wing.id),from:gun.id}]);
  ops.send(ready);
  await flush(ops);
  const opened=host.wait(m=>m.kind==='arenaState');
  host.send({t:'evt',kind:'arenaOpen',data:{map:'lagoon',teams:true}});
  await opened;
  ops.send(mark(host.id));
  await flush(ops);
  assert.deepEqual([host.marks,ops.marks,gun.marks],[[],[],[]]);
  assert.equal(wing.marks.length,1);
});
