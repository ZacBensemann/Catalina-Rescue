import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {RGFormat,ShaderLib,ShaderMaterial,Vector3} from 'three';
import {loadMilford,milfordShore,milfordRelief} from '../src/world/Milford.ts';
import {bindTasmanCoast} from '../src/graphics/TasmanCoast.ts';
import {milfordSurface} from '../src/graphics/MilfordSurface.ts';
import {modeLabel} from '../src/game/FlightLabels.ts';

test('Milford keeps sun heights intact and separates gullies from ridges on both terrain settings',()=>{
  const heights=new Uint8Array(601*801).fill(100);
  const wall=601*300+300,peak=wall+12,gully=wall-12;
  heights[wall-2]=74;
  heights[wall+2]=126;
  heights[peak]=120;
  heights[gully]=80;
  heights[599]=230; // Two steps left from column zero must not wrap to the previous row.
  const original=heights.slice();
  for(const detailed of [false,true]){
    const material=milfordSurface(detailed,heights,new Vector3(0,1,0));
    const shader={...ShaderLib.standard,uniforms:{}};
    material.onBeforeCompile(shader);
    const map=shader.uniforms.fjordHeights.value;
    assert.equal(map.format,RGFormat);
    assert.equal(map.unpackAlignment,1);
    const data=map.image.data;
    assert.equal(data.length,2*heights.length);
    assert.equal(data[2*peak],120);
    assert.equal(data[2*gully],80);
    assert.equal(data[2*peak+1],255);
    assert.equal(data[2*gully+1],0);
    assert.equal(data[2*wall+1],128);
    assert.equal(data[2*601+1],128);
    assert.deepEqual(heights,original);
    assert.equal(shader.fragmentShader.match(/texture2D\(fjordMap,/g).length,detailed?4:3);
    material.dispose();
  }
});

test('Piopiotahi retries interrupted terrain and reuses the valid elevation data on restart',async t=>{
  const data=readFileSync(new URL('../public/milford.bin',import.meta.url));
  let tries=0;
  globalThis.document={baseURI:'https://example.invalid/flight/'};
  t.after(()=>{delete globalThis.document;});
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url.href,'https://example.invalid/flight/milford.bin');
    if(++tries===1)return new Response('',{status:503});
    return new Response(tries===2?data.subarray(0,80):data);
  });
  await assert.rejects(loadMilford(),/terrain unavailable/);
  await assert.rejects(loadMilford(),/elevation grid/);
  assert.equal(milfordRelief,undefined);
  assert.equal(milfordShore,undefined);
  await Promise.all([loadMilford(),loadMilford()]);
  await loadMilford();
  assert.equal(tries,3);
  assert.equal(milfordRelief.length,601*801);
  assert.equal(milfordShore.length,2*601*801);
  assert.equal(modeLabel({region:'tasman',sortie:'free',milford:true}),'Milford Sound · Piopiotahi');
  // Relief feeds the moving water reflections and sun shadows. Both
  // texture owners release GPU storage, while cached bytes survive.
  const shader={uniforms:{},vertexShader:'#include <begin_vertex>',
    fragmentShader:'#include <color_fragment>\n#include <normal_fragment_maps>'};
  const sun=new Vector3(1,1,1).normalize();
  const material=milfordSurface(true,milfordRelief,sun);
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.fjordSun.value,sun);
  const sea=new ShaderMaterial({fragmentShader:'vec3 lagoonAqua = mix(a,b,t);'});
  bindTasmanCoast(sea,milfordShore,milfordRelief);
  assert.equal(sea.defines.FJORD,1);
  let released=0;
  for(const tex of [shader.uniforms.fjordMap,shader.uniforms.fjordHeights,
    sea.uniforms.uTasmanCoast,sea.uniforms.uFiordRelief]){
    tex.value.addEventListener('dispose',()=>released++);
  }
  sea.dispose();
  material.dispose();
  assert.equal(released,4);
  const lake=new ShaderMaterial({fragmentShader:'vec3 lagoonAqua = mix(a,b,t);'});
  bindTasmanCoast(lake,milfordShore);
  assert.equal(lake.defines.FJORD,undefined);
  assert.equal(lake.uniforms.uFiordRelief,undefined);
  lake.dispose();
});
