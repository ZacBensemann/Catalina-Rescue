import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks, stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {Mesh, PerspectiveCamera, Scene} from 'three';
import {fighterDetail} from '../src/game/FighterLOD.ts';

// Resolve the arena's Vite imports and transform constructor parameter properties.
const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.[cm]?[jt]s$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('.ts'))return next(url,ctx);
    return {format:'module',shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})};
  },
});
const {Arena}=await import('../src/game/Arena.ts');
hooks.deregister();

function budget(group){
  let calls=0,triangles=0;
  group.traverseVisible(obj=>{
    if(!(obj instanceof Mesh))return;
    calls++;
    triangles+=(obj.geometry.index??obj.geometry.attributes.position).count/3;
  });
  return {calls,triangles};
}

test('Remote fighters use one distant draw and restore near detail for a chase or replay',t=>{
  // Exercise the real game mesh constructors. Raster pixels do not affect mesh counts.
  const ctx=new Proxy({},{get:()=>()=>ctx});
  const original=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{if(original)globalThis.document=original;else delete globalThis.document;});
  const scene=new Scene(),camera=new PerspectiveCamera();
  const arena=new Arena(scene,{rows:[]});
  t.after(()=>arena.dispose());
  for(const kind of ['spitfire','mustang','zero','corsair']){
    const template=arena.fighterExterior(kind);
    const root=arena.remotePlane(kind).root;
    const lod=root.children[0],proxy=lod.levels[1].object,detail=fighterDetail(root);
    const at=distance=>{
      camera.position.z=distance;
      camera.updateMatrixWorld();
      lod.update(camera);
      return budget(root);
    };
    const near=at(200);
    assert.ok(near.calls>1);
    assert.deepEqual(at(600),near);
    const far=at(660);
    t.diagnostic(kind+' near '+JSON.stringify(near)+' far '+JSON.stringify(far));
    assert.equal(far.calls,1);
    assert.ok(far.triangles<400 && far.triangles<near.triangles*.1);
    assert.deepEqual(at(570),far);
    assert.equal(detail.visible,false);
    assert.equal(detail.children.length,template.children.length);
    assert.deepEqual(at(540),near);
    assert.equal(detail.visible,true);
    assert.equal(template.visible,false);
    const peer=arena.remotePlane(kind).root;
    assert.equal(peer.children[0].levels[1].object.geometry,proxy.geometry);
    assert.equal(fighterDetail(peer).visible,true);
    let released=0;
    proxy.geometry.addEventListener('dispose',()=>released++);
    template.children.find(obj=>obj instanceof Mesh).geometry.dispose();
    assert.equal(released,1);
  }
});
