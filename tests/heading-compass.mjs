import assert from 'node:assert/strict';
import test from 'node:test';
import {MeshStandardMaterial,Vector2} from 'three';
import {HeadingCompass} from '../src/graphics/HeadingCompass.ts';

function compass(t){
  const labels=new Map();
  const ctx=new Proxy({
    createLinearGradient:()=>({addColorStop(){}}),
    fillText(label,x){labels.set(label,x);}
  },{get:(o,k)=>o[k]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  return {instrument:new HeadingCompass(new MeshStandardMaterial()),labels};
}

test('the fixed compass index reads the painted card clockwise from north',t=>{
  const {instrument,labels}=compass(t);
  const {card}=instrument;
  for(const [heading,name] of [[0,'N'],[30,'3'],[90,'E'],[150,'15'],[180,'S'],[270,'W'],[360,'N']]){
    instrument.setHeading(heading);
    card.updateMatrix();
    const x=card.transformUv(new Vector2(.5,.5)).x*card.image.width;
    assert.ok(Math.abs(x-labels.get(name))<1e-6,name);
    assert.ok(x>66 && x<card.image.width-66,'full painted label fits before texture wrap');
  }
});

test('crossing north and the texture seam moves the card continuously without uploads',t=>{
  const {instrument}=compass(t);
  const {card}=instrument;
  const version=card.version;
  const index=degrees=>{
    instrument.setHeading(degrees);
    card.updateMatrix();
    return card.transformUv(new Vector2(.5,.5)).x;
  };
  for(let i=0;i<360;i++){
    const delta=(index((i+1)%360)-index(i)+1)%1;
    assert.ok(Math.abs(delta-1/360)<1e-10);
  }
  assert.equal(card.version,version);
  assert.equal(instrument.children.length,3);
});
