import test from 'node:test';
import assert from 'node:assert/strict';
import {Color,Vector3} from 'three';
import {FormationPlane} from '../src/entities/FormationPlane.ts';
import {ArenaCatalina} from '../src/graphics/ArenaCatalina.ts';

function cost(plane){
  let vertices=0,triangles=0;
  const meshes=plane.root.children;
  assert.equal(meshes.length,3);
  for(const {geometry,material,visible} of meshes){
    if(!visible)continue;
    const {position,normal,color}=geometry.attributes;
    assert.equal(material,meshes[0].material);
    assert.ok(material.vertexColors && !material.transparent && !material.map);
    assert.equal(normal.count,position.count);
    assert.equal(color.count,position.count);
    assert.ok(normal.array.every(Number.isFinite));
    assert.ok(color.array.every(c=>c>=0 && c<=1));
    assert.ok(geometry.index.array.every(i=>i<position.count));
    const p=new Vector3(),sphere=geometry.boundingSphere;
    for(let i=0;i<position.count;i++)
      assert.ok(p.fromBufferAttribute(position,i).distanceTo(sphere.center)<=sphere.radius+1e-5);
    vertices+=position.count;
    triangles+=geometry.index.count/3;
  }
  return {vertices,triangles};
}

test('Arena fleet gains cockpit and radial detail within the original three-draw budget',()=>{
  const stock=new FormationPlane(),peer=new ArenaCatalina();
  const previous=cost(stock),current=cost(peer);
  assert.ok(current.vertices<previous.vertices && current.triangles<previous.triangles);
  const [hull,left,right]=peer.root.children;
  const start=stock.root.children[0].geometry.attributes.position.count;
  const {position,normal}=hull.geometry.attributes;
  let frame=0,radial=0;
  for(let i=start;i<position.count;i++){
    if(Math.abs(position.getX(i))<1.5 && normal.getY(i)>.6)frame++;
    if(Math.abs(position.getX(i))>3 && normal.getZ(i)<-.6)radial++;
  }
  assert.ok(frame>12 && radial>80);
  assert.equal(left.geometry,right.geometry);
  assert.notEqual(left.geometry,stock.root.children[1].geometry);
  const l=left.rotation.z,r=right.rotation.z;
  peer.leftEngineDamage=100;
  peer.update(.05,.86);
  assert.ok(left.rotation.z-l<right.rotation.z-r);
});

test('Team changes select shared skins and retain both navigation lights and original formation paint',()=>{
  const stock=new FormationPlane().root.children[0].geometry;
  const original=stock.attributes.color.array.slice();
  const peers=Array.from({length:15},()=>new ArenaCatalina());
  const hull=p=>p.root.children[0].geometry;
  const neutral=hull(peers[0]);
  const tint=new Color();
  const read=(g,i)=>tint.fromBufferAttribute(g.attributes.color,i).getHex();
  const skins=new Set([neutral]);
  for(const [team,paint] of [['red',0xf44236],['blue',0x259cff]]){
    const first=peers[0];
    first.update(.05,.86,team);
    const skin=hull(first);
    skins.add(skin);
    assert.equal(hull(peers[1]),neutral);
    const {position}=skin.attributes;
    const areas=new Set();
    for(let i=0;i<stock.attributes.position.count;i++){
      const old=read(stock,i);
      assert.equal(read(neutral,i),old);
      if([0xff4231,0x46f299,0xedf2f7,0x152c4e].includes(old))assert.equal(read(skin,i),old);
      if(read(skin,i)!==paint)continue;
      const x=position.getX(i),z=position.getZ(i);
      areas.add(z>6?'tail':(x<0?'left':'right')+(z<-3.87?' engine':' wing'));
    }
    assert.deepEqual(areas,new Set(['tail','left wing','right wing','left engine','right engine']));
    for(const peer of peers){
      peer.update(.02,.86,team);
      assert.equal(hull(peer),skin);
      assert.equal(peer.root.children[1].geometry,first.root.children[1].geometry);
      peer.update(.02,.86);
      assert.equal(hull(peer),neutral);
    }
  }
  assert.equal(skins.size,3);
  assert.deepEqual(stock.attributes.color.array,original);
});

test('distant bots use one shared hull per paint and retain wing, engine and tail identification',()=>{
  const peers=Array.from({length:15},()=>new ArenaCatalina());
  const near=cost(peers[0]),skins=new Set();
  for(const [team,paint] of [[undefined,0xe8a838],['red',0xf44236],['blue',0x259cff]]){
    for(const peer of peers)peer.update(.02,.86,team,900**2);
    const skin=peers[0].root.children[0].geometry;
    skins.add(skin);
    for(const peer of peers){
      const visible=peer.root.children.filter(mesh=>mesh.visible);
      assert.equal(visible.length,1);
      assert.equal(visible[0].geometry,skin);
    }
    const far=cost(peers[0]);
    assert.ok(far.vertices<near.vertices && far.triangles<near.triangles);
    const {position,color}=skin.attributes,tint=new Color(),areas=new Set();
    for(let i=0;i<position.count;i++){
      if(tint.fromBufferAttribute(color,i).getHex()!==paint)continue;
      const x=position.getX(i),z=position.getZ(i);
      areas.add(z>6?'tail':(x<0?'left':'right')+(z<-3.8?' engine':' wing'));
    }
    assert.deepEqual(areas,new Set(['tail','left wing','right wing','left engine','right engine']));
  }
  assert.equal(skins.size,3);
});

test('distance hysteresis avoids detail flicker and restores the same animated propellers',()=>{
  const peer=new ArenaCatalina();
  const [hull,left,right]=peer.root.children;
  const at=meters=>peer.update(.01,.86,'blue',meters**2);
  at(100);
  const near=hull.geometry;
  for(const d of [600,649,650]){
    at(d);
    assert.equal(hull.geometry,near);
    assert.ok(left.visible && right.visible);
  }
  at(651);
  const far=hull.geometry,angle=left.rotation.z;
  assert.notEqual(far,near);
  for(const d of [650,601,599,551]){
    at(d);
    assert.equal(hull.geometry,far);
    assert.ok(!left.visible && !right.visible);
  }
  assert.notEqual(left.rotation.z,angle);
  at(550);
  assert.equal(hull.geometry,near);
  assert.ok(left.visible && right.visible);
  at(900);
  peer.update(.01,.86,'blue');
  assert.equal(hull.geometry,near);
  assert.ok(left.visible && right.visible);
});
