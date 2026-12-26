import test from 'node:test';
import assert from 'node:assert/strict';
import {terrain} from './nature-world.mjs';
import {pacificMaps} from '../src/world/PacificMaps.ts';
import {NatureMission} from '../src/game/NatureMission.ts';
import {metres} from '../src/game/NatureRoutes.ts';

const sample=position=>({position,onWater:false,bankDeg:0,velocity:{x:0,y:0,z:-58}});
const along=(g,d)=>({x:g.x+g.nx*d,y:g.y,z:g.z+g.nz*d});

for(const map of Object.keys(pacificMaps))test(map+' · race recovery clearance, both directions',()=>{
  const world=terrain(map);
  const ground=(x,z)=>world.getIslandCollisionHeight(x,z);
  for(const seed of [0,1]){
    const m=new NatureMission('canyon',map,seed,'ace',ground);
    world.addMissionRange([m.spawn,...m.gates],false,m.group);
    m.setRace();
    const h=m.hud,events=[];
    m.onCross=(...args)=>events.push(args);
    h.seconds=0;
    m.update(600,sample(m.spawn));
    assert.equal(h.phase,'playing');
    for(const [i,g] of m.gates.entries()){
      const label=map+' '+seed+' '+g.name;
      const start=m.raceReset(i);
      if(!i)assert.deepEqual(start,m.spawn);
      else {
        const prior=m.gates[i-1];
        assert.ok(Math.abs(metres(start,prior)-45)<1e-5);
        assert.equal(start.y,prior.y);
        assert.ok(metres(start,g)>=metres(prior,g)-45-1e-6);
      }
      assert.ok(Math.abs(Math.sin(start.heading)-(start.x-g.x)/metres(start,g))<1e-5);
      assert.ok(Math.abs(Math.cos(start.heading)-(start.z-g.z)/metres(start,g))<1e-5);
      assert.equal(m.checkpoint,i);
      assert.equal(h.progress,i/m.gates.length);
      assert.equal(h.x,g.x);
      assert.ok(!h.crashed && h.objective.includes(g.name));
      for(let j=0;j<=60;j++){
        const x=start.x+(g.x-start.x)*j/60,z=start.z+(g.z-start.z)*j/60;
        for(const side of [-16,0,16]){
          const y=ground(x+side*g.nz,z-side*g.nx);
          assert.ok(y+8<Math.min(start.y,g.y),label+' terrain '+y+' at '+j);
        }
      }
      const approach=d=>({
        x:g.x+(g.x-start.x)*d/metres(start,g),
        y:g.y+(g.y-start.y)*d/metres(start,g),
        z:g.z+(g.z-start.z)*d/metres(start,g)
      });
      const before=approach(-10),after=approach(30);
      for(let j=1;j<20;j++){
        m.update(.5,sample(approach((j/20-1)*metres(start,g))));
        assert.ok(!h.crashed,label+' at '+j);
      }
      assert.match(h.detail,/113 kt ground/);
      m.update(5,sample(before));
      m.update(.6,sample(after));
      assert.ok(!h.crashed,label);
      assert.equal(events.length,i+1,label);
      const [index,a,b,f]=events[i];
      assert.equal(index,i);
      assert.deepEqual(a,before);
      assert.deepEqual(b,after);
      assert.ok(Math.abs(f-.25)<1e-7);
      assert.equal(m.checkpoint,i+1);
      m.update(.2,sample(after));
      assert.equal(events.length,i+1);
    }
    assert.equal(h.phase,'playing');
    assert.equal(h.progress,1);
    m.dispose();
  }
});

test('impact latches for the engine until reset, solo remains terminal',()=>{
  for(const race of [true,false]){
    const m=new NatureMission('canyon','fjord',0,'veteran',()=>-10);
    const g=m.gates[0],events=[];
    if(race)m.setRace();
    m.onCross=(...args)=>events.push(args);
    for(const d of [-70,70])m.update(.1,sample({...along(g,d),y:134}));
    assert.equal(m.hud.crashed,true);
    m.update(1,sample(g));
    assert.equal(m.hud.crashed,true);
    assert.equal(m.hud.phase,race?'playing':'failed');
    assert.equal(events.length,0);
    if(race){
      m.raceReset(0);
      assert.equal(m.hud.crashed,false);
      m.update(1,sample(along(g,10)));
      assert.equal(m.checkpoint,1);
      assert.equal(events.length,1);
    }
    m.dispose();
  }
});
