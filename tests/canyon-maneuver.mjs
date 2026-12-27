import test from 'node:test';
import assert from 'node:assert/strict';
import {NatureMission} from '../src/game/NatureMission.ts';
import {FlightDynamics} from '../src/physics/FlightDynamics.ts';

const run=()=>new NatureMission('canyon','lagoon',0,'veteran',()=>-10);
const sample=(g,d,bankDeg)=>({
  position:{x:g.x+g.nx*d,y:g.y,z:g.z+g.nz*d},
  velocity:{x:g.nx*58,y:0,z:g.nz*58},bankDeg,onWater:false
});

// Roll the aircraft about its local longitudinal axis. The sign used for
// scoring comes from the flight instruments, independent of course heading.
function bank(side,angle){
  const f=new FlightDynamics();
  f.quaternion.setFromAxisAngle(f.getForwardVector(),(side==='right'?1:-1)*angle*Math.PI/180);
  f.updateTelemetry(58,0,0,false,1,false,false,0);
  assert.equal(f.getRightVector().y<0,side==='right');
  return f.telemetry.bankDeg;
}

function fly(m,before,after){
  const splits=[];
  m.onCross=(i,a,b,f)=>splits.push([i,f]);
  const bonuses=[];
  for(const [i,g] of m.gates.entries()){
    const rolling=g.maneuver==='left'||g.maneuver==='right';
    const direction=rolling?Math.sign(bank(g.maneuver,45)):0;
    const h=m.update(8,sample(g,-5,before*direction));
    const score=h.score;
    if(rolling && m.trial)assert.ok(h.detail.includes('Bank '+g.maneuver+' 30–90° +100'));
    if(!m.trial)assert.doesNotMatch(h.detail,/\+100/);
    m.update(.35,sample(g,15,after*direction));
    assert.equal(m.checkpoint,i+1,g.name);
    if(rolling && i<m.gates.length-1){
      bonuses.push(h.score-score);
      if(h.score-score===400){
        assert.match(h.detail,/Bank \+100/);
        assert.ok(h.detail.includes(m.gates[i+1].y+' m'));
        m.update(0,sample(g,15,after*direction));
        assert.equal(h.score-score,400);
      }
    }
  }
  assert.equal(splits.length,14);
  assert.ok(bonuses.length>0);
  return {splits,bonuses};
}

test('Bank bonus uses crossing time, preserves solo splits and never requires a roll',t=>{
  const runs=[];
  // Crossing is one quarter of the way from the first to the second sample.
  for(const [before,after,expected] of [[40,8,400],[0,48,300],[-45,-45,300],[0,0,300]]){
    const m=run(),times=[];
    t.after(()=>m.dispose());
    m.trial={step:(time,p,q,assisted,weather,f)=>{if(f!=null)times.push([time,f]);}};
    const {splits,bonuses}=fly(m,before,after);
    assert.equal(m.hud.phase,'success');
    assert.ok(bonuses.every(points=>points===expected));
    assert.equal(times.length,14);
    runs.push({times,splits,seconds:m.hud.seconds});
  }
  for(const lap of runs)assert.deepEqual(lap,runs[0]);
});

test('A missed altitude never awards a bank bonus, a valid retry gives one short confirmation',t=>{
  const m=run();
  t.after(()=>m.dispose());
  const i=m.gates.findIndex(g=>g.maneuver==='left'||g.maneuver==='right');
  for(const g of m.gates.slice(0,i))m.update(8,sample(g,12,0));
  const g=m.gates[i],degrees=bank(g.maneuver,35),score=m.hud.score;
  for(const d of [-5,15]){
    const high=sample(g,d,degrees);
    high.position.y+=80;
    m.update(.5,high);
  }
  assert.match(m.hud.objective,/Missed/);
  assert.equal(m.hud.score,score);
  m.update(3,sample(g,-5,degrees));
  m.update(.35,sample(g,15,degrees));
  assert.equal(m.hud.score,score+400);
  assert.match(m.hud.detail,/Bank \+100/);
  m.update(1.6,sample(g,35,0));
  assert.doesNotMatch(m.hud.detail,/Bank \+100/);
  assert.equal(m.hud.score,score+400);
});

test('Shared canyon crossings report identical fractions and no solo points even when banking',t=>{
  const runs=[];
  for(const degrees of [0,45]){
    const m=run();
    t.after(()=>m.dispose());
    m.setRace();
    const {splits}=fly(m,degrees,degrees);
    assert.equal(m.hud.score,0);
    assert.equal(m.hud.objective,'All gates cleared');
    assert.equal(m.hud.phase,'playing');
    runs.push(splits);
  }
  assert.deepEqual(runs[0],runs[1]);
});
