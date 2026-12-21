import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks, stripTypeScriptTypes} from 'node:module';

const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.[cm]?[jt]s$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('.ts'))return next(url,ctx);
    return {format:'module',shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})};
  }
});
const {MultiplayerClient}=await import('../src/net/MultiplayerClient.ts');
hooks.deregister();

function uplink(t){
  const net=new MultiplayerClient(),sent=[];
  net._status='in_room';
  net._room={};
  const socket=net.ws={at:0,readyState:1,bufferedAmount:0,send(raw){
    sent.push({at:this.at,msg:JSON.parse(raw)});
    this.bufferedAmount+=Buffer.byteLength(raw);
  }};
  t.mock.method(performance,'now',()=>socket.at);
  return {net,sent,socket};
}

test('An impaired uplink prioritises squad orders over superseded aircraft poses',t=>{
  const {net,socket,sent}=uplink(t);
  const id='d9892d18-9e9b-41ab-85f8-0b62ae829a30';
  let old=0,oldPeak=0,peak=0;
  for(let tick=0;tick<80;tick++){
    socket.at=tick*50;
    // Drain 3 kB/s. Compare against the previous 1024-byte-only gate.
    old=Math.max(0,old-150);
    socket.bufferedAmount=Math.max(0,socket.bufferedAmount-150);
    const data={id,life:1,pose:[Math.PI*tick,452.123456789,-801.123456789,
      0,Math.sin(.12),0,Math.cos(.12),Math.PI*20,0,-50.222222222]};
    if(old<=1024)old+=Buffer.byteLength(JSON.stringify({t:'evt',kind:'arenaPose',data}));
    net.sendGameEvent('arenaPose',data);
    oldPeak=Math.max(oldPeak,old);
    peak=Math.max(peak,socket.bufferedAmount);
  }
  t.diagnostic('Simulated 3 kB/s uplink peak buffered bytes '+oldPeak+' -> '+peak);
  assert.ok(peak<oldPeak/2);
  for(let i=1;i<sent.length;i++)assert.ok(sent[i].at-sent[i-1].at<=150);
  socket.bufferedAmount=2048;
  assert.equal(net.sendGameEvent('arenaPose',{id,life:1}),false);
  for(const kind of ['arenaOrder','arenaShot','arenaCrash','arenaBail']){
    assert.ok(net.sendGameEvent(kind,{id,life:1}));
    assert.equal(sent.at(-1).msg.kind,kind);
  }
});

test('Light persistent traffic permits refresh, new life, new round and immediate recovery',t=>{
  const {net,socket,sent}=uplink(t);
  const send=(at,life=1,id='a')=>{
    socket.at=at;
    socket.bufferedAmount=45;
    return net.sendGameEvent('arenaPose',{id,life,pose:[at,400,0,0,0,0,1,0,0,0]});
  };
  assert.ok(send(0));
  assert.equal(send(50),false);
  assert.equal(send(100),false);
  assert.ok(send(150));
  assert.ok(send(200,2));
  assert.ok(send(250,2,'b'));
  assert.equal(send(300,2,'b'),false);
  for(let at=350;at<=500;at+=50){
    socket.at=at;
    socket.bufferedAmount=0;
    assert.ok(net.sendGameEvent('arenaPose',{id:'b',life:2,pose:[at,400,0,0,0,0,1,0,0,0]}));
  }
  assert.deepEqual(sent.map(s=>s.msg.data.pose[0]),[0,150,200,250,350,400,450,500]);
});
