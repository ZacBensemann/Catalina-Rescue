import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaEvent,tickArena} from '../server/arena.mjs';
import {unpackArenaRows} from '../server/arena-codec.mjs';
import {LocalArena} from '../src/game/LocalArena.ts';

function hosted(){
  const room={hostId:'lead',players:new Map()};
  function join(id,arenaCodec){
    const pilot={
      id,name:id,seat:id===room.hostId?'pilot':'wingman',ready:true,arenaCodec,
      sendRawText(text){
        const {kind,data}=JSON.parse(text);
        if(kind==='arenaState')pilot.state=data;
      },
      sendJson(error){assert.fail(error.message);},
    };
    room.players.set(id,pilot);
    return pilot;
  }
  return {room,lead:join('lead',2),wing:join('wing'),join};
}

// Hidden menu values from a previous Pacific flight must not create a
// carrier, playlist or scoring objective in the Tasman flight world.
function options(teams){
  return {map:'lagoon',tasmanArena:true,teams,enemies:8,allies:2,
    minutes:7,killLimit:10,ffaLimits:true,manualRespawn:true,
    flags:true,control:true,rotating:true,carrierStart:true,quickPlay:true};
}

function checkRound(state,teams){
  assert.equal(state.map,'lagoon');
  assert.equal(state.tasmanArena,true);
  assert.equal(Boolean(state.teams),teams);
  assert.equal(state.manualRespawn,true);
  assert.equal(state.killLimit,10);
  for(const key of ['flags','zone','carrierStart','quickPlay'])assert.ok(!(key in state),key);
  const rows=state.rows??unpackArenaRows(state.packedRows);
  assert.equal(rows.filter(r=>r.bot).length,teams?10:8);
  assert.ok(rows.every(r=>!r.deck));
  assert.ok(rows.filter(r=>r.bot).every(r=>r.pose?.every(Number.isFinite)));
}

for(const teams of [false,true]){
  const label=teams?'teams':'free-for-all';
  test('Solo Tasman '+label+' keeps its terrain and strips stale Pacific settings',t=>{
    let update;
    const local=new LocalArena(options(teams),state=>{update=state;},()=>{});
    t.after(()=>local.dispose());
    checkRound(local.initial,teams);
    local.update(.1);
    checkRound(update,teams);
    assert.equal(update.id,local.initial.id);
    assert.notDeepEqual(update.rows.find(r=>r.bot).pose,local.initial.rows.find(r=>r.bot).pose);
  });

  test('Hosted Tasman '+label+' survives mixed codecs, late entry and a timed rematch',()=>{
    const {room,lead,wing,join}=hosted();
    const request=options(teams);
    arenaEvent(room,lead,'arenaOpen',request,1000);
    const first=room.arena;
    assert.equal(first.settings.tasmanArena,true);
    assert.equal(first.tasmanArena,true);
    assert.ok(first.bots.every(b=>b.tasmanArena===true));
    assert.equal(first.carriers,undefined);
    assert.ok(lead.state.packedRows);
    assert.ok(wing.state.rows);
    assert.equal(lead.state.clock.seconds,420);
    for(const p of [lead,wing])checkRound(p.state,teams);

    const late=join('late',1);
    tickArena(room,1100);
    checkRound(late.state,teams);
    assert.equal(late.state.id,first.id);
    // Supply a clear lead and let the actual clock settle the round.
    if(teams)first.teams.red++;
    first.rows.get(lead.id).kills++;
    tickArena(room,421000);
    assert.equal(lead.state.winner,teams?'red':'ffa');
    assert.equal(lead.state.tasmanArena,true);
    request.tasmanArena=false;
    arenaEvent(room,lead,'arenaRematch',{id:first.id,map:'reach',tasmanArena:false},422000);
    assert.notEqual(room.arena.id,first.id);
    assert.ok(room.arena.bots.every(b=>b.tasmanArena===true));
    for(const p of [lead,wing,late]){
      assert.equal(p.state.id,room.arena.id);
      assert.equal(p.state.clock.seconds,420);
      assert.equal(p.state.winner,undefined);
      checkRound(p.state,teams);
    }
  });
}

test('Only an explicit Tasman request with the lagoon compatibility map changes the wire',()=>{
  const {room,lead,wing}=hosted();
  arenaEvent(room,lead,'arenaOpen',options(true),1000);
  for(const request of [{map:'coral',tasmanArena:true},{map:'lagoon',tasmanArena:'true'},
    {map:'lagoon',tasmanArena:false},{map:'lagoon'}]){
    arenaEvent(room,lead,'arenaOpen',{...request,teams:true,carrierStart:true,flags:true,enemies:7},2000);
    for(const p of [lead,wing]){
      assert.ok(!('tasmanArena' in p.state));
      assert.equal(p.state.map,request.map);
      assert.equal(p.state.carrierStart,true);
      assert.ok(p.state.flags);
    }
    assert.ok(room.arena.bots.every(b=>!b.tasmanArena));
  }
});

test('A powerless bot gliding onto Motueka turf crashes above sea level',()=>{
  const {room,lead}=hosted();
  arenaEvent(room,lead,'arenaOpen',{map:'lagoon',tasmanArena:true,enemies:1},1000);
  const bot=room.arena.bots[0];
  // The runway datum is 11 m ASL. Cross the 2 m airframe clearance line.
  bot.pose.splice(0,3,0,12,0);
  bot.engines=[100,100];
  tickArena(room,1050);
  assert.equal(bot.hp,0);
  assert.equal(bot.deaths,1);
  assert.ok(bot.pose[1]>2);
  assert.equal(lead.state.rows.find(r=>r.bot).deaths,1);
});

test('Tasman terrain intercepts gunfire across a ridge with both ends above ground',()=>{
  const {room,lead}=hosted();
  arenaEvent(room,lead,'arenaOpen',{map:'lagoon',tasmanArena:true,enemies:0},1000);
  // Flight raster heights at x=-2640, -2560 and -2480 are 212, 243.5 and 217.
  const shot={x:-2640,z:-11000,u:1,v:0,w:0,owner:lead.id,start:1000,at:1000,weapon:{speed:800,lifeSeconds:1}};
  room.arena.bullets.push({...shot,y:230},{...shot,y:250});
  tickArena(room,1200);
  assert.deepEqual(room.arena.bullets.map(b=>[b.x,b.y]),[[-2480,250]]);
});
