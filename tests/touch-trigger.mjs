import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

const hooks=registerHooks({
  resolve(name,ctx,next){
    return name==='./touch-pilot.css' ? {url:'data:text/javascript,',shortCircuit:true} : next(name,ctx);
  },
});
const {TouchPilot}=await import('../src/input/TouchPilot.ts');
hooks.deregister();

test('touch fire requires a fresh press after losing the gun or pointer',t=>{
  const listeners={}, captured=new Set();
  const fire={
    hidden:true,dataset:{input:'fire'},
    setPointerCapture:id=>captured.add(id),
    hasPointerCapture:id=>captured.has(id),
    releasePointerCapture:id=>captured.delete(id),
  };
  const rudder={dataset:{input:'left'},setPointerCapture:id=>captured.add(id)};
  const stick={querySelector:()=>({style:{}})};
  const pad={querySelector:sel=>({'#touch-stick':stick,'#touch-fire':fire}[sel]??{})};
  globalThis.window={addEventListener:(key,fn)=>listeners[key]=fn};
  globalThis.document={...window,createElement:()=>pad,querySelector:()=>({append(){}})};
  t.after(()=>{delete globalThis.window;delete globalThis.document;});
  const pilot=new TouchPilot(()=>0);
  const down=(pointerId,target=fire)=>pad.onpointerdown({pointerId,target,preventDefault(){}});
  assert.equal(pilot.trigger(true),false);
  down(1,rudder);
  down(2);
  down(3);
  assert.equal(pilot.trigger(true),true);
  assert.equal(pilot.trigger(false),false);
  assert.equal(fire.hidden,true);
  assert.deepEqual([...captured],[1]);
  down(4); // A queued press while hidden cannot re-arm the trigger.
  assert.equal(pilot.trigger(true),false);
  const input={};
  pilot.blend(input,false);
  assert.equal(input.yaw,-1);
  for(const end of [pad.onlostpointercapture,pad.onpointercancel,pad.onpointerup,
                     listeners.blur,listeners.visibilitychange]){
    down(5);
    assert.equal(pilot.trigger(true),true);
    end({pointerId:5});
    assert.equal(pilot.trigger(true),false);
  }
  fire.setPointerCapture=()=>{throw new Error('Pointer already gone');};
  down(6);
  assert.equal(pilot.trigger(true),false);
});
