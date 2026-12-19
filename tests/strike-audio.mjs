import test from 'node:test';
import assert from 'node:assert/strict';
import {SoundEngine} from '../src/audio/SoundEngine.ts';

function audioRig(){
  const engine=new SoundEngine(), nodes=[];
  function param(){
    return {setValueAtTime(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(){},setTargetAtTime(){}};
  }
  function node(kind){
    const n={kind,frequency:param(),gain:param(),Q:{},
      connect(to){this.output=to;return to;},
      disconnect(){this.output=null;},
      start(t){this.started=t;},
      stop(t){this.stopped=t;}
    };
    nodes.push(n);
    return n;
  }
  const ctx={currentTime:12,createOscillator:()=>node('tone'),createBufferSource:()=>node('noise'),
    createGain:()=>node('gain'),createBiquadFilter:()=>node('filter')};
  Object.assign(engine,{ctx,masterGain:{gain:param()},noiseBuffer:{},initialized:true});
  return {engine,nodes,ctx};
}

test('Wing strikes stay silent until initialized and allocate nothing while muted',()=>{
  new SoundEngine().playWingStrike();
  const {engine,nodes}=audioRig();
  engine.setMuted(true);
  engine.playWingStrike();
  assert.equal(nodes.length,0);
  engine.setMuted(false);
  engine.playWingStrike();
  assert.ok(nodes.length>0);
});

test('A short wing strike uses cached noise and disconnects both paths independently',()=>{
  const {engine,nodes,ctx}=audioRig();
  engine.playWingStrike();
  const tone=nodes.find(n=>n.kind==='tone'),noise=nodes.find(n=>n.kind==='noise');
  assert.equal(noise.buffer,engine.noiseBuffer);
  assert.equal(tone.output.output,engine.masterGain);
  assert.equal(noise.output.output.output,engine.masterGain);
  assert.ok(tone.stopped<noise.stopped);
  for(const source of [tone,noise]){
    assert.equal(source.started,ctx.currentTime);
    assert.ok(source.stopped>source.started && source.stopped-source.started<.4);
    assert.ok(source.output);
    source.onended();
  }
  assert.ok(nodes.every(n=>n.output===null));
});
