// node tests/arena-cost.mjs [human pilot count]. No sockets, TLS or lobby traffic.
import {arenaEvent,tickArena} from '../server/arena.mjs';
import assert from 'node:assert/strict';

const humans=Number(process.argv[2]??2);
assert(Number.isInteger(humans) && humans>=1 && humans<=16);
let bytes=0;
const pilots=Array.from({length:humans},(_,i)=>({
  id:'pilot-'+String(i).padStart(26,'0'),name:'Pilot '+i,seat:i?'wingman':'pilot',ready:true,
  sendRawText(wire){bytes+=Buffer.byteLength(wire);}
}));
const room={players:new Map(pilots.map(p=>[p.id,p])),hostId:pilots[0].id};
arenaEvent(room,pilots[0],'arenaOpen',{map:'lagoon',teams:true,minutes:15,
  enemies:8-Math.floor(humans/2),allies:8-Math.ceil(humans/2)},0);
const a=room.arena;
assert.equal(a.rows.size,16);
const times=[];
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
}
times.sort((a,b)=>a-b);
console.log({humans,bots:a.bots.length,seconds:900,bytes,score:a.teams,
  meanMs:times.reduce((a,b)=>a+b)/times.length,p95Ms:times[Math.floor(.95*times.length)]});
