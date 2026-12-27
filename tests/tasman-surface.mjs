import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ShaderMaterial,Texture} from 'three';
import {prepareTasmanCoast,bindTasmanCoast} from '../src/graphics/TasmanCoast.ts';
import {districtCanvas,tasmanSurface} from '../src/graphics/TasmanSurface.ts';

test('Tidal shader follows dry land and sea across the full Tasman raster and releases the lookup',()=>{
  const elevation=new Int16Array(readFileSync(new URL('../public/tasman.bin',import.meta.url)).buffer);
  assert.throws(()=>prepareTasmanCoast(elevation.subarray(1)),RangeError);
  prepareTasmanCoast(elevation);
  const source=readFileSync(new URL('../src/world/PacificWorld.ts',import.meta.url),'utf8');
  const ocean=new ShaderMaterial({fragmentShader:source.match(/vec3 lagoonAqua = [^;]+;/)[0]});
  bindTasmanCoast(ocean);
  const texture=ocean.uniforms.uTasmanCoast.value;
  assert.equal(ocean.defines.TIDAL_COAST,1);
  bindTasmanCoast(ocean);
  assert.equal(ocean.uniforms.uTasmanCoast.value,texture);
  const {data,width,height}=texture.image;
  assert.deepEqual([width,height,data.length],[601,801,601*801*2]);
  let coast=0,estuary=0;
  for(let i=0;i<elevation.length;i++){
    assert.equal(data[i*2]<20,elevation[i]>0);
    if(data[i*2]>=20 && data[i*2]<40){
      coast++;
      if(data[i*2+1]>190)estuary++;
    }
  }
  assert.ok(estuary>0 && coast>estuary);
  let disposed=0;
  texture.addEventListener('dispose',()=>disposed++);
  ocean.dispose();
  assert.equal(disposed,1);
});

test('Tidal breakers use the existing coastal lookup only for Tasman and Milford',()=>{
  const shore=prepareTasmanCoast(new Int16Array(601*801),false);
  const relief=new Uint8Array(601*801);
  const shader=()=>new ShaderMaterial({fragmentShader:'vec3 lagoonAqua = mix(a,b,t);'});
  const lake=shader(),fjord=shader();
  bindTasmanCoast(lake,shore);
  bindTasmanCoast(fjord,shore,relief);
  assert.equal(lake.defines.TIDAL_COAST,undefined);
  assert.equal(fjord.defines.TIDAL_COAST,1);
  assert.equal(fjord.defines.FJORD,1);
  assert.deepEqual(Object.keys(fjord.uniforms).sort(),['uFiordRelief','uTasmanCoast']);
  assert.equal(fjord.fragmentShader.match(/texture2D\(uTasmanCoast,/g).length,1);
  assert.equal(fjord.uniforms.uTasmanCoast.value.image.data,shore);
  // A subsequent inland flight can reuse shore bytes without retaining
  // Milford's tide or terrain bindings.
  fjord.dispose();
  assert.equal(lake.uniforms.uFiordRelief,undefined);
  lake.dispose();
});

test('District is centred on the populated lots and its world-space textures are released',t=>{
  const ctx={scale(x,y){this.sx=x;this.sy=y;},translate(x,y){this.tx=x;this.ty=y;}};
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  for(const detail of [false,true]){
    const {sheet}=districtCanvas(detail);
    assert.ok(Math.abs((512+1600*.128+ctx.tx)*ctx.sx-sheet.width/2)<1e-6);
    assert.ok(Math.abs((512-1400*.128+ctx.ty)*ctx.sy-sheet.height/2)<1e-6);
    const mat=tasmanSurface(new Texture(),new Texture(),sheet);
    const shader={uniforms:{},vertexShader:'',fragmentShader:''};
    mat.onBeforeCompile(shader);
    let releases=0;
    for(const name of ['district','cover'])shader.uniforms[name].value.addEventListener('dispose',()=>releases++);
    mat.dispose();
    assert.equal(releases,2);
  }
});
