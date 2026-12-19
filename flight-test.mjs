import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene, Vector3 } from 'three';
import { BombRack, seaImpact } from './src/game/BombRack.ts';

test('Bomb sight predicts water impact and only the host damages naval targets',()=>{
  const p=new Vector3(0,49.05,0),v=new Vector3(0,0,-60);
  const impact=seaImpact(p,v);
  assert.ok(Math.abs(impact.z+60*Math.sqrt(10))<.01);
  for(const authority of [false,true]){
    const rack=new BombRack(new Scene());
    const enemies=['gunboat','fighter','gunboat'].map((kind,i)=>({kind,hp:100,
      position:impact.clone().add(new Vector3(i===2?80:0,0,0))}));
    const world={getIslandCollisionHeight:()=>-1,getWaveHeight:()=>0};
    let splashes=0;
    const entities={enemies,spawnExplosion(){},spawnWaterSplash(point){
      splashes++;
      assert.ok(impact.distanceTo(point)<=1);
    }};
    rack.release(p,v);
    for(let i=0;i<240;i++)rack.step(1/60,world,entities,i/60,0,authority,()=>{});
    assert.equal(splashes,1);
    assert.equal(enemies[0].hp<=0,authority);
    assert.deepEqual(enemies.slice(1).map(e=>e.hp),[100,100]);
  }
});
import { FlightDynamics } from './src/physics/FlightDynamics.ts';
import { WeatherSystem } from './src/physics/WeatherSystem.ts';
import { computeAircraftStats } from './src/types.ts';

const stats = computeAircraftStats({ airframe: 'rescue', engines: 'standard', opsGear: 'fast_winch' });
const neutral = { pitch: 0, roll: 0, yaw: 0, trimPitch: 0, flaps: 0, throttleDelta: 0 };
const up = new Vector3(0, 1, 0);
const still = new Vector3();

test('A floating Catalina can idle for the entire arena repair window and taxi away',()=>{
  const f=new FlightDynamics(new Vector3(0,2.18,0));
  f.velocity.set(0,-2,-32);
  assert.equal(f.moored,false);
  f.throttle=0;
  let ticks=0;
  for(let i=0;i<60*90 && ticks<60*9;i++){
    const hit=f.step(1/60,neutral,stats,{turbulence:0},still,0,up,-10);
    assert.ok(hit.splashDamage<25);
    ticks=f.moored?ticks+1:0;
  }
  assert.equal(ticks,60*9);
  f.throttle=.2;
  assert.equal(f.moored,false);
  f.throttle=0;
  f.velocity.set(9,0,0);
  assert.equal(f.moored,false);
  f.reset(new Vector3(0,100,0),0);
  f.velocity.set(0,0,0);
  f.throttle=0;
  assert.equal(f.moored,false);
});

for (const fps of [20, 30, 60, 120]) {
  test('Clean cruise at ' + fps + ' fps stays within four metres for 30 seconds', () => {
    const flight = new FlightDynamics(new Vector3(0, 36, 130));
    for (let i = 0; i < fps * 30; i++) {
      flight.step(1 / fps, neutral, stats, { turbulence: 0 }, still, 0, up, -10);
      assert.ok(Math.abs(flight.position.y - 36) < 4);
      assert.ok(Math.abs(flight.quaternion.length() - 1) < 1e-6);
    }
  });

  test('Orange Smoke approach and right turn at ' + fps + ' fps', () => {
    const flight = new FlightDynamics(new Vector3(0, 36, 130));
    const weather = new WeatherSystem('golden_clear');
    flight.configureApproach(weather.getWindAt(flight.position, 0, []));
    let inRange = 0;
    let returned = false;
    for (let i = 0; i < fps * 55; i++) {
      const t = i / fps;
      const input = flight.assistApproach({ ...neutral, flaps: 1, roll: t >= 13 && t < 39 ? 1 : 0 });
      const state = weather.update(1 / fps, t);
      flight.step(1 / fps, input, stats, state, weather.getWindAt(flight.position, t, []), 0, up, -10);
      const { x, y, z } = flight.position;
      assert.ok(y > 5 && y < 48);
      assert.ok(!flight.telemetry.isStalling);
      if (Math.hypot(x - 28, z + 245) < 70 && flight.telemetry.airspeedKnots <= 75) inRange += 1 / fps;
      if (t > 13 && Math.hypot(x, z - 260) < 115) {
        returned = true;
        break;
      }
    }
    assert.ok(inRange > 3.2);
    assert.ok(returned);
  });
}

function simulate(flight, seconds, controls, sample = () => {}) {
  const dt = 1 / 60;
  for (let i = 0; i < seconds * 60; i++) {
    flight.step(dt, { ...neutral, ...controls }, stats, { turbulence: 0 }, still, 0, up, -10);
    assert.ok(flight.position.y > 5 && flight.position.y < 580);
    assert.ok(Math.abs(flight.quaternion.length() - 1) < 1e-6);
    sample(flight.telemetry, dt);
  }
}

for (const direction of [-1, 1]) {
  test('Manual roll completes a full revolution, direction ' + direction, () => {
    const flight = new FlightDynamics(new Vector3(0, 150, 0));
    let angle = 0;
    let inverted = false;
    simulate(flight, 3.5, { roll: direction }, (t, dt) => {
      angle -= direction * flight.angularVelocity.z * dt;
      inverted ||= t.isInverted;
    });
    assert.ok(inverted && angle >= 2 * Math.PI && angle < 2.4 * Math.PI);
  });

  test('Rudder completes a circle and rolls level, direction ' + direction, () => {
    const flight = new FlightDynamics(new Vector3(0, 140, 0));
    let heading = 0;
    let turn = 0;
    simulate(flight, 22, { yaw: direction }, t => {
      turn += (t.headingDeg - heading + 540) % 360 - 180;
      heading = t.headingDeg;
      assert.ok(Math.abs(t.sideslipDeg) < 10);
    });
    assert.ok(turn * direction >= 360);
    simulate(flight, 3, neutral);
    assert.ok(Math.abs(flight.telemetry.bankDeg) < 2);
  });

  test('Manual pitch through vertical loop and nose-dive, direction ' + direction, () => {
    const inside = direction > 0;
    const flight = new FlightDynamics(new Vector3(0, inside ? 150 : 420, 0));
    flight.velocity.z = inside ? -74 : -60;
    let angle = 0;
    let upVertical = false;
    let downVertical = false;
    // Realistic stick input (~0.78) at high dive energy performs a smooth vertical loop,
    // while full forward push (-1) dives straight through -85 deg vertical.
    const pitchCmd = inside ? 0.78 : -1;
    simulate(flight, inside ? 13 : 5, { pitch: pitchCmd, throttle: 1, useAbsoluteThrottle: true }, (t, dt) => {
      angle += direction * flight.angularVelocity.x * dt;
      upVertical ||= t.pitchDeg > 85;
      downVertical ||= t.pitchDeg < -85;
    });
    if (inside) {
      assert.ok(upVertical && downVertical && angle >= 2 * Math.PI);
    } else {
      assert.ok(downVertical && flight.telemetry.airspeedKnots > 125);
    }
  });
}

test('Holding full left roll continues past 360 deg into a descending corkscrew spiral', () => {
  const flight = new FlightDynamics(new Vector3(0, 260, 0));
  let rollRad = 0;
  simulate(flight, 5, { roll: -1, throttle: 0.75, useAbsoluteThrottle: true }, (_t, dt) => {
    rollRad += flight.angularVelocity.z * dt;
  });
  assert.ok(rollRad > 3 * Math.PI, 'Expected continuous multi-roll without bank cap');
  assert.ok(flight.position.y < 230, 'Expected descending corkscrew spiral');
});

test('Full back stick at cruise speed stalls the wing', () => {
  const flight = new FlightDynamics(new Vector3(0, 220, 0));
  let stalled = false;
  simulate(flight, 3, { pitch: 1, throttle: 0.65, useAbsoluteThrottle: true }, t => {
    stalled ||= t.isStalling;
  });
  assert.ok(stalled, 'Expected full aft stick at cruise to break lift into a stall');
});

test('Slow full pull stalls, dropping the nose restores airflow', () => {
  const flight = new FlightDynamics(new Vector3(0, 150, 0));
  flight.velocity.z = -30;
  simulate(flight, 1, { pitch: 1, throttle: 0, useAbsoluteThrottle: true });
  assert.ok(flight.telemetry.isStalling && flight.telemetry.stallMargin === 0);
  simulate(flight, 2, { throttle: 1, useAbsoluteThrottle: true });
  assert.ok(!flight.telemetry.isStalling && flight.telemetry.airspeedMs > 30);
});

import { Quaternion } from 'three';
import { AirframeContacts } from './src/physics/AirframeContacts.ts';
import { EnemyTacticsAI } from './src/ai/EnemyTacticsAI.ts';

test('Swept contacts distinguish legal water landings, wing strikes and the tender mast', () => {
  const contacts = new AirframeContacts();
  const world = {
    tenderPosition: new Vector3(0,0,260),
    getIslandCollisionHeight: (x,z) => x > 12 && Math.abs(z)<2 ? 10 : -10,
    getWaveHeight: () => 0
  };
  function sweep(start,end,bank=0,traffic=[]) {
    const q = new Quaternion().setFromAxisAngle(new Vector3(0,0,1),bank);
    contacts.begin(start,q);
    return contacts.check(end,q,world,1,1,traffic);
  }
  assert.equal(sweep(new Vector3(0,3,100),new Vector3(0,1.5,95)), '');
  assert.match(sweep(new Vector3(0,3,100),new Vector3(0,2,95),1), /submerged/);
  assert.match(sweep(new Vector3(0,6,5),new Vector3(0,6,-4)), /Terrain/);
  assert.match(sweep(new Vector3(0,32,255),new Vector3(0,32,235)), /Tender/);
  assert.equal(sweep(new Vector3(0,52,255),new Vector3(0,52,235)), '');
  assert.match(sweep(new Vector3(0,85,100),new Vector3(0,85,90),0,
    [{position:new Vector3(12,88,95),kind:'fighter'}]),/collision/);
});

test('AI maintains flight over terrain and promotes a surviving wingman', () => {
  const ai = new EnemyTacticsAI();
  ai.registerEnemy('one','fighter',0);
  ai.registerEnemy('two','fighter',1);
  assert.equal(ai.getBrain('two').leaderId,'one');
  ai.unregisterEnemy('one');
  const plane = {id:'two',position:new Vector3(0,75,180),velocity:new Vector3(0,0,-55),
    yaw:0,pitch:0,hp:50,maxHp:50,fireCooldown:0,orbitOffset:0};
  const hill = {x:0,z:0,radius:125,peakHeight:110};
  for(let i=0;i<600;i++){
    const step=ai.stepFighter(plane,1/30,i/30,new Vector3(0,65,-250),still,'veteran',[hill]);
    assert.ok(step.position.y >= 24 && Number.isFinite(step.position.length()));
    assert.ok(step.speed >= 42 && step.speed <= 86);
    Object.assign(plane,step);
  }
  assert.equal(ai.getBrain('two').leaderId,null);
});

test('Fast crossing wing contacts are swept, separate altitudes are safe', () => {
  const contacts = new AirframeContacts();
  const position = new Vector3(0, 100, 0);
  const orientation = new Quaternion();
  const world = {
    tenderPosition: new Vector3(0, 0, 260),
    getIslandCollisionHeight: () => -10,
    getWaveHeight: () => 0
  };
  const crossing = {
    position: new Vector3(18, 103, -2),
    velocity: new Vector3(0, 0, 86),
    kind: 'fighter'
  };
  contacts.begin(position, orientation);
  assert.match(contacts.check(position, orientation, world, 0.05, 1, [crossing]), /collision/);
  crossing.position.y += 3;
  assert.equal(contacts.check(position, orientation, world, 0.1, 1, [crossing]), '');
  crossing.position.y -= 3;
  assert.equal(contacts.check(position, orientation, world, 0.15, 1, [{ ...crossing, hp: 0 }]), '');
});

test('Splashdown loads follow sink speed and wave slope at actual contact', () => {
  function touchdown(sink, normal = up) {
    const f = new FlightDynamics(new Vector3(0, 2.18, 0));
    f.velocity.set(0, -sink, -32);
    const step = () => f.step(1/30, neutral, stats, { turbulence: 0 }, still, 0, normal, -10);
    assert.equal(f.telemetry.isOnWater, false);
    const damage = step().splashDamage;
    assert.equal(f.telemetry.isOnWater, true);
    assert.equal(step().splashDamage, 0);
    return damage;
  }
  assert.equal(touchdown(2), 0);
  const hard = touchdown(8);
  assert.ok(hard > 0 && hard < 25);
  assert.ok(touchdown(13) >= 25);
  assert.ok(touchdown(8, new Vector3(0, 1, 0.08).normalize()) > hard);
  assert.ok(touchdown(8, new Vector3(0, 1, -0.08).normalize()) < hard);
});

test('Pacific pilots can climb and turn well outside the original sector', () => {
  const low = new FlightDynamics(new Vector3(0, 100, 0));
  const high = new FlightDynamics(new Vector3(8200, 6400, 900));
  for (let i = 0; i < 600; i++) {
    for (const plane of [low, high]) {
      plane.step(1/60, neutral, stats, {turbulence:0}, still, 0, up, -10);
    }
  }
  assert.ok(high.position.y > 6000);
  assert.ok(Math.abs(high.position.x - 8200)<5);
  assert.ok(Math.abs(high.telemetry.headingDeg-low.telemetry.headingDeg)<1);
});
