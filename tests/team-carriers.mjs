import assert from 'node:assert/strict';
import test from 'node:test';
import {arenaEvent,tickArena} from '../server/arena.mjs';
import {teamCarrierSites} from '../server/carrier-sites.mjs';

function start(options={},local=false,count=4){
  let state;
  function pilot(id){
    return {id,name:id,seat:'wingman',ready:true,sendRawText(wire){
      const packet=JSON.parse(wire);
      if(packet.kind==='arenaState')state=packet.data;
    }};
  }
  const players=new Map(Array.from({length:count},(_,i)=>[String(i),pilot(String(i))]));
  const room={hostId:'0',local,players};
  const host=players.get('0');
  arenaEvent(room,host,'arenaOpen',{map:'fjord',teams:true,carrierStart:true,...options},1000);
  const row=i=>room.arena.rows.get(String(i));
  const view=i=>state.rows.find(r=>r.id===String(i));
  const send=(i,kind,now,args={})=>arenaEvent(room,players.get(String(i)),kind,{id:state.id,life:row(i).life,...args},now);
  const step=now=>tickArena(room,now);
  function pose(i,now,y=19.5,offset=0){
    const {x,z,reverse}=teamCarrierSites(state.map)[row(i).team];
    send(i,'arenaPose',now,{pose:[x+offset,y,z+(reverse?-105:105),0,0,0,1,0,0,0]});
  }
  return {room,row,view,send,step,pose,get state(){return state;}};
}

test('Only explicit team carrier mode changes hosted fighters and deck assignments',()=>{
  for(const options of [{teams:false},{carrierStart:false},{carrierStart:'true'}]){
    const {state}=start(options);
    assert.ok(!('carrierStart' in state));
    assert.ok(state.rows.every(r=>r.model==='catalina' && !('deck' in r) && !('deckProtected' in r)));
  }
  const battle=start({allies:2,enemies:2,enemyModels:['zero'],allyModels:['mustang']});
  assert.equal(battle.state.carrierStart,true);
  assert.deepEqual(battle.state.rows.filter(r=>r.deck).map(r=>r.team),['red','blue']);
  assert.ok(battle.state.rows.filter(r=>!r.bot).every(r=>r.model==='corsair'));
  assert.ok(battle.state.rows.filter(r=>r.bot).every(r=>!r.deck));
  const previous=battle.state.id;
  battle.room.arena.winner='red';
  battle.send(0,'arenaRematch',1500,{carrierStart:false});
  assert.notEqual(battle.state.id,previous);
  assert.equal(battle.state.carrierStart,true);
  assert.equal(battle.state.rows.filter(r=>r.deck).length,2);
});

test('Offline kits survive carrier start. Only fighters take the deck',()=>{
  for(const model of ['zero','mustang','corsair','spitfire','catalina']){
    const {view}=start({model,enemies:1},true,1);
    assert.equal(view(0).model,model);
    assert.equal(!!view(0).deck,model!=='catalina');
  }
});

test('A late loading deck pilot receives up to 10 seconds of protection and cannot shoot through it',()=>{
  const {row,view,pose,step,send,room}=start();
  pose(0,12000);
  step(12000);
  const shot=[...row(0).pose.slice(0,3),0,0,-1];
  pose(0,21999);
  send(0,'arenaShot',21999,{shot});
  assert.equal(room.arena.bullets.length,0);
  step(21999);
  assert.ok(view(0).deckProtected);
  step(22000);
  assert.ok(!view(0).deckProtected);
  send(0,'arenaShot',22000,{shot});
  assert.equal(room.arena.bullets.length,1);
  send(2,'arenaCrash',22050);
  step(27050);
  assert.ok(!view(2).deck,'occupied rail stays occupied after the shield expires');
});

test('Leaving the launch area unblocks the next spawn without moving a pilot mid-life',()=>{
  for(const [y,x] of [[61,0],[30,80]]){
    const {view,pose,step,send}=start();
    pose(0,1050);
    pose(0,1100,y,x);
    pose(0,1150);
    step(1150);
    assert.equal(view(0).deck,true);
    assert.ok(!view(0).deckProtected);
    assert.ok(!view(2).deck);
    send(2,'arenaCrash',1200);
    step(6200);
    assert.ok(view(2).deckProtected);
    send(2,'arenaCrash',6250);
    send(2,'arenaKit',6300,{model:'catalina',weapon:'fifty_cal'});
    step(11250);
    assert.ok(!view(2).deck);
  }
});

test('A disconnected pilot releases the rail and cannot reclaim protection on reconnect',()=>{
  const {room,pose,view,step,send,row}=start();
  pose(1,1050);
  const departed=room.players.get('1');
  room.players.delete('1');
  step(1100);
  send(3,'arenaCrash',1150);
  step(6150);
  assert.ok(view(3).deck);
  room.players.set('1',departed);
  step(6200);
  assert.ok(!view(1).deck);
  assert.ok(row(1).shield<=6200);
});

test('A fighter lost on deck immediately releases the next team spawn',()=>{
  const {send,step,view}=start();
  send(2,'arenaCrash',1100);
  send(0,'arenaCrash',1200);
  step(6100);
  assert.ok(view(2).deckProtected);
  step(6200);
  assert.ok(!view(0).deck);
});
