import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareScore,SampledScore} from '../src/audio/SampledScore.ts';

const flush=()=>new Promise(resolve=>setImmediate(resolve));
const bytes=()=>new Response(new Uint8Array([1,2,3,4]));
function rig(){
  const active=new Set(), levels=[], buffers=[];
  const ctx={
    currentTime:5,state:'running',
    async decodeAudioData(input){
      assert.equal(input.byteLength,4);
      // Web Audio detaches its compressed input.
      structuredClone(input,{transfer:[input]});
      const data=new Float32Array(1000).fill(1);
      const output={length:data.length,sampleRate:48000,numberOfChannels:1,getChannelData:()=>data};
      buffers.push(output);
      return output;
    },
    createBufferSource(){
      return {
        connect(node){this.bus=node;},
        disconnect(){this.disconnected=true;active.delete(this);},
        start(){active.add(this);},
        stop(time){this.end=time;}
      };
    },
    createGain(){
      return {
        connect(output){this.output=output;},
        disconnect(){this.output=null;},
        gain:{
          setTargetAtTime(level,time,constant){levels.push([level,time,constant]);},
          cancelAndHoldAtTime(t){this.held=t;},
          linearRampToValueAtTime(level,t){this.ramp=[level,t];}
        }
      };
    }
  };
  return {ctx,active,levels,buffers};
}

test('Lobby warmup fetches once, decodes on demand and survives offline play across contexts',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>bytes());
  const a=rig(),b=rig();
  const url='action.mp3';
  assert.deepEqual(await Promise.all([prepareScore(url),prepareScore(url)]),[true,true]);
  assert.equal(a.buffers.length,0);
  fetch.mock.mockImplementation(()=>{throw Error('offline');});
  for(const ctx of [a.ctx,a.ctx,b.ctx]){
    const score=new SampledScore(ctx,{},url);
    assert.equal(score.update(),false);
  }
  await flush();
  assert.equal(fetch.mock.callCount(),1);
  assert.equal(a.buffers.length,1);
  assert.equal(b.buffers.length,1);
});

test('Stopping while warmup is pending never starts a late track',async t=>{
  let resolve;
  const fetch=t.mock.method(globalThis,'fetch',()=>new Promise(r=>resolve=r));
  const {ctx,active}=rig();
  const url='delayed.mp3';
  const warmed=prepareScore(url);
  const score=new SampledScore(ctx,{},url);
  for(let i=0;i<120;i++)assert.equal(score.update(),false);
  await flush();
  score.stop();
  resolve(bytes());
  assert.equal(await warmed,true);
  await flush();
  assert.equal(score.ready,true);
  assert.equal(active.size,0);
  assert.equal(fetch.mock.callCount(),1);
  assert.equal(score.update(),true);
  const [source]=active;
  assert.ok(source.loop);
  const pcm=source.buffer.getChannelData(0);
  assert.deepEqual([pcm[0],pcm[500],pcm.at(-1)],[0,1,0]);
});

test('Repeated quick restarts retire old voices, duck once per change and disconnect after fade',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>bytes());
  const {ctx,active,levels,buffers}=rig();
  const score=new SampledScore(ctx,{},'lobby.mp3');
  score.update();
  await flush();
  score.update();
  score.update(true);
  score.update(true);
  score.update(false);
  assert.deepEqual(levels,[[.2,5,.15],[.048,5,.06],[.2,5,.45]]);
  for(let i=0;i<20;i++){
    const [previous]=active;
    score.stop(1.45);
    score.stop(.2);
    assert.deepEqual(previous.bus.gain.ramp,[0,6.45]);
    assert.equal(previous.end,6.45);
    assert.equal(score.update(),true);
    assert.equal(active.size,1);
    assert.ok(previous.disconnected && !previous.bus.output);
  }
  assert.equal(fetch.mock.callCount(),1);
  assert.equal(buffers.length,1);
  const [last]=active;
  score.stop();
  last.onended();
  assert.equal(active.size,0);
  assert.equal(last.bus.output,null);
  score.update();
  score.stop(0);
  assert.equal(active.size,0);
});

test('Warmup retries at launch, while permanent fetch and decode failures permit fallback without retry loops',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:404}));
  assert.equal(await prepareScore('retry.mp3'),false);
  const {ctx}=rig();
  const score=new SampledScore(ctx,{},'retry.mp3');
  score.update();
  await flush();
  assert.equal(score.failed,true);
  for(let i=0;i<60;i++)assert.equal(score.update(),false);
  assert.equal(fetch.mock.callCount(),2);
  fetch.mock.mockImplementation(async()=>bytes());
  ctx.decodeAudioData=async()=>{throw Error('unsupported codec');};
  const invalid=new SampledScore(ctx,{},'unsupported.mp3');
  invalid.update();
  await flush();
  assert.ok(invalid.failed && !invalid.ready);
  assert.equal(fetch.mock.callCount(),3);
});
