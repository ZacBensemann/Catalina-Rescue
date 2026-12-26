import test from 'node:test';
import assert from 'node:assert/strict';
import {arrange,keys,overlap,readLayout,position,orientation} from '../src/input/TouchLayout.ts';

function inspect(layout,w,h){
  const boxes=arrange(layout,w,h);
  const seen=[];
  for(const key of keys){
    const box=boxes[key];
    assert.ok(box.x>=0 && box.y>=0 && box.x+box.w<=w && box.y+box.h<=h,key+' fits');
    assert.ok(box.w>=42 && box.h>=42,key+' keeps a useful target');
    for(const other of seen)assert.ok(!overlap(box,other),key+' leaves room for each previous control');
    seen.push(box);
  }
  return boxes;
}

test('Touch placement survives typical phone layouts and overlapping saves',()=>{
  for(const [w,h] of [[899,337],[724,230],[624,213],[552,189],[304,459],[396,737],[1200,725]]){
    const boxes=inspect({},w,h);
    const stored=Object.fromEntries(keys.map(k=>[k,position(boxes[k],w,h)]));
    assert.deepEqual(inspect(stored,w,h),boxes);
    inspect(Object.fromEntries(keys.map(k=>[k,{x:1,y:1,size:150,opacity:100}])),w,h);
  }
});
test('Touch placement validates storage and keeps orientation separate',()=>{
  assert.equal(orientation(740,320),'landscape');
  assert.equal(orientation(320,740),'portrait');
  assert.deepEqual(readLayout(null),{});
  assert.deepEqual(readLayout({add:{x:NaN,y:0,size:70,opacity:0},flaps:{x:5,y:-1,size:200,opacity:0},other:1}),
    {flaps:{x:1,y:0,size:150,opacity:35}});
});
test('Stick can swap sides without moving the power pad and sticks to the selected edge',()=>{
  const w=800,h=320,layout={stick:{x:0,y:0,size:100,opacity:100}};
  const boxes=arrange(layout,w,h,'stick');
  assert.equal(boxes.stick.x,0);
  assert.equal(boxes.stick.y,0);
  assert.deepEqual(boxes.reduce,arrange({},w,h).reduce);
  assert.equal(arrange(layout,899,337).stick.x,0);
});
