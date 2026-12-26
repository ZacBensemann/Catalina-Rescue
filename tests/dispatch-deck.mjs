import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
import {Scene,Vector3} from 'three';

const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.\w+$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('.ts'))return next(url,ctx);
    const source=stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'});
    return {format:'module',source,shortCircuit:true};
  }
});
const {DispatchProps}=await import('../src/graphics/DispatchProps.ts');
hooks.deregister();

const recovery={sortie:'qualification',model:'corsair',start:'air',map:'lagoon',naval:'0',rules:'',carrier:false};

test('Qualification keeps the ramp ahead of the aircraft with a moving wake at sea level',()=>{
  const scene=new Scene();
  const props=new DispatchProps(scene,recovery);
  const deck=scene.getObjectByName('Flight deck');
  const ship=deck.parent;
  const wake=scene.getObjectByName('Carrier wake');
  assert.ok(ship.getObjectByName('Arresting wires and landing lights'));
  const start=ship.position.z;
  const parts=[];
  scene.traverse(o=>{if(o.isMesh)parts.push(o);});
  assert.equal(parts.length,4);
  for(const t of [1,2.5,7,11,23,61]){
    props.update(t);
    assert.notEqual(start,ship.position.z);
    const ramp=deck.localToWorld(new Vector3(0,-135,0));
    assert.ok(ramp.z < -60 && ramp.z > -90 && Math.abs(ramp.x)<1);
    assert.ok(ramp.y>17 && ramp.y<19);
    assert.equal(wake.position.z,ship.position.z);
    assert.equal(wake.position.y,0);
    assert.equal(wake.rotation.x,0);
    assert.equal(wake.material.uniforms.time.value,t);
  }
  for(const resource of [...parts.flatMap(o=>[o.geometry,o.material]),wake.material.uniforms.grain.value]){
    resource.addEventListener('dispose',()=>{resource.freed=(resource.freed??0)+1;});
  }
  props.dispose();
  assert.equal(scene.children.length,0);
  for(const resource of [...parts.flatMap(o=>[o.geometry,o.material]),wake.material.uniforms.grain.value]){
    assert.equal(resource.freed,1);
  }
});

test('Existing deck launch and ordinary airborne previews retain their own scenery',()=>{
  const scene=new Scene();
  const launch=new DispatchProps(scene,{...recovery,sortie:'free',start:'carrier',carrier:true});
  const ship=scene.getObjectByName('Flight deck').parent;
  launch.update(17);
  assert.deepEqual(ship.position.toArray(),[4,0,-105]);
  assert.equal(scene.getObjectByName('Carrier wake'),undefined);
  launch.dispose();
  const flight=new DispatchProps(scene,{...recovery,sortie:'free'});
  assert.equal(scene.getObjectByName('Flight deck'),undefined);
  flight.dispose();
  assert.equal(scene.children.length,0);
});
