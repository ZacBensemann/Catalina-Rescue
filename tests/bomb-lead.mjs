import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3} from 'three';
import {bombFallTime,predictBoat,bombRange} from '../src/game/BombLead.ts';
import {Breakwater,onBombRun,radarSite} from '../src/game/Breakwater.ts';
import {BombRack} from '../src/game/BombRack.ts';

// Independent fixed-step references. MissionEntities rotates the boat before
// each movement. BombRack uses constant gravity and inherited aircraft speed.
function sail(boat,dt){
  boat.yaw+=.14*dt;
  boat.position.x-=11*Math.sin(boat.yaw)*dt;
  boat.position.z-=11*Math.cos(boat.yaw)*dt;
}

function release(height,v,yaw,surface=0){
  const dt=1/600;
  let t=0,y=height,vy=v.y;
  const boat={id:'patrol',yaw,position:{x:150,z:-350}};
  while(y>surface){
    const next=y+vy*dt-.5*9.81*dt*dt;
    const step=next<surface ? dt*(y-surface)/(y-next) : dt;
    t+=step;
    sail(boat,step);
    vy-=9.81*dt;
    y=next;
  }
  const p=new Vector3(boat.position.x-v.x*t,height,boat.position.z-v.z*t);
  return {p,t,mark:boat.position,boat:{id:'patrol',yaw,position:{x:150,z:-350}}};
}

for(const [height,vx,vy,vz,yaw] of [
  [55,0,-25,-90,0],[320,0,0,-91,.84],[420,71,18,46,-1.7],
  [1200,-108,-41,52,3.1],[2000,-35,35,-97,2.71],
]){
  const v=new Vector3(vx,vy,vz);
  test('Patrol intercept from '+height+' m agrees with discrete flight and the release call',()=>{
    const {p,t,mark,boat}=release(height,v,yaw);
    const duration=bombFallTime(p,v);
    assert.ok(Math.abs(duration-t)<.00001);
    const future=predictBoat(boat,duration);
    assert.ok(Math.hypot(future.x-mark.x,future.z-mark.z)<.025);
    assert.ok(bombRange(p,v,boat)<.025);
    for(const offset of [-24.1,-23.9,0,23.9,24.1]){
      const point=p.clone();
      point.x+=offset;
      const miss=bombRange(point,v,boat);
      assert.ok(Math.abs(miss-Math.abs(offset))<.025);
      assert.equal(onBombRun(point,v,[boat]),Math.abs(offset)<24);
    }
    assert.equal(onBombRun(p,v,[]),false);
    assert.deepEqual(boat.position,{x:150,z:-350});
    assert.equal(boat.yaw,yaw);
  });

  test('Actual bomb released on patrol cue hits at 30 and 60 Hz from '+height+' m',()=>{
    for(const hz of [30,60]){
      const {p,boat,t}=release(height,v,yaw);
      const target={kind:'gunboat',hp:100,yaw,position:new Vector3(boat.position.x,0,boat.position.z)};
      const rack=new BombRack(new Scene());
      rack.release(p,v);
      let impact=false;
      const world={getIslandCollisionHeight:()=>-10,getWaveHeight:()=>0};
      const entities={enemies:[target],spawnWaterSplash(){},spawnExplosion(){}};
      for(let i=0;!impact && i<Math.ceil(t*hz)+1;i++){
        sail(target,1/hz);
        rack.step(1/hz,world,entities,i/hz,0,true,()=>impact=true);
      }
      assert.ok(impact);
      assert.ok(target.hp<=0);
    }
  });
}

test('Patrol yaw advances in the correct quadrant on each cardinal heading',()=>{
  for(const [yaw,x,z] of [[0,-1,-1],[Math.PI/2,-1,1],[Math.PI,1,1],[-Math.PI/2,1,-1]]){
    const next=predictBoat({id:'vessel',yaw,position:{x:0,z:0}},2);
    assert.deepEqual([Math.sign(next.x),Math.sign(next.z)],[x,z]);
  }
});

test('Elevated radar cue uses the deck height and its own narrower miss threshold',()=>{
  const v=new Vector3(0,-20,-95);
  const {t}=release(70,v,0,radarSite.y);
  const p=new Vector3(radarSite.x,70,radarSite.z-v.z*t);
  const mission=new Breakwater();
  assert.ok(Math.abs(bombFallTime(p,v,radarSite.y)-t)<.00001);
  assert.ok(bombFallTime(p,v)>t);
  for(const offset of [-21.1,-20.9,0,20.9,21.1]){
    p.x=radarSite.x+offset;
    assert.equal(mission.radarRun(p,v),Math.abs(offset)<21);
  }
  mission.damageRadar(100);
  p.x=radarSite.x;
  assert.equal(mission.radarRun(p,v),false);
});
