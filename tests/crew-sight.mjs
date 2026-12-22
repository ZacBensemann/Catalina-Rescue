import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
import {Euler,Quaternion,Vector3} from 'three';

// Resolve the same extensionless imports as Vite, including TS parameter properties.
const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !name.endsWith('.ts') && !name.endsWith('.mjs') ? name+'.ts' : name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('/MultiplayerClient.ts'))return next(url,ctx);
    return {format:'module',shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})};
  }
});
const {CrewCamera}=await import('../src/graphics/CrewCamera.ts');
const {multiplayer:net}=await import('../src/net/MultiplayerClient.ts');
hooks.deregister();
net._playerId='lead';
net._room={hostId:'lead',players:[],seats:{gunner:'mate'}};

test('A firing sample uses the matching pointer even on the first frame of a flick',()=>{
  const gunner={aimX:.9,aimY:.6,fire:true,altFire:false};
  net.seatInputs.set('gunner',{from:'mate',last:{rt:100,gunner},
    prev:{rt:55,gunner:{...gunner,aimX:-.9,aimY:-.6,fire:false}}});
  assert.deepEqual(net.getLatestRemoteInputs(100).gunner.input,gunner);
  assert.equal(net.getLatestRemoteInputs(701).gunner,null);
});

test('Fixed guns follow the aircraft and cannot fire from observation views',()=>{
  globalThis.document={createElement:()=>({})};
  const camera=new CrewCamera();
  const pos=new Vector3(),q=new Quaternion().setFromEuler(new Euler(-.2,1.3,.8));
  for(const view of ['nose','rear','below','off']){
    net.emit('gameEvent',{kind:'stationView',from:'mate',data:{view}});
    const ray=camera.aim('mate',-.8,.7,pos,q,true);
    assert.equal(ray.blocked,view==='rear' || view==='below');
    assert.ok(ray.direction.distanceTo(new Vector3(0,0,-1).applyQuaternion(q))<1e-8);
  }
});

test('Expired and missing feeds stay safe until a fresh view or explicit controls-only selection',()=>{
  globalThis.document={createElement:()=>({})};
  const camera=new CrewCamera();
  const blocked=()=>camera.aim('mate',0,0,new Vector3(),new Quaternion()).blocked;
  const select=view=>net.emit('gameEvent',{kind:'stationView',from:'mate',data:{view}});
  assert.ok(blocked());
  select('rear');
  assert.ok(!blocked());
  camera.feeds.get('mate').until=-1;
  assert.ok(blocked());
  camera.feeds.clear();
  assert.ok(blocked());
  select('off');
  assert.ok(!blocked());
  select('rear');
  camera.feeds.clear();
  assert.ok(blocked());
});

test('Crew fire projects onto the requested sight through roll, pitch and camera changes',()=>{
  globalThis.document={createElement:()=>({})};
  const camera=new CrewCamera();
  const pos=new Vector3(-6000,342,17000),q=new Quaternion().setFromEuler(new Euler(.3,-1.1,1.9));
  for(const bomber of [false,true])for(const view of ['nose','rear','below','off']){
    camera.bomber=bomber;
    net.emit('gameEvent',{kind:'stationView',from:'mate',data:{view}});
    const center=camera.aim('mate',0,0,pos,q);
    assert.equal(center.blocked,bomber && view==='below');
    const axis=view==='rear' ? [0,0,1] : view==='below' ? [0,-1,0] : [0,0,-1];
    assert.ok(center.direction.distanceTo(new Vector3(...axis).applyQuaternion(q))<1e-8);
    const {origin,direction}=camera.aim('mate',-.71,.38,pos,q);
    const image=origin.addScaledVector(direction,250).project(camera.camera);
    assert.ok(Math.abs(image.x+.71)<1e-8 && Math.abs(image.y-.38)<1e-8);
  }
});
