import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import ts from 'typescript';
import {Group,Vector3} from 'three';
import {pacificMaps} from '../src/world/PacificMaps.ts';
import {evacRoute,dispatchEvac,nextEvacSeed,ashfallAt} from '../src/game/EvacRoutes.ts';

// Build the same collision triangles as the client, as in flag-launch.mjs.
const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.\w+$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('/PacificWorld.ts'))return next(url,ctx);
    const {outputText}=ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}
    });
    return {format:'module',shortCircuit:true,source:outputText};
  }
});
const {PacificWorld}=await import('../src/world/PacificWorld.ts');
hooks.deregister();

function terrain(map){
  const world=Object.assign(Object.create(PacificWorld.prototype),{
    map,terrainGrids:[],textures:{bumpMap:null,roughnessMap:null,mistTexture:null,canopyMap:null},
    sunDirection:new Vector3(0,1,0),group:new Group(),valleyMists:[],foliageWind:{bind(){}}
  });
  world.buildVolcanicIslands();
  return world;
}

const start={x:0,z:130,name:'Start'},tender={x:0,z:260,name:'Tender'};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const maps=Object.keys(pacificMaps);

test('Evacuation seeds replay the same dispatch without sharing mutable mission state',()=>{
  for(const map of maps){
    const route=evacRoute(map,0xffffffff);
    const replay=evacRoute(map,0xffffffff);
    assert.deepEqual(replay,route);
    route.pickups[0].people=0;
    route.volcano.y=0;
    assert.deepEqual(evacRoute(map,0xffffffff),replay);
    const paths=new Set(),counts=new Set(),openings=new Set();
    for(let seed=0;seed<256;seed++){
      const {pickups}=evacRoute(map,seed);
      assert.equal(pickups.length,3);
      assert.ok(pickups.every(p=>p.name && Number.isInteger(p.people) && p.people>=1 && p.people<=5));
      const names=pickups.map(p=>p.name);
      assert.equal(new Set(names).size,3);
      paths.add(names.join('/'));
      counts.add(pickups.map(p=>p.people).join('/'));
      openings.add(names[0]);
    }
    assert.equal(openings.size,3);
    assert.ok(paths.size>=12 && counts.size>=60,map);
  }
});

for(const map of maps)test(map+' evacuation has a summit vent and navigable water lanes',()=>{
  const world=terrain(map);
  const {volcano}=evacRoute(map,0);
  const height=(x,z)=>world.getIslandCollisionHeight(x,z);
  assert.ok(Math.abs(height(volcano.x,volcano.z)-volcano.y)<0.1);
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8;
    assert.ok(height(volcano.x+12*Math.cos(a),volcano.z+12*Math.sin(a))<=volcano.y);
  }

  // The Catalina spans 32 m. Check a strip 90 m wide and allow for
  // crosswind, waves and a late touchdown on the initial approach.
  function clear(p,dx,dz,from,to,halfWidth,avoidTender){
    for(let m=from;m<=to;m+=5)for(let offset=-halfWidth;offset<=halfWidth;offset+=5){
      const x=p.x+m*dx+offset*dz,z=p.z+m*dz-offset*dx;
      if(height(x,z)>=0 || (avoidTender && Math.hypot(x,z-tender.z)<45))return false;
    }
    return true;
  }

  const sites=new Map(),legs=new Set();
  for(let seed=0;seed<256;seed++){
    const {pickups}=evacRoute(map,seed);
    const path=[start,...pickups,tender];
    let length=0;
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],d=distance(a,b);
      length+=d;
      const key=a.name+' → '+b.name;
      if(legs.has(key))continue;
      legs.add(key);
      if(a===start){
        assert.ok(d>=440 && d<=1600 && Math.abs(b.x)/d<.15,key);
      }
      assert.ok(clear(a,(b.x-a.x)/d,(b.z-a.z)/d,0,d+(a===start?150:0),a===start?90:45,b!==tender),key);
    }
    assert.ok(length>=3400 && length<12000,map+' '+length);
    for(const p of pickups){
      for(const q of pickups)if(q!==p)assert.ok(distance(p,q)>160,'overlapping pickup rings');
      sites.set(p.name,p);
    }
  }
  assert.equal(sites.size,9);
  for(const site of sites.values()){
    // A whole 80 m pickup circle plus wing clearance, and at least one
    // uninterrupted 800 m landing/takeoff run through its centre.
    for(let x=-110;x<=110;x+=5)for(let z=-110;z<=110;z+=5){
      if(x*x+z*z<=110*110)assert.ok(height(site.x+x,site.z+z)<0,site.name);
    }
    let runway=false;
    for(let a=0;a<Math.PI && !runway;a+=Math.PI/36){
      runway=clear(site,Math.cos(a),Math.sin(a),-400,400,40,true);
    }
    assert.ok(runway,site.name);
  }
});

test('Incidents vary without losing replayability or reusing the previous itinerary',()=>{
  const variants=new Set();
  for(const map of Object.keys(pacificMaps)){
    for(let seed=0;seed<100;seed++){
      const flight=dispatchEvac(map,seed);
      variants.add(flight.condition);
      assert.deepEqual(flight,dispatchEvac(map,seed,'Random'));
      const next=dispatchEvac(map,nextEvacSeed(map,seed));
      assert.notEqual(next.pickups[0].name,flight.pickups[0].name);
      const heavy=dispatchEvac(map,seed,'Heavy lift');
      assert.ok(heavy.pickups.every(site=>site.people>=4 && site.people<=6));
      assert.deepEqual(heavy.pickups.map(site=>site.name),flight.pickups.map(site=>site.name));
    }
  }
  assert.deepEqual([...variants].sort(),['Aftershocks','Ashfall','Heavy lift','Standard']);
});

test('The ash moves, never blinds the first approach, thins at sea level and can be overflown',()=>{
  for(const seed of [0,1,180,4294967295]){
    const samples=[];
    for(let t=0;t<240;t++){
      const band=ashfallAt(t,0,120,-140,seed);
      assert.ok(band>=0 && band<=1);
      if(t<=12)assert.equal(band,0);
      assert.ok(ashfallAt(t,0,0,-140,seed)<=.24);
      assert.equal(ashfallAt(t,0,700,-140,seed),0);
      if(t>25)samples.push(band);
    }
    assert.ok(Math.max(...samples)>.95 && Math.min(...samples)===0);
  }
});
