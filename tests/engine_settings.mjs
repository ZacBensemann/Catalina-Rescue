import test from 'node:test';
import assert from 'node:assert/strict';
import {engineSettings,setEngineSettings,propRpmScale} from '../src/game/EngineControls.ts';
import {SoundEngine} from '../src/audio/SoundEngine.ts';

test('invalid saved lever settings cannot engage manual engine control',()=>{
  const ref=engineSettings;
  setEngineSettings({manual:'true',pitch:NaN,cooling:Infinity});
  assert.deepEqual(ref,{manual:false,pitch:1,cooling:.5});
  setEngineSettings({manual:true,pitch:-1,cooling:2});
  assert.deepEqual(ref,{manual:true,pitch:0,cooling:1});
  setEngineSettings();
  assert.deepEqual(ref,{manual:false,pitch:1,cooling:.5});
  assert.equal(ref,engineSettings);
});

test('coarse pitch lowers the engine harmonics without changing volume or reviving a dead radial',()=>{
  const param=()=>({setTargetAtTime(value){this.target=value;}});
  const node=()=>({frequency:param(),gain:param()});
  const sound=new SoundEngine();
  Object.assign(sound,{initialized:true,ctx:{currentTime:2}});
  for(const key of ['propOscPort','propOscStbd','propSubOsc','propFilter','propGain','propChopLfo','portVoice','starboardVoice'])sound[key]=node();
  function rpm(fine){
    sound.updateContinuous(.8,false,.6,0,false,false,0,1,100,0,0,fine);
    return ['propOscPort','propOscStbd','propSubOsc','propChopLfo'].map(k=>sound[k].frequency.target);
  }
  const legacy=rpm(),gain=sound.propGain.gain.target;
  assert.deepEqual(rpm(1),legacy);
  assert.deepEqual(rpm(NaN),legacy);
  assert.equal(propRpmScale(0),.78);
  rpm(0).forEach((freq,i)=>assert.ok(Math.abs(freq-legacy[i]*.78)<1e-8));
  assert.equal(sound.portVoice.gain.target,0);
  assert.equal(sound.propGain.gain.target,gain);
});
