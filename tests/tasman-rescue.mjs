import assert from 'node:assert/strict';
import test from 'node:test';
import {TasmanRescue} from '../src/game/TasmanRescue.ts';

test('An inherited press cannot send SOS, and expiry is final',()=>{
  const rescue=new TasmanRescue();
  assert.deepEqual(rescue.status,{phase:'signal',seconds:30,distance:180,progress:0});
  rescue.step(29.99,true);
  assert.equal(rescue.status.seconds,1);
  rescue.step(.01,true);
  rescue.step(1,false);
  rescue.step(1,true);
  assert.deepEqual(rescue.status,{phase:'lost',seconds:0,distance:180,progress:0});
});

test('A late SOS starts a fresh approach, then a new press guides the pickup',()=>{
  const rescue=new TasmanRescue();
  rescue.step(29.95,false);
  rescue.step(6,true);
  assert.deepEqual(rescue.status,{phase:'approach',seconds:6,distance:110,progress:70/180});
  rescue.step(6,false);
  assert.deepEqual(rescue.status,{phase:'flare',seconds:18,distance:40,progress:140/180});
  rescue.step(17.9,false);
  rescue.step(3,true);
  assert.deepEqual(rescue.status,{phase:'pickup',seconds:3,distance:20,progress:160/180});
  rescue.step(1,false);
  rescue.step(2,true);
  rescue.step(100,false);
  assert.deepEqual(rescue.status,{phase:'saved',seconds:0,distance:0,progress:1});
});

test('Neither holding SOS nor pressing before the flare prompt can complete the pickup',()=>{
  for(const held of [true,false]){
    const rescue=new TasmanRescue();
    rescue.step(.1,false);
    rescue.step(1,true);
    rescue.step(10,held);
    rescue.step(3,true);
    assert.equal(rescue.status.phase,'flare');
    assert.equal(rescue.status.seconds,16);
    rescue.step(16,true);
    assert.deepEqual(rescue.status,{phase:'lost',seconds:0,distance:40,progress:140/180});
  }
});

test('A long frame crosses both the approach and second deadline without a phantom flare',()=>{
  const rescue=new TasmanRescue();
  rescue.step(.1,false);
  rescue.step(35,true);
  assert.equal(rescue.status.phase,'lost');
  assert.equal(rescue.status.distance,40);
});

test('Phase changes and continuous travel agree at different frame rates',()=>{
  for(const hz of [20,30,60,90,120,144]){
    const rescue=new TasmanRescue();
    rescue.step(1/hz,false);
    for(let i=0;i<18*hz;i++){
      const {progress}=rescue.status;
      rescue.step(1/hz,i===0 || i===12*hz);
      assert.ok(rescue.status.progress>=progress && rescue.status.progress<=1);
      if(i+1===12*hz)assert.deepEqual(rescue.status,{phase:'flare',seconds:18,distance:40,progress:140/180});
    }
    assert.equal(rescue.status.phase,'saved');
  }
});

const pilot={id:'wing',name:'Kea',distance:60,speed:12,wet:true};
function flare(){
  const rescue=new TasmanRescue(true);
  rescue.step(.1,false);
  rescue.step(.1,true,{...pilot,distance:400});
  rescue.step(.1,false,{...pilot,distance:100,wet:false,speed:58});
  assert.equal(rescue.status.phase,'flare');
  return rescue;
}

test('A wingman has three minutes after SOS to reach the raft, then the crew must signal again',()=>{
  const r=new TasmanRescue(true);
  assert.deepEqual(r.status,{phase:'signal',seconds:60,human:true,hold:0,distance:99999,progress:0});
  r.step(58,true,pilot);
  assert.equal(r.status.phase,'signal');
  r.step(1,false);
  r.step(.2,true,{...pilot,distance:100.01});
  assert.equal(r.status.phase,'approach');
  assert.equal(r.status.seconds,180);
  r.step(179,true);
  assert.equal(r.status.distance,99999);
  r.step(.1,true,pilot);
  assert.equal(r.status.phase,'flare');
  assert.equal(r.status.seconds,45);
  r.step(2,true,pilot);
  assert.equal(r.status.phase,'flare');
  r.step(.5,false,pilot);
  r.step(.1,true,pilot);
  assert.equal(r.status.phase,'pickup');
  assert.equal(r.status.seconds,90);
  assert.equal(r.status.hold,.1);
  r.step(2.9,false,pilot);
  assert.deepEqual(r.status,{phase:'saved',seconds:0,human:true,hold:3,distance:60,progress:1,rescuerId:'wing',rescuer:'Kea',speedKnots:23});
  r.fallbackToLaunch();
  assert.equal(r.status.phase,'saved');
});

test('Disconnect, excess speed, leaving the sea or moving out of range all interrupt the three-second hold',()=>{
  for(const broken of [undefined,{...pilot,speed:12.1},{...pilot,distance:60.01},
    {...pilot,wet:false},{...pilot,distance:NaN},{...pilot,speed:-1}]){
    const r=flare();
    r.step(2.99,true,pilot);
    r.step(.1,false,broken);
    assert.equal(r.status.hold,0);
    r.step(2,false,pilot);
    assert.equal(r.status.phase,'pickup');
    r.step(1,false,pilot);
    assert.equal(r.status.phase,'saved');
  }
});

test('Different pilots cannot combine short holds',()=>{
  const r=flare();
  r.step(2,true,pilot);
  r.step(2,false,{...pilot,id:'second'});
  assert.equal(r.status.hold,2);
  assert.equal(r.status.phase,'pickup');
});

test('Each human rescue window expires, including when a long frame crosses the pickup deadline',()=>{
  const sos=new TasmanRescue(true),approach=new TasmanRescue(true),guide=flare(),pickup=flare();
  sos.step(60,false);
  approach.step(.1,false);
  approach.step(180,true);
  guide.step(45,false,pilot);
  pickup.step(87.1,true);
  pickup.step(5,false,pilot);
  for(const r of [sos,approach,guide,pickup]){
    r.fallbackToLaunch();
    r.step(4,true,pilot);
    assert.equal(r.status.phase,'lost');
    assert.equal(r.status.hold,0);
    assert.equal(r.status.seconds,0);
  }
});

test('Fallback cannot convert a partial human hold into automatic pickup',()=>{
  const r=flare();
  r.step(2.99,true,pilot);
  r.fallbackToLaunch();
  assert.deepEqual(r.status,{phase:'approach',distance:180,progress:0,seconds:12});
  r.step(6,true);
  r.fallbackToLaunch();
  assert.equal(r.status.distance,110);
  r.step(6,true);
  r.step(1,true);
  assert.equal(r.status.phase,'flare');
  r.step(1,false);
  r.step(6,true);
  assert.equal(r.status.phase,'saved');
});

test('Fallback before SOS grants at most the normal launch window and never extends a nearly expired call',()=>{
  for(const [elapsed,remaining] of [[1,30],[58,2]]){
    const r=new TasmanRescue(true);
    r.step(elapsed,false);
    r.fallbackToLaunch();
    assert.equal(r.status.seconds,remaining);
    assert.equal(r.status.phase,'signal');
    r.step(1,true);
    assert.equal(r.status.seconds,11);
  }
});

test('The boarding pilot alone keeps credit after closing the final three seconds',()=>{
  const rescue=flare();
  rescue.step(2,true,pilot);
  assert.equal(rescue.status.rescuer,'Kea');
  rescue.step(.01,false);
  assert.equal(rescue.status.rescuer,undefined);
  assert.equal(rescue.status.speedKnots,undefined);
  const other={...pilot,id:'second',name:'Tui',speed:5};
  rescue.step(2,false,other);
  assert.equal(rescue.status.phase,'pickup');
  assert.equal(rescue.status.speedKnots,10);
  rescue.step(1,false,other);
  rescue.step(1,false,pilot);
  assert.equal(rescue.status.phase,'saved');
  assert.equal(rescue.status.rescuer,'Tui');
  assert.equal(rescue.status.rescuerId,'second');
});
