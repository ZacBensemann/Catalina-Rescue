import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
import {createRelayServer} from '../server/relay.mjs';
import {decodeMsg,encodeMsg} from '../src/net/MultiplayerProtocol.ts';

const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.\w+$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('/MultiplayerClient.ts'))return next(url,ctx);
    return {format:'module',shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})};
  },
});
const {MultiplayerClient}=await import('../src/net/MultiplayerClient.ts');
hooks.deregister();

function nextEvent(client,event,match=()=>true){
  return new Promise(resolve=>{
    const off=client.on(event,data=>{if(match(data)){off();resolve(data);}});
  });
}

for(const lock of [false,true]){
  test('A host can remove a guest '+(lock?'and lock':'without locking')+' while preserving the relay connection',
    {timeout:5000},async t=>{
      const relay=createRelayServer({serveGame:(_,res)=>res.end()});
      relay.listen(0,'127.0.0.1');
      await once(relay,'listening');
      const host=new MultiplayerClient(),guest=new MultiplayerClient();
      t.after(()=>{guest.disconnect();host.disconnect();relay.close();});
      const url='ws://127.0.0.1:'+relay.address().port;
      for(const net of [host,guest])assert.ok(await net.connect(url));
      const room=await host.hostRoom('Lead','multi_crew');
      const joined=nextEvent(host,'room',r=>r.players.length===2);
      assert.ok(await guest.joinRoom(room.code,'Crew'));
      await joined;
      const id=guest.playerId, socket=guest.ws;
      assert.equal(guest.scoreReturns.size,1);
      assert.equal(guest.removePlayer(host.playerId,lock),false);
      assert.equal(host.removePlayer(host.playerId,lock),false);
      assert.equal(host.removePlayer('missing',lock),false);
      assert.equal(host.removePlayer(id,'false'),false);
      const msg={t:'remove',playerId:id,lock};
      assert.deepEqual(decodeMsg(encodeMsg(msg)),msg);

      // Leave a seat claim awaiting a reply when the removal arrives.
      const send=guest.send.bind(guest);
      guest.send=m=>m.t==='claim'||send(m);
      const claim=guest.claimSeat('ops');
      const closed=nextEvent(guest,'roomClosed');
      const changed=nextEvent(host,'room',r=>r.players.length===1);
      assert.ok(host.removePlayer(id,lock));
      assert.equal(host.players.length,2);
      assert.equal((await changed).locked,lock);
      assert.equal(await closed,'removed');
      assert.equal(await claim,false);
      assert.equal(host.removePlayer(id,lock),false);
      assert.equal(guest.scoreReturns.size,0);
      assert.equal(guest.roomCode,null);
      assert.equal(guest.mySeat,'none');
      assert.equal(guest.isConnected,true);
      assert.deepEqual(await guest.browseRooms(),[]);
      const replacement=await guest.hostRoom('New lead','multi_crew');
      assert.ok(replacement);
      assert.equal(guest.ws,socket);
      assert.equal(guest.isHost,true);
      assert.equal(host.roomCode,room.code);
    });
}
