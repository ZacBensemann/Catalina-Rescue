import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {Quaternion,Scene,Texture,Vector3} from 'three';
import {RescueWinchSystem} from '../src/mechanics/RescueWinchSystem.ts';
import {SeaMineDefusal} from '../src/mechanics/SeaMineDefusal.ts';

// Same transform as solo-hits for the browser type imports and constructor.
const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.[cm]?[jt]s$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('/MissionEntities.ts'))return next(url,ctx);
    const source=ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}
    }).outputText;
    return {format:'module',shortCircuit:true,source};
  }
});
const {MissionEntities}=await import('../src/entities/MissionEntities.ts');
hooks.deregister();

function mission(t){
  const scene=new Scene(),winch=new RescueWinchSystem(scene,{});
  const wave=(x,z,time,sea)=>sea*(1.2*Math.sin(.02*x+time)+.7*Math.cos(.02*z-time));
  // Bypass the four DOM-generated textures and initial smoke plume. Use the
  // actual raft, mine, marker geometry, parent transforms and winch update.
  const sim=Object.assign(Object.create(MissionEntities.prototype),{
    scene,world:{getWaveHeight:wave},glowCoreTex:new Texture(),plumeReady:true,
    objectives:[],projectiles:[],effects:[],wrecks:[],enemies:[]
  });
  sim.createRescueRaft('raft','Rescue',new Vector3(28,0,-245));
  sim.createSeaMine('mine','Mine',new Vector3(-232,0,120));
  const [raft,mine]=sim.objectives;
  t.after(()=>{winch.dispose();sim.glowCoreTex.dispose();});
  function fly(time,distance,isOnWater){
    const position=raft.position.clone();
    position.z+=distance;
    position.y=isOnWater?2:25;
    const velocity=new Vector3(0,0,-12);
    winch.update(1/60,{time,position,velocity,quaternion:new Quaternion(),isOnWater,
      airspeedKnots:23,verticalSpeedMs:0,altitudeMeters:position.y,bankDeg:0,gForce:1,
      interact:false,winchSpeed:1,objectives:sim.objectives});
    sim.update(1/60,time,position,velocity,'cadet',()=>{},()=>{},{seaState:1.5,windX:0,windZ:0});
    scene.updateMatrixWorld(true);
  }
  return {winch,raft,mine,fly,wave,sim};
}

test('rescue pilot keeps the shoulder wave and changing passenger groups use a single extra draw',t=>{
  const {raft,sim,fly}=mission(t);
  raft.id='evac-test';
  const [hull,arm]=raft.mesh.children;
  assert.equal(arm,raft.survivorArm);
  assert.deepEqual(arm.position.toArray(),[.58,2.17,.02]);
  assert.equal(arm.material,hull.material);
  assert.ok((arm.geometry.index.count+hull.geometry.index.count)/3<4000);
  fly(.15,60,true);
  const phase=arm.rotation.z;
  fly(.4,60,true);
  assert.notEqual(arm.rotation.z,phase);
  sim.setEvacPassengers(6);
  const people=raft.mesh.getObjectByName('Evacuation passengers');
  assert.equal(people.material,hull.material);
  const g=people.geometry;
  assert.ok(g.index.count/3<=6000);
  let last=0;
  for(let size=1;size<=6;size++){
    sim.setEvacPassengers(size);
    assert.equal(people.visible,size>1);
    assert.equal(g.drawRange.count%3,0);
    if(size>1)assert.ok(g.drawRange.count>last);
    last=g.drawRange.count;
  }
  assert.equal(last,g.index.count);
  sim.setEvacPassengers(1);
  assert.equal(people.visible,false);
  assert.equal(raft.mesh.children.filter(c=>c.name===people.name).length,1);
  const normal=new Vector3();
  for(const mesh of [hull,arm,people]){
    const {position,color,normal:n}=mesh.geometry.attributes;
    assert.equal(color.count,position.count);
    assert.ok(position.array.every(Number.isFinite) && color.array.every(Number.isFinite));
    for(let i=0;i<n.count;i++)assert.ok(Math.abs(normal.fromBufferAttribute(n,i).length()-1)<.001);
  }
});

function dashed(mesh){
  const {geometry,material}=mesh;
  assert.ok(material.transparent && material.forceSinglePass && !material.depthWrite);
  const {start,count}=geometry.drawRange;
  const indices=geometry.index.array.subarray(start,start+count);
  // Every dash is an independent quad. Joined sectors would share corners.
  assert.ok(indices.length>=12*6);
  assert.equal(new Set(indices).size,indices.length/6*4);
  return new Set(indices);
}

test('Water markers keep the interaction radii and follow local swell independently of raft roll',t=>{
  const {raft,mine,fly,wave}=mission(t);
  for(const [time,onWater] of [[1,false],[2,true],[4,false]]){
    fly(time,60,onWater);
    for(const [obj,radius] of [[raft,onWater?80:70],[mine,76]]){
      let inner=Infinity,outer=0;
      const p=new Vector3();
      for(const i of dashed(obj.ring)){
        p.fromBufferAttribute(obj.ring.geometry.attributes.position,i).applyMatrix4(obj.ring.matrixWorld);
        const d=Math.hypot(p.x-obj.position.x,p.z-obj.position.z);
        inner=Math.min(inner,d);outer=Math.max(outer,d);
        const clearance=p.y-wave(p.x,p.z,time,1.5);
        assert.ok(clearance>.3 && clearance<.65,'marker should sit just above the local wave');
      }
      assert.ok(Math.abs((inner+outer)/2-radius)<.01);
      assert.ok(outer>inner && outer-inner<1.6);
    }
  }
});

test('Approach guides fade and passed chevrons clear the chase camera near the raft',t=>{
  const {raft,winch,fly}=mission(t);
  const visible=()=>winch.chevrons.filter(c=>c.visible).length;
  fly(1,200,false);
  assert.ok(winch.approachGroup.visible);
  assert.equal(visible(),5);
  for(const ring of [winch.guideRing,winch.guideInnerRing]){
    dashed(ring);
    assert.ok(ring.material.opacity>.25);
  }
  const far=raft.ring.material.opacity;
  fly(2,60,true);
  assert.equal(visible(),1);
  fly(3,33,true);
  assert.equal(visible(),0);
  assert.ok(raft.ring.material.opacity<far*.5);
  for(const ring of [winch.guideRing,winch.guideInnerRing]){
    assert.ok(ring.material.opacity>0 && ring.material.opacity<.2);
  }
  fly(4,200,false);
  assert.equal(visible(),5);
  raft.completed=true;
  fly(5,100,true);
  assert.ok(!raft.mesh.visible && !winch.approachGroup.visible);
});

test('Approach glideslope chevrons sit 42 to 170 m from the raft, not multiplied by distance', t => {
  const { raft, winch, fly } = mission(t);
  fly(1, 200, false);
  const expected = [42, 74, 106, 138, 170];
  for (let i = 0; i < winch.chevrons.length; i++) {
    const chev = winch.chevrons[i];
    assert.equal(chev.visible, true);
    const dist = Math.hypot(chev.position.x, chev.position.z);
    assert.ok(Math.abs(dist - expected[i]) < 0.5, `chevron ${i} at ${dist} m, expected ${expected[i]} m`);
  }
  void raft;
});

test('SeaMineDefusal tracks closest 3D danger mine and distance independently of horizontal distance', t => {
  const scene = new Scene();
  const warnings = [];
  const defusal = new SeaMineDefusal(scene, {
    onProximityWarning: (id, dist) => warnings.push({ id, dist }),
  });
  t.after(() => defusal.dispose());
  const objectives = [
    { id: 'mine-a', type: 'mine', position: new Vector3(10, 0, 0), progress: 0, completed: false },   // horiz=10, 3D≈41.2
    { id: 'mine-b', type: 'mine', position: new Vector3(20, 40, 0), progress: 0, completed: false },  // horiz=20, 3D=20 (closest danger)
    { id: 'mine-c', type: 'mine', position: new Vector3(28, 40, 0), progress: 0, completed: false },  // horiz=28, 3D=28 (farther danger)
  ];
  const state = defusal.update(1 / 60, {
    position: new Vector3(0, 40, 0),
    quaternion: new Quaternion(),
    altitudeMeters: 40,
    interact: false,
    defuseSpeed: 0.2,
    objectives,
    time: 1,
  });
  assert.equal(state.proximityDanger, true);
  assert.ok(Math.abs(state.nearestMineDistance - 20) < 0.01, `expected 20, got ${state.nearestMineDistance}`);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].id, 'mine-b');
  assert.ok(Math.abs(warnings[0].dist - 20) < 0.01, `expected warning dist 20, got ${warnings[0].dist}`);
});
