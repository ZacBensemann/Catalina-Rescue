import test from 'node:test';
import assert from 'node:assert/strict';
import {setHeight,waveSet,waveSetGLSL} from '../src/world/WaveSets.ts';
import {terrain} from './nature-world.mjs';
import {pacificMaps} from '../src/world/PacificMaps.ts';

test('Each Pacific surf tile follows its island grid and releases with the ocean',()=>{
  for(const map of Object.keys(pacificMaps)){
    const world=terrain(map);
    world.aircraftShadow={};
    world.buildAAAOcean();
    const {material,geometry}=world.oceanMesh;
    assert.ok(material.vertexShader.includes(waveSetGLSL));
    const atlas=material.uniforms.uSurfDistance.value;
    const {width,data}=atlas.image;
    for(const [i,{segs,pos}] of world.terrainGrids.entries()){
      const start=(i%4)*129+Math.floor(i/4)*129*width;
      let dry=0,offshore=0;
      for(let z=0;z<=segs;z++)for(let x=0;x<=segs;x++){
        const distance=data[start+z*width+x];
        if(pos.getY(z*(segs+1)+x)>0){
          assert.equal(distance,0);
          dry++;
        }else if(distance>30)offshore++;
      }
      assert.ok(dry && offshore,map+' island '+i);
    }
    let disposed=false;
    atlas.addEventListener('dispose',()=>disposed=true);
    material.dispose();
    geometry.dispose();
    assert.ok(disposed);
  }
});

test('Tasman and Milford keep moving sets without a second island surf atlas',()=>{
  const world=terrain('lagoon');
  world.aircraftShadow={};
  world.tasman=true;
  world.lakeShore=new Uint8Array(601*801*2);
  for(const relief of [undefined,new Uint8Array(601*801)]){
    world.fjordRelief=relief;
    world.buildAAAOcean();
    const {material,geometry}=world.oceanMesh;
    assert.ok(material.vertexShader.includes(waveSetGLSL));
    assert.ok(material.uniforms.uTasmanCoast);
    assert.equal(material.uniforms.uSurfDistance,undefined);
    assert.equal(material.defines.FJORD,relief?1:undefined);
    geometry.dispose();
    material.dispose();
  }
});

test('Swell groups pass through the coast with distinct lulls, without jumping at the map origin',()=>{
  let low=1,high=0,contrast=0;
  for(let i=0;i<2400;i++){
    const t=i/20,s=waveSet(0,0,t);
    low=Math.min(low,s);
    high=Math.max(high,s);
    contrast=Math.max(contrast,Math.abs(waveSet(480,0,t)-s));
    assert.ok(Math.abs(s-waveSet(0,0,t+.05))<.005);
    assert.ok(Math.abs(waveSet(-1,0,t)-waveSet(1,0,t))<.006);
  }
  assert.ok(low>=0 && low<.1 && high>.9 && high<=1);
  assert.ok(contrast>.65);
});

test('Modulated crests keep the three-metre projectile bound and have no clipped plateau',()=>{
  for(const strength of [0,.25,.5,.75,1]){
    let previous=-Infinity;
    for(let i=-300;i<=300;i++){
      const h=setHeight(i/100,strength);
      assert.ok(h>previous && Math.abs(h)<=3);
      assert.equal(h,-setHeight(-i/100,strength));
      previous=h;
    }
  }
  assert.ok(setHeight(1,1)>1.5*setHeight(1,0));
});

test('Ocean vertices and hull contacts share rolling sets and weather while elevated lakes stay flat',()=>{
  const world=terrain('lagoon');
  world.aircraftShadow={};
  world.buildAAAOcean();
  const {geometry,material}=world.oceanMesh;
  assert.ok(material.vertexShader.includes(waveSetGLSL));
  assert.match(material.vertexShader,/setHeight\(rawHeight,packet.x\)\*ss/);
  const atOrigin=.72+.18+.15*Math.cos(1.27);
  assert.equal(world.getWaveHeight(0,0,0),setHeight(atOrigin,waveSet(0,0,0)));
  const quiet=[],rough=[];
  for(let i=0;i<3600;i++){
    const t=i*.1,x=-157,z=311;
    const height=world.getWaveHeight(x,z,t);
    const intensity=waveSet(x,z,t);
    if(intensity<.18)quiet.push(height);
    if(intensity>.82)rough.push(height);
    assert.equal(world.getWaveHeight(x,z,t,1.65),height*1.65);
    assert.ok(Math.abs(world.getWaveNormal(x,z,t,1.65).length()-1)<1e-8);
  }
  const rms=values=>Math.sqrt(values.reduce((sum,v)=>sum+v*v,0)/values.length);
  assert.ok(rms(rough)>rms(quiet)*1.15);
  world.elevatedWater=()=>65;
  assert.equal(world.getWaveHeight(-157,311,14,1.65),65);
  assert.deepEqual(world.getWaveNormal(-157,311,14,1.65).toArray(),[0,1,0]);
  geometry.dispose();
  material.dispose();
});
