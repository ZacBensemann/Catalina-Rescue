import test from 'node:test';
import assert from 'node:assert/strict';
import {Color,Scene} from 'three';
import {Mitchell,remoteMitchellSkin} from '../src/entities/Mitchell.ts';
import {liveries} from '../src/game/Livery.ts';
import {paintRemote,disposeRemotePaint} from '../src/game/RemotePaint.ts';

// Only the propeller blur uses canvas on the remote aircraft.
globalThis.document={createElement:()=>({getContext:()=>({
  createRadialGradient:()=>({addColorStop(){}}),fillRect(){}
})})};
const shell=plane=>plane.root.getObjectByName('Mitchell airframe');
const count=(geometry,hex)=>{
  const c=new Color(),colors=geometry.attributes.color;
  let n=0;
  for(let i=0;i<colors.count;i++)if(c.fromBufferAttribute(colors,i).getHex()===hex)n++;
  return n;
};

test('weathered B-25 paint matches a directly built livery, with stock insignia and lamps intact',t=>{
  const scene=new Scene(),stock=new Mitchell(scene,false);
  t.after(()=>stock.dispose());
  const source=shell(stock).geometry;
  const before=source.attributes.color.array.slice();
  for(const paint of liveries.filter(l=>l.id!=='stock')){
    const plane=new Mitchell(scene,false,paint);
    const skin=remoteMitchellSkin(source,paint);
    const expected=shell(plane).geometry.attributes.color.array;
    const actual=skin.attributes.color.array;
    assert.equal(actual.length,expected.length);
    let error=0;
    for(let i=0;i<expected.length;i++)error=Math.max(error,Math.abs(expected[i]-actual[i]));
    assert.ok(error<1e-6,`${paint.name} maximum colour error ${error}`);
    assert.ok(count(skin,paint.primary)>300);
    assert.ok(count(skin,paint.accent)>100);
    for(const hex of [0x183154,0xffffff,0xed3639,0x33ec97]){
      assert.ok(count(source,hex)>0);
      assert.equal(count(skin,hex),count(source,hex));
    }
    assert.deepEqual(source.attributes.color.array,before);
    skin.dispose();
    plane.dispose();
  }
});

test('matching B-25 peers share each coat until the last pilot drops it',t=>{
  const scene=new Scene(),a=new Mitchell(scene,false),b=new Mitchell(scene,false);
  t.after(()=>{
    for(const peer of [a,b]){
      disposeRemotePaint(peer.root);
      peer.dispose();
    }
  });
  const source=shell(a).geometry;
  assert.equal(source,shell(b).geometry);
  paintRemote(a.root,'rescue');
  const coat=shell(a).geometry;
  assert.notEqual(coat,source);
  assert.equal(shell(b).geometry,source);
  paintRemote(b.root,'rescue');
  assert.equal(shell(b).geometry,coat);
  let releases=0;
  coat.addEventListener('dispose',()=>releases++);
  paintRemote(a.root,'night');
  assert.equal(releases,0);
  assert.ok(count(shell(a).geometry,0x132348)>300);
  assert.ok(count(shell(b).geometry,0xf45c18)>300);
  paintRemote(b.root,'stock');
  assert.equal(releases,1);
  assert.equal(shell(b).geometry,source);
  disposeRemotePaint(a.root);
  assert.equal(shell(a).geometry,source);
});
