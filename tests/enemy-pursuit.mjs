import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {EnemyTacticsAI} from '../src/ai/EnemyTacticsAI.ts';

const radians = Math.PI / 180;
const velocity = (yaw=0, pitch=0, speed=60) => new Vector3(
  Math.sin(yaw*radians)*Math.cos(pitch*radians),
  Math.sin(pitch*radians),
  -Math.cos(yaw*radians)*Math.cos(pitch*radians)
).multiplyScalar(speed);
const straight = velocity();

// Establish a real tail chase, then change only the pilot's velocity. Feed
// every output back through the normal fighter step, including the burst.
function chase({level='cadet',hz=60,range=190,entry=straight,exit,solo=true,mode='strafe_run',damageFrame}) {
  const ai=new EnemyTacticsAI();
  const brain=ai.registerEnemy('fighter-1','fighter',0);
  Object.assign(brain,{maneuver:mode,maneuverDuration:7,energySpeed:70,burstCooldown:0});
  const fighter={id:brain.id,position:new Vector3(0,150,range),velocity:velocity(0,0,70),
    yaw:0,pitch:0,hp:52,maxHp:52,fireCooldown:0,orbitOffset:0};
  const pilot=new Vector3(0,150,0);
  const dt=1/hz;
  const before=[],after=[];
  for(let frame=-Math.round(.3*hz);frame<2*hz;frame++){
    const moving=frame<0?entry:typeof exit==='function'?exit(frame):exit;
    if(frame===damageFrame)ai.notifyDamaged(fighter.id,pilot);
    const args=[fighter,dt,1+frame*dt,pilot,moving,level,[]];
    const out=solo===null ? ai.stepFighter(...args) : ai.stepFighter(...args,solo);
    (frame<0?before:after).push(out);
    Object.assign(fighter,out);
    pilot.addScaledVector(moving,dt);
  }
  return {before,after};
}

for(const [name,entry,exit] of [
  ['climb',straight,velocity(0,40)],
  ['dive',straight,velocity(0,-40)],
  ['reversal',velocity(17),velocity(-17)],
  ['speed break',straight,velocity(0,0,45)],
]){
  test(`solo ${name} breaks a burst and gives more time against a Cadet than an Ace`,t=>{
    t.mock.method(Math,'random',()=>.5);
    for(const hz of [30,60,120]){
      const windows=['cadet','veteran','ace'].map(level=>{
        const {before,after}=chase({level,hz,entry,exit});
        const context=`${name} ${level} ${hz} Hz`;
        assert.ok(before.some(step=>step.shouldFire),context);
        assert.ok(before.every(step=>!step.overshooting),context);
        assert.ok(after[0].overshooting,context);
        const resume=after.findIndex(step=>!step.overshooting);
        assert.ok(resume>0,context);
        const pass=after.slice(0,resume);
        assert.ok(pass.every(step=>!step.shouldFire),context);
        const course=before.at(-1).velocity;
        assert.ok(pass.every(step=>Math.abs(step.yaw-before.at(-1).yaw)<1e-6),context);
        assert.ok(pass.every(step=>course.angleTo(step.velocity)<.001),context);
        assert.ok(after.slice(resume).every(step=>!step.overshooting),context);
        assert.ok(after.slice(resume).some(step=>course.angleTo(step.velocity)>.003),context);
        return resume/hz;
      });
      assert.ok(windows[0]>windows[1] && windows[1]>windows[2],String(windows));
      for(const [i,duration] of [1.2,.7,.25].entries()){
        assert.ok(Math.abs(windows[i]-duration)<=1/hz+1e-6,`${name} at ${hz} Hz: ${windows}`);
      }
    }
  });
}

test('ordinary pursuit, head-on approaches and distant targets never trigger a tail overshoot',t=>{
  t.mock.method(Math,'random',()=>.5);
  for(const setup of [
    {exit:straight},
    {exit:velocity(0,5)},
    {entry:velocity(180),exit:velocity(140)},
    {range:350,exit:velocity(0,40)},
  ]){
    const {before,after}=chase(setup);
    assert.ok([...before,...after].every(step=>!step.overshooting));
  }
});

test('an immediate counter-turn cannot chain another opening against an Ace',t=>{
  t.mock.method(Math,'random',()=>.5);
  const {after}=chase({level:'ace',exit:frame=>velocity(frame<30?20:-20)});
  assert.ok(after[0].overshooting);
  assert.ok(after.slice(30).every(step=>!step.overshooting));
});

test('damage breaks pursuit immediately, even while the fighter is overshooting',t=>{
  t.mock.method(Math,'random',()=>.5);
  const {after}=chase({exit:velocity(0,40),damageFrame:5});
  assert.ok(after[4].overshooting);
  assert.equal(after[5].maneuver,'break_turn');
  assert.ok(after[5].isEvading && !after[5].overshooting && !after[5].shouldFire);
});

test('a normal co-op dive pass is unchanged when solo pursuit is omitted or disabled',t=>{
  t.mock.method(Math,'random',()=>.5);
  const options={mode:'boom_dive',exit:velocity(40)};
  const normal=chase({...options,solo:null});
  assert.deepEqual(chase({...options,solo:false}),normal);
  assert.ok(normal.after.every(step=>!step.overshooting));
  assert.ok(chase(options).after.some(step=>step.overshooting));
});
