import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3, Quaternion } from 'three';
import { SceneryContacts } from '../src/world/SceneryContacts.ts';
import { AirframeContacts } from '../src/physics/AirframeContacts.ts';
import { FlightDynamics, landStats, serviceCeiling } from '../src/physics/FlightDynamics.ts';
import { computeAircraftStats, gunsEnabled } from '../src/types.ts';

const base = computeAircraftStats({ airframe: 'rescue' });
const up = new Vector3(0, 1, 0);
const calm = new Vector3();
const neutral = { pitch: 0, yaw: 0, roll: 0, flaps: 0, trimPitch: 0, throttleDelta: 0 };
const runway = 23;
const wheelY = runway + 1.5;
const touchdown = model => runway + (model === 'mitchell' ? 2.35 : 1.5);

function prepare(model, start, altitude = wheelY, hz = 60, approach = false) {
  const f = new FlightDynamics();
  const stats = landStats(model, base);
  f.configureLand(model, start, new Vector3(3400, altitude, 6200), 0, approach);
  f.groundHeight = runway;
  f.onRunway = true;
  function run(seconds, input = {}) {
    let damage = 0;
    for (let i = 0; i < seconds * hz; i++) {
      const hit = f.step(1/hz, { ...neutral, ...input }, stats, { turbulence: 0 }, calm, 0, up, -10);
      damage += hit.terrainDamage;
      assert.ok(!f.telemetry.isOnWater);
      assert.ok(Math.abs(f.quaternion.length() - 1) < 1e-6);
    }
    return damage;
  }
  return { f, run };
}

for (const model of ['cessna', 'spitfire', 'corsair', 'zero', 'mustang', 'mitchell', 'catalina']) {
  test(model + ' cold start, taxi steering and wheel braking', () => {
    const { f, run } = prepare(model, 'cold');
    assert.equal(f.engineRunning, false);
    const full = { useAbsoluteThrottle: true, throttle: 1 };
    run(2, full);
    assert.equal(f.velocity.length(), 0);
    f.engineRunning = true;
    run(2, { ...full, throttle: 0.5, yaw: 0.7 });
    assert.ok(f.velocity.length() > 1);
    assert.ok(f.telemetry.headingDeg > 1 && f.telemetry.headingDeg < 45);
    f.wheelBrake = true;
    run(3, { ...full, throttle: 0 });
    assert.ok(f.velocity.length() < 0.01);
    assert.equal(f.position.y, touchdown(model));
  });

  for (const hz of [20, 60]) {
    test(model + ' takes off and climbs at ' + hz + ' Hz', () => {
      const { f, run } = prepare(model, 'runway', wheelY, hz);
      const rotate = { pitch: 1, flaps: 0.5, throttle: 1, useAbsoluteThrottle: true };
      for (let i = 0; i < hz * 24; i++) {
        if (f.telemetry.altitudeMeters > 12) rotate.pitch = 0;
        assert.equal(run(1/hz, rotate), 0);
        assert.ok(!f.telemetry.isStalling);
      }
      assert.equal(f.grounded, false);
      assert.ok(f.position.y > wheelY + 15);
      assert.ok(Math.abs(f.position.x - 3400) < 0.1);
    });
  }

  test(model + ' cruise beyond the original map boundary and ceiling', () => {
    const { f, run } = prepare(model, 'air', 1250);
    run(15);
    assert.ok(Math.abs(f.position.y - 1250) < 10);
    assert.ok(Math.abs(f.position.x - 3400) < 0.1);
  });

  test(model + ' gentle landing, hard impact and runway excursion', () => {
    for (const [sink, paved, crash] of [[2,true,false],[10,true,true],[2,false,true]]) {
      const { f, run } = prepare(model, 'air', touchdown(model) + 0.1, 60, true);
      f.velocity.set(0,-sink,-29);
      f.onRunway = paved;
      const damage = run(0.15);
      assert.equal(damage >= 100, crash);
      assert.equal(f.grounded, true);
    }
  });
}

for (const model of ['cessna', 'spitfire', 'corsair', 'zero', 'mustang', 'mitchell', 'catalina']) {
  test(model + ' has equal pitch and roll authority over runway and open water', () => {
    const inland = prepare(model, 'air', wheelY + 4);
    const coast = prepare(model, 'air', wheelY + 4);
    coast.f.groundHeight = null;
    for (const sim of [inland, coast]) {
      sim.run(0.4, { pitch: 1, roll: 0.25 });
      assert.ok(sim.f.telemetry.elevatorDeflection > 0.98);
    }
    assert.ok(inland.f.angularVelocity.distanceTo(coast.f.angularVelocity) < 1e-8);
  });

  for (const axis of ['pitch', 'roll']) {
    test(model + ' completes a full ' + axis + ' revolution at high energy', () => {
      const { f, run } = prepare(model, 'air', 600);
      f.velocity.z = -landStats(model, base).maxSpeed;
      const input = { [axis]: axis === 'roll' ? 1 : 0.8, throttle: 1, useAbsoluteThrottle: true };
      let radians = 0, inverted = false;
      for (let i = 0; i < 60 * 15 && radians < 2 * Math.PI; i++) {
        assert.equal(run(1 / 60, input), 0);
        inverted ||= f.telemetry.isInverted;
        radians += (axis === 'roll' ? -f.angularVelocity.z : f.angularVelocity.x) / 60;
      }
      assert.ok(inverted && radians >= 2 * Math.PI);
    });
  }
}

for(const fighter of ['spitfire','corsair','zero','mustang','mitchell']){
  test(fighter+' gear stays up through a stall and reverses mid-travel on command', () => {
    for (const hz of [20, 60]) {
      const { f, run } = prepare(fighter, 'air', 1200, hz);
      f.velocity.set(0, -12, -15);
      run(0.2);
      assert.ok(f.telemetry.isStalling);
      run(2);
      assert.equal(f.gearState, 'UP');
      f.toggleGear();
      run(1);
      assert.equal(f.gearState, 'LOWERING');
      assert.ok(Math.abs(f.gearExtension - 0.5) < 1e-6);
      f.toggleGear();
      assert.equal(f.gearState, 'RAISING');
      run(1);
      assert.equal(f.gearState, 'UP');
      f.toggleGear();
      run(2);
      assert.equal(f.gearState, 'DOWN');
    }
  });

  test(fighter+' needs locked wheels at touchdown and cannot retract on the runway', () => {
    for (const lower of [true, false]) {
      const { f, run } = prepare(fighter, 'air', touchdown(fighter) + 0.1);
      if (lower) f.toggleGear();
      f.velocity.set(0,-2,-29);
      assert.ok(run(0.15) >= 100);
    }
    for (const start of ['cold', 'runway']) {
      const { f, run } = prepare(fighter, start);
      f.toggleGear();
      run(3);
      assert.equal(f.gearState, 'DOWN');
    }
  });
}

test('Zero wins slow turns while Mustang retains more roll authority in dives than Zero or Corsair', () => {
  function rollRate(model, speed) {
    const { f, run } = prepare(model, 'air', 800);
    f.velocity.set(0, 0, -speed);
    run(.25, { roll: .6 });
    return -f.angularVelocity.z;
  }
  assert.ok(rollRate('mustang', 70) < rollRate('zero', 70));
  assert.ok(rollRate('mustang', 180) > rollRate('corsair', 180));
  assert.ok(rollRate('mustang', 180) > rollRate('zero', 180));
  assert.ok(rollRate('zero', 70) > rollRate('corsair', 70));
  assert.ok(rollRate('zero', 145) < rollRate('corsair', 145));
});

test('Zero wingtips sweep Pacific terrain and airport obstacles on both sides', () => {
  const p = new Vector3(0, 10, 0), q = new Quaternion();
  for (const x of [-6, 6]) {
    const world = { tenderPosition: new Vector3(200, 0, 0), getWaveHeight: () => 0,
      getIslandCollisionHeight: (dx) => Math.abs(dx - x) < .1 ? 10.25 : 0 };
    const terrain = new AirframeContacts();
    terrain.begin(p, q);
    assert.equal(terrain.check(p, q, world, 0, 0, [], 'zero'), 'Terrain strike');
    const airport = new SceneryContacts();
    airport.add('Light', new Vector3(x, 10.24, -.18), .1, .1, .1);
    airport.begin(new Vector3(0, 10, 2), q);
    assert.equal(airport.check(new Vector3(0, 10, -2), q, 'zero'), 'Light');
    assert.equal(airport.check(new Vector3(0, 10, -2), q, 'spitfire'), '');
  }
});

test('Fighter gear commands leave other aircraft alone', () => {
  for (const model of ['cessna', 'catalina']) {
    const { f, run } = prepare(model, 'air', 600);
    f.toggleGear();
    run(3);
    assert.equal(f.gearState, undefined);
    assert.equal(f.gearExtension, 1);
  }
});

test('Corsair sweeps its low gull knees and wider tips against Pacific terrain and Tasman scenery',()=>{
  const p=new Vector3(0,10,0),q=new Quaternion();
  const world={tenderPosition:new Vector3(200,0,0),getWaveHeight:()=>0,
    getIslandCollisionHeight:(x)=>Math.abs(2.08-x)<.1?9.5:0};
  const terrain=new AirframeContacts();
  terrain.begin(p,q);
  assert.equal(terrain.check(p,q,world,0,0,[],true),'');
  assert.equal(terrain.check(p,q,world,0,0,[],'corsair'),'Terrain strike');
  const trees=new SceneryContacts();
  trees.add('Tree',new Vector3(6.35,10.25,-.4),.2,.2,.2);
  trees.begin(p,q);
  assert.equal(trees.check(p,q,'spitfire'),'');
  assert.equal(trees.check(p,q,'corsair'),'Tree');
});

test('Both flight modes retain momentum through each service ceiling and lose power above it',()=>{
  const targets={cessna:4267,catalina:5517,mitchell:7376,mustang:12771,zero:10000,corsair:11521,spitfire:11430};
  for(const [model,ceiling] of Object.entries(targets)){
    assert.equal(serviceCeiling(model),ceiling);
    for(const dogfight of [false,true]){
      const {f,run}=prepare(model,'air',ceiling-.1);
      f.dogfight=dogfight;
      f.velocity.y=20;
      assert.equal(run(1/60),0);
      assert.ok(f.position.y>ceiling);
      const power=height=>{
        const {f,run}=prepare(model,'air',height);
        f.dogfight=dogfight;
        f.velocity.set(0,0,0);
        run(1/60,{useAbsoluteThrottle:true,throttle:1});
        return Math.hypot(f.velocity.x,f.velocity.z);
      };
      assert.ok(power(ceiling-1200)>power(ceiling));
      assert.ok(power(ceiling)>power(ceiling+1200));
    }
  }
});

test('Pilot, crew and AI share one armament rule across missions',()=>{
  const rescue={rescueRun:true,enemyFighters:0,enemyGunboats:0};
  assert.equal(gunsEnabled(rescue),false);
  assert.equal(gunsEnabled({...rescue,rescueRun:false,enemyGunboats:1}),true);
  assert.equal(gunsEnabled({sortie:'circuit'}),false);
  assert.equal(gunsEnabled({sortie:'free',region:'tasman'}),false);
  assert.equal(gunsEnabled({sortie:'free'}),true);
  assert.equal(gunsEnabled({sortie:'dogfight',duel:true}),true);
});

test('Mustang radiator scoop clips ridgelines and airport scenery below the fuselage', () => {
  const p = new Vector3(0, 10, 0), q = new Quaternion();
  const world = { tenderPosition: new Vector3(200, 0, 0), getWaveHeight: () => 0,
    getIslandCollisionHeight: (x,z) => Math.abs(z - 1.2) < .05 ? 9.2 : 0 };
  const terrain = new AirframeContacts();
  terrain.begin(p, q);
  assert.equal(terrain.check(p, q, world, 0, 0, [], 'mustang'), 'Terrain strike');
  const airport = new SceneryContacts();
  airport.add('Fence', new Vector3(0, 8.7, 1.2), .1, .1, .1);
  airport.begin(p, q);
  assert.equal(airport.check(p, q, 'mustang'), 'Fence');
  assert.equal(airport.check(p, q, 'zero'), '');
});

test('Mitchell sweeps both propeller arcs, outboard tips and twin fins',()=>{
  const p=new Vector3(0,10,0),q=new Quaternion();
  for(const side of [-1,1]){
    const world={tenderPosition:new Vector3(200,0,0),getWaveHeight:()=>0,
      getIslandCollisionHeight:(x,z)=>Math.abs(x-side*3.45)<.1 && Math.abs(z+4)<.1 ? 8.4 : 0};
    const terrain=new AirframeContacts();
    terrain.begin(p,q);
    assert.equal(terrain.check(p,q,world,0,0,[],'mitchell'),'Terrain strike');
    assert.equal(terrain.check(p,q,world,0,0,[],'mustang'),'');
    for(const [x,y,z] of [[10.3,.5,.4],[3.4,2.7,7.2],[3.45,-1.66,-4]]){
      const scenery=new SceneryContacts();
      scenery.add('Hangar',new Vector3(side*x,10+y,z),.1,.1,.1);
      scenery.begin(p,q);
      assert.equal(scenery.check(p,q,'mitchell'),'Hangar');
      assert.equal(scenery.check(p,q,'mustang'),'');
    }
  }
});

test('Spitfire wing probes are symmetric and wave submersion triggers crash', () => {
  const q = new Quaternion();
  const baseWorld = {
    tenderPosition: new Vector3(200, 0, 0),
    getWaveHeight: () => 0,
    getIslandCollisionHeight: () => -10,
  };
  // At y = 10, wingtips sit at local y = -0.23 + 10*0.047 = +0.24 (world y = 10.24).
  // With the asymmetric bug, left wingtip was at local y = -0.23 (world y = 9.77).
  const leftWorld = {
    ...baseWorld,
    getIslandCollisionHeight: (x, z) => Math.abs(x + 5.55) < 0.1 && Math.abs(z + 0.45) < 0.1 ? 10.1 : -10,
  };
  const rightWorld = {
    ...baseWorld,
    getIslandCollisionHeight: (x, z) => Math.abs(x - 5.55) < 0.1 && Math.abs(z + 0.45) < 0.1 ? 10.1 : -10,
  };
  const p = new Vector3(0, 10, 0);
  const contacts = new AirframeContacts();
  contacts.begin(p, q);
  assert.equal(contacts.check(p, q, leftWorld, 0, 0, [], true), '');
  assert.equal(contacts.check(p, q, rightWorld, 0, 0, [], true), '');

  // Raising terrain slightly to 10.30 should strike both left and right wingtips symmetrically
  const leftHit = { ...baseWorld, getIslandCollisionHeight: (x, z) => Math.abs(x + 5.55) < 0.1 && Math.abs(z + 0.45) < 0.1 ? 10.3 : -10 };
  const rightHit = { ...baseWorld, getIslandCollisionHeight: (x, z) => Math.abs(x - 5.55) < 0.1 && Math.abs(z + 0.45) < 0.1 ? 10.3 : -10 };
  assert.equal(contacts.check(p, q, leftHit, 0, 0, [], true), 'Terrain strike');
  assert.equal(contacts.check(p, q, rightHit, 0, 0, [], true), 'Terrain strike');

  // Boolean `true` (Spitfire) dipping below waveHeight - 0.25 must report Wing or tail submerged
  const submerged = new Vector3(0, -0.5, 0);
  contacts.begin(submerged, q);
  assert.equal(contacts.check(submerged, q, baseWorld, 0, 0, [], true), 'Wing or tail submerged');
});
