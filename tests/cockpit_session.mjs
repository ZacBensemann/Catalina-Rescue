import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as tick} from 'node:timers/promises';
import {CockpitSession} from '../src/graphics/CockpitSession.ts';

class Headset extends EventTarget {
  visibilityState='visible';
  ends=0;
  visibility(state){
    this.visibilityState=state;
    this.dispatchEvent(new Event('visibilitychange'));
  }
  async end(){
    this.ends++;
    this.dispatchEvent(new Event('end'));
  }
}

function setup(t){
  const session=new Headset(), changes=[],requests=[],bindings=[];
  const device={requestSession:async mode=>{requests.push(mode);return session;}};
  const previous=Object.getOwnPropertyDescriptor(navigator,'xr');
  Object.defineProperty(navigator,'xr',{configurable:true,value:device});
  t.after(()=>{if(previous)Object.defineProperty(navigator,'xr',previous);else delete navigator.xr;});
  const xr={
    enabled:false,
    setReferenceSpaceType(space){this.space=space;},
    async setSession(value){bindings.push([this.space,this.enabled,value]);}
  };
  const renderer={
    xr, size:[1280,720], ratio:1.5,
    getSize(target){return target.set(...this.size);},
    getPixelRatio(){return this.ratio;},
    setSize(w,h){this.size=[w,h];},
    setPixelRatio(r){this.ratio=r;}
  };
  const cockpit=new CockpitSession(renderer,(state,error)=>changes.push({state,error}));
  return {cockpit,renderer,xr,session,device,requests,bindings,changes,states:()=>changes.map(c=>c.state)};
}

test('Immersive request runs in the gesture, seats in local space and restores once on end',async t=>{
  const {cockpit,xr,session,requests,bindings,states}=setup(t);
  cockpit.start();
  cockpit.start();
  assert.deepEqual(requests,['immersive-vr']);
  assert.deepEqual(states(),['starting']);
  assert.equal(cockpit.active,false);
  await tick();
  assert.deepEqual(bindings,[['local',true,session]]);
  assert.equal(cockpit.active,true);
  cockpit.end();
  cockpit.end();
  await tick();
  assert.equal(session.ends,1);
  assert.equal(cockpit.active,false);
  assert.equal(xr.enabled,false);
  assert.equal(xr.space,'local-floor');
  assert.deepEqual(states(),['starting','active','idle']);
});

for(const lost of ['hidden','visible-blurred','end']){
  test('Headset '+lost+' releases the session and detaches old listeners',async t=>{
    const {cockpit,xr,session,device,states}=setup(t);
    xr.enabled=true;
    cockpit.start();
    await tick();
    if(lost==='end')await session.end();else session.visibility(lost);
    assert.equal(cockpit.active,false);
    assert.equal(xr.enabled,true);
    assert.equal(session.ends,1);
    device.requestSession=async()=>new Headset();
    cockpit.start();
    await tick();
    session.visibility('hidden');
    session.dispatchEvent(new Event('end'));
    assert.deepEqual(states(),['starting','active','idle','starting','active']);
    cockpit.end();
  });
}

test('Cancellation during permission prompt discards a late grant without replacing a new session',async t=>{
  const {cockpit,device,session,bindings,states}=setup(t);
  const grant=Promise.withResolvers();
  device.requestSession=()=>grant.promise;
  cockpit.start();
  cockpit.end();
  const other=new Headset();
  device.requestSession=async()=>other;
  cockpit.start();
  grant.resolve(session);
  await tick();
  assert.equal(session.ends,1);
  assert.deepEqual(bindings,[['local',true,other]]);
  assert.deepEqual(states(),['starting','idle','starting','active']);
  cockpit.end();
});

test('Visibility lost during reference-space setup never activates flight',async t=>{
  const {cockpit,xr,session,states}=setup(t);
  const setupDone=Promise.withResolvers();
  xr.setSession=()=>setupDone.promise;
  cockpit.start();
  await tick();
  session.visibility('hidden');
  assert.equal(session.ends,0);
  setupDone.resolve();
  await tick();
  assert.equal(session.ends,1);
  assert.equal(xr.enabled,false);
  assert.deepEqual(states(),['starting','idle']);
});

test('Permission refusal, unavailable XR and a failed binding leave desktop rendering usable',async t=>{
  const {cockpit,xr,session,device,renderer,changes}=setup(t);
  delete device.requestSession;
  cockpit.start();
  assert.match(changes.at(-1).error,/WebXR/);
  device.requestSession=()=>{throw new DOMException('blocked','NotAllowedError');};
  cockpit.start();
  assert.match(changes.at(-1).error,/permission/);
  device.requestSession=async()=>session;
  xr.setSession=async()=>{
    renderer.size=[0,0];
    renderer.ratio=0;
    throw new Error('context lost');
  };
  cockpit.start();
  await tick();
  assert.match(changes.at(-1).error,/display/);
  assert.equal(session.ends,1);
  assert.equal(xr.enabled,false);
  assert.equal(cockpit.active,false);
  assert.deepEqual(renderer.size,[1280,720]);
  assert.equal(renderer.ratio,1.5);
});
