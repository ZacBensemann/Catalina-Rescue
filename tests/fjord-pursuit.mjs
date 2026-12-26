import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FjordPursuit,validFjordState} from '../src/game/FjordPursuit.ts';
import {fjordRoutes,fjordLockSeconds} from '../src/game/FjordRoutes.ts';
import {milfordGrid,milfordHeight} from '../src/world/MilfordGrid.ts';

const raw=readFileSync(new URL('../public/milford.bin',import.meta.url));
const grid=milfordGrid(new Int16Array(raw.buffer,raw.byteOffset,raw.length/2));
const terrain=(x,z)=>milfordHeight(grid,x,z);
const pilot=({x,y,z},id='lead')=>({id,x,y,z,onWater:false,speed:110});
const route=fjordRoutes[0],boat=pilot(route.points[0]);
const wire=s=>JSON.parse(JSON.stringify(s));

test('Only an airborne low pass at the current marker counts, one award per team',()=>{
  const mission=new FjordPursuit(0,terrain);
  const initial=mission.view(pilot(route.start));
  assert.equal(initial.name,'Recon boat');
  assert.equal(initial.total,route.points.length);
  assert.ok(Math.abs(initial.bearing-(360-route.start.heading*180/Math.PI)%360)<1e-5);
  for(const bad of [{...boat,y:301},{...boat,y:0},{...boat,onWater:true},
    {...boat,x:NaN},{...boat,id:''},pilot(route.points[1])]){
    const state=mission.update(1,[bad],1);
    assert.equal(state.phase,'recon');
    assert.equal(state.score,0);
    assert.deepEqual(state.hunters,[]);
  }
  const wall=new FjordPursuit(0,()=>130);
  assert.equal(wall.update(.1,[boat],1).point,0);
  const pass=mission.update(.1,[{...boat,y:300},pilot(boat,'wing')],1);
  assert.equal(pass.phase,'escape');
  assert.equal(pass.point,1);
  assert.equal(pass.score,150);
  assert.equal(pass.hunters.length,2);
  assert.equal(mission.update(.1,[boat],1).point,1);
  pass.hunters[0].x=NaN;
  assert.ok(validFjordState(mission.snapshot()));
});

test('Late join accepts a shared route, rejects malformed or stale updates and mirrors the finish',()=>{
  const host=new FjordPursuit(2,terrain),guest=new FjordPursuit(2,terrain);
  const {points}=fjordRoutes[2];
  const stale=host.snapshot();
  for(const p of points.slice(0,3))host.update(.5,[pilot(p)],1);
  const latest=wire(host.snapshot());
  assert.equal(guest.sync(latest),true);
  assert.equal(guest.routeIndex,2);
  assert.equal(guest.sync(stale),false);
  const malformed=[null,NaN,{...latest,point:points.length},{...latest,seconds:361},
    {...latest,seconds:NaN},{...latest,lock:1},{...latest,phase:'safe'},
    {...latest,lockTarget:'ghost'},{...latest,phase:'lost',reason:'timeout'},
    {...latest,routeIndex:99},{...latest,score:1},{...latest,hunters:Array(2)},
    {...latest,hunters:[latest.hunters[0],{...latest.hunters[1],bank:Infinity}]}];
  for(const bad of malformed){
    assert.equal(validFjordState(bad),false);
    assert.equal(guest.sync(bad),false);
  }
  assert.equal(guest.sync({...latest,point:2,score:300,seconds:350}),false);
  assert.equal(guest.sync({...latest,score:latest.score+1}),false);
  latest.hunters[1].z=Infinity;
  assert.deepEqual(wire(guest.snapshot()),wire(host.snapshot()));
  for(const [i,p] of points.slice(3).entries())host.update(.5,[pilot(p,i%2?'lead':'wing')],1);
  const end=host.snapshot();
  assert.equal(end.phase,'safe');
  assert.equal(end.score,150*points.length+500+Math.floor(2*end.seconds));
  assert.equal(guest.sync(wire(end)),true);
  assert.equal(guest.sync(stale),false);
  assert.deepEqual(wire(guest.update(2,[boat],1)),wire(end));
});

test('The mission clock runs while nobody is airborne and a last-tick escape counts',()=>{
  const timeout=new FjordPursuit(0,terrain);
  const expired=timeout.update(361,[],1);
  assert.equal(expired.reason,'timeout');
  assert.equal(expired.seconds,0);
  assert.ok(validFjordState(expired));
  assert.deepEqual(timeout.update(1,[boat],1),expired);
  const mission=new FjordPursuit(0,terrain);
  mission.update(360-route.points.length,[],1);
  for(const p of route.points)mission.update(1,[pilot(p)],1);
  assert.equal(mission.snapshot().phase,'safe');
  assert.equal(mission.snapshot().seconds,0);
});

// A bounded-turn course follower, using the shipped terrain and live hunters.
// Hold the previous heading 0.8 s after crossing a marker. On a lock warning,
// allow 0.4 s to react before a 2.25 s break in the direction of the next turn.
function run(index,evade){
  const {start,points}=fjordRoutes[index];
  const host=new FjordPursuit(index,terrain),guest=new FjordPursuit(index,terrain);
  const p={...pilot(start),heading:start.heading};
  const dt=.1,turn=dt*9.81*Math.tan(65*Math.PI/180)/p.speed;
  let s=host.snapshot(),time=0,last=0,remaining=0,side=0,peak=0;
  while(time<360){
    const goal=points[s.point];
    let desired=Math.atan2(p.x-goal.x,p.z-goal.z);
    if(evade && s.lock*fjordLockSeconds(index)>.4 && remaining<=0){
      remaining=2.25;
      side=Math.sign(Math.sin(desired-p.heading))||1;
    }
    if(remaining>0){
      remaining-=dt;
      desired=p.heading+side;
    }
    const error=Math.atan2(Math.sin(desired-p.heading),Math.cos(desired-p.heading));
    if(time>=last+.8 || remaining>0)p.heading+=Math.max(-turn,Math.min(turn,error));
    p.x-=p.speed*dt*Math.sin(p.heading);
    p.z-=p.speed*dt*Math.cos(p.heading);
    p.y+=Math.max(-dt*10,Math.min(dt*10,goal.y-p.y));
    time+=dt;
    assert.ok(p.y-(terrain(p.x,p.z)??0)>3,'Hit terrain at '+goal.name);
    const point=s.point;
    s=host.update(dt,[p],1);
    if(point!==s.point)last=time;
    peak=Math.max(s.lock,peak);
    assert.ok(guest.sync(s));
    if(s.phase==='lost'||s.phase==='safe')break;
  }
  assert.ok(peak>.16);
  assert.deepEqual(wire(guest.snapshot()),wire(s));
  return s;
}

for(const [i,r] of fjordRoutes.entries())test(r.name+' · 110 m/s, 65° bank limit, active evasion beats the pair',()=>{
  const straight=run(i,false);
  assert.equal(straight.reason,'tagged');
  assert.equal(straight.lockTarget,'lead');
  assert.equal(straight.lock,1);
  const win=run(i,true);
  assert.equal(win.phase,'safe');
  assert.ok(win.seconds>0);
});
