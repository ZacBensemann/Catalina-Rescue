import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaEvent,tickArena} from '../server/arena.mjs';
import {packArenaRows,unpackArenaRows} from '../server/arena-codec.mjs';

function match(){
  let now=1000;
  const room={hostId:'host',players:new Map()};
  function join(id,arenaCodec,scoreId=id){
    const p={id,arenaCodec,scoreId,name:id,ready:true,seat:id===room.hostId?'pilot':'wingman',
      sendRawText(raw){
        const {kind,data}=JSON.parse(raw);
        if(kind==='arenaState')p.state=data;
      }};
    room.players.set(id,p);
    return p;
  }
  const host=join('host'),old=join('old',1),wing=join('wing',2,'ticket');
  for(let i=0;i<5;i++)join('spare'+i);
  arenaEvent(room,host,'arenaOpen',{map:'lagoon'},now);
  const row=p=>host.state.rows.find(r=>r.id===p.id);
  function send(p,livery,extra={}){
    return arenaEvent(room,p,'arenaLivery',{id:host.state.id,life:row(p)?.life,livery,...extra},now);
  }
  function tick(ms=50){tickArena(room,now+=ms);}
  function crash(p){
    arenaEvent(room,p,'arenaCrash',{id:host.state.id,life:row(p).life},now);
    tick();
  }
  return {room,host,old,wing,join,row,send,tick,crash};
}

test('Only a connected pilot can paint their own plane once per round, never through injected fields',()=>{
  const {host,wing,row,send,tick}=match();
  const original=row(wing);
  for(const invalid of ['','blue','constructor',{},['night'],null,123,'night '.repeat(100)]){
    assert.ok(send(wing,invalid));
    assert.equal(unpackArenaRows(packArenaRows([{...original,livery:invalid}])),null);
  }
  send(wing,'night',{life:row(host).life});
  send(wing,'night',{id:'wrong'});
  send(wing,'night',{kills:40});
  send({...wing},'night');
  tick();
  assert.deepEqual(row(wing),original);
  send(wing,'rescue');
  send(wing,'stock');
  tick();
  assert.deepEqual(row(wing),{...original,livery:'rescue'});
  assert.equal(row(host).livery,undefined);
});

test('v1 falls back to readable rows while v2 replicates paint, then resumes compact delivery',()=>{
  const {room,host,wing,old,send,tick,join}=match();
  assert.deepEqual(old.state.packedRows,wing.state.packedRows);
  send(wing,'lagoon');
  tick();
  assert.deepEqual(old.state.rows,host.state.rows);
  assert.deepEqual(unpackArenaRows(wing.state.packedRows),host.state.rows);
  assert.equal(host.state.rows.find(r=>r.id===wing.id).livery,'lagoon');
  // A seat swap on the same socket cannot bypass the limit.
  wing.ready=false;
  tick();
  wing.ready=true;
  tick();
  send(wing,'night');
  tick();
  assert.deepEqual(old.state.rows,host.state.rows);
  assert.equal(host.state.rows.find(r=>r.id===wing.id).livery,'lagoon');
  room.players.delete(wing.id);
  join('late');
  tick();
  assert.deepEqual(unpackArenaRows(old.state.packedRows),host.state.rows);
});

test('Respawning and reconnecting retain the score and livery, with an explicit stock reset on return',()=>{
  const {room,wing,join,row,send,tick,crash}=match();
  const life=row(wing).life;
  send(wing,'night');
  crash(wing);
  assert.equal(row(wing).deaths,1);
  tick(5100);
  assert.notEqual(row(wing).life,life);
  assert.equal(row(wing).livery,'night');
  room.players.delete(wing.id);
  const back=join('new',2,wing.scoreId);
  tick();
  assert.equal(row(back).livery,'night');
  assert.equal(row(back).deaths,1);
  send(back,'stock');
  tick();
  assert.equal(Object.hasOwn(row(back),'livery'),false);
  assert.equal(row(back).deaths,1);
  assert.deepEqual(unpackArenaRows(back.state.packedRows).find(r=>r.id===back.id),row(back));
});
