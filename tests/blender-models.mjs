import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Matrix4,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

// Names as seen by GLTFLoader, which replaces spaces in Blender object names.
// Arches have preview offsets. The wreck pieces have individual attachment
// points. The jumper starts in a neutral stance with each joint at its pivot.
const origin=[0,0,0];
const models={
  jumper:{nodes:{
    Rig:[0,1,0],Helmet:[0,1.555,0],
    ArmL:[-.211,1.443,0],ArmR:[.211,1.443,0],
    GloveL:[-.211,1.14,0],GloveR:[.211,1.14,0],
    ThighL:[-.098,1,0],ThighR:[.098,1,0],
    ShinL:[-.098,.57,0],ShinR:[.098,.57,0],
    BootL:[-.098,.13,0],BootR:[.098,.13,0]
  },triangles:10000,materials:1},
  corsair:{nodes:{CorsairExterior:origin},triangles:5200,materials:1},
  cockpit:{nodes:{CockpitKit:origin},triangles:5000,materials:2,draws:2},
  catalina:{nodes:{CatalinaFittings:origin},triangles:8500,materials:1},
  carrier:{nodes:{Carrier_fittings:origin},triangles:8000,materials:1},
  arches:{nodes:{Basalt:[-17,0,0],Karst:[17,0,0]},triangles:1500,materials:1},
  damage:{nodes:{BrokenRadial:[3.9,1.98,-4.18],TailRupture:[0,1.36,8.7],
    WingRupture:[6.75,1.76,-1.1]},triangles:3000,materials:1},
  coast:{nodes:{frond:origin,rock:origin,trunk:origin},triangles:2500,materials:3}
};

for(const [name,spec] of Object.entries(models))test(name+' GLB preserves mounting points and mesh budgets',async()=>{
  const path=name==='coast'?'world/coast.glb':'graphics/art/'+name+'.glb';
  const bytes=await readFile(new URL('../src/'+path,import.meta.url));
  if(name==='coast')assert.ok(bytes.length<=256*1024);
  const {scene}=await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  assert.deepEqual(scene.children.map(node=>node.name).sort(),Object.keys(spec.nodes).sort());
  const materials=new Set();
  let triangles=0,draws=0;
  scene.traverse(node=>{
    const offset=node.parent===scene?spec.nodes[node.name]:origin;
    const expected=new Matrix4().makeTranslation(...offset);
    assert.ok(node.matrix.elements.every((v,i)=>Math.abs(v-expected.elements[i])<1e-5),
      node.name+' pivot or orientation');
    if(!node.isMesh)return;
    const {geometry:g,material:m}=node;
    assert.ok(m.isMeshStandardMaterial && m.vertexColors,node.name+' painted material');
    materials.add(m);
    draws++;
    assert.ok(g.index && g.index.count>0 && g.index.count%3===0);
    triangles+=g.index.count/3;
    const {position,normal,color}=g.attributes;
    assert.equal(normal.count,position.count);
    assert.equal(color.count,position.count);
    const v=new Vector3(),first=new Vector3().fromBufferAttribute(color,0);
    let varied=false;
    for(let i=0;i<position.count;i++){
      assert.ok(Number.isFinite(v.fromBufferAttribute(position,i).lengthSq()),node.name+' position');
      assert.ok(Math.abs(v.fromBufferAttribute(normal,i).lengthSq()-1)<1e-4,node.name+' unit normal');
      v.fromBufferAttribute(color,i);
      assert.ok(Math.min(v.x,v.y,v.z)>=0 && Math.max(v.x,v.y,v.z)<=1,node.name+' colour');
      if(!v.equals(first))varied=true;
    }
    assert.ok(varied,node.name+' colour variation');
    if(node.name==='trunk')assert.ok(Math.abs(g.boundingBox.max.y-9)<.001);
    if(node.name==='frond')assert.ok(Math.abs(g.boundingBox.max.z-6.2)<.001);
  });
  assert.equal(draws,spec.draws??Object.keys(spec.nodes).length);
  assert.equal(materials.size,spec.materials);
  assert.ok(triangles<=spec.triangles,triangles+' triangles exceed '+spec.triangles);
});
