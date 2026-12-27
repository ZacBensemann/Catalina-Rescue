import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Scene,Vector3} from 'three';
import {FjordScene} from '../src/graphics/FjordScene.ts';
import {fjordRoutes} from '../src/game/FjordRoutes.ts';
import {milfordGrid,milfordHeight} from '../src/world/MilfordGrid.ts';

const raw=readFileSync(new URL('../public/milford.bin',import.meta.url));
const grid=milfordGrid(new Int16Array(raw.buffer,raw.byteOffset,raw.length/2));
test('cutter, wake and independent exit buoy heights follow the sampled sea',()=>{
  const scene=new Scene(),visuals=new FjordScene(scene,0,true);
  const route=fjordRoutes[0].points,first=route[0],last=route.at(-1);
  const boat=scene.getObjectByName('Pursuit · survey cutter');
  const exit=scene.getObjectByName('Pursuit · safe channel');
  const foam=scene.getObjectByName('Pursuit · signal and vapour').geometry.attributes.position;
  const state={phase:'recon',point:0,hunters:[]};
  const slope=(x,z)=>1+.025*(x-first.x)+.015*(z-first.z);
  visuals.update(.05,state,new Vector3().copy(first),slope);
  assert.ok(Math.abs(boat.position.y-1)<1e-8);
  const s=Math.sin(boat.rotation.y),c=Math.cos(boat.rotation.y);
  assert.ok(Math.abs(Math.tan(boat.rotation.x)+.025*s+.015*c)<1e-8);
  assert.ok(Math.abs(Math.tan(boat.rotation.z)-(.025*c-.015*s))<1e-8);
  for(let i=0;i<72;i++){
    const gap=foam.getY(i)-slope(foam.getX(i),foam.getZ(i));
    assert.ok(gap>.17&&gap<.55);
  }
  state.phase='escape';
  state.point=route.length-1;
  const yaw=exit.rotation.y;
  const swell=(x,z)=>.5+((x-last.x)*Math.cos(yaw)-(z-last.z)*Math.sin(yaw))/79;
  visuals.update(.05,state,new Vector3().copy(last),swell);
  for(const side of [-1,1]){
    const buoy=new Vector3(side*79,0,0).applyMatrix4(exit.matrix);
    assert.ok(Math.abs(buoy.y-(.5+side))<1e-7);
  }
  visuals.dispose();
});

for(const [routeIndex,route] of fjordRoutes.entries()){
  for(const detailed of [false,true]){
    test(route.name+' · survey, pursuit, egress and cleanup · detailed '+detailed,()=>{
      const scene=new Scene(),visuals=new FjordScene(scene,routeIndex,detailed);
      const {points,start}=route,first=points[0],last=points.length-1;
      const pilot=new Vector3().copy(start);
      const state={routeIndex,point:0,phase:'recon',hunters:[],seconds:360,score:0,lock:0};
      const boat=scene.getObjectByName('Pursuit · survey cutter');
      const cue=scene.getObjectByName('Pursuit · route cue');
      const exit=scene.getObjectByName('Pursuit · safe channel');
      const effects=scene.getObjectByName('Pursuit · signal and vapour').geometry;
      const pair=scene.getObjectsByProperty('name','Pursuit · interceptor');
      assert.equal(pair.length,2);
      assert.equal(pair[0].geometry,pair[1].geometry);
      assert.equal(pair[0].material,pair[1].material);
      const assets=new Map();
      scene.traverse(item=>{
        if(!item.isMesh&&!item.isPoints)return;
        for(const asset of [item.material,item.geometry]){
          if(assets.has(asset))continue;
          assets.set(asset,0);
          asset.addEventListener('dispose',()=>assets.set(asset,assets.get(asset)+1));
        }
      });
      function advance(){
        visuals.update(1/60,state,pilot);
        assert.ok(effects.drawRange.count<=effects.attributes.position.count);
        let draws=0;
        scene.traverseVisible(item=>{if(item.isMesh||item.isPoints)draws++;});
        assert.ok(draws<=8,draws);
      }
      advance();
      assert.equal(boat.visible,true);
      assert.equal(boat.position.x,first.x);
      assert.equal(boat.position.z,first.z);
      assert.equal(cue.visible,false);
      assert.equal(exit.visible,false);
      assert.ok(pair.every(item=>!item.visible));
      const styles=effects.attributes.style;
      assert.ok(styles.array.some((v,i)=>i%3===2 && v===-1));
      for(let i=0;i<effects.drawRange.count;i++){
        const p=effects.attributes.position;
        assert.equal(milfordHeight(grid,p.getX(i),p.getZ(i)),null);
      }
      state.phase='escape';
      state.point=1;
      pilot.copy(first);
      state.hunters=[-1,1].map(side=>({x:first.x+side*85,y:first.y+28,z:first.z+110,
        heading:Math.PI-.03,pitch:.14,bank:side*.58}));
      advance();
      assert.ok(cue.visible&&cue.position.equals(points[1]));
      for(const [i,plane] of pair.entries()){
        assert.ok(plane.visible && plane.position.equals(state.hunters[i]));
        state.hunters[i].heading=-Math.PI+.03;
        state.hunters[i].x+=8;
      }
      const q=pair[0].quaternion.clone();
      advance();
      assert.ok(pair[0].quaternion.angleTo(q)<.06);
      assert.ok(pair[0].position.x>state.hunters[0].x-8&&pair[0].position.x<state.hunters[0].x);
      for(let i=0;i<110;i++)advance();
      assert.ok(effects.attributes.position.array.every(Number.isFinite));
      assert.ok(effects.drawRange.count>100);
      state.point=last;
      pilot.copy(points[last-1]);
      advance();
      assert.ok(exit.visible&&cue.position.equals(points[last]));
      const p=exit.geometry.attributes.position,v=new Vector3();
      for(let i=0;i<p.count;i++){
        v.fromBufferAttribute(p,i).applyMatrix4(exit.matrix);
        assert.equal(milfordHeight(grid,v.x,v.z),null);
      }
      state.phase='safe';
      advance();
      assert.ok(!cue.visible&&pair.every(plane=>!plane.visible));
      visuals.dispose();
      assert.equal(scene.children.length,0);
      assert.ok([...assets.values()].every(count=>count===1));
    });
  }
}
