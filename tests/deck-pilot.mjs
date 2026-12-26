import assert from 'node:assert/strict';
import test from 'node:test';
import {deckAssist} from '../src/game/DeckAssist.ts';
import {DeckQualification} from '../src/game/DeckQualification.ts';
import {AirframeContacts} from '../src/physics/AirframeContacts.ts';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {WeatherSystem} from '../src/physics/WeatherSystem.ts';
import {computeAircraftStats} from '../src/types.ts';
import {terrain} from './nature-world.mjs';

const stats=landStats('corsair',computeAircraftStats({airframe:'rescue'}));
const clamp=(x,limit=1)=>Math.max(-limit,Math.min(limit,x));

// Closed-loop test pilot. Hold each stick command between pilot samples.
// No position, velocity, attitude, phase or timer changes after spawning.
function fly(f,h,wind){
  const input={pitch:0,roll:0,yaw:0,flaps:1,trimPitch:0,throttleDelta:0,
    throttle:0,useAbsoluteThrottle:true};
  const v=f.velocity,w=f.angularVelocity;
  if(h.phase==='approach'){
    // Track the moving deck's 3.5 degree glide path at about 101 kt IAS.
    const speed=Math.hypot(v.x-wind.x,v.z-wind.z);
    const target=clamp((v.z+7)*.061-h.glide*.5,4.5);
    const cross=clamp(-h.line*.4,4)-v.x;
    input.throttle=Math.max(0,clamp(.29+(52-speed)*.08));
    input.pitch=clamp(.085*(target-v.y)-w.x*.48+.01,.45);
    input.roll=clamp((clamp(cross*3,12)-f.telemetry.bankDeg)*.04+w.z*.36);
    // Straighten the nose as the wheels cross the stern in a crosswind.
    const slip=h.distance<85?v.dot(f.getRightVector()):0;
    input.yaw=clamp(cross*.056+w.y*.35+slip*.07,.55);
  }else if(h.phase==='ready'||h.phase==='launch'){
    input.throttle=1;
    input.flaps=.5;
    if(!f.grounded){
      input.pitch=clamp((10-v.y)*.05-w.x*.3,.3);
      f.toggleGear(false);
    }
  }
  return input;
}

function qualify(t,world,weather,hz,controlHz,assisted=false){
  const map=world.map,contacts=new AirframeContacts();
  const f=new FlightDynamics(),p=f.position,deck=new DeckQualification(f,map);
  const sky=new WeatherSystem(weather),dt=1/hz;
  const phases=[],started=p.clone();
  assert.equal(f.gearState,'DOWN');
  assert.ok(!f.grounded && p.y>60);
  let input,wire,service;
  for(let i=0;i<hz*65;i++){
    const time=i*dt,h=deck.hud;
    if(phases.at(-1)!==h.phase){
      phases.push(h.phase);
      t.diagnostic(time.toFixed(1)+'s '+h.phase+' '+h.hint);
      if(h.phase==='service')service=time;
      if(h.phase==='ready'){
        assert.ok(time-service>=8-dt && f.grounded && f.wheelBrake);
        assert.ok(Math.abs(p.z-h.shipZ-105)<.1);
      }
    }
    if(h.phase==='success'||h.phase==='failed'||h.phase==='bolter')break;
    if(h.phase==='arrest')wire=h.wire;
    // Enter the dynamic cycle as the front builds. Starting at zero would
    // give this short final the same conditions as a clear afternoon.
    const environmentTime=time+(weather==='dynamic'?28:0);
    const state=sky.update(dt,environmentTime,p),wind=sky.getWindAt(p,environmentTime,world.islands);
    const wave=world.getWaveHeight(p.x,p.z,environmentTime,state.seaState);
    const normal=world.getWaveNormal(p.x,p.z,environmentTime,state.seaState);
    if(i%(hz/controlHz)===0){
      input=assisted && h.phase==='approach'
        ? {pitch:0,roll:0,yaw:0,flaps:1,trimPitch:0,throttleDelta:0,useAbsoluteThrottle:true,throttle:.27}
        : fly(f,h,wind);
    }
    contacts.begin(p,f.quaternion);
    const controls=assisted?deckAssist(f,h,input):input;
    const hit=deck.step(dt,controls,stats,state,wind,wave,normal,-10);
    const impact=deck.impactReason || contacts.check(p,f.quaternion,world,environmentTime,state.seaState,[],'corsair');
    if(impact || hit.terrainDamage || f.telemetry.isOnWater)
      assert.fail(JSON.stringify({time,impact,hud:deck.hud,p,v:f.velocity}));
  }
  assert.deepEqual(phases,['approach','arrest','service','ready','launch','success']);
  assert.ok(wire>0 && deck.hud.score>0);
  assert.ok(!f.grounded && p.y>=55 && started.z-p.z>900 && p.z<deck.hud.shipZ-135);
  assert.equal(f.gearState,'UP');
}

for(const [map,weather,hz,controlHz] of [
  ['lagoon','golden_clear',20,5],['spires','golden_clear',60,10],
  ['coral','dynamic',120,10],['reach','tropical_squall',60,5],
  ['fjord','dynamic',30,5],['rift','golden_clear',60,20]
])test(map+' carrier qualification in '+weather+' at '+hz+' Hz with '+controlHz+' Hz controls',t=>{
  qualify(t,terrain(map),weather,hz,controlHz);
});

for(const weather of ['golden_clear','dynamic','tropical_squall'])test('Throttle-only assisted final in '+weather,t=>{
  qualify(t,terrain('lagoon'),weather,60,5,true);
});

test('Deck assist yields each axis to the stick and leaves engine and flap controls alone',()=>{
  const f=new FlightDynamics(),deck=new DeckQualification(f,'lagoon');
  const h={...deck.hud,line:3,glide:4};
  const input={pitch:0,roll:0,yaw:0,flaps:.5,trimPitch:.02,throttleDelta:-.2,useAbsoluteThrottle:true,throttle:.36};
  const guided=deckAssist(f,h,input);
  for(const axis of ['pitch','roll','yaw']){
    assert.notEqual(guided[axis],0);
    for(const raw of [-1,-.5,.5,1]){
      const override=deckAssist(f,h,{...input,[axis]:raw});
      assert.deepEqual(override,{...guided,[axis]:raw});
    }
    const partial=deckAssist(f,h,{...input,[axis]:.25});
    assert.equal(partial[axis],.25+guided[axis]*.5);
  }
  for(const field of ['flaps','trimPitch','throttleDelta','useAbsoluteThrottle','throttle'])
    assert.equal(guided[field],input[field]);
  for(const phase of ['bolter','arrest','service','ready','launch','success','failed'])
    assert.deepEqual(deckAssist(f,{...h,phase},input),input);
});
