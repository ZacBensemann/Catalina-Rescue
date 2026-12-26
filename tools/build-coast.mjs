// Run with node tools/build-coast.mjs. The GLB is the runtime asset, so
// the shape generators and Three's exporter stay out of the browser build.
import {writeFile} from 'node:fs/promises';
import {DoubleSide,Mesh,MeshStandardMaterial,Scene} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {rock} from './coast-rock.mjs';
import {trunk} from './coast-trunk.mjs';
import {frond} from './coast-frond.mjs';

// Binary, texture-free GLTFExporter only needs asynchronous Blob reads.
globalThis.FileReader??=class {
  async readAsArrayBuffer(blob){
    this.result=await blob.arrayBuffer();
    this.onloadend();
  }
};

const scene=new Scene();
const surface=new MeshStandardMaterial({color:0xffffff,roughness:1,metalness:0,vertexColors:true});
const leaf=surface.clone();
leaf.side=DoubleSide;
for(const [name,make] of Object.entries({rock,trunk,frond})){
  const geometry=make();
  const {position,color}=geometry.attributes;
  if(!position?.count || color?.count!==position.count)throw Error(name+' needs per-vertex colour');
  if(!geometry.attributes.normal)geometry.computeVertexNormals();
  for(const [key,attribute] of Object.entries(geometry.attributes)){
    if(!attribute.array.every(Number.isFinite))throw Error(name+' has invalid '+key);
  }
  const mesh=new Mesh(geometry,name==='frond'?leaf:surface);
  mesh.name=name;
  scene.add(mesh);
  console.log(name,(geometry.index??position).count/3,'triangles');
}

const exporter=new GLTFExporter();
// Three writes node names by default. Also name the mesh definitions so
// tools reading the raw geometry table can select the same three parts.
exporter.register(()=>({writeMesh(mesh,definition){definition.name=mesh.name;}}));
const glb=await exporter.parseAsync(scene,{binary:true});
await writeFile(new URL('../src/world/coast.glb',import.meta.url),new Uint8Array(glb));
console.log('src/world/coast.glb',glb.byteLength,'bytes');
