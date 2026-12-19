import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import test from 'node:test';
import {Quaternion, Raycaster, Scene, Vector3} from 'three';
import ts from 'typescript';
import {LandPlane} from '../src/entities/LandPlane.ts';
import {Mitchell} from '../src/entities/Mitchell.ts';
import {wingKit} from '../src/game/WingKits.ts';
import {scarMounts} from '../src/graphics/ScarMounts.ts';
import {computeAircraftStats} from '../src/types.ts';

// Catalina has extensionless imports and runtime imports of TypeScript types.
const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.[cm]?[tj]s$/.test(name) ? name+'.ts' : name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('/Catalina.ts'))return next(url,ctx);
    const source=ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}
    }).outputText;
    return {format:'module',shortCircuit:true,source};
  }
});
const {CatalinaAircraft}=await import('../src/entities/Catalina.ts');
hooks.deregister();

function upperSkin(model,t) {
  // Skip canvas paint only. All meshes, transforms and ray hits are real.
  const gradient=()=>({addColorStop(){}});
  const ctx=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient},
    {get:(target,key)=>target[key]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  const scene=new Scene();
  const plane=model==='catalina' ? new CatalinaAircraft(scene,wingKit(),computeAircraftStats(wingKit()))
    : model==='mitchell' ? new Mitchell(scene,false) : new LandPlane(scene,model,false);
  plane.root.position.set(0,0,0);
  plane.root.quaternion.identity();
  plane.root.updateMatrixWorld(true);
  const surfaces=[];
  (plane.exteriorGroup??plane.root).traverseVisible(m=>{
    if(m.isMesh && !m.isInstancedMesh && !m.material.transparent)surfaces.push(m);
  });
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0));
  return (x,z)=>{
    ray.ray.origin.set(x,12,z);
    return ray.intersectObjects(surfaces,false)[0]?.point.y;
  };
}

for(const model of ['catalina','mitchell','mustang','spitfire','zero','cessna','corsair']){
  test(model+' damage patches sit just above the upper wing and tail skin',t=>{
    const height=upperSkin(model,t);
    const mounts=scarMounts(model);
    assert.equal(scarMounts(model),mounts);
    const count=part=>mounts.filter(m=>m.part===part).length;
    assert.equal(count('left'),model==='catalina'?3:2);
    assert.equal(count('right'),count('left'));
    assert.equal(count('tail'),2);
    for(const {position,normal,radius,part} of mounts){
      const centre=new Vector3(...position), n=new Vector3(...normal);
      assert.ok(Math.abs(n.length()-1)<1e-6 && n.y>.9);
      assert.ok(radius>.1 && radius<.4);
      assert.ok(part==='tail' ? centre.z>4 : centre.x*(part==='left'?-1:1)>1);
      const rotation=new Quaternion().setFromUnitVectors(new Vector3(0,0,1),n);
      // Scan the entire visible disk rather than checking the pivot alone.
      for(const fraction of [0,.5,1]){
        const samples=fraction===0 ? 1 : 12;
        for(let j=0;j<samples;j++){
          const angle=2*Math.PI*j/samples;
          const p=new Vector3(Math.cos(angle),Math.sin(angle),0)
            .multiplyScalar(radius*fraction).applyQuaternion(rotation).add(centre);
          const gap=p.y-height(p.x,p.z);
          assert.ok(gap>.0005 && gap<.013,model+' '+part+' at '+position+' clearance '+gap+' m');
        }
      }
    }
  });
}

test('unknown aircraft use the stock Catalina mounts',()=>{
  assert.equal(scarMounts('unlisted'),scarMounts('catalina'));
});
