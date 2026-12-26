import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {alpineGround,loadQueenstown} from '../src/world/Queenstown.ts';
import {rescueGround,setQueenstownGround,setTasmanGround} from '../server/rescue-ground.mjs';

test('Queenstown referee matches the flight grid and both triangle interiors across the chart',async t=>{
  // Load the real client raster without instantiating the Three scene.
  globalThis.document={baseURI:'https://example.invalid/'};
  t.after(()=>{delete globalThis.document;});
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url.pathname,'/queenstown.bin');
    return new Response(readFileSync(new URL('../public/queenstown.bin',import.meta.url)));
  });
  await loadQueenstown();
  const height=alpineGround.height;
  function compare(x,z){
    assert.equal(rescueGround('queenstown',x,z),height(x,z)??-10);
  }
  for(let z=-40000;z<24000;z+=80)for(let x=-24000;x<24000;x+=80){
    compare(x,z);
    if(x%640===0 && z%640===0){
      compare(x+11,z+25);
      compare(x+19,z+61);
      compare(x+48,z+67);
    }
  }
  assert.equal(rescueGround('queenstown',0,0),47);
  assert.equal(rescueGround('queenstown',-3200,1200),-10);
  assert.ok(rescueGround('queenstown',5440,5600)>1800);
  assert.equal(rescueGround('queenstown',24000,0),-10);
  assert.equal(rescueGround('queenstown',0,-40001),-10);
});

test('Simultaneous Tasman and Queenstown rooms keep separate airport, lake and sea samples',()=>{
  assert.equal(rescueGround('lagoon',0,0),-10);
  for(let offset=-80;offset<=80;offset+=5){
    assert.equal(rescueGround('tasman',offset,0),11);
    assert.equal(rescueGround('queenstown',offset,0),47);
    assert.equal(rescueGround('queenstown',-3200,1200+offset),-10);
    assert.ok(rescueGround('tasman',-3200,1200+offset)>0);
    assert.ok(rescueGround('queenstown',4000+offset,0)>0);
    assert.equal(rescueGround('tasman',4000+offset,0),-10);
  }
});

test('Registering or clearing a local terrain provider leaves the other region intact',t=>{
  t.after(()=>{
    setTasmanGround(undefined);
    setQueenstownGround(undefined);
  });
  setTasmanGround({height:(x,z)=>100+x-z});
  setQueenstownGround({height:(x,z)=>z<0?null:200+x+z});
  assert.equal(rescueGround('tasman',10,30),80);
  assert.equal(rescueGround('queenstown',10,30),240);
  assert.equal(rescueGround('queenstown',10,-30),-10);
  setQueenstownGround(undefined);
  assert.equal(rescueGround('queenstown',0,0),47);
  assert.equal(rescueGround('tasman',10,30),80);
  setQueenstownGround({height:()=>111});
  setTasmanGround(undefined);
  assert.equal(rescueGround('tasman',0,0),11);
  assert.equal(rescueGround('queenstown',0,0),111);
});
