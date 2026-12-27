import test from 'node:test';
import assert from 'node:assert/strict';
import {makeRange} from '../src/world/MissionRange.ts';

// Hold the underlying rock constant so the manoeuvre alone determines
// which shoulder rises. Reverse the pilot's track over the same ground.
const terrain=()=>.38;
const route=(maneuver,dir)=>[{x:0,z:1300*dir},{x:0,z:0,maneuver},{x:0,z:-1300*dir}];

test('the turn exterior rises and climbing and diving passes expose opposite shoulders',()=>{
  for(const dir of [1,-1])for(const maneuver of ['left','right','climb','dive']){
    const {geo,grid}=makeRange('rift',route(maneuver,dir),false,terrain);
    const {pos,size,segs}=grid;
    assert.equal(pos,geo.attributes.position,'collision uses the rendered terrain vertices');
    const wall=[0,0],pitch=[0,0];
    let steep=0;
    for(let i=0;i<pos.count;i++){
      const right=pos.getX(i)*dir,along=-pos.getZ(i)*dir,h=pos.getY(i);
      if(Math.abs(along)>350)continue;
      if(Math.abs(right)<=224+Math.SQRT2*size/segs)assert.equal(h,-14);
      if(Math.abs(right)<400||Math.abs(right)>690)continue;
      wall[Number(right>0)]+=h;
      pitch[Number(along>0)]+=h;
      if(h>200 && geo.attributes.normal.getY(i)<.48)steep++;
    }
    assert.ok(steep>12,maneuver+' has exposed cliff faces on the pass');
    assert.ok(Math.min(...wall)>10000,maneuver+' has two flanks');
    if(maneuver==='left')assert.ok(wall[1]>wall[0]*1.3);
    if(maneuver==='right')assert.ok(wall[0]>wall[1]*1.3);
    if(maneuver==='climb')assert.ok(pitch[1]>pitch[0]*1.1);
    if(maneuver==='dive')assert.ok(pitch[0]>pitch[1]*1.1);
    geo.dispose();
  }
});

test('storm transects ignore canyon manoeuvre data completely',()=>{
  const a=makeRange('reach',route(undefined,1),true,terrain);
  const b=makeRange('reach',route('climb',1),true,terrain);
  for(const name of ['position','normal','color'])assert.deepEqual(a.geo.attributes[name].array,b.geo.attributes[name].array);
  assert.deepEqual(a.geo.index.array,b.geo.index.array);
  assert.deepEqual(a.crowns,b.crowns);
  a.geo.dispose();b.geo.dispose();
});
