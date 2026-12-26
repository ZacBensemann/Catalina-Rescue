import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {Vector3} from 'three';
import {CoastalGun,shoreSpeed} from '../src/game/CoastalGun.ts';
import {Breakwater,radarSite} from '../src/game/Breakwater.ts';
import {readShot} from '../src/game/SharedShots.ts';

const pilot=new Vector3(radarSite.x+10,320,radarSite.z+400);
const velocity=new Vector3(0,0,-50);
const zero=new Vector3();
const terrain=mission=>({getIslandCollisionHeight:(x,z)=>mission.radarHeight(x,z)});

test('320 m ingress receives a warning pair and a corrected pair within tracer life',()=>{
  for(const fps of [20,60,120]){
    const gun=new CoastalGun(), mission=new Breakwater(true), ground=terrain(mission);
    const rounds=[];
    for(let i=1;i<=4*fps;i++){
      const p=pilot.clone().addScaledVector(velocity,i/fps);
      const dir=gun.step(1/fps,mission.state,ground,p,velocity,'veteran');
      if(!dir)continue;
      const v=dir.multiplyScalar(shoreSpeed).sub(velocity);
      const delta=p.sub(gun.muzzle);
      const t=delta.dot(v)/v.lengthSq();
      assert(t>0 && t<2.6);
      rounds.push({time:i/fps,miss:delta.addScaledVector(v,-t).length()});
    }
    assert.equal(rounds.length,4);
    assert(rounds[0].time>=.64 && rounds[1].time-rounds[0].time<=.22);
    assert(rounds[2].time-rounds[1].time>=2.4);
    assert(rounds.slice(0,2).every(r=>r.miss>10.5));
    assert(rounds.slice(2).every(r=>r.miss<10.5));
  }
});

test('out of range, ridge, mast and a hillside in the predicted flight path block fire',()=>{
  const mission=new Breakwater(true), gun=new CoastalGun();
  const fire=(point,ground,v=zero)=>gun.step(1,mission.state,ground,point,v,'ace');
  assert.equal(fire(pilot.clone().setY(800),terrain(mission)),undefined);
  assert.equal(fire(gun.muzzle,terrain(mission)),undefined);
  assert.equal(fire(gun.muzzle.clone().add(new Vector3(-180,30,0)),terrain(mission)),undefined);
  assert.equal(fire(pilot,{getIslandCollisionHeight:(x,z)=>z>radarSite.z+180?250:0}),undefined);
  // The current sightline is clear but the aircraft is flying past a ridge.
  assert.equal(fire(pilot,{getIslandCollisionHeight:x=>x>0?500:0},new Vector3(55,0,0)),undefined);
  assert(fire(pilot,terrain(mission)));
  mission.damageRadar(100);
  assert.equal(fire(pilot,terrain(mission)),undefined);
});

// Load the production entity loop while omitting browser-only texture setup.
const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !name.endsWith('.ts') && !name.endsWith('.mjs')?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('/MissionEntities.ts'))return next(url,ctx);
    const source=ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}
    }).outputText;
    return {format:'module',shortCircuit:true,source};
  }
});
const {MissionEntities}=await import('../src/entities/MissionEntities.ts').finally(()=>hooks.deregister());

test('only the Coastal Strike lead fires and the ordinary crew relay accepts the tracer',()=>{
  const mission=new Breakwater(true), wire=[];
  const sim=Object.assign(Object.create(MissionEntities.prototype),{
    world:{...terrain(mission),coastalDefence:new Breakwater(),getWaveHeight:()=>0},
    objectives:[],enemies:[],wrecks:[],projectiles:[],effects:[],coastalAuthority:true,
    spawnEffect(){},onShot(p,d,speed,kind){wire.push([...p.toArray(),...d.toArray(),speed,kind]);}
  });
  const run=(shared)=>{for(let i=0;i<40;i++)
    sim.update(.02,i*.02,pilot,velocity,'veteran',()=>{},()=>{},undefined,shared);
  };
  run();
  sim.world.coastalDefence=mission;
  run({enemies:[]});
  sim.coastalAuthority=false;
  run();
  assert.equal(wire.length,0);
  sim.coastalAuthority=true;
  run();
  assert.equal(wire.length,1);
  const shot=readShot(wire[0],123,123);
  assert.equal(shot.kind,0);
  assert.equal(shot.speed,shoreSpeed);
  assert.deepEqual(shot.origin.toArray(),[radarSite.x+10,13,radarSite.z]);
  assert.equal(sim.projectiles[0].damage,6);
  mission.damageRadar(100);
  run();
  assert.equal(wire.length,1);
});
