import test from 'node:test';
import assert from 'node:assert/strict';
import {EvacMission} from '../src/game/EvacMission.ts';

const sites=[
  {name:'North',x:0,z:-900,people:2},
  {name:'East',x:1100,z:0,people:3},
  {name:'South',x:0,z:1400,people:4},
];
const tender={x:-500,z:0};
const volcano={x:0,z:0};
const launch=(difficulty='veteran')=>new EvacMission(sites,tender,volcano,difficulty);
const afloat=(site,patch={})=>({...sites[site-1],onWater:true,speed:10,y:2,...patch});
const fly=(point,patch={})=>({...point,onWater:false,speed:90,y:80,...patch});

test('Only slow hull contact at the active beacon boards people, with a pause for short wave hops',()=>{
  const m=launch(), h=m.hud;
  assert.equal(h.total,9);
  assert.equal(m.update(3,afloat(2)).hint,'approach');
  assert.equal(m.update(3,afloat(1,{x:81})).hint,'approach');
  assert.equal(m.update(3,fly(sites[0])).hint,'land');
  assert.equal(m.update(3,afloat(1,{speed:35.01})).hint,'slow');
  assert.equal(h.loading,0);
  m.update(1.25,afloat(1,{speed:35,x:80}));
  assert.equal(h.loading,.5);
  m.update(.3,afloat(1,{onWater:false}));
  assert.equal(h.loading,.5);
  m.update(.3,afloat(1,{onWater:false}));
  assert.equal(h.loading,0);
  m.update(2,afloat(1));
  m.update(.1,afloat(1,{speed:38}));
  assert.equal(h.loading,0);
  m.update(1.25,afloat(1));
  m.update(.2,afloat(1,{onWater:false}));
  m.update(1.25,afloat(1));
  assert.equal(h.site,2);
  assert.equal(h.name,'East');
  assert.equal(h.aboard,2);
  assert.equal(h.loading,0);
  m.update(10,afloat(1));
  assert.equal(h.groupsSaved,1);
});

test('Three groups and a low pass inside the tender ring give the full rescue bonus exactly once',()=>{
  const m=launch(), h=m.hud;
  for(const n of [1,2,3])m.update(2.5,afloat(n));
  assert.equal(h.phase,'extract');
  assert.equal(h.groupsSaved,3);
  assert.equal(h.aboard,9);
  assert.equal(h.score,900);
  assert.equal(h.radius,115);
  assert.equal(m.update(0,fly(tender)).phase,'extract');
  assert.equal(m.update(1,fly(tender,{y:100})).hint,'descend');
  m.update(1,fly(tender,{z:116}));
  assert.equal(h.phase,'extract');
  m.update(1,fly(tender,{y:99,z:115}));
  assert.equal(h.phase,'success');
  assert.equal(h.score,2300);
  const result={...h};
  m.update(999,fly(tender));
  assert.deepEqual(h,result);
});

test('Completion precisely at expiry counts, late boarding diverts and one group can still be delivered',()=>{
  const m=launch(), h=m.hud;
  m.update(h.window-2.5,fly(volcano));
  m.update(2.5,afloat(1));
  assert.equal(h.aboard,2);
  m.update(h.window-2.4,fly(volcano));
  m.update(3,afloat(2));
  assert.equal(h.site,3);
  assert.equal(h.missed,3);
  assert.ok(Math.abs(h.seconds-h.window+.6)<1e-7);
  m.update(h.seconds,fly(volcano));
  assert.equal(h.phase,'extract');
  assert.equal(h.missed,7);
  assert.equal(h.aboard,2);
  m.update(1,fly(tender));
  assert.equal(h.phase,'success');
  assert.equal(h.score,400);
});

test('Missing every pickup and missing the extraction are separate terminal failures',()=>{
  const lost=launch(),late=launch();
  lost.update(2000,fly(volcano));
  assert.equal(lost.hud.phase,'failed');
  assert.equal(lost.hud.missed,lost.hud.total);
  assert.equal(lost.hud.score,0);
  late.update(3,afloat(1));
  late.update(2000,fly(volcano));
  assert.equal(late.hud.phase,'failed');
  assert.equal(late.hud.aboard,2);
  assert.equal(late.hud.seconds,0);
  const result={...late.hud};
  late.update(1,fly(tender));
  assert.deepEqual(late.hud,result);
});

test('Eruptions grow in strength and fade with distance, with earlier surges at higher difficulties',()=>{
  const novice=launch('cadet'), regular=launch(), expert=launch('ace');
  assert.ok(novice.hud.window>regular.hud.window && regular.hud.window>expert.hud.window);
  assert.ok(novice.hud.surgeIn>regular.hud.surgeIn && regular.hud.surgeIn>expert.hud.surgeIn);
  const h=regular.update(regular.hud.surgeIn+3,fly(volcano));
  assert.equal(h.surgeIn,0);
  const peak=h.surge;
  assert.ok(peak>0 && peak===h.hazard);
  regular.update(0,fly({x:100,z:0}));
  assert.ok(h.hazard>0 && h.hazard<peak);
  regular.update(0,fly(sites[0]));
  assert.equal(h.hazard,0);
  regular.update(3,fly(volcano));
  assert.equal(h.surge,0);
  regular.update(h.surgeIn+3,fly(volcano));
  assert.ok(h.surge>peak && h.surge<=1);
});

test('Playback at 30, 60, 120 Hz and large steps agrees through loading and deadlines',()=>{
  function replay(rate){
    const m=launch('ace');
    const advance=(seconds,plane)=>{
      if(!rate)m.update(seconds,plane);
      else for(let i=0;i<seconds*rate;i++)m.update(1/rate,plane);
    };
    advance(3,afloat(1));
    advance(m.hud.window+5,fly(volcano));
    advance(3,afloat(3));
    const h=m.hud;
    return {...h,seconds:Math.round(h.seconds*1e6),surgeIn:Math.round(h.surgeIn*1e6)};
  }
  const expected=replay(0);
  assert.equal(expected.phase,'extract');
  assert.equal(expected.missed,3);
  for(const fps of [30,60,120])assert.deepEqual(replay(fps),expected);
});

test('Countdown resets at the same exact pulse boundary for different physics step sizes',()=>{
  for(const fps of [1,30,60,120]){
    const m=launch(), plane=fly(volcano);
    for(let i=0;i<40*fps;i++)m.update(1/fps,plane);
    assert.equal(m.hud.surgeIn,34);
    assert.equal(m.hud.surge,0);
    assert.equal(m.hud.hazard,0);
  }
});

test('The marked vent footprint reaches the nearest pickup perimeter while keeping every raft clear',()=>{
  const vent={x:-1500,z:-900,y:380};
  const mission=new EvacMission(sites,tender,vent,'veteran');
  const h=mission.update(37,fly(vent,{y:400}));
  assert.equal(h.ventX,vent.x);
  assert.equal(h.ventZ,vent.z);
  assert.equal(h.dangerRadius,1500-h.radius);
  assert.equal(h.hazard,h.surge);
  for(const site of sites){
    assert.ok(h.dangerRadius+h.radius<=Math.hypot(vent.x-site.x,vent.z-site.z));
  }
  const sample=(fraction,y=400)=>mission.update(0,fly(vent,{x:vent.x+fraction*h.dangerRadius,y})).hazard;
  assert.ok(sample(.5)>h.surge*.8);
  assert.ok(sample(.85)>0);
  assert.equal(sample(1),0);
  assert.equal(sample(1.01),0);
  assert.ok(sample(0,25)<sample(0,80));
  assert.equal(sample(0,5),0);
  assert.ok(sample(0,1300)>0 && sample(0,1300)<h.surge);
  assert.equal(sample(0,1800),0);
  assert.equal(mission.update(0,fly(vent,{y:80,onWater:true})).hazard,0);
});

test('A short volcanic approach still leaves the entire boarding area free of gusts',()=>{
  const mission=new EvacMission(sites,tender,{x:-190,z:-900,y:120},'veteran');
  const edge=afloat(1,{x:-80});
  const h=mission.update(36,fly(edge,{onWater:false,y:80}));
  assert.equal(h.dangerRadius,110);
  assert.ok(h.surge>0);
  assert.equal(h.hazard,0);
  mission.update(2.5,edge);
  assert.equal(h.aboard,sites[0].people);
  assert.ok(h.surge>0);
  assert.equal(h.hazard,0);
});

test('Route log reports each finished pickup once, with time on that leg and no tender double count',()=>{
  const m=launch(),h=m.hud;
  assert.equal(h.routeName,'Evacuation');
  assert.equal(h.condition,'Standard');
  assert.deepEqual(h.log,[]);
  m.update(12,fly(volcano));
  m.update(2.5,afloat(1));
  const before=h.log;
  const deadline=h.window;
  m.update(deadline+4,fly(volcano));
  m.update(2.5,afloat(3));
  m.update(10,fly(tender));
  assert.equal(before.length,1);
  assert.deepEqual(h.log,[
    {name:'North',people:2,saved:true,seconds:14.5},
    {name:'East',people:3,saved:false,seconds:deadline},
    {name:'South',people:4,saved:true,seconds:6.5},
  ]);
  const lost=launch().update(999,fly(volcano));
  assert.equal(lost.log.length,3);
  assert.ok(lost.log.every(entry=>!entry.saved));
});

test('Aftershocks accelerate on simulation time with extra recovery for cadets',()=>{
  const create=level=>new EvacMission(sites,tender,volcano,level,'Cinder Passage','Aftershocks');
  const m=create('veteran'),cadet=create('cadet'),h=m.hud;
  assert.equal(h.routeName,'Cinder Passage');
  assert.equal(h.condition,'Aftershocks');
  assert.equal(h.surgeIn,24);
  assert.equal(cadet.hud.surgeIn,30);
  cadet.update(36,fly(volcano));
  assert.equal(cadet.hud.surgeIn,22);
  for(const clear of [16,14,12,10,8,8]){
    m.update(h.surgeIn+3,fly(volcano));
    assert.ok(h.surge>0);
    m.update(3,fly(volcano));
    assert.equal(h.surgeIn,clear);
  }
  const large=create('veteran').update(120,fly(volcano));
  assert.equal(large.surgeIn,h.surgeIn);
  assert.equal(large.surge,h.surge);
});

test('Heavy lift pads every crossing after the first and caps loading under four seconds',()=>{
  const groups=sites.map((site,i)=>({...site,people:[5,7,12][i]}));
  const m=new EvacMission(groups,tender,volcano,'ace','Bay','Heavy lift'), base=launch('ace');
  assert.equal(m.hud.window,base.hud.window);
  for(const [index,duration] of [3.5,3.7,3.9].entries()){
    m.update(duration-.1,afloat(index+1));
    assert.equal(m.hud.groupsSaved,index);
    m.update(.1,afloat(index+1));
    base.update(3,afloat(index+1));
    assert.equal(m.hud.window,base.hud.window+12);
    assert.equal(m.hud.log[index].seconds,duration);
  }
  assert.equal(m.hud.phase,'extract');
  assert.equal(m.hud.aboard,24);
});

test('Ashfall changes the condition label but keeps normal pickup and pulse timing',()=>{
  const ash=new EvacMission(sites,tender,volcano,'veteran','Bay','Ashfall');
  const base=new EvacMission(sites,tender,volcano,'veteran','Bay');
  for(const m of [base,ash]){
    m.update(2.5,afloat(1));
    m.update(34.5,fly(volcano));
  }
  assert.deepEqual(ash.hud,{...base.hud,condition:'Ashfall'});
});

test('One landing grade per approach, and credit for passengers only on delivery',()=>{
  const m=launch();
  m.update(1,fly(tender));
  assert.equal(m.canGradeLanding,false);
  for(let i=1;i<=3;i++){
    m.update(.1,afloat(i));
    assert.equal(m.canGradeLanding,true);
    m.markLanding();
    assert.equal(m.canGradeLanding,false);
    m.update(3,afloat(i));
    assert.equal(m.delivered,0);
  }
  assert.equal(m.canGradeLanding,false);
  m.update(.1,fly(tender));
  assert.equal(m.delivered,9);
});
