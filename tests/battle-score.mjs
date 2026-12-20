import assert from 'node:assert/strict';
import test from 'node:test';
import {SoundEngine} from '../src/audio/SoundEngine.ts';

function rig(){
  const engine=new SoundEngine(),active=new Set(),waves=[];
  const param=()=>({
    setTargetAtTime(value){this.target=value;},
    setValueAtTime(value,time){this.initial=value;this.last=time;},
    linearRampToValueAtTime(value,time){
      assert.ok(Number.isFinite(value) && time>this.last);
      this.last=time;
    },
    exponentialRampToValueAtTime(value,time){
      assert.ok(value>0);
      this.linearRampToValueAtTime(value,time);
    },
  });
  const node=()=>({
    gain:param(),frequency:param(),
    connect(out){this.output=out;return out;},
    disconnect(){this.output=null;},
    setPeriodicWave(wave){this.wave=wave;},
    start(at){assert.ok(at>=ctx.currentTime);this.at=at;active.add(this);},
    stop(end){this.end=end;},
  });
  const ctx={
    state:'running',currentTime:0,createGain:node,createOscillator:node,
    createPeriodicWave(real,imag){
      assert.equal(real.length,imag.length);
      assert.equal(imag[0],0);
      waves.push(imag);
      return imag;
    },
  };
  const master=node();
  Object.assign(engine,{ctx,masterGain:master,initialized:true});
  const tick=(dt=0,stall=false)=>{
    ctx.currentTime+=dt;
    for(const osc of active)if(osc.end<=ctx.currentTime){
      const gain=osc.output;
      osc.onended();
      assert.ok(!osc.output && !gain.output);
      active.delete(osc);
    }
    engine.updateContinuous(.85,false,.7,0,false,stall);
  };
  return {engine,ctx,master,active,waves,tick};
}

test('music is lazy and only active for an enabled, audible dogfight',()=>{
  const {engine,ctx,tick,waves,active}=rig();
  engine.init();tick();
  engine.setMusicEnabled(false);
  engine.init(true);tick();
  engine.setMuted(true);
  engine.setMusicEnabled(true);tick();
  ctx.state='suspended';tick();
  assert.equal(waves.length,0);
  ctx.state='running';engine.setMuted(false);tick();
  assert.equal(waves.length,3);
  assert.ok(active.size>0);
  engine.setMusicEnabled(false);tick(.2);
  assert.ok(!engine.isMuted() && !active.size);
  engine.setMusicEnabled(true);tick();
  assert.ok(active.size);
  engine.init(false);tick(.2);
  assert.equal(active.size,0);
});

test('a full loop stays bounded, schedules against audio time and ducks under the stall horn',()=>{
  const {engine,tick,active,waves,master}=rig();
  engine.init(true);tick();
  const first=[...active][0],bus=first.output.output;
  assert.equal(bus.output,master);
  assert.equal(bus.gain.target,1);
  tick(0,true);
  assert.ok(bus.gain.target>0 && bus.gain.target<=.25);
  tick();
  assert.equal(bus.gain.target,1);
  const heard=new Set();
  for(let i=0;i<3600;i++){
    tick(1/60);
    assert.ok(active.size>0 && active.size<=13);
    for(const osc of active){
      heard.add(osc.wave);
      assert.ok(osc.frequency.initial>0 && osc.end>osc.at);
    }
  }
  assert.equal(heard.size,3);
  assert.equal(waves.length,3);
  assert.ok([...active].some(osc=>osc.frequency.initial===first.frequency.initial &&
    Math.abs(osc.at-first.at-60)<1e-6));
  tick(15);
  assert.ok(active.size<=8);
});

test('pause and mute cancel future notes without old callbacks interrupting a resumed flight',()=>{
  const {engine,tick,active}=rig();
  engine.init(true);tick();
  const old=[...active],bus=old[0].output.output;
  engine.stopContinuous();
  assert.equal(bus.gain.target,0);
  assert.ok(old.every(osc=>osc.end<=.13));
  tick(.03);
  const resumed=[...active].find(note=>!old.includes(note)).output.output;
  tick(.13);
  assert.equal(bus.output,null);
  assert.ok(resumed.output && active.size>0);
  engine.toggleMute();tick(.2);
  assert.equal(resumed.output,null);
  assert.equal(active.size,0);
});
