// node tests/arena-cadence.mjs [rooms=1] [ticks=120] [onePauseMs=0] [interval|deadline]
// Standalone timing probe, not a pass/fail test. Same serial 20 Hz loop as
// relay.mjs. Includes frame encoding, excludes sockets, clients and rendering.
import {arenaEvent,tickArena} from '../server/arena.mjs';
import {writeTextFrame} from '../server/relay.mjs';

const [count=1,samples=120,pause=0]=process.argv.slice(2,5).map(Number);
const mode=process.argv[5]??'interval';
if(!['interval','deadline'].includes(mode))throw new Error('Choose interval or deadline');
if(![count,samples,pause].every(Number.isSafeInteger) || count<1 || samples<2 || pause<0)
  throw new Error('Expected positive room count, at least two ticks and optional nonnegative pause in ms');

function battle(i){
  const pilot={id:'pilot',name:'Lead',writableLength:0,write(){},
    sendRawText(text,options){writeTextFrame(this,text,options);}};
  const room={hostId:pilot.id,players:new Map([[pilot.id,pilot]])};
  const warmup=20000+i%10*1000;
  const start=Date.now()-warmup;
  arenaEvent(room,pilot,'arenaOpen',{map:'lagoon',teams:true,collisions:true,
    enemies:8,allies:7,enemySkill:'ace',allySkill:'ace'},start);
  // Stagger battles and get the opposing formations into range before timing.
  for(let t=start+50;t<=start+warmup;t+=50)tickArena(room,t);
  return room;
}

const round=x=>Math.round(x*100)/100;
function stats(values){
  const sorted=[...values].sort((a,b)=>a-b);
  const pct=p=>round(sorted[Math.ceil(p*sorted.length)-1]);
  return {min:round(sorted[0]),p50:pct(.5),p95:pct(.95),p99:pct(.99),max:pct(1)};
}

const rooms=Array.from({length:count},(_,i)=>battle(i));
const gaps=[],callback=[],skew=[];
let last,bullets=0,first;
const cpu=process.cpuUsage();
let due=performance.now()+50;
const timer=mode==='interval'?setInterval(step,50):setTimeout(step,50);
function step(){
  const begin=performance.now();
  first??=begin;
  let tail;
  for(const room of rooms){
    tail=performance.now();
    tickArena(room);
    bullets+=room.arena.bullets.length;
  }
  const end=performance.now();
  callback.push(end-begin);
  skew.push(tail-begin);
  if(last!==undefined)gaps.push(tail-last);
  last=tail;
  // Optional unrelated main-thread stall, outside the measured simulation.
  if(pause && callback.length===Math.floor(samples/2))
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,pause);
  if(callback.length<samples){
    if(mode==='deadline'){
      // Maintain phase across small timer errors. Rebase after a missed
      // frame instead of firing a chain of immediate catch-up callbacks.
      const now=performance.now();
      due=Math.max(due+50,now+25);
      setTimeout(step,Math.ceil(due-now));
    }
    return;
  }
  if(mode==='interval')clearInterval(timer);
  const usage=process.cpuUsage(cpu);
  console.log(JSON.stringify({mode,rooms:count,ticks:samples,pauseMs:pause,meanLiveRoundsPerRoom:round(bullets/count/samples),
    processCpuMsPerTick:round((usage.user+usage.system)/1000/samples),callbackMs:stats(callback),
    roomStartSkewMs:stats(skew),lastRoomTickGapMs:stats(gaps),observedHz:round(1000*gaps.length/(begin-first)),
    gapsUnder25Ms:gaps.filter(x=>x<25).length,gapsOver100Ms:gaps.filter(x=>x>100).length}));
}
