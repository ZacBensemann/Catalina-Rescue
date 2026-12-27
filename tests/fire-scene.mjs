import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3} from 'three';
import {FireScene} from '../src/graphics/FireScene.ts';
import {FireMission} from '../src/game/FireMission.ts';

function incident(){
  const scene=new Scene(),height=()=>14,position=new Vector3(),velocity=new Vector3();
  const mission=new FireMission('lagoon',0,'cadet',height),{hud}=mission;
  const visuals=new FireScene(scene,height);
  const update=time=>visuals.update(time,hud,position,velocity);
  update(0);
  const smoke=scene.getObjectByName('Windblown smoke and steam');
  const {emission,base}=smoke.geometry.attributes;
  const count=(cell,channel)=>{
    let total=0;
    for(let i=0;i<emission.count;i++){
      if(base.getW(i)===cell && emission.getComponent(i,channel)>0)total++;
    }
    return total;
  };
  return {scene,mission,hud,visuals,update,smoke,count};
}

test('Airborne smoke survives a drop and steam rises only where the water met hot fuel',()=>{
  const {hud,visuals,update,count}=incident();
  const hot=hud.cells.findIndex(c=>c.heat>0),cold=hud.cells.findIndex(c=>c.heat===0);
  const plume=count(hot,0);
  assert.ok(plume>1);
  hud.cells[hot].heat=0;
  hud.cells[hot].wet=hud.cells[cold].wet=.8;
  update(.01);
  update(2);
  assert.ok(count(hot,0)>0 && count(hot,0)<plume);
  assert.ok(count(hot,1)>0);
  assert.equal(count(cold,1),0);
  update(25);
  assert.equal(count(hot,0)+count(hot,1),0);
  hud.cells[cold].wet=0;
  hud.cells[cold].heat=.35;
  update(26);
  assert.ok(count(cold,0)>0 && count(cold,0)<plume);
  update(41);
  assert.equal(count(cold,0),plume);
  visuals.dispose();
});

test('A weaker second drop produces fresh steam even when the wet strip is still stronger',()=>{
  const {mission,hud,visuals,update,count}=incident();
  const hot=hud.cells.findIndex(c=>c.heat>0),cell=hud.cells[hot];
  const plane={position:mission.spawn,velocity:{x:40,y:0,z:0},onWater:false,windX:0,windZ:0,drop:false};
  const drop=(id,litres)=>assert.ok(mission.acceptDrop({id,litres,elapsed:0,seconds:4,
    from:{x:cell.x-160,y:cell.y+78.48,z:cell.z},to:cell},'wing'));
  let tick=0;
  function fly(seconds){
    for(let i=0;i<seconds*8;i++){
      mission.update(.125,plane);
      update(++tick/8);
    }
  }
  drop(1,960);
  fly(6);
  assert.ok(count(hot,1)>0);
  fly(19);
  assert.equal(count(hot,1),0);
  const {heat,wet}=cell;
  drop(2,400);
  fly(5);
  assert.ok(cell.heat<heat && cell.wet<wet);
  assert.ok(count(hot,1)>0);
  visuals.dispose();
});

test('A fully burning incident and multiple water loads reuse the same five batches',()=>{
  const {hud,visuals,update,smoke,scene}=incident();
  const root=smoke.parent,emission=smoke.geometry.attributes.emission;
  const batches=[...root.children];
  const water=scene.getObjectByName('Scoop wake and falling water');
  assert.equal(batches.length,5);
  assert.equal(water.visible,false);
  assert.ok(emission.count<=16*hud.cells.length);
  for(const cell of hud.cells)cell.heat=1;
  hud.scooping=true;
  hud.drops=Array.from({length:16},(_,id)=>({id,litres:2000,seconds:4,elapsed:1,
    from:{x:0,y:90,z:0},to:hud.cells[id]}));
  update(16);
  assert.equal(water.visible,true);
  assert.equal(water.geometry.instanceCount,water.geometry.attributes.seed.count);
  assert.equal(smoke.geometry.attributes.emission,emission);
  assert.ok(batches.every((mesh,i)=>mesh===root.children[i]));
  hud.drops=[];
  hud.scooping=false;
  update(17);
  assert.equal(water.visible,false);
  let disposed=0;
  for(const mesh of batches)mesh.geometry.addEventListener('dispose',()=>disposed++);
  visuals.dispose();
  assert.equal(disposed,batches.length);
  assert.equal(scene.children.length,0);
});
