// node --test tests/vertical-envelope.mjs
// Manual flight over calm, open water. Hold 15% stick for four seconds,
// then release and let the aircraft trade speed for altitude or vice versa.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { arenaPosition } from '../src/game/JoinPosition.ts';
import { wingKit } from '../src/game/WingKits.ts';
import { FlightDynamics, landStats } from '../src/physics/FlightDynamics.ts';
import { computeAircraftStats } from '../src/types.ts';

const up = new Vector3(0, 1, 0);
const calm = new Vector3();
const base = computeAircraftStats(wingKit());
// Pacific air starts in GameEngine. The arena position comes from the live slot layout.
const starts = {
  legacyDogfight: new Vector3(0, 155, 130),
  free: new Vector3(0, 320, 130),
  legacyArena: arenaPosition(0).pos,
  solo: new Vector3(0, 800, 130),
};

test('Combat pressure preserves low flight and gives climb and dive authority at 35 km',()=>{
  for(const model of ['mustang','zero','corsair','spitfire','catalina']){
    const stats=model==='catalina'?base:landStats(model,base);
    function manoeuvre(y,dogfight,pitch){
      const f=new FlightDynamics();
      f.dogfight=dogfight;
      const start=new Vector3(0,y,0);
      if(model==='catalina'){
        f.reset(start);
        f.velocity.setLength(72);
      }else f.configureLand(model,'air',start,0);
      const input={pitch,roll:0,yaw:0,flaps:0,trimPitch:0,throttleDelta:0,useAbsoluteThrottle:true,throttle:1};
      for(let i=0;i<600;i++){
        f.step(1/60,input,stats,{turbulence:0},calm,0,up,-10);
        assert.equal(f.telemetry.isStalling,false,model);
      }
      return {change:f.position.y-y,speed:f.velocity.length()};
    }
    assert.deepEqual(manoeuvre(4000,true,.08),manoeuvre(4000,false,.08));
    const climb=manoeuvre(35000,true,.08), dive=manoeuvre(35000,true,-.08);
    assert.ok(climb.change>90 && dive.change< -140 && dive.speed>climb.speed,model);
  }
});

function fly(model, mode, pitch, hz) {
  const start = starts[mode];
  const flight = new FlightDynamics();
  const stats = model === 'catalina' ? base : landStats(model, base);
  if (model === 'catalina') {
    flight.reset(start);
    flight.velocity.setLength(72);
    flight.throttle = .86;
  } else {
    flight.configureLand(model, 'air', start, 0);
    if (mode === 'solo') flight.throttle = Math.max(.82, flight.throttle);
  }
  const input = { pitch, roll: 0, yaw: 0, flaps: 0, trimPitch: 0, throttleDelta: 0 };
  let atRelease, lowAt;
  for (let frame = 1; frame <= 12 * hz; frame++) {
    if (frame > 4 * hz) input.pitch = 0;
    flight.step(1 / hz, input, stats, { turbulence: 0 }, calm, 0, up, -10);
    assert.ok(Number.isFinite(flight.position.y));
    if (frame === 4 * hz) atRelease = flight.position.y;
    if (flight.position.y < 5) {
      lowAt = frame / hz;
      break;
    }
  }
  return { atRelease, lowAt, end: flight.position.y };
}

for (const model of ['catalina', 'mustang']) {
  for (const [mode, start] of Object.entries(starts)) {
    test(`${model} ${mode} air start at ${start.y} m has consistent vertical response`, t => {
      const sequence = hz => [.15, 0, -.15].map(pitch => fly(model, mode, pitch, hz));
      const reference = sequence(60);
      const [climb, neutral, dive] = reference;
      assert.ok(climb.atRelease > neutral.atRelease + 20);
      assert.ok(dive.atRelease < start.y - 20);
      assert.ok(climb.end > climb.atRelease && neutral.end > 5);
      if (mode === 'solo') {
        for (const previous of ['legacyDogfight', 'legacyArena']) {
          const oldDive = fly(model, previous, -.15, 60);
          if (oldDive.lowAt !== undefined) assert.ok((dive.lowAt ?? 12) > oldDive.lowAt + 1);
          else assert.ok(dive.end > oldDive.end + 200);
        }
      }
      const summary = reference.map(r => Math.round(r.atRelease)).join('/');
      t.diagnostic(`Climb/neutral/dive at 4 s: ${summary} m. Dive below 5 m: ${dive.lowAt?.toFixed(2) ?? '>12'} s`);
      for (const hz of [30, 120]) {
        sequence(hz).forEach((sample, i) => {
          const expected = reference[i];
          assert.ok(Math.abs(sample.atRelease - expected.atRelease) < 5, `${hz} Hz release altitude`);
          if (expected.lowAt !== undefined) {
            assert.ok(Math.abs(sample.lowAt - expected.lowAt) < .25, `${hz} Hz low pass timing`);
          } else {
            assert.equal(sample.lowAt, undefined);
            assert.ok(Math.abs(sample.end - expected.end) < 10, `${hz} Hz final altitude`);
          }
        });
      }
    });
  }
}
