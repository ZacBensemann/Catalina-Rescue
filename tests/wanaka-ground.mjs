import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadWanaka,wanakaGround} from '../src/world/Wanaka.ts';
import {wanakaGrid,wanakaHeight,haweaLevel} from '../src/world/WanakaGrid.ts';
import {rescueGround,rescueWaterLevel,setWanakaGround} from '../server/rescue-ground.mjs';

test('Wānaka referee, local arena and flight triangles agree over both lakes and dry valleys',async t=>{
  const bytes=readFileSync(new URL('../public/wanaka.bin',import.meta.url));
  const grid=wanakaGrid(new Int16Array(bytes.buffer,bytes.byteOffset,bytes.length/2));
  globalThis.document={baseURI:'https://example.invalid/'};
  t.after(()=>{delete globalThis.document;setWanakaGround(undefined);});
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url.pathname,'/wanaka.bin');
    return new Response(bytes);
  });
  await loadWanaka();
  function compare(x,z){
    const water=haweaLevel(grid,x,z);
    const floor=wanakaHeight(grid,x,z)??(water||null);
    assert.equal(wanakaGround.height(x,z),floor);
    assert.equal(wanakaGround.waterLevel(x,z),water);
    assert.equal(rescueGround('wanaka',x,z),floor??-10);
    assert.equal(rescueWaterLevel('wanaka',x,z),water);
  }
  for(let z=-40000;z<24000;z+=80)for(let x=-24000;x<24000;x+=80){
    compare(x,z);
    if(x%640===0 && z%640===0){
      compare(x+16,z+24);
      compare(x+32,z+48);
      compare(x+54,z+60);
    }
  }
  for(const world of [undefined,wanakaGround]){
    setWanakaGround(world);
    for(const [x,z,floor,water] of [[0,0,71,0],[2400,-24000,65,65],[-8000,-25600,-10,0],
      [-24000,-9200,65,0],[24000,0,-10,0]]){
      assert.equal(rescueGround('wanaka',x,z),floor);
      assert.equal(rescueWaterLevel('wanaka',x,z),water);
    }
  }
});

test('Injected Wānaka ground stays independent of other rooms and resets to real terrain',t=>{
  t.after(()=>setWanakaGround(undefined));
  setWanakaGround({height:()=>65,waterLevel:()=>65});
  assert.equal(rescueGround('wanaka',0,0),65);
  assert.equal(rescueWaterLevel('wanaka',0,0),65);
  assert.equal(rescueGround('queenstown',0,0),47);
  assert.equal(rescueWaterLevel('queenstown',0,0),0);
  assert.equal(rescueWaterLevel('lagoon',0,0),0);
  setWanakaGround(undefined);
  assert.equal(rescueGround('wanaka',0,0),71);
  assert.equal(rescueWaterLevel('wanaka',0,0),0);
});
