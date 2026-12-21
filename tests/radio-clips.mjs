import assert from 'node:assert/strict';
import test from 'node:test';
import {prepareRadio,RadioChatter} from '../src/audio/RadioChatter.ts';

const clips={
  cover:[[7,.2]],attack:[[7.2,.2]],regroup:[[7.4,.2]],defend:[[7.6,.2]],auto:[[7.8,.2]],
  patrol:[[0,1]],tracking:[[1,.5]],hit:[[2,1],[3,1]],six:[[4,.5]],kill:[[5,1]],loss:[[6,1]],
};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function rig(t,failure){
  const heard=[],master={};
  const ctx={
    currentTime:0,state:'running',
    createGain(){return {gain:{},connect(dest){assert.equal(dest,master);}};},
    async decodeAudioData(data){
      if(failure==='decode')throw Error('unsupported codec');
      assert.equal(data.byteLength,4);
      return {duration:8};
    },
    createBufferSource(){return {
      connect(bus){this.bus=bus;},
      disconnect(){this.bus=null;},
      stop(){this.stopped=true;},
      start(time,start,duration){heard.push({source:this,start,duration,gain:this.bus.gain.value});},
    };},
  };
  const fetch=t.mock.method(globalThis,'fetch',async()=>{
    if(failure==='network')throw Error('unavailable');
    return new Response(new Uint8Array(4),{status:failure==='http'?404:200});
  });
  await prepareRadio('pilots.mp3',clips);
  fetch.mock.mockImplementation(()=>{throw Error('unexpected in-flight fetch');});
  const radio=new RadioChatter(ctx,master);
  const tick=(time,event,volume)=>{ctx.currentTime=time;radio.update(event,volume);};
  return {tick,heard,radio};
}

test('Queued calls respect priority, non-repeating variants and cooldowns offline',async t=>{
  const {tick,heard}=await rig(t);
  tick(0,'tracking');
  tick(.1,'kill');
  await flush();
  tick(.2);
  assert.deepEqual(heard.map(h=>h.start),[5]);
  tick(1,'hit');
  heard[0].source.onended();
  tick(1.8);
  assert.equal(heard.length,1);
  tick(2.2);
  assert.equal(heard[1].duration,1);
  heard[1].source.onended();
  tick(5,'hit');
  assert.equal(heard.length,2);
  tick(13,'hit');
  assert.equal(heard[1].start+heard[2].start,5);
});

test('Patrol calls are quieter than alerts and mute or live crew cancels buffered calls',async t=>{
  const {tick,heard,radio}=await rig(t);
  await flush();
  tick(0);
  tick(9);
  assert.equal(heard[0].start,0);
  assert.equal(heard[0].gain,.65);
  tick(9.1,'hit');
  radio.stop();
  assert.ok(heard[0].source.stopped);
  assert.equal(heard[0].source.bus,null);
  tick(9.2);
  assert.equal(heard.length,1);
  tick(9.3,'six',.5);
  assert.equal(heard[1].gain,1);
  tick(9.4,undefined,0);
  assert.ok(heard[1].source.stopped);
});

for(const failure of ['network','http','decode']){
  test('No voice or static after '+failure+' failure',async t=>{
    const {tick,heard}=await rig(t,failure);
    await flush();
    tick(0,'six');
    tick(20);
    assert.equal(heard.length,0);
  });
}

test('Only the latest squad acknowledgement plays within two seconds and a hit takes priority',async t=>{
  const {tick,heard}=await rig(t);
  await flush();
  tick(0,'tracking');
  tick(.1,'cover');
  tick(.2,'attack');
  heard[0].source.onended();
  tick(1.4);
  assert.equal(heard[1].start,7.2);
  tick(1.5,'defend');
  tick(1.6,'hit');
  tick(1.7,'auto');
  heard[1].source.onended();
  tick(2.9);
  assert.ok([2,3].includes(heard[2].start));
  tick(3,'regroup');
  heard[2].source.onended();
  tick(5.1);
  assert.equal(heard.length,3);
});
