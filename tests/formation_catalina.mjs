import test from 'node:test';
import assert from 'node:assert/strict';
import {Color} from 'three';
import {FormationPlane} from '../src/entities/FormationPlane.ts';
import {paintRemote,disposeRemotePaint} from '../src/game/RemotePaint.ts';
import {liveries} from '../src/game/Livery.ts';

test('formation Catalina paint changes the hull and trim while retaining wing markings and baked shading',()=>{
  const plane=new FormationPlane(),stock=new FormationPlane();
  const [body,left,right]=plane.root.children;
  const source=body.geometry;
  const original=source.attributes.color.array.slice();
  const slate=new Color(0x476579),edge=new Color(0xc7dce5);
  const shadow=slate.clone().multiplyScalar(.8).getHex();
  const highlight=slate.clone().lerp(edge,.24).getHex();
  for(const paint of liveries.filter(p=>p.id!=='stock')){
    paintRemote(plane.root,paint.id);
    plane.update(.05,.8);
    assert.notEqual(body.geometry,source);
    assert.equal(stock.root.children[0].geometry,source);
    assert.deepEqual(source.attributes.color.array,original);
    assert.equal(plane.root.children.length,3);
    assert.equal(left.geometry,stock.root.children[1].geometry);
    assert.equal(right.geometry,left.geometry);
    const protectedColors=new Set([0xedf2f7,0x152c4e,0xe8a838,0xff4231,0x46f299,0x142d40]);
    const seen=new Set(),before=new Color(),after=new Color();
    const primary=new Color(paint.primary);
    for(let i=0;i<source.attributes.color.count;i++){
      before.fromBufferAttribute(source.attributes.color,i);
      after.fromBufferAttribute(body.geometry.attributes.color,i);
      const hex=before.getHex();
      if(protectedColors.has(hex)){
        assert.ok(after.equals(before));
        seen.add(hex);
      }
      if(hex===0x476579 || hex===0xd4e3e6){
        assert.equal(after.getHex(),hex===0x476579?paint.primary:paint.accent);
        seen.add(hex);
      }
      // Underside and leading edge of the parasol wing.
      if(hex===shadow){
        assert.equal(after.getHex(),primary.clone().multiplyScalar(.8).getHex());
        seen.add('shadow');
      }
      if(hex===highlight){
        assert.equal(after.getHex(),primary.clone().lerp(edge,.24).getHex());
        seen.add('edge');
      }
    }
    assert.deepEqual(seen,new Set([...protectedColors,0x476579,0xd4e3e6,'shadow','edge']));
  }
  paintRemote(plane.root,'stock');
  assert.equal(body.geometry,source);
  assert.deepEqual(source.attributes.color.array,original);
});

test('reusing a formation slot restores stock without retiring a wingmate’s shared paint',()=>{
  const a=new FormationPlane(),b=new FormationPlane();
  const stock=a.root.children[0].geometry;
  paintRemote(a.root,'rescue');
  paintRemote(b.root,'rescue');
  const shared=a.root.children[0].geometry;
  let disposed=0;
  shared.addEventListener('dispose',()=>disposed++);
  for(let i=0;i<30;i++)paintRemote(a.root,'rescue');
  paintRemote(a.root,undefined);
  assert.equal(a.root.children[0].geometry,stock);
  assert.equal(b.root.children[0].geometry,shared);
  assert.equal(disposed,0);
  disposeRemotePaint(b.root);
  assert.equal(b.root.children[0].geometry,stock);
  assert.equal(disposed,1);
});
