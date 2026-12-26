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

async function connected(t,host=true){
  const original=globalThis.WebSocket;
  let time=100;
  const net=new MultiplayerClient(),beats=[],events=[];
  t.mock.method(performance,'now',()=>time);
  t.mock.method(globalThis,'setInterval',fn=>{beats.push(fn);return beats.length;});
  t.mock.method(globalThis,'clearInterval',()=>{});
  globalThis.WebSocket=class {
    readyState=0;
    sent=[];
    closes=0;
    send(wire){this.sent.push(JSON.parse(wire));}
    close(){this.closes++;this.readyState=3;}
    message(data){this.onmessage({data:JSON.stringify(data)});}
    open(){this.readyState=1;this.onopen();}
  };
  t.after(()=>{net.disconnect();globalThis.WebSocket=original;});
  const joining=net.connect('ws://example.invalid');
  const socket=net.ws;
  socket.open();
  assert.ok(await joining);
  const seat=(sock,asHost)=>{
    sock.message({t:'welcome',id:'me',code:'12345'});
    sock.message({t:'room',code:'12345',hostId:asHost?'me':'other',players:[{id:'me',seat:asHost?'pilot':'wingman'}]});
  };
  seat(socket,host);
  net.on('roomClosed',reason=>events.push([reason,net.lastLostHost]));
  const beat=(ms,index=0)=>{time+=ms;beats[index]();};
  return {net,socket,events,beat,seat};
}

test('A lone alpine flight registers at 1 Hz, resumes immediately for guests and resets on return or rehosting',async t=>{
  const {net,socket,seat}=await connected(t);
  const send=(at,flightId=1,alpineFlight=true)=>net.broadcastWorldSnapshot({
    ship:{pos:{x:0,y:48.5,z:0},vel:{x:0,y:0,z:0},quat:{x:0,y:0,z:0,w:1},gear:1,hull:1,flaps:0,throttle:0},
    turret:{yaw:0,pitch:0,firing:false},objectives:[],enemies:[],
    mission:{state:'playing',missionTime:0,score:0,rescued:0,defused:0,enemiesDestroyed:0},
    extra:{sortie:'free',map:'lagoon',queenstown:true,alpineFlight,alpineModel:'cessna',alpineStart:'cold',flightId}
  },at);
  assert.equal(send(0,1,false),false);
  for(let ms=0;ms<2000;ms+=10)assert.equal(send(ms),ms%1000===0);
  assert.ok(send(2000));
  assert.ok(send(2001,2));
  socket.message({...net.room,players:[...net.players,{id:'guest',seat:'wingman'}]});
  assert.ok(send(2002,2));
  assert.equal(send(2020,2),false);
  assert.ok(send(2052,2));
  socket.message({...net.room,players:net.players.slice(0,1)});
  assert.equal(send(2053,2),false);
  socket.message({t:'evt',kind:'returnToLobby',from:'me',data:{}});
  assert.ok(send(2054,2));
  net.leaveRoom();
  seat(socket,true);
  socket.bufferedAmount=100000;
  assert.equal(send(2055,2),false);
  socket.bufferedAmount=0;
  assert.ok(send(2056,2));
  assert.deepEqual(socket.sent.filter(m=>m.t==='snap').map(m=>m.ts),[0,1000,2000,2001,2002,2052,2054,2056]);
});

test('Heartbeat timeout closes the old transport once and leaves an immediate reconnect intact',async t=>{
  const {net,socket,events,beat,seat}=await connected(t);
  const lateClose=socket.onclose,lateMessage=socket.onmessage;
  const offline=[];
  let reconnect;
  net.on('status',state=>{if(state==='offline')offline.push(net.lastLostHost);});
  net.on('roomClosed',()=>{reconnect=net.connect('ws://example.invalid');});
  for(let i=0;i<5;i++)beat(2000);
  assert.deepEqual(offline,[true]);
  assert.deepEqual(events,[['connection_lost',true]]);
  assert.equal(socket.closes,1);
  assert.equal(net.room,null);
  assert.equal(net.playerId,null);
  const next=net.ws;
  next.open();
  assert.ok(await reconnect);
  seat(next,false);
  assert.equal(net.lastLostHost,false);
  lateClose();
  lateMessage({data:JSON.stringify({t:'closed',reason:'removed'})});
  beat(12000); // queued timer for the old socket
  assert.equal(net.inRoom,true);
  assert.equal(next.closes,0);
  assert.equal(next.sent.length,0);
  assert.equal(events.length,1);
});

test('Suspension permits one wake probe, accepts a live reply, then drops an unresponsive guest once',async t=>{
  const {net,socket,events,beat}=await connected(t,false);
  beat(60000);
  assert.equal(socket.sent.at(-1).t,'ping');
  socket.message({t:'pong',ts:socket.sent.at(-1).ts});
  beat(2000);
  assert.ok(net.inRoom);
  beat(60000);
  assert.equal(events.length,0);
  beat(2000);
  assert.equal(net.status,'offline');
  assert.deepEqual(events,[['connection_lost',false]]);
});

test('A native close is reported once, whereas leaving, disconnecting and replacement are voluntary',async t=>{
  const {net,socket,events,seat}=await connected(t,false);
  const staleClose=socket.onclose;
  const pending=net.connect('ws://other.invalid');
  const next=net.ws;
  next.open();
  assert.ok(await pending);
  assert.equal(net.room,null);
  staleClose();
  seat(next,true);
  net.leaveRoom();
  next.onclose();
  assert.deepEqual(events,[]);
  const reopen=net.connect('ws://other.invalid');
  const current=net.ws;
  current.open();
  assert.ok(await reopen);
  seat(current,false);
  const delayed=current.onclose;
  net.disconnect();
  delayed();
  assert.deepEqual(events,[]);
  const again=net.connect('ws://other.invalid');
  const last=net.ws;
  last.open();
  assert.ok(await again);
  seat(last,false);
  last.readyState=3;
  const drop=last.onclose;
  drop();drop();
  assert.deepEqual(events,[['connection_lost',false]]);
});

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
