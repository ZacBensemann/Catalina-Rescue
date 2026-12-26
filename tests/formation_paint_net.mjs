import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
import {createRelayServer} from '../server/relay.mjs';
import {packWingmanState,unpackWingmanState,packWorldSnapshot,unpackWorldSnapshot} from '../src/net/MultiplayerProtocol.ts';

const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.\w+$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('/MultiplayerClient.ts'))return next(url,ctx);
    return {format:'module',shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})};
  }
});
const {MultiplayerClient}=await import('../src/net/MultiplayerClient.ts');
hooks.deregister();

const paints=['stock','rescue','lagoon','night'];
const invalid=[null,0,{},['night'],'Night','constructor','lagoon ','custom'];
const turret={yaw:0,pitch:0,firing:false};
const pose=x=>({pos:{x,y:100,z:12},quat:{x:0,y:0,z:0,w:1},vel:{x:60,y:0,z:0},hull:1,throttle:.6,flaps:0});
const wing=(livery,ts=0)=>packWingmanState({
  name:'Blue',airframe:'rescue',pose:pose(ts),turret,flightId:12,livery
},ts);
const snap=(livery,ts=0)=>packWorldSnapshot({
  ship:pose(ts),tick:ts,turret,enemies:[],objectives:[],
  mission:{state:'playing',missionTime:4,score:0,rescued:0,defused:0,enemiesDestroyed:0},
  extra:{sortie:'free',flightId:12,escorts:[[ts,0,0,0,0,0,1]],livery}
},ts);

test('Formation codecs discard invalid paint in both directions, preserving legacy fields',()=>{
  for(const paint of [...invalid,undefined]){
    assert.equal(JSON.stringify(wing(paint)).includes('livery'),false);
    assert.equal(JSON.stringify(snap(paint)).includes('livery'),false);
    assert.equal(unpackWingmanState({...wing(),livery:paint}).livery,undefined);
    const packet=snap();
    packet.x.livery=paint;
    const world=unpackWorldSnapshot(packet);
    assert.equal(world.extra.livery,undefined);
    assert.equal(world.extra.flightId,12);
    assert.deepEqual(world.extra.escorts,[[0,0,0,0,0,0,1]]);
  }
});

test('The interpolation buffer takes current paint without blending or retaining the previous flight',t=>{
  let clock=600;
  t.mock.method(performance,'now',()=>clock);
  const net=new MultiplayerClient();
  for(const [ts,lead,other] of [[0,'stock','night'],[50,'lagoon','rescue']]){
    clock=600+ts;
    net.handle(snap(lead,ts));
    net.handle({...wing(other,ts),from:'blue'});
  }
  const mid=600+83+25;
  assert.equal(net.getInterpolatedSnapshot(mid).ship.pos.x,25);
  assert.equal(net.getInterpolatedWingmen(mid)[0].pose.pos.x,25);
  for(const time of [mid,mid+95]){
    assert.equal(net.getInterpolatedSnapshot(time).extra.livery,'lagoon');
    assert.equal(net.getInterpolatedWingmen(time)[0].livery,'rescue');
  }
  const next=snap(undefined,100);
  next.x.flightId=13;
  clock=700;
  net.handle(next);
  assert.equal(net.getInterpolatedSnapshot(clock).extra.livery,undefined);
  assert.deepEqual(net.getInterpolatedWingmen(clock),[]);
});

test('Live relay carries lead and wing paint to other pilots and strips unknown values',{timeout:6000},async t=>{
  const relay=createRelayServer({serveGame:(_,res)=>res.end()});
  const sockets=[];
  t.after(()=>{for(const socket of sockets)socket.close();relay.close();});
  relay.listen(0,'127.0.0.1');
  await once(relay,'listening');
  function receive(socket,type){
    return new Promise(resolve=>{
      function listener(event){
        const msg=JSON.parse(event.data);
        if(msg.t!==type)return;
        socket.removeEventListener('message',listener);
        resolve(msg);
      }
      socket.addEventListener('message',listener);
    });
  }
  async function join(name,code){
    const socket=new WebSocket('ws://127.0.0.1:'+relay.address().port);
    sockets.push(socket);
    await once(socket,'open');
    const welcome=receive(socket,'welcome');
    socket.send(JSON.stringify(code?{t:'join',name,code}:{t:'host',name,mode:'wingman'}));
    return {socket,...await welcome};
  }
  const lead=await join('Lead'),blue=await join('Blue',lead.code),red=await join('Red',lead.code);
  for(const paint of [...paints,...invalid,undefined]){
    const valid=paints.includes(paint)?paint:undefined;
    const world=snap(paint);
    const peer=wing(paint);
    // Send bad values past the local encoder to test the relay itself.
    if(valid===undefined){world.x.livery=paint;peer.livery=paint;}
    const worlds=[blue,red].map(p=>receive(p.socket,'snap'));
    lead.socket.send(JSON.stringify(world));
    for(const message of await Promise.all(worlds)){
      assert.equal(message.x.livery,valid);
      assert.equal(unpackWorldSnapshot(message).extra.flightId,12);
    }
    const peers=[lead,red].map(p=>receive(p.socket,'wing'));
    blue.socket.send(JSON.stringify({...peer,from:red.id}));
    for(const message of await Promise.all(peers)){
      assert.equal(message.from,blue.id);
      assert.equal(message.livery,valid);
      assert.equal(unpackWingmanState(message).livery,valid);
    }
  }
});
