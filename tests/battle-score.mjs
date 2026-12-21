import assert from 'node:assert/strict';
import test from 'node:test';
import {SoundEngine} from '../src/audio/SoundEngine.ts';

import {BattlePlaylist} from '../src/audio/BattlePlaylist.ts';

const flush=()=>new Promise(resolve=>setImmediate(resolve));

function rig(){
  const engine=new SoundEngine(), active=new Set(), starts=[], levels=[];
  const gain=()=>({
    value:1,
    setTargetAtTime(value,time){this.target=value;levels.push({value,time});},
    cancelAndHoldAtTime(){},
    cancelScheduledValues(){},
    setValueAtTime(value){this.value=value;},
    linearRampToValueAtTime(value,time){this.ramp=[value,time];},
  });
  const node=()=>({
    gain:gain(),
    connect(out){this.output=out;return out;},
    disconnect(){this.output=null;active.delete(this);},
  });
  const ctx={
    state:'running',currentTime:0,createGain:node,
    createOscillator(){assert.fail('Unexpected synthesized music');},
    createPeriodicWave(){assert.fail('Unexpected fallback wave');},
    createBufferSource(){
      return {
        ...node(),
        start(at=ctx.currentTime,offset=0){
          this.offset=offset;
          assert.ok(this.buffer);
          this.at=at||ctx.currentTime;
          this.end=this.loop?Infinity:this.at+this.buffer.length/this.buffer.sampleRate;
          active.add(this);
          starts.push(this);
        },
        stop(at=ctx.currentTime){this.end=at;},
      };
    },
    async decodeAudioData(bytes){
      const id=new Uint8Array(bytes)[0];
      if(id===255)throw Error('unsupported audio');
      const pcm=new Float32Array(24000).fill(.5);
      return {id,length:pcm.length,sampleRate:1000,duration:24,numberOfChannels:1,getChannelData:()=>pcm};
    },
  };
  const master=node();
  Object.assign(engine,{ctx,masterGain:master,initialized:true});
  const advance=(dt=0)=>{
    ctx.currentTime+=dt;
    for(const source of active)if(source.end<=ctx.currentTime){
      source.onended?.();
      assert.equal(source.output,null,'a finished voice must disconnect');
    }
  };
  const tick=(dt=0,stall=false)=>{
    advance(dt);
    engine.updateContinuous(.85,false,.7,0,false,stall);
  };
  return {engine,ctx,master,active,starts,levels,tick,advance};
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

test('Music is lazy and mute, settings and pause stop the real battle playlist',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response(Uint8Array.of(1)));
  const {engine,ctx,tick,active,advance,starts}=rig();
  engine.init();tick();
  engine.setMusicEnabled(false);
  engine.init(true);tick();
  engine.setMuted(true);
  engine.setMusicEnabled(true);tick();
  ctx.state='suspended';tick();
  await flush();
  assert.equal(fetch.mock.callCount(),0);
  ctx.state='running';engine.setMuted(false);tick();
  await flush();
  tick();
  assert.equal(active.size,1);
  for(const stop of [()=>engine.stopContinuous(),()=>engine.setMuted(true),()=>engine.setMusicEnabled(false)]){
    stop();
    advance(.25);
    assert.equal(active.size,0);
    engine.setMuted(false);
    engine.setMusicEnabled(true);
    tick();
    await flush();
    tick();
    assert.equal(active.size,1);
  }
  engine.init(false);tick(.25);
  assert.equal(active.size,0);
  assert.equal(starts.length,4);
});

test('Stall warning ducks the sampled music and pause resumes at the stored position',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response(Uint8Array.of(2)));
  const {engine,tick,levels,starts,advance}=rig();
  engine.init(true);
  tick();
  await flush();
  tick();
  tick(2,true);
  tick(1,true);
  tick(1,false);
  assert.deepEqual(levels.map(p=>p.value),[.2,.048,.2]);
  engine.stopContinuous();
  advance(30);
  tick();
  assert.equal(starts.length,2);
  assert.equal(starts[1].offset,4);
  engine.init(true);
  tick();
  await flush();
  tick();
  assert.equal(starts.at(-1).offset,0);
});

test('Unavailable music stays silent in the actual lobby and dogfight without a synth fallback',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response(Uint8Array.of(255)));
  const {ctx,engine,tick,starts}=rig();
  let failures=0;
  ctx.decodeAudioData=async()=>{failures++;throw Error('unsupported codec');};
  for(let i=0;i<6;i++){engine.lobbyTick();await flush();}
  engine.leaveLobby();
  engine.init(true);
  for(let i=0;i<20;i++){tick();await flush();}
  assert.equal(failures,4,'one unavailable lobby and three unavailable battle tracks');
  assert.equal(starts.length,0);
});

test('Three sampled tracks rotate in order, overlap briefly and prefetch late',async t=>{
  const urls=['alpha.mp3','bravo.mp3','charlie.mp3'];
  const fetch=t.mock.method(globalThis,'fetch',async url=>new Response(Uint8Array.of(urls.indexOf(url)+1)));
  const {ctx,master,advance,active,starts}=rig();
  const playlist=new BattlePlaylist(ctx,master,urls);
  let overlap=false;
  for(let i=0;i<=73*8;i++){
    if(i)advance(.125);
    playlist.update(false);
    await flush();
    if(i===80)assert.equal(fetch.mock.callCount(),1,'avoid early decompression of later tracks');
    assert.ok(active.size<=2,'at most two sources during transitions');
    if(active.size===2)overlap=true;
  }
  assert.ok(overlap);
  assert.deepEqual(starts.map(track=>track.buffer.id),[1,2,3,1]);
  assert.equal(fetch.mock.callCount(),3);
  playlist.stop(true);
  assert.equal(active.size,0);
});

test('Broken tracks skip and total failure is silent without synthesizing replacements',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async url=>url.endsWith('404.mp3')?
    new Response(null,{status:404}):new Response(Uint8Array.of(url.endsWith('bad.mp3')?255:3)));
  const {ctx,master,active,starts}=rig();
  const playlist=new BattlePlaylist(ctx,master,['404.mp3','bad.mp3','valid.mp3']);
  for(let i=0;i<10;i++){playlist.update(false);await flush();}
  assert.deepEqual(starts.map(s=>s.buffer.id),[3]);
  playlist.stop(true);
  const failed=new BattlePlaylist(ctx,master,['fail404.mp3','failbad.mp3']);
  for(let i=0;i<60;i++){failed.update(false);await flush();}
  assert.equal(active.size,0);
  assert.equal(fetch.mock.callCount(),5);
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
