// node tests/arena-cost.mjs [human pilot count] [--ffa]. No sockets, TLS or lobby traffic.
import {arenaEvent,tickArena} from '../server/arena.mjs';
import assert from 'node:assert/strict';

const args=process.argv.slice(2),teams=!args.includes('--ffa');
const humans=Number(args.find(arg=>arg!=='--ffa')??2);
assert(Number.isInteger(humans) && humans>=1 && humans<=16);
let bytes=0;
const pilots=Array.from({length:humans},(_,i)=>({
  id:'pilot-'+String(i).padStart(26,'0'),name:'Pilot '+i,seat:i?'wingman':'pilot',ready:true,
  sendRawText(wire){bytes+=Buffer.byteLength(wire);}
}));
const room={players:new Map(pilots.map(p=>[p.id,p])),hostId:pilots[0].id};
arenaEvent(room,pilots[0],'arenaOpen',{map:'lagoon',teams,minutes:15,
  enemies:teams?8-Math.floor(humans/2):16-humans,allies:teams?8-Math.ceil(humans/2):0},0);
const a=room.arena;
assert.equal(a.rows.size,16);
const times=[];
const pursuers=new Map();
let botFocus=0,humanFocus=0,humanTicks=0,crowdedTicks=0;
for(let now=50;now<=900000;now+=50){
  const start=performance.now();
  for(const [i,p] of pilots.entries()){
    const t=now/10000+i*2*Math.PI/humans,x=Math.sin(t),z=Math.cos(t);
    arenaEvent(room,p,'arenaPose',{id:a.id,life:a.rows.get(p.id).life,
      pose:[750*x,480+i*12,750*z,0,Math.sin(t/2-Math.PI/4),0,Math.cos(t/2-Math.PI/4),75*z,0,-75*x]},now);
  }
  tickArena(room,now);
  times.push(performance.now()-start);
  assert(!a.winner || now===900000);
  // Measure selected targets, including during evasive maneuvers, outside timed work.
  // Each live human contributes one sample per tick, including zero pursuers.
  pursuers.clear();
  for(const bot of a.bots){
    if(!bot.hp || !bot.pose)continue;
    const target=a.rows.get(bot.flight?.focus);
    if(!target?.hp || !target.pose)continue;
    if(target.bot)botFocus++;
    else {
      humanFocus++;
      pursuers.set(target.id,(pursuers.get(target.id)??0)+1);
    }
  }
  for(const pilot of pilots){
    const row=a.rows.get(pilot.id);
    if(!row.hp || !row.pose)continue;
    humanTicks++;
    if(pursuers.get(pilot.id)>=3)crowdedTicks++;
  }
}
times.sort((a,b)=>a-b);
const focusTicks=botFocus+humanFocus;
const percent=(count,total)=>total?Number((100*count/total).toFixed(2)):null;
assert(humanTicks>0);
console.log({mode:teams?'teams':'ffa',humans,bots:a.bots.length,seconds:900,bytes,score:a.teams,
  focusTicks,botFocusPct:percent(botFocus,focusTicks),humanFocusPct:percent(humanFocus,focusTicks),
  humanTicks,meanPursuers:humanFocus/humanTicks,humanTicksWith3PlusPct:percent(crowdedTicks,humanTicks),
  meanMs:times.reduce((a,b)=>a+b)/times.length,p95Ms:times[Math.floor(.95*times.length)]});
