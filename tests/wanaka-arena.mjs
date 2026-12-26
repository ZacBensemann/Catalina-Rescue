import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaEvent,tickArena} from '../server/arena.mjs';
import {flyBot,wanakaArenaCenter as bay} from '../server/bots.mjs';
import {rescueGround,rescueWaterLevel} from '../server/rescue-ground.mjs';
import {arenaPosition} from '../src/game/JoinPosition.ts';

const settings={map:'lagoon',tasmanArena:true,wanaka:true,manualRespawn:true};
const pose=(x,y,z)=>[x,y,z,0,0,0,1,0,0,0];
const ground=(x,z)=>Math.max(0,rescueGround('wanaka',x,z));
function open(patch={}){
  const room={hostId:'lead',players:new Map()};
  for(const id of ['lead','wing']){
    room.players.set(id,{id,name:id,scoreId:id,seat:id==='lead'?'pilot':'wingman',ready:true,
      sendRawText(text){
        const packet=JSON.parse(text);
        if(packet.kind==='arenaState')this.state=packet.data;
      }});
  }
  const [host,wing]=room.players.values();
  arenaEvent(room,host,'arenaOpen',{...settings,...patch},1000);
  const send=(p,kind,data,now=3100)=>arenaEvent(room,p,kind,
    {id:room.arena.id,life:room.arena.rows.get(p.id).life,...data},now);
  return {room,host,wing,send};
}

test('Wānaka arena keeps its own region across rematches, bots and hidden Pacific settings',()=>{
  const {room,host,wing}=open({teams:true,flags:true,carrierStart:true,quickPlay:true,control:true,
    rotating:true,enemies:3,allies:1});
  for(const state of [room.arena,room.arena.settings,host.state,wing.state,...room.arena.bots]){
    assert.ok(state.wanaka && state.tasmanArena && !state.queenstown);
    assert.equal(state.map,'lagoon');
    assert.ok(!state.flags && !state.control && !state.rotating && !state.quickPlay && !state.carrierStart);
  }
  const id=room.arena.id;
  room.arena.winner='lead';
  arenaEvent(room,host,'arenaRematch',{id},4000);
  assert.notEqual(host.state.id,id);
  assert.ok(host.state.wanaka && wing.state.wanaka);
  for(const patch of [{map:'reach'},{tasmanArena:false},{queenstown:true},{alpineFlight:true},{alpineRescue:{}}]){
    assert.equal(open(patch).room.arena,undefined);
  }
});

test('Sixteen Glendhu Bay spawn lanes, mixed bots and respawns keep the fight above the real valley',()=>{
  assert.deepEqual(bay,{x:-18500,z:-6300});
  for(const teams of [true,false]){
    const rows=new Map();
    for(let slot=0;slot<16;slot++){
      const bot={id:'bot'+slot,slot,team:teams?(slot%2?'red':'blue'):undefined,bot:true,
        model:['catalina','zero','spitfire','corsair','mustang'][slot%5],skill:['cadet','veteran','ace'][slot%3],
        hp:100,life:1,at:0,shield:0,next:0,...settings};
      flyBot(bot,rows,0,0);
      const {pos}=arenaPosition(slot);
      assert.deepEqual(bot.pose.slice(0,3),[bay.x+pos.x,550,bay.z+pos.z]);
      for(const {pose:p} of rows.values())assert.ok(Math.hypot(bot.pose[0]-p[0],bot.pose[2]-p[2])>175);
      rows.set(bot.id,bot);
    }
    let shots=0;
    for(let now=100;now<=90000;now+=100)for(const bot of rows.values()){
      bot.at=now;
      if(flyBot(bot,rows,.1,now,undefined,true))shots++;
      const [x,y,z]=bot.pose;
      assert.ok(y-ground(x,z)>80);
      assert.ok(Math.abs(x)<23900 && Math.hypot(x-bay.x,z-bay.z)<5000);
    }
    assert.ok(shots>0);
    const bot=rows.get('bot0');
    bot.life++;
    flyBot(bot,rows,0,90100);
    assert.deepEqual(bot.pose.slice(0,3),[bay.x,550,bay.z+460]);
    bot.reinforce=[-20800,550,-32800,0];
    bot.life++;
    flyBot(bot,rows,0,90200);
    assert.ok(bot.pose[1]>=ground(-20800,-32800)+380);
  }
});

test('A high Wānaka ridge and raised lake block delayed shots before the target',()=>{
  for(const [x,y,z,blocked] of [[-20800,1695,-32800,true],[-20800,1750,-32800,false],
    [2400,64,-24000,true],[2400,69,-24000,false],[bay.x,64,bay.z,false]]){
    const {room,host,wing,send}=open();
    send(host,'arenaPose',{pose:pose(x,y,z+160)});
    send(wing,'arenaPose',{pose:pose(x,y,z-160)});
    send(host,'arenaShot',{shot:[x,y,z+160,0,0,-1]});
    assert.equal(room.arena.bullets.length,1);
    for(const at of [3800,4450]){
      send(wing,'arenaPose',{pose:pose(x,y,z-160)},at);
      tickArena(room,at);
    }
    assert.equal(room.arena.rows.get('wing').hp,blocked?100:86);
  }
});

test('Catalina mooring, flooding and repair use the local water level on both lakes',()=>{
  for(const [x,z,level] of [[2400,-24000,65],[bay.x,bay.z,0]]){
    const {room,wing,send}=open();
    const target=room.arena.rows.get('wing');
    assert.equal(rescueWaterLevel('wanaka',x,z),level);
    target.hp=86;target.leak=true;
    let now=3100;
    tickArena(room,now);
    function advance(ticks,y,moored){
      for(let i=0;i<ticks;i++){
        send(wing,'arenaPose',{pose:pose(x,y,z),moored,onWater:true},now);
        tickArena(room,now+=100);
      }
    }
    advance(10,level+2,false);
    assert.equal(target.flood,5);
    advance(10,level?2:67,true);
    assert.equal(target.repairStart,undefined);
    advance(82,level+2,true);
    assert.equal(target.hp,100);
    assert.equal(target.flood,undefined);
  }
});

test('Bailout over Hāwea needs 100 metres above the upper lake',()=>{
  const {room,wing,send}=open();
  const row=room.arena.rows.get('wing');
  row.hp=86;
  send(wing,'arenaPose',{pose:pose(2400,164,-24000)});
  send(wing,'arenaBail',{});
  assert.equal(row.hp,86);
  send(wing,'arenaPose',{pose:pose(2400,165,-24000)},3300);
  send(wing,'arenaBail',{},3300);
  assert.equal(row.hp,0);
  assert.equal(row.rescue.map,'wanaka');
});

test('A pursuing pilot turns away from the western chart edge',()=>{
  const bot={id:'bot',bot:true,slot:1,hp:100,life:1,model:'mustang',skill:'ace',...settings};
  const lead={id:'lead',pose:pose(-23900,2400,bay.z),hp:100};
  const rows=new Map([[bot.id,bot],[lead.id,lead]]);
  bot.reinforce=[-22390,2400,bay.z,Math.PI/2];
  let min=Infinity,retreat=0;
  for(let t=0;t<=18000;t+=100){
    lead.at=t;
    flyBot(bot,rows,.1,t);
    min=Math.min(min,bot.pose[0]);
    retreat=Math.max(retreat,bot.pose[0]-min);
  }
  assert.ok(min>-23900 && retreat>300);
});
