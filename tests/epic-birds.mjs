import test from 'node:test';
import assert from 'node:assert/strict';
import {Quaternion,Vector3} from 'three';
import {Seabirds} from '../src/world/Seabirds.ts';
import {pacificMaps} from '../src/world/PacificMaps.ts';
import {rescueGround} from '../server/rescue-ground.mjs';

test('Ridge flights clear the terrain in gusts and on a close pass in every Pacific region',()=>{
  const camera=new Vector3(),heading=new Quaternion();
  for(const [map,{islands}] of Object.entries(pacificMaps)){
    const data=islands.map(({x,z,r,h})=>({x,z,radius:r,peakHeight:h}));
    let samples=0;
    const birds=new Seabirds(data,(x,z)=>{samples++;return rescueGround(map,x,z)});
    const ridge=birds.flocks.filter(f=>f.ridge);
    assert.equal(ridge.length,data.length);
    const geo=birds.mesh.geometry,a=geo.attributes.anchor;
    for(const f of ridge){
      camera.set(f.x,f.y,f.z);
      for(let i=0;i<160;i++){
        samples=0;
        heading.setFromAxisAngle(new Vector3(0,1,0),i*.08);
        birds.update(i*.2,camera,heading,14,-14,0,1,0);
        assert.ok(samples>=7 && samples<=geo.instanceCount,map);
        for(let j=0;j<geo.instanceCount;j++){
          const floor=rescueGround(map,a.getX(j),a.getZ(j));
          assert.ok(a.getY(j)>floor+7,map+' ground clearance');
        }
      }
    }
    samples=0;
    birds.update(40,camera.set(0,5000,0),heading,0,0,0,1,0);
    assert.equal(samples,0);
    assert.equal(geo.instanceCount,0);
  }
});

test('A ridge leader banks, climbs and glides on the diving leg of each orbit',()=>{
  const birds=new Seabirds([{x:1700,z:0,radius:600,peakHeight:350}],()=>320);
  const f=birds.flocks.find(f=>f.ridge);
  const camera=new Vector3(f.x,f.y+135,f.z);
  const geo=birds.mesh.geometry;
  const {anchor,bearing,wings}=geo.attributes;
  let low=Infinity,high=-Infinity,bank=0,glide=false;
  for(let i=0;i<340;i++){
    birds.update(i*.1,camera,undefined,0,0,0,1,0);
    low=Math.min(low,anchor.getY(0));
    high=Math.max(high,anchor.getY(0));
    bank=Math.max(bank,Math.abs(bearing.getW(0)));
    if(bearing.getZ(0)<-.2 && Math.abs(wings.getX(0)-.05)<1e-5)glide=true;
  }
  assert.ok(low>=350 && high-low>37 && bank>.45 && glide);
});
