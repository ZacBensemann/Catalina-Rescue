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

test('game volume defaults to full and saved volume applies before the first user gesture',()=>{
  const previous=globalThis.window;
  try {
    globalThis.window={AudioContext:class {
      sampleRate=8000;
      createBuffer(){return {getChannelData:()=>new Float32Array(0)};}
      createGain(){return {gain:{},connect(){}};}
    }};
    for(const [volume,muted,expected] of [[undefined,false,.38],[50,false,.19],[25,true,0],[0,false,0]]){
      const engine=new SoundEngine();
      for(const setup of ['setupTwinRadialEngines','setupWindAndBuffet','setupStallWarningHorn',
        'setupTropicalRain','setupWaterPlaning','setupWinchHum'])engine[setup]=()=>{};
      if(volume!==undefined)engine.setVolume(volume);
      if(muted)engine.setMuted(true);
      engine.init();
      assert.equal(engine.masterGain.gain.value,expected);
    }
  } finally {
    if(previous===undefined)delete globalThis.window;
    else globalThis.window=previous;
  }
});

test('mute reports only changes and restores the latest selected game volume',()=>{
  const {engine,master}=rig(),changes=[];
  engine.onMuteChange=muted=>changes.push(muted);
  engine.setMuted(false);
  engine.setVolume(50);
  assert.equal(master.gain.target,.19);
  engine.setMuted(true);
  engine.setMuted(true);
  engine.setVolume(25);
  assert.equal(master.gain.target,0);
  engine.toggleMute();
  assert.equal(master.gain.target,.095);
  engine.setVolume(0);
  assert.equal(master.gain.target,0);
  engine.setVolume(100);
  assert.equal(master.gain.target,.38);
  assert.deepEqual(changes,[true,false]);
});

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
  assert.equal(waves.length,4);
  assert.ok(active.size>0);
  engine.setMusicEnabled(false);tick(.2);
  assert.ok(!engine.isMuted() && !active.size);
  engine.setMusicEnabled(true);tick();
  assert.ok(active.size);
  engine.init(false);tick(.2);
  assert.equal(active.size,0);
});

test('the horn quotes First Light over the first two bars',()=>{
  const {engine,tick,active,waves}=rig();
  engine.init(true);tick();
  const call=()=>[...active].filter(v=>v.wave===waves[1])
    .map(v=>Math.round(69+12*Math.log2(v.frequency.initial/(440*.994))));
  assert.deepEqual(call(),[57,62]);
  tick(1.875);
  assert.deepEqual(call().slice(-2),[65,64]);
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
  assert.equal(heard.size,4);
  assert.equal(waves.length,4);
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

import {RadioEvents} from '../src/game/RadioEvents.ts';
import {startEngine} from '../src/audio/EngineStart.ts';

test('Radio calls track confirmed events, ignore enemy losses and do not repeat steady threats',()=>{
  const events=new RadioEvents(), pos={x:0,y:0,z:0}, fwd={...pos,z:1};
  const own={team:1,id:'pilot',hp:100,kills:0}, ally={team:1,id:'ally',deaths:0}, enemy={team:2,id:'enemy',deaths:0};
  const arena={own,state:{rows:[own,ally,enemy]}};
  const tick=(rear=false,targets=[])=>events.update(arena,0,0,rear,targets,pos,fwd);
  assert.equal(tick(),undefined);
  enemy.deaths++;
  assert.equal(tick(),undefined);
  own.hp--;
  assert.equal(tick(),'hit');
  assert.equal(tick(true),'six');
  assert.equal(tick(true),undefined);
  ally.deaths++;
  assert.equal(tick(),'loss');
  own.kills++;
  assert.equal(tick(),'kill');
  const target={...pos,z:200,distance:200,hpRatio:1,inFront:true,kind:'fighter'};
  assert.equal(tick(false,[target]),'tracking');
  assert.equal(tick(false,[target]),undefined);
});

test('Starter cue lasts 1.8 seconds, has headroom and releases once on cancellation',()=>{
  let released=0;
  const source={connect(){},start(){},stop(){},disconnect(){released++;}};
  const ctx={createBuffer:(_,n,rate)=>({samples:new Float32Array(n),rate,getChannelData(){return this.samples;}}),
    createBufferSource:()=>source};
  const cancel=startEngine(ctx,{});
  const {samples,rate}=source.buffer;
  assert.equal(samples.length/rate,1.8);
  const peak=samples.reduce((p,s)=>Math.max(p,Math.abs(s)),0);
  assert.ok(peak>.1 && peak<1);
  cancel();
  cancel();
  assert.equal(released,1);
});
