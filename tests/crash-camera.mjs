import assert from 'node:assert/strict';
import test from 'node:test';
import {BoxGeometry,Group,Mesh,MeshStandardMaterial,PerspectiveCamera,Quaternion,Scene,Vector3} from 'three';
import {CrashReplay} from '../src/game/CrashReplay.ts';

function wreck(t,surface,water=false,height=0,velocity=new Vector3(0,-9,-94)){
  const scene=new Scene(),source=new Group(),paint=new MeshStandardMaterial();
  source.add(new Mesh(new BoxGeometry(2,2,12,1,1,6),paint),
    new Mesh(new BoxGeometry(18,.45,3,12),paint));
  source.visible=false; // Cockpit view hides the model, but the replay still needs it.
  scene.add(source);
  const origin=new Vector3(0,surface(0,0)+height,0);
  const replay=new CrashReplay(scene,source,origin,new Quaternion(),velocity,surface,water);
  const center=scene.getObjectByName('Crash fragment 0');
  assert.ok(center?.isMesh);
  t.after(()=>{
    if(scene.children.length>1)replay.dispose();
    for(const mesh of source.children)mesh.geometry.dispose();
    paint.dispose();
  });
  return {scene,replay,source,center};
}

for(const aspect of [.42,1,16/9,21/9]){
  test(`ridge impact keeps the wreck framed and camera clear at aspect ${aspect}`,t=>{
    const ridge=(x,z)=>90+Math.max(0,23-Math.abs(Math.abs(x)-18)*2)+.08*z;
    const {replay,center}=wreck(t,ridge);
    const camera=new PerspectiveCamera(60,aspect,.1,2000);
    assert.equal(replay.label,'GROUND IMPACT');
    for(let frame=0;frame<96;frame++){
      replay.update(1/30,camera);
      const {x,y,z}=camera.position;
      assert.ok(camera.matrixWorld.elements.every(Number.isFinite));
      assert.ok(y>=ridge(x,z)+5-1e-6);
      const ndc=center.position.clone().project(camera);
      assert.ok(Math.abs(ndc.x)<1 && Math.abs(ndc.y)<1 && Math.abs(ndc.z)<1,
        `frame ${frame} lost center fragment at ${ndc.toArray()}`);
      if(frame>80)assert.ok(Math.abs(ndc.x)<.12,'camera must follow the fuselage past the initial blast');
      if(frame===0){
        // The initial sightline targets the impact flash four metres up.
        // An unobstructed camera endpoint alone cannot guarantee a clear view.
        for(let i=1;i<=12;i++){
          const u=i/12;
          assert.ok(94+(y-94)*u>ridge(x*u,z*u));
        }
      }
    }
  });
}

test('vertical airburst survives frame stalls and stops moving the camera after 3.2 s',t=>{
  const {replay}=wreck(t,()=>0,true,110,new Vector3(0,-80,0));
  const camera=new PerspectiveCamera(45,.46,.1,2000);
  assert.equal(replay.label,'AIRFRAME DESTROYED');
  replay.update(10,camera); // Capped to 150 ms, not an instant skip.
  for(let i=0;i<30;i++)replay.update(.1,camera);
  assert.equal(replay.done,false);
  assert.ok(camera.matrixWorld.elements.every(Number.isFinite));
  replay.update(.06,camera);
  assert.equal(replay.done,true);
  camera.position.set(8,7,6);
  replay.update(.1,camera);
  assert.deepEqual(camera.position.toArray(),[8,7,6]);
});

for(const water of [true,false]){
  test(`${water?'water':'land'} contacts release replay resources without disposing the aircraft`,t=>{
    const {replay,scene,source}=wreck(t,()=>0,water);
    assert.equal(replay.label,water?'WATER IMPACT':'GROUND IMPACT');
    const camera=new PerspectiveCamera(),owned=new Set(),disposed=new Set();
    const contacts=scene.getObjectByName('Debris contact spray and sparks');
    assert.equal(contacts.visible,false);
    let seen=false;
    const watch=()=>{
      scene.traverse(obj=>{
        if(!obj.geometry || obj.parent===source)return;
        for(const resource of [obj.geometry,obj.material]){
          if(owned.has(resource))continue;
          owned.add(resource);
          resource.addEventListener('dispose',()=>disposed.add(resource));
        }
      });
    };
    for(const mesh of source.children){
      for(const resource of [mesh.geometry,mesh.material]){
        resource.addEventListener('dispose',()=>disposed.add(resource));
      }
    }
    watch();
    for(let i=0;i<100;i++){
      replay.update(1/30,camera);
      if(contacts.visible){
        seen=true;
        assert.ok(contacts.geometry.instanceCount>0);
        assert.equal(contacts.geometry.attributes.shape.getZ(0),Number(water));
      }
      watch(); // Contact effects can be added after the initial blast.
    }
    assert.ok(replay.done && seen && owned.size>0);
    replay.dispose();
    assert.deepEqual(scene.children,[source]);
    assert.deepEqual(disposed,owned);
  });
}
