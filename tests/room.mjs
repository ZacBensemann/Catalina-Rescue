import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRelayServer} from '../server/relay.mjs';

test('Hosted room access, listing and join limits', {timeout:5000}, async t=>{
  const server=createRelayServer({serveGame:(_,res)=>res.end()});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const players=[];
  t.after(()=>{
    for(const player of players)player.close();
    server.close();
  });
  async function open(){
    const socket=new WebSocket('ws://127.0.0.1:'+server.address().port);
    players.push(socket);
    await once(socket,'open');
    return async (msg,type)=>{
      const reply=new Promise(resolve=>{
        const receive=event=>{
          const data=JSON.parse(event.data);
          if(data.t!==type)return;
          // The previous join may still be broadcasting an unlocked roster.
          if(type==='room' && msg.t==='lock' && data.locked!==msg.locked)return;
          socket.removeEventListener('message',receive);
          resolve(data);
        };
        socket.addEventListener('message',receive);
      });
      socket.send(JSON.stringify(msg));
      return reply;
    };
  }
  const host=await open(),crew=await open(),visitor=await open();
  const {code}=await host({t:'host'},'room');
  assert.deepEqual((await visitor({t:'list'},'rooms')).rooms,[]);
  await crew({t:'join',code},'room');
  assert.equal((await host({t:'lock',locked:true},'room')).locked,true);
  assert.equal((await crew({t:'lock',locked:false},'error')).code,'HOST_ONLY');
  for(let i=0;i<8;i++){
    assert.equal((await visitor({t:'join',code},'error')).code,'ROOM_LOCKED');
  }
  assert.equal((await visitor({t:'join',code},'error')).code,'JOIN_LIMIT');
  assert.equal((await host({t:'lock',locked:false},'room')).players.length,2);
});
