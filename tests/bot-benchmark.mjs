// node tests/bot-benchmark.mjs
// Five simulated minutes per matchup at the relay's normal 20 Hz.
// Pass --timing for whole relay tick timings including combat and encoding,
// excluding sockets, rendering and the checks below.
import assert from 'node:assert/strict';
import {arenaEvent,tickArena} from '../server/arena.mjs';

const duration=300000;
const round=n=>Math.round(n*100)/100;
const times=process.argv.includes('--timing')?[]:undefined;

function battle(map,red,blue){
  const host={id:'host',name:'Host',sendRawText(){}};
  const room={hostId:host.id,players:new Map([[host.id,host]])};
  arenaEvent(room,host,'arenaOpen',{
    map,teams:true,allies:7,enemies:8,allySkill:red,enemySkill:blue
  },0);
  const {bots,rows,teams}=room.arena;
  // Live rooms reserve a seat for the human. In this offline fixture replace
  // that pilot with an eighth Red bot so every aircraft actually flies.
  room.players.clear();
  rows.delete(host.id);
  bots.push({id:'bot-16',name:'AI 16',bot:true,skill:red,team:'red',map,
    kills:0,assists:0,deaths:0,next:0,hp:0,life:0,at:0,pose:null});
  tickArena(room,0);
  assert.equal(rows.size,16);
  for(const side of ['red','blue'])assert.equal(bots.filter(b=>b.team===side).length,8);
  let samples=0,speedSum=0,low=Infinity,high=0,slow=Infinity,fast=0;
  let kills=0,first=0,last=0,gap=0;
  for(let now=50;now<=duration;now+=50){
    const start=times && performance.now();
    tickArena(room,now);
    if(times)times.push((performance.now()-start)*1000);
    if(teams.red+teams.blue>kills){
      kills=teams.red+teams.blue;
      first ||= now;
      gap=Math.max(gap,now-last);
      last=now;
    }
    for(const bot of bots){
      if(!bot.hp)continue;
      const p=bot.pose;
      const speed=Math.hypot(p[7],p[8],p[9]);
      assert.ok(Number.isFinite(speed) && Number.isFinite(p[1]));
      samples++;
      speedSum+=speed;
      slow=Math.min(slow,speed);
      fast=Math.max(fast,speed);
      low=Math.min(low,p[1]);
      high=Math.max(high,p[1]);
    }
  }
  assert.equal(kills,bots.reduce((total,b)=>total+b.deaths,0));
  return {map,red,blue,score:teams.red+'-'+teams.blue,
    assists:bots.reduce((total,b)=>total+b.assists,0),
    killsPerMin:kills*60000/duration,firstKillSec:first?first/1000:null,
    maxQuietSec:Math.max(gap,duration-last)/1000,
    meanSpeedMps:round(speedSum/samples),speedMps:[round(slow),round(fast)],
    altitudeM:[round(low),round(high)]};
}

for(const map of ['lagoon','reach']){
  for(const skill of ['cadet','veteran','ace']){
    console.log(JSON.stringify(battle(map,skill,skill)));
  }
  console.log(JSON.stringify(battle(map,'ace','cadet')));
}

if(times){
  times.sort((a,b)=>a-b);
  console.log(JSON.stringify({ticks:times.length,meanTickUs:round(times.reduce((a,b)=>a+b,0)/times.length),
    p95TickUs:round(times[Math.ceil(times.length*.95)-1])}));
}
