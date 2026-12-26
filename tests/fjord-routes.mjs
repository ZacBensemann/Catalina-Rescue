import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fjordRoutes} from '../src/game/FjordRoutes.ts';
import {milfordGrid,milfordHeight} from '../src/world/MilfordGrid.ts';
import {alpineJoin} from '../src/game/AlpineJoin.ts';
import {FlightDynamics} from '../src/physics/FlightDynamics.ts';
import {Vector3} from 'three';

const raw=readFileSync(new URL('../public/milford.bin',import.meta.url));
const grid=milfordGrid(new Int16Array(raw.buffer,raw.byteOffset,raw.byteLength/2));
const terrain=(x,z)=>milfordHeight(grid,x,z);
const gap=(x,y,z)=>y-(terrain(x,z)??0);

for(const [index,{name,start,points}] of fjordRoutes.entries()){
  test(name+' · boat, course corridor and exit remain clear on the shipped Milford mesh',()=>{
    const boat=points[0];
    assert.equal(boat.name,'Recon boat');
    const first=Math.hypot(boat.x-start.x,boat.z-start.z);
    assert.ok(first>=1200 && first<=2000);
    assert.ok(Math.abs(start.x-first*Math.sin(start.heading)-boat.x)<.001);
    assert.ok(Math.abs(start.z-first*Math.cos(start.heading)-boat.z)<.001);
    for(let i=0;i<points.length;i++){
      const a=points[i-1]??start,b=points[i];
      assert.equal(terrain(b.x,b.z),null,b.name);
      assert.ok(b.y>80 && b.y<200 && b.radius>=350 && b.radius<=550);
      const dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz);
      assert.ok(d>(a.radius??0)+b.radius,'Consecutive gates overlap at '+b.name);
      const escape=i===points.length-1?1800:0;
      for(let t=0;t<=d+escape;t+=10){
        const y=a.y+Math.min(1,t/d)*(b.y-a.y);
        for(const w of [-150,-75,0,75,150]){
          assert.ok(gap(a.x+(t*dx-w*dz)/d,y,a.z+(t*dz+w*dx)/d)>65,b.name+' at '+t);
        }
      }
    }
  });
  test(name+' · all 16 Corsairs have room to form up before the first marker',()=>{
    const lead=new FlightDynamics();
    lead.configureLand('corsair','air',new Vector3(start.x,start.y,start.z),start.heading);
    const world={ship:{pos:lead.position,vel:lead.velocity,quat:lead.quaternion},
      extra:{milford:true,alpineFlight:true,alpineStart:'air',alpineModel:'corsair',fjord:{routeIndex:index}}};
    const traffic=[];
    for(let slot=0;slot<15;slot++){
      const wing=new FlightDynamics();
      assert.equal(alpineJoin(wing,world,slot,terrain,traffic),'air');
      assert.equal(wing.gearExtension,0);
      const p=wing.position;
      assert.ok(p.y<300 && p.distanceTo(lead.position)>65);
      assert.ok(traffic.every(q=>p.distanceTo(q)>65));
      const f=wing.velocity.clone().normalize();
      for(let d=0;d<=1550;d+=10)assert.ok(gap(p.x+f.x*d,p.y,p.z+f.z*d)>80);
      traffic.push(p);
    }
  });
  test(name+' · bounded turn rate at 110 m/s reaches every marker below 300 m',()=>{
    // Coordinated-turn envelope, not an autopilot. Give the pilot 0.8 s
    // inside each target before the next bearing starts influencing yaw.
    let {x,y,z,heading}=start;
    const speed=110,dt=.05,bank=[45,52,60][index]*Math.PI/180;
    const turn=dt*9.81*Math.tan(bank)/speed;
    let elapsed=0;
    for(const p of points){
      const legStart=elapsed;
      while(Math.hypot(x-p.x,z-p.z)>p.radius-.8*speed){
        const angle=Math.atan2(x-p.x,z-p.z)-heading;
        const error=Math.atan2(Math.sin(angle),Math.cos(angle));
        heading+=Math.max(-turn,Math.min(turn,error));
        x-=speed*dt*Math.sin(heading);
        z-=speed*dt*Math.cos(heading);
        y+=Math.max(-10*dt,Math.min(10*dt,p.y-y));
        elapsed+=dt;
        assert.ok(elapsed-legStart<35,'Missed '+p.name);
        assert.ok(gap(x,y,z)>70,'Terrain at '+p.name);
      }
    }
    assert.ok(elapsed>120 && elapsed<240);
  });
}
