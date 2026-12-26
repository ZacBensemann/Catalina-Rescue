import test from 'node:test';
import assert from 'node:assert/strict';
import {MissionDirector} from '../src/coop/MissionDirector.ts';
import {CoopCrewSystem} from '../src/coop/CoopCrewSystem.ts';

const home={x:150,y:0,z:400};
function tick(d,options={}){
  d.update(.05,{
    time:25,pos:{x:1200,y:80,z:400},home,rescued:0,totalRescues:4,defused:0,totalMines:0,
    enemiesDestroyed:0,totalEnemies:2,hullRatio:1,difficulty:'ace',weather:'dynamic',...options
  });
  return d.consumeEvents();
}
function waves(events){
  return events.filter(e=>e.type==='spawn_reinforcements').map(e=>[e.wave,e.fighters,e.gunboats]);
}

for(const [difficulty,expected] of [
  ['cadet',[]],['veteran',[[1,1,0],[2,1,0]]],['ace',[[1,2,1],[2,3,0],[3,2,0]]]
]){
  test(difficulty+' rescue escalates once per gate, including the final pursuit',()=>{
    const d=new MissionDirector();
    const events=[0,1,2,2,3,4,4].flatMap(rescued=>tick(d,{difficulty,rescued}));
    assert.deepEqual(waves(events),expected);
    assert.deepEqual(events.filter(e=>e.type==='act_change').map(e=>e.act),[1,2,3]);
    assert.deepEqual(events.filter(e=>e.type==='weather_shift').map(e=>e.to),['tropical_squall','golden_clear']);
    assert.equal(events.filter(e=>e.type==='extraction_ready').length,1);
    assert.equal(d.getActInfo().actProgress,1-1050/3000);
    const cover=tick(d,{difficulty,rescued:4,pos:home,enemies:[{...home,id:'fighter'}]});
    assert.ok(cover.some(e=>e.type==='flak_burst' && e.targetId==='fighter'));
  });
}

test('initially peaceful missions remain peaceful across changed totals and clear on reset',()=>{
  const d=new MissionDirector();
  tick(d,{totalEnemies:0});
  const events=[2,3,4].flatMap(rescued=>tick(d,{rescued}));
  assert.deepEqual(waves(events),[]);
  assert.ok(events.some(e=>e.type==='weather_shift'));
  assert.doesNotMatch(d.getActInfo().title,/HOT/);
  tick(d,{rescued:4,pos:home});
  assert.equal(d.isAAActive(),false);
  d.reset();
  assert.deepEqual(waves(tick(d,{rescued:4})),[[1,2,0]]);
});

test('no pursuit at home, above home, without objectives, or after hull loss',()=>{
  for(const opts of [{pos:home},{pos:{...home,x:home.x+750,y:1600}},{totalRescues:0,rescued:0},{hullRatio:0}]){
    const d=new MissionDirector();
    assert.deepEqual(waves(tick(d,{rescued:4,...opts})),[]);
    assert.equal(d.getAct(),3);
    assert.deepEqual(waves(tick(d,{rescued:4})),[]);
  }
});

test('mine clearance also gates extraction, even after extra pickups',()=>{
  const d=new MissionDirector();
  tick(d,{rescued:5,totalMines:1});
  assert.equal(d.getAct(),2);
  assert.deepEqual(waves(tick(d,{rescued:4,totalMines:1,defused:1})),[[1,2,0]]);
});

function report(fields={},stats={}){
  return new MissionDirector().computeDebrief({
    victory:true,missionTime:260,difficulty:'ace',score:3200,rescued:4,totalRescues:4,
    defused:0,totalMines:0,enemiesDestroyed:0,totalEnemies:0,hullRatio:1,...fields,
    crew:{...new CoopCrewSystem().getCrewStats(),flightSeconds:260,levelFlightSeconds:260,
      avgSynergy:.8,peakSynergy:1,rescues:4,...stats}
  });
}
const ids=r=>r.medals.map(m=>m.id);
test('peaceful grade rewards objectives without combat points or invented crew feats',()=>{
  const r=report({},{hitsTaken:7});
  assert.deepEqual(ids(r),['lifesaver']);
  assert.equal(r.breakdown.combat,0);
  assert.equal(r.gradePoints,100);
  assert.equal(r.grade,'S');
  assert.match(r.callouts.gunner.text,/No gunfire/);
  assert.doesNotMatch(r.callouts.pilot.text,/touchdown/);
  assert.equal(r.mvp,'ops');
  assert.equal(report({difficulty:'cadet'}).gradePoints,97);
  assert.equal(report({difficulty:'veteran'}).gradePoints,99);
});

test('medals require real touchdowns, combat and a successful return',()=>{
  const mission={totalEnemies:10,enemiesDestroyed:7};
  const stats={waterLandings:1,softLandings:1,hitsTaken:6,banditsSplashed:2};
  const r=report(mission,stats);
  assert.deepEqual(ids(r),['dfc','lifesaver','butter','iron']);
  assert.match(r.callouts.gunner.text,/2 hostile targets/);
  assert.equal(r.breakdown.combat,10);
  assert.equal(r.gradePoints,96);
  const lost=report({...mission,victory:false},stats);
  assert.equal(lost.grade,'C');
  assert.deepEqual(ids(lost),[]);
  assert.equal(ids(report({...mission,enemiesDestroyed:6},stats)).includes('dfc'),false);
  assert.equal(ids(report(mission,{...stats,hardLandings:1})).includes('butter'),false);
});

test('A crew starting afloat only earns a landing after leaving the surface',()=>{
  const crew=new CoopCrewSystem();
  for(let i=0;i<2;i++){
    const sample=isOnWater=>crew.updateFlightAlerts({isOnWater,gForce:1,hullRatio:1});
    sample(true);
    assert.equal(crew.getCrewStats().softLandings,0);
    sample(false);
    sample(true);
    assert.equal(crew.getCrewStats().softLandings,1);
    crew.reset();
  }
});
