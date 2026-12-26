import test from 'node:test';
import assert from 'node:assert/strict';
import {PhotoEnvironment} from '../src/graphics/PhotoEnvironment.ts';

test('turning the sky off invalidates late fetches, decoded images and queued uploads',async t=>{
  const workers=[],queue=[],signals=[];
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  const globals=['fetch','Worker','requestIdleCallback','cancelIdleCallback'];
  for(const key of globals){
    const before=Object.getOwnPropertyDescriptor(globalThis,key);
    t.after(()=>before?Object.defineProperty(globalThis,key,before):delete globalThis[key]);
  }
  globalThis.Worker=class {
    constructor(){workers.push(this);}
    postMessage(){}
    terminate(){this.stopped=true;}
  };
  globalThis.fetch=async (_,options)=>{
    signals.push(options.signal);
    return {ok:true,arrayBuffer:async()=>new ArrayBuffer(1)};
  };
  globalThis.requestIdleCallback=fn=>queue.push(fn);
  globalThis.cancelIdleCallback=()=>{}; // Race an already dispatched callback.
  let uploaded=0,released=0,ready=0,failed=0;
  const photo=new PhotoEnvironment({
    getContext:()=>({isContextLost:()=>false}),
    initTexture(texture){
      uploaded++;
      assert.equal(texture.flipY,true);
      texture.addEventListener('dispose',()=>released++);
    }
  });
  const enable=()=>photo.enable(()=>ready++,()=>failed++);
  enable();
  photo.dispose();
  await flush();
  assert.ok(signals[0].aborted);
  assert.equal(workers.length,0);
  const packet={data:{data:new Uint16Array(2048*1024*4),reflection:new Uint16Array(1024*512*4)}};
  enable();
  await flush();
  enable();
  await flush();
  assert.ok(workers[0].stopped);
  workers[0].onmessage(packet);
  assert.equal(queue.length,0);
  workers[1].onmessage(packet);
  photo.dispose();
  queue.shift()();
  assert.equal(uploaded,0);
  enable();
  await flush();
  workers[2].onmessage(packet);
  queue.shift()();
  assert.equal(uploaded,1);
  photo.dispose();
  photo.dispose();
  queue.shift()();
  assert.equal(released,1);
  assert.equal(ready+failed,0);
  enable();
  await flush();
  workers[3].onmessage({data:{error:'invalid header'}});
  assert.equal(failed,1);
  assert.ok(workers[3].stopped);
});
