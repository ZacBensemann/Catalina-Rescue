import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { RemoteMotion, remoteStreamExpired } from '../src/game/RemoteMotion.ts';

const speed = 72;
const straight = t => [0, 320, -speed*t, 0, 0, 0, 1, 0, 0, -speed];
const fastFlyby = t => [0, 320, -220*t, 0, 0, 0, 1, 0, 0, -220];
const dive = (t,v=281.3) => [0,1400-.8*v*t,-.6*v*t,0,0,0,1,0,-.8*v,-.6*v];
function turn(t) {
  const radius = 90;
  const theta = speed*t/radius;
  return [radius*Math.cos(theta), 320, -radius*Math.sin(theta),
    0, Math.sin(theta/2), 0, Math.cos(theta/2),
    -speed*Math.sin(theta), 0, -speed*Math.cos(theta)];
}

// Match the relay's centimetre position/velocity and five-decimal orientation.
const pack = pose => pose.map((n,i) => +n.toFixed(i>=3 && i<=6 ? 5 : 2));

// RMS change in per-frame velocity error (m/s). Subtract the true movement
// first so a curved flight path does not count as jitter.
function metrics() {
  let previous, velocity, count=0, total=0, maximum=0, jitterSq=0;
  return {
    add(current, truth, dt) {
      const error = current.clone().sub(truth);
      const distance = error.length();
      total += distance;
      maximum = Math.max(maximum, distance);
      if (previous) {
        const next = error.clone().sub(previous).divideScalar(dt);
        if (velocity) jitterSq += next.distanceToSquared(velocity);
        velocity = next;
      }
      previous = error;
      count++;
    },
    report() {
      return {mean:total/count, max:maximum, jitter:Math.sqrt(jitterSq/(count-2))};
    }
  };
}

function compare(hz, path, delays, outage) {
  const dt = 1/hz;
  const motion = new RemoteMotion();
  const old = new Vector3(), target = new Vector3(), truth = new Vector3();
  const before = metrics(), after = metrics();
  let packet = 0, pose;
  for (let frame=0; frame<=4*hz; frame++) {
    const t = frame/hz;
    // Ordered snapshots sent at 20 Hz, with fixed, reproducible transport delays.
    while (packet/20 + delays[packet%delays.length]/1000 <= t+1e-9) {
      const sent = packet++/20;
      if (!outage || sent<1.5 || sent>=2) pose = pack(path(sent));
    }
    // Previous Arena.update interpolation, including its teleport guard.
    target.fromArray(pose);
    const snap = frame===0 || old.distanceToSquared(target)>10000;
    old.lerp(target, snap ? 1 : 1-Math.exp(-23*dt));
    motion.step(dt, pose, 1);
    truth.fromArray(path(t));
    before.add(old, truth, dt);
    after.add(motion.position, truth, dt);
    assert.ok(Math.abs(motion.quaternion.lengthSq()-1)<1e-6);
  }
  return [before.report(), after.report()];
}

const uneven = [0, 30, 5, 12, 40, 8, 25, 0];
for (const [label, path, delays, outage] of [
  ['regular', straight, [0], false],
  ['uneven', straight, uneven, false],
  ['close turn', turn, [0], false],
  ['500 ms outage', straight, [0], true],
  ['500 ms outage at 220 m/s', fastFlyby, [0], true],
  ['500 ms outage in a Mustang dive', dive, [0], true]
]) {
  test('Remote tracking: '+label, t => {
    for (const hz of [30, 60, 120]) {
      const [old, current] = compare(hz, path, delays, outage);
      const show = m => [m.mean, m.max, m.jitter].map(v=>v.toFixed(2)).join(' / ');
      t.diagnostic(hz+' Hz mean m / max m / jitter m/s: '+show(old)+' -> '+show(current));
      assert.ok(current.mean<old.mean, 'Mean tracking error should decrease at '+hz+' Hz');
      assert.ok(current.max<old.max, 'Peak tracking error should decrease at '+hz+' Hz');
      assert.ok(current.jitter<old.jitter, 'Motion jitter should decrease at '+hz+' Hz');
    }
  });
}

function exact(motion, pose) {
  assert.deepEqual(motion.position.toArray(), pose.slice(0,3));
  const rotation = new Quaternion().fromArray(pose,3).normalize();
  assert.ok(motion.quaternion.angleTo(rotation)<1e-6);
}

test('A delayed fast flyby eases back into view even if the next packet arrives immediately', () => {
  for(const hz of [30,60,120]){
    const dt=1/hz;
    const motion=new RemoteMotion();
    motion.step(dt,fastFlyby(0),1);
    // A slow frame caps the flight step, but the remote clock advances 700ms.
    motion.step(dt,fastFlyby(.7),1,false,.7);
    assert.ok(motion.position.z<0 && motion.position.z>-80);
    const previous=motion.position.z;
    motion.step(dt,fastFlyby(.75),1);
    assert.ok(motion.position.z<previous && motion.position.z>-165);
    for(let i=1;i<=hz/2;i++)motion.step(dt,fastFlyby(.75+i/hz),1);
    assert.ok(Math.abs(motion.position.z-fastFlyby(1.25)[2])<6);
  }
});

test('A same-life warp across the flight path still snaps after a gap', () => {
  const motion=new RemoteMotion();
  motion.step(1/60,fastFlyby(0),1);
  const warp=fastFlyby(0);
  warp[0]=121;
  exact(motion.step(1/60,warp,1,false,.55),warp);
  motion.step(1/60,dive(0),2);
  const sideways=dive(.55);
  sideways[0]=121;
  exact(motion.step(1/60,sideways,2,false,.55),sideways);
});

test('Remote contacts expire on stream silence, independent of unchanged positions', () => {
  assert.equal(remoteStreamExpired(5000,5799),false);
  assert.equal(remoteStreamExpired(5000,5800),true);
  assert.equal(remoteStreamExpired(5800,5801),false);
});

test('Remote tracking snaps across life changes, teleports and reappearing aircraft', () => {
  const motion = new RemoteMotion();
  const dt = 1/60;
  motion.step(dt, straight(0), 1);
  motion.step(dt, straight(.05), 1);
  // A new life can spawn near the previous wreck. Distance alone is insufficient.
  const spawn = straight(.2);
  spawn.splice(3,4,0,1,0,0);
  exact(motion.step(dt, spawn, 2), spawn);
  const far = turn(4);
  far[0] = -130;
  exact(motion.step(dt, far, 2), far);
  motion.reset();
  exact(motion.step(dt, turn(4.05), 2), turn(4.05));
  exact(motion.step(.25, turn(4.15), 2), turn(4.15));
  exact(motion.step(dt, turn(4.2), 2, true), turn(4.2));
});

test('Duplicate snapshots cannot renew prediction or move a lone sample', () => {
  const motion = new RemoteMotion();
  const dt = 1/60;
  for (let i=0; i<5; i++) exact(motion.step(dt, straight(0), 1), straight(0));
  const last = straight(.05);
  const position = new Vector3().fromArray(last);
  motion.step(dt, last, 1);
  for (let i=0; i<60; i++) {
    motion.step(dt, last.slice(), 1);
    assert.ok(motion.position.distanceTo(position)<=speed*.075+1e-6);
  }
  const stopped = motion.position.clone();
  for (let i=0; i<30; i++) motion.step(dt, last.slice(), 1);
  assert.ok(motion.position.distanceTo(stopped)<1e-5);
  // A short outage must not teleport a plane across the sight. One new
  // sample can guide the correction, but cannot authorize another prediction.
  const fresh = straight(1);
  motion.step(dt, fresh, 1);
  assert.ok(motion.position.z < stopped.z && motion.position.z > fresh[2]);
  const firstCorrection = motion.position.z;
  for (let i=0; i<20; i++) {
    motion.step(dt, fresh.slice(), 1);
    assert.ok(motion.position.z >= fresh[2], 'Extrapolated past a lone fresh sample');
  }
  assert.ok(motion.position.z < firstCorrection, 'Did not approach the recovered position');
});

test('Fast fighters retain velocity for gun lead without extending the 12 m prediction limit', () => {
  const motion = new RemoteMotion();
  const dt = 1/60;
  // A Mustang crossing diagonally at 210 m/s must not inherit the old 160 m/s cap.
  const pose = [0,320,0,0,0,0,1,126,0,-168];
  motion.step(dt,pose,1);
  pose[0]=6.3;
  pose[2]=-8.4;
  const sample = new Vector3().fromArray(pose);
  for (let frame=0; frame<12; frame++) {
    motion.step(dt,pose,1);
    assert.ok(Math.abs(motion.velocity.length()-210)<1e-6);
    assert.ok(motion.position.distanceTo(sample)<=12+1e-6);
  }
  assert.ok(motion.position.distanceTo(sample)>11);
  pose[7]=0;
  pose[9]=-300;
  motion.step(dt,pose,1);
  assert.equal(motion.velocity.length(),282);
});

test('Dive velocities survive quantization without extending the 12 m coast', () => {
  for(const speed of [156*1.45,176*1.45,194*1.45,282,340]){
    const motion = new RemoteMotion();
    motion.step(1/60,pack(dive(0,speed)),1);
    const pose = pack(dive(.05,speed));
    const target = new Vector3().fromArray(pose);
    for(let i=0;i<12;i++){
      motion.step(1/60,pose,1);
      assert.ok(Math.abs(motion.velocity.length()-Math.min(speed,282))<.01);
      assert.ok(motion.position.distanceTo(target)<=12+1e-6);
    }
    assert.ok(motion.position.distanceTo(target)>11);
  }
});

test('Prediction stays within 12 m at extreme speed and recovers from invalid samples', () => {
  const motion = new RemoteMotion();
  const dt = 1/60;
  motion.step(dt, straight(0), 1);
  const fast = straight(.05);
  fast[9] = -900;
  const target = new Vector3().fromArray(fast);
  for (let frame=0; frame<30; frame++) {
    motion.step(dt, fast, 1);
    assert.ok(motion.position.distanceTo(target)<=12);
  }
  assert.equal(motion.velocity.length(), 0);
  motion.step(dt, [NaN], 1);
  assert.equal(motion.hasPose,false);
  exact(motion.step(dt, straight(.2), 1), straight(.2));
  assert.equal(motion.hasPose,true);
});

// Prior to velocity feed-forward, 20 Hz straight snapshots with the uneven
// arrival pattern above measured 2.59 / 2.78 / 2.80 m and 33.22 / 31.50 / 21.70
// m/s RMS jitter. Keep headroom for changes in frame pacing and quantization.
test('Delayed packets do not reintroduce full-speed filtering lag', t => {
  for(const hz of [30,60,120]){
    for(const path of [straight,turn]){
      const [,result]=compare(hz,path,uneven,false);
      t.diagnostic(hz+' Hz '+path.name+' mean '+result.mean.toFixed(2)+' m, jitter '+result.jitter.toFixed(2)+' m/s');
      assert.ok(result.mean<2.25);
      assert.ok(result.jitter<19);
    }
  }
});

test('Uneven 20 Hz updates keep close turns smooth at 60 fps',()=>{
  const [,result]=compare(60,turn,uneven,false);
  assert.ok(result.jitter<11);
  assert.ok(result.mean<1.8);
});

test('A sudden transverse velocity change keeps the whole prediction inside the coast radius',()=>{
  for(const hz of [30,60,120]){
    const motion=new RemoteMotion();
    motion.step(1/hz,fastFlyby(0),1);
    const pose=fastFlyby(.05);
    pose[7]=220;
    pose[9]=0;
    const anchor=new Vector3().fromArray(pose);
    for(let frame=0;frame<hz;frame++){
      motion.step(1/hz,pose,1);
      assert.ok(motion.position.distanceTo(anchor)<=12+1e-6);
    }
  }
});
