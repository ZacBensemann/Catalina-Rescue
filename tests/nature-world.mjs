import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import ts from 'typescript';
import {Group,Vector3} from 'three';
import {pacificMaps} from '../src/world/PacificMaps.ts';

// Resolve client imports as in tender-detail.mjs. Build the actual collision
// triangles without a renderer, browser textures or animated foliage.
const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.\w+$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('/PacificWorld.ts'))return next(url,ctx);
    const {outputText}=ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}
    });
    return {format:'module',shortCircuit:true,source:outputText};
  }
});
const {PacificWorld}=await import('../src/world/PacificWorld.ts');
hooks.deregister();

export function terrain(map){
  const world=Object.assign(Object.create(PacificWorld.prototype),{
    map,terrainGrids:[],textures:{bumpMap:null,roughnessMap:null,mistTexture:null,canopyMap:null},
    sunDirection:new Vector3(0,1,0),
    group:new Group(),valleyMists:[],foliageWind:{bind(){}}
  });
  world.buildVolcanicIslands();
  assert.equal(world.terrainGrids.length,pacificMaps[map].islands.length);

  world.tenderPosition=new Vector3(0,0,260);
  world.islands=pacificMaps[map].islands.map(({x,z,r,h})=>({x,z,radius:r,peakHeight:h}));
  return world;
}
