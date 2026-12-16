import assert from 'node:assert/strict';
import test from 'node:test';
import { CrewAI } from '../src/ai/CrewAI.ts';
import { FlightDynamics } from '../src/physics/FlightDynamics.ts';
import { WeatherSystem } from '../src/physics/WeatherSystem.ts';
import { computeAircraftStats } from '../src/types.ts';
import { Vector3 } from 'three';

const world = {
  tenderPosition: new Vector3(0, 0, 260),
  islands: [],
  getIslandCollisionHeight: () => -10,
};
const stats = computeAircraftStats({ airframe: 'rescue', opsGear: 'fast_winch' });
const up = new Vector3(0, 1, 0);

for (const hz of [20, 60, 120]) {
  test('AI flies a level pickup pass and returns at ' + hz + ' Hz', () => {
    const flight = new FlightDynamics(new Vector3(0, 36, 130));
    const ai = new CrewAI();
    const weather = new WeatherSystem('golden_clear');
    const raft = { position: new Vector3(28, 0, -245), completed: false };
    const dt = 1 / hz;
    let steadyTime = 0;
    let returned = false;
    for (let i = 0; i < hz * 50; i++) {
      const t = i * dt;
      const input = ai.computePilotInput(null, [raft], world, raft.completed, flight);
      const state = weather.update(dt, t);
      flight.step(dt, input, stats, state, weather.getWindAt(flight.position, t, []), 0, up, -10);
      const { x, y, z } = flight.position;
      assert.ok(y > 5 && !flight.telemetry.isStalling);
      if (!raft.completed) {
        const inside = Math.hypot(x - raft.position.x, z - raft.position.z) < 70;
        const steady = Math.abs(flight.telemetry.bankDeg) < 12;
        steadyTime = inside && steady && y < 48 && flight.telemetry.airspeedKnots <= 75 ? steadyTime + dt : 0;
        raft.completed = steadyTime * stats.winchSpeed * 0.8 >= 1;
      } else if (flight.position.distanceTo(world.tenderPosition) < 115 && y < 65) {
        returned = true;
        break;
      }
    }
    assert.ok(raft.completed, 'Not enough time in the pickup envelope');
    assert.ok(returned, 'Pilot missed the tender');
  });
}

const islands = [
  [-460,-280,165,118],[520,-340,185,145],[-160,-760,205,168],[640,220,150,102],
  [-680,260,170,124],[240,-880,145,110],[-780,-720,175,134],[840,-740,165,128]
].map(([x,z,radius,peakHeight]) => ({ x,z,radius,peakHeight }));
const archipelago = {
  ...world, islands,
  getIslandCollisionHeight(x,z) {
    return Math.max(-10,...islands.map(i => i.peakHeight * (1 - Math.hypot(x-i.x,z-i.z)/i.radius)));
  },
};

function flyRoute(points) {
  const rafts = points.map(([x,z]) => ({position: new Vector3(x,0,z),completed:false,hold:0}));
  const ai = new CrewAI();
  const flight = new FlightDynamics(new Vector3(0,36,130));
  const weather = new WeatherSystem('golden_clear');
  const dt = 1/30;
  for(let i=0;i<30*220;i++) {
    const t = i*dt;
    const returning = rafts.every(r => r.completed);
    const input = ai.computePilotInput(null,rafts,archipelago,returning,flight);
    const state = weather.update(dt,t);
    flight.step(dt,input,stats,state,weather.getWindAt(flight.position,t,islands),0,up,-10);
    const {x,y,z} = flight.position;
    if (process.env.TRACE && i%120===0) console.log(t,...[x,y,z,flight.telemetry.headingDeg,flight.telemetry.bankDeg,flight.telemetry.airspeedKnots].map(Math.round),rafts.map(r=>r.completed?'Y':r.hold.toFixed(1)).join('/'));
    assert.ok(y > 5 && y > archipelago.getIslandCollisionHeight(x,z)+5, 'terrain at '+t);
    if (returning && flight.position.distanceTo(world.tenderPosition)<115 && y<65) return;
    for(const r of rafts) {
      if(r.completed)continue;
      const steady = Math.abs(flight.telemetry.bankDeg)<12 && y<48 && flight.telemetry.airspeedKnots<=75;
      r.hold = steady && Math.hypot(x-r.position.x,z-r.position.z)<70 ? r.hold+dt : 0;
      r.completed = r.hold*stats.winchSpeed*0.8>=1;
    }
  }
  assert.fail('Route timed out');
}

test('Three rescues around volcanic islands',()=>flyRoute([[28,-245],[820,-300],[140,100]]));
test('West route',()=>flyRoute([[28,-245],[-820,-260],[-120,120]]));
test('North route',()=>flyRoute([[28,-245],[40,-1100],[310,-35]]));
test('Close second pass',()=>flyRoute([[28,-245],[250,-275]]));
test('Direct east route',()=>flyRoute([[28,-245],[830,-320]]));
