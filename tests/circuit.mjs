import test from 'node:test';
import assert from 'node:assert/strict';
import {LagoonCircuit,start} from '../src/game/LagoonCircuit.ts';
import {FlightDynamics} from '../src/physics/FlightDynamics.ts';
import {WeatherSystem} from '../src/physics/WeatherSystem.ts';
import {computeAircraftStats} from '../src/types.ts';
import {Vector3} from 'three';
test('Gates require a forward crossing inside the ring', () => {
  const circuit = new LagoonCircuit();
  const {center,normal} = circuit.gates[0];
  const outside = center.clone().add(new Vector3(110,0,0));
  assert.equal(circuit.advance(outside.addScaledVector(normal,40)),0);
  assert.equal(circuit.advance(center.clone().addScaledVector(normal,-3)),0);
  assert.equal(circuit.advance(center.clone().addScaledVector(normal,3)),200);
  assert.equal(circuit.index,1);
});
test('Ten gates can be completed with assisted bank commands', () => {
const f=new FlightDynamics(start),w=new WeatherSystem('golden_clear'),race=new LagoonCircuit();
f.velocity.setLength(40); f.flaps=0.5; f.throttle=0.505; const up=new Vector3(0,1,0),stats=computeAircraftStats({airframe:'rescue'});
for(let i=0;i<60*110;i++){
 const t=i/60,g=race.guidance(f.position);
 if(!g)break;
 const delta=(g.bearing-f.telemetry.headingDeg+540)%360-180;
 const input=f.assistApproach({pitch:0,roll:Math.max(-1,Math.min(1,delta/18)),yaw:0,flaps:0.5,trimPitch:0,throttleDelta:0},76);
 f.step(1/60,input,stats,w.update(1/60,t),w.getWindAt(f.position,t,[]),0,up,-10);
 race.advance(f.position);
 assert.ok(f.position.y>50 && f.position.y<120);
}
assert.equal(race.index,10);
});

import {pacificMaps} from '../src/world/PacificMaps.ts';
for(const region of ['spires','coral','reach','fjord','rift']){
  for(const hz of [20,60]){
    test(region+' circuit clears the islands at '+hz+' Hz',()=>{
      const race=new LagoonCircuit(region),f=new FlightDynamics(start);
      const weather=new WeatherSystem('golden_clear'),up=new Vector3(0,1,0);
      const stats=computeAircraftStats({airframe:'rescue'});
      const islands=pacificMaps[region].islands.map(d=>({x:d.x,z:d.z,radius:d.r,peakHeight:d.h}));
      // Use the actual clean launch, then slow to about 82 kt before turning.
      f.velocity.setLength(72);
      f.throttle=.86;
      let reduced=false;
      for(let i=0;i<hz*240;i++){
        const g=race.guidance(f.position);
        if(!g)break;
        const t=i/hz,dt=1/hz;
        const delta=(g.bearing-f.telemetry.headingDeg+540)%360-180;
        if(f.velocity.length()<42)reduced=true;
        const roll=Math.max(-1,Math.min(1,delta/18));
        const input=f.assistApproach({pitch:0,roll,useAbsoluteThrottle:true,throttle:reduced ? .505 : 0,yaw:0,flaps:0.5,trimPitch:0,throttleDelta:0},76);
        f.step(dt,input,stats,weather.update(dt,t),weather.getWindAt(f.position,t,islands),0,up,-10);
        race.advance(f.position);
        assert.ok(f.position.y>50 && f.position.y<120);
        for(const island of islands){
          const distance=Math.hypot(island.x-f.position.x,island.z-f.position.z);
          assert.ok(distance>island.radius+16,'gate '+g.number+' island '+island.x+' clearance '+(distance-island.radius));
        }
      }
      assert.equal(race.index,race.gates.length);
    });
  }
}
