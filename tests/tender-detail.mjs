import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import ts from 'typescript';
import {Box3,Raycaster,Scene,Vector3} from 'three';
import {tenderHeight} from '../src/physics/AirframeContacts.ts';

// Match the client build's extension resolution and erase type-only imports.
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

// Start without the browser-only island textures, then build the actual tender.
const world=new PacificWorld(new Scene(),true);
world.tasman=false;
world.buildSeaplaneTender();
const beacon=world.tenderBeaconRing, radar=world.tenderRadarDish, ship=beacon.parent;
world.group.updateMatrixWorld(true);
const opaque=[];
ship.traverseVisible(node=>{
  if(node.isMesh && !node.material.transparent && node.parent!==radar)opaque.push(node);
});

test('Tender batches static fittings and keeps all render buffers valid',()=>{
  let draws=0,triangles=0;
  ship.traverseVisible(node=>{
    if(!node.isMesh)return;
    const {geometry:g,material}=node;
    draws+=Array.isArray(material)?g.groups.length:1;
    const points=g.attributes.position;
    for(const attr of Object.values(g.attributes)){
      assert.ok(attr.array.every(Number.isFinite),node.name);
      assert.equal(attr.count,points.count,node.name);
    }
    if(g.index)assert.ok(g.index.array.every(i=>i<points.count),node.name);
    triangles+=(g.index?.count??points.count)/3;
  });
  // Allow room for an additional effect without returning to per-window draws.
  assert.ok(draws<=7,`${draws} tender draws`);
  assert.ok(triangles<=4000,`${triangles} tender triangles`);
});

test('The moored tender anchors wash to the ocean without a floating wake plane',()=>{
  assert.equal(world.oceanMesh.material.uniforms.uTender.value,world.tenderPosition);
  ship.traverseVisible(node=>{
    if(node.isMesh && node.material.transparent)
      assert.notEqual(node.geometry.type,'PlaneGeometry','A flat wake cannot track displaced water');
  });
});

test('Rendered prow, deck, bridge and crane follow the flight collision envelope',()=>{
  const bounds=new Box3();
  for(const mesh of opaque)bounds.expandByObject(mesh,true);
  bounds.translate(world.tenderPosition.clone().negate());
  const near=(value,expected,margin)=>assert.ok(Math.abs(value-expected)<margin,`${value} vs ${expected}`);
  near(bounds.min.x,-12,.25);
  near(bounds.max.x,12,.25);
  near(bounds.min.z,-76,.5);
  near(bounds.max.z,49,.5);
  near(bounds.max.y,46,1);
  const ray=new Raycaster();
  function height(x,z){
    ray.set(world.tenderPosition.clone().add(new Vector3(x,80,z)),new Vector3(0,-1,0));
    return ray.intersectObjects(opaque,false)[0]?.point.y;
  }
  for(const [x,z] of [[0,-71],[4,-60],[-4,-60],[9,-33],[-9,12],[6,-14],
    [2,-16],[-2,-16],[0,8],[0,18],[11.5,25],[0,48.7]]){
    near(height(x,z),tenderHeight(x,z),.35);
  }
  // The full-width deck must not continue into the tapered bow.
  for(const side of [-1,1])assert.equal(height(side*9,-63),undefined);
  // The narrow recovery crane has its own sloping collision test.
  for(const z of [30,38,46])near(height(.65,z),16+(z-38)*.4,1);
});

test('Search radar sweeps independently and the extraction beacon pulses then resets',()=>{
  assert.ok(ship.position.equals(world.tenderPosition));
  assert.equal(world.tenderRadius,115);
  assert.ok(radar.position.distanceTo(new Vector3(0,46,-16))<.1);
  const scan=new Box3().setFromObject(radar,true).getSize(new Vector3());
  assert.ok(scan.x>8 && scan.x<=8.55 && scan.y<=2 && scan.z<1);
  const radarStart=radar.quaternion.clone(),shipStart=ship.matrix.clone();
  const beaconCenter=new Box3().setFromObject(beacon,true).getCenter(new Vector3());
  assert.ok(beaconCenter.distanceTo(world.tenderPosition.clone().setY(1.6))<.1);
  const radius=beacon.geometry.attributes.position;
  let edge=0;
  for(let i=0;i<radius.count;i++)edge=Math.max(edge,Math.hypot(radius.getX(i),radius.getZ(i)));
  assert.ok(Math.abs(edge-world.tenderRadius)<.1);
  world.update(0,0,false);
  const idle=beacon.material.opacity, color=beacon.material.color.clone();
  world.update(.3,.3,true);
  world.group.updateMatrixWorld(true);
  assert.ok(radar.quaternion.angleTo(radarStart)>.2);
  assert.ok(ship.matrix.equals(shipStart));
  assert.ok(beacon.material.opacity>idle && beacon.scale.x>1);
  assert.ok(!beacon.material.color.equals(color));
  world.update(.6,.3,false);
  assert.ok(beacon.material.color.equals(color));
  assert.equal(beacon.material.opacity,idle);
  assert.deepEqual(beacon.scale.toArray(),[1,1,1]);
});

test.after(()=>{
  const resources=new Set();
  world.group.traverse(o=>{
    if(o.geometry)resources.add(o.geometry);
    if(o.material)for(const mat of [o.material].flat())resources.add(mat);
  });
  for(const resource of resources)resource.dispose();
  world.group.removeFromParent();
});
