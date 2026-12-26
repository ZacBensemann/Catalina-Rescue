import assert from 'node:assert/strict';
import test from 'node:test';
import {arenaEvent,tickArena} from '../server/arena.mjs';
import {unpackArenaRows} from '../server/arena-codec.mjs';
import {writeTextFrame} from '../server/relay.mjs';

function mixedRoom(enemies=4){
  const room={hostId:'host',players:new Map()};
  function join(id,arenaCodec){
    const player={
      id,arenaCodec,name:id,ready:true,seat:id===room.hostId?'pilot':'wingman',
      frames:[],writableLength:0,
      write(frame){this.frames.push(frame);},
      sendRawText(text,options){return writeTextFrame(this,text,options);},
    };
    room.players.set(id,player);
    return player;
  }
  const host=join('host',2),legacy=join('legacy'),wing=join('wing',1),unknown=join('unknown',3);
  arenaEvent(room,host,'arenaOpen',{map:'lagoon',teams:true,enemies},1000);
  return {room,host,legacy,wing,unknown,join};
}

const last=pilot=>pilot.frames.at(-1);

// Check bytes actually queued by the relay. Inspecting sendRawText's input
// alone would miss a cached frame reused across incompatible recipients.
function state(pilot){
  const frame=last(pilot);
  const offset=frame[1]===126?4:frame[1]===127?10:2;
  const event=JSON.parse(frame.toString('utf8',offset));
  assert.equal(event.kind,'arenaState');
  return event.data;
}

function equivalent(packed,legacy){
  const {packedRows,...rest}=state(packed);
  const original=state(legacy);
  assert.ok(!('rows' in rest) && !('packedRows' in original));
  assert.ok(Array.isArray(packedRows) && packedRows.every(Array.isArray));
  assert.deepEqual({...rest,rows:unpackArenaRows(packedRows)},original);
  assert.ok(last(packed).length<last(legacy).length);
}

test('Seven aircraft share legacy state, joining an eighth splits the cache until departure',()=>{
  const {room,host,legacy,wing,unknown,join}=mixedRoom(3);
  assert.equal(state(host).rows.length,7);
  assert.equal(last(host),last(legacy));
  const late=join('late',1);
  tickArena(room,1050);
  assert.equal(state(legacy).rows.length,8);
  equivalent(host,legacy);
  assert.equal(last(host),last(wing));
  assert.equal(last(host),last(late));
  assert.equal(last(legacy),last(unknown));
  room.players.delete(late.id);
  tickArena(room,1100);
  assert.equal(state(host).rows.length,7);
  assert.equal(last(host),last(legacy));
});

test('Mixed queues drop independently and resume from a complete fresh state',()=>{
  const {room,host,legacy,wing,unknown}=mixedRoom();
  equivalent(host,legacy);
  host.writableNeedDrain=true;
  legacy.writableLength=1e6;
  tickArena(room,1050);
  assert.equal(host.frames.length,1);
  assert.equal(legacy.frames.length,1);
  assert.equal(wing.frames.length,2);
  assert.equal(unknown.frames.length,2);
  equivalent(wing,unknown);
  host.writableNeedDrain=false;
  legacy.writableLength=0;
  const pose=[0,500,50,0,0,0,1,0,0,-70];
  arenaEvent(room,host,'arenaPose',{id:room.arena.id,life:room.arena.rows.get(host.id).life,pose},1100);
  tickArena(room,1100);
  assert.deepEqual(state(legacy).rows.find(row=>row.id===host.id).pose,pose);
  equivalent(host,legacy);
  assert.equal(last(wing),last(host));
  assert.equal(last(unknown),last(legacy));
});

test('Final results bypass both full queues, including a late pilot joining the finished round',()=>{
  const {room,host,legacy,join}=mixedRoom();
  host.writableLength=legacy.writableLength=1e6;
  room.betaEndsAt=1200;
  tickArena(room,1200);
  assert.ok(state(legacy).winner);
  equivalent(host,legacy);
  tickArena(room,1700);
  assert.equal(host.frames.length,2);
  assert.equal(legacy.frames.length,2);
  const late=join('late',1);
  late.writableNeedDrain=true;
  tickArena(room,1750);
  assert.equal(state(legacy).rows.length,9);
  assert.equal(last(late),last(host));
  equivalent(late,legacy);
});
