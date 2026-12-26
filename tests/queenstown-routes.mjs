import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vector3} from 'three';
import {alpineRoutes} from '../src/game/AlpineRoutes.ts';
import {AlpineRescue} from '../src/game/AlpineRescue.ts';
import {queenstownGrid,queenstownHeight} from '../src/world/QueenstownGrid.ts';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {computeAircraftStats} from '../src/types.ts';

const bytes=readFileSync(new URL('../public/queenstown.bin',import.meta.url));
const grid=queenstownGrid(new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2));
const surface=(x,z)=>{
  assert.ok(Math.abs(x)<23900 && z> -39900 && z<23900);
  return queenstownHeight(grid,x,z);
};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

test('Three distinct search sites cover different arms of the lake',()=>{
  assert.equal(alpineRoutes.length,3);
  assert.equal(new Set(alpineRoutes.map(r=>r.name)).size,3);
  for(const [i,a] of alpineRoutes.entries())for(const b of alpineRoutes.slice(i+1)){
    assert.ok(distance(a.ridge,b.ridge)>5000);
    assert.ok(distance(a.raft,b.raft)>5000);
  }
});

for(const [index,{name,start,ridge,raft,final}] of alpineRoutes.entries()){
  test(name+' · a Catalina at cruise acquires the hikers without steering or throttle changes',()=>{
    assert.equal(surface(ridge.x,ridge.z),ridge.y);
    assert.ok(ridge.y>250);
    assert.ok(distance(start,ridge)>=1000 && distance(start,ridge)<=1600);
    const f=new FlightDynamics();
    f.configureLand('catalina','air',new Vector3().copy(start),start.heading);
    const stats=landStats('catalina',computeAircraftStats({airframe:'rescue'}));
    const controls={pitch:0,roll:0,yaw:0,flaps:0,trimPitch:0,throttleDelta:0};
    const wind=new Vector3(),up=new Vector3(0,1,0);
    const mission=new AlpineRescue(index);
    let inRange=0;
    for(let frame=0;frame<35*60;frame++){
      const p=f.position,above=p.y-ridge.y;
      f.groundHeight=surface(p.x,p.z);
      assert.ok(p.y-(f.groundHeight??0)>100);
      if(distance(p,ridge)<=400 && above>=70 && above<=460)inRange++;
      const hit=f.step(1/60,controls,stats,{turbulence:0},wind,0,up,-10);
      assert.equal(hit.terrainDamage,0);
      mission.update(1/60,[{id:'lead',x:p.x,y:p.y,z:p.z,speed:f.velocity.length(),onWater:f.telemetry.isOnWater}]);
    }
    assert.ok(inRange>=12*60,'at least twelve seconds in the search window');
    assert.equal(mission.snapshot().phase,'approach');
    assert.equal(mission.snapshot().scout,'lead');
  });

  test(name+' · descent clears both sides of the pass before a continuous water landing lane',()=>{
    const dx=-Math.sin(start.heading),dz=-Math.cos(start.heading);
    const descent=distance(ridge,final),approach=distance(final,raft);
    assert.equal(final.heading,start.heading);
    assert.equal(final.y,200);
    assert.ok(approach>3000 && approach<3500);
    assert.ok((start.y-final.y)/descent<.125);
    const point=(d,w)=>({x:ridge.x+d*dx-w*dz,z:ridge.z+d*dz+w*dx});
    assert.ok(distance(point(descent,0),final)<.01);
    assert.ok(distance(point(descent+approach,0),raft)<.01);
    for(let d=-distance(start,ridge);d<=descent;d+=10){
      const y=start.y-(start.y-final.y)*Math.max(0,d)/descent;
      for(let w=-120;w<=120;w+=20){
        const p=point(d,w);
        assert.ok(y-(surface(p.x,p.z)??0)>100,'clear descent through '+d+' m');
      }
    }
    // Allow for crosswind drift, a late flare and taxiing past the raft.
    for(let d=descent;d<=descent+approach+900;d+=20)for(let w=-300;w<=300;w+=20){
      const p=point(d,w);
      assert.equal(surface(p.x,p.z),null,'land in the landing lane');
    }
  });
}
