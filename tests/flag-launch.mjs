import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import ts from 'typescript';
import {Group,Vector3} from 'three';
import {pacificMaps} from '../src/world/PacificMaps.ts';
import {CarrierLaunch,teamCarrierSites} from '../src/game/CarrierLaunch.ts';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {computeAircraftStats} from '../src/types.ts';
import {flagLaunch} from '../server/flag-launch.mjs';
import {createFlags,advanceFlags} from '../server/flags.mjs';
import {flyBot} from '../server/bots.mjs';

// Resolve client imports as in tender-detail.mjs. Build the actual collision
// triangles without a renderer, browser textures or animated foliage.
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
    sunDirection:new Vector3(0,1,0),
    group:new Group(),valleyMists:[],foliageWind:{bind(){}}
  });
  world.buildVolcanicIslands();
  assert.equal(world.terrainGrids.length,pacificMaps[map].islands.length);
  // Check the deck footprint and full launch lane against the triangles,
  // including the shallow shelf hidden by the waterline.
  for(const site of Object.values(teamCarrierSites(map,true))){
    for(let d=-135;d<=950;d+=5)for(let offset=-23;offset<=23;offset+=2){
      const z=site.z+(site.reverse?d:-d);
      assert.ok(world.getIslandCollisionHeight(site.x+offset,z)<0,map+' obstructed carrier lane');
    }
  }
  return (x,z)=>Math.max(0,world.getIslandCollisionHeight(x,z));
}

test('Southern flag carriers give both fighters the same route from the rail through launch clearance',()=>{
  const stats=landStats('corsair',computeAircraftStats({airframe:'rescue'}));
  const input={pitch:0,yaw:0,roll:0,flaps:0,trimPitch:0,throttleDelta:1};
  const calm=new Vector3(),up=new Vector3(0,1,0);
  for(const map of ['lagoon','spires','reach','coral']){
    const sites=teamCarrierSites(map,true),{bases,radius}=createFlags(map);
    function launch(team,enemy){
      const {x,z,reverse}=sites[team],flight=new FlightDynamics();
      const rail=new CarrierLaunch(flight,'corsair',x,z,false,reverse);
      rail.watchOther(sites[enemy]);
      const p=flight.position;
      const range=side=>Math.hypot(p.x-bases[side].x,p.z-bases[side].z);
      const start=[range(team),range(enemy)];
      assert.ok(Math.min(...start)>radius);
      for(let frame=1;frame<=600;frame++){
        rail.step(1/60,input,stats,{turbulence:0},calm,0,up,-10);
        assert.equal(rail.impactReason,undefined);
        if(!flight.grounded)flight.toggleGear(false);
        if(p.y>60 || Math.abs(p.x-x)>50 || Math.abs(p.z-z)>215){
          assert.ok(!flight.grounded && Math.min(range(team),range(enemy))>radius);
          return [...start,frame,range(team),range(enemy)];
        }
      }
      assert.fail(map+' '+team+' did not clear the deck');
    }
    assert.deepEqual(launch('red','blue'),launch('blue','red'),map);
  }
  for(const map of ['fjord','rift'])assert.deepEqual(teamCarrierSites(map,true),teamCarrierSites(map));
});

const models=['catalina','zero','corsair','mustang','spitfire'];
const skills=['cadet','veteran','ace'];
for(const map of Object.keys(pacificMaps)){
  test(map+' Flag Run launches and contested flights clear the island meshes',t=>{
    const ground=terrain(map),{bases}=createFlags(map);
    let approach=Infinity,minimum=Infinity;
    // Every slot can be reassigned to either side after a disconnect.
    for(const team of ['red','blue'])for(let slot=0;slot<16;slot++){
      const {x,y,z,yaw}=flagLaunch(bases,team,slot);
      const target=bases[team==='red'?'blue':'red'];
      const dx=-Math.sin(yaw),dz=-Math.cos(yaw);
      const ahead=(target.x-x)*dx+(target.z-z)*dz;
      for(let d=0;d<=ahead;d+=5){
        approach=Math.min(approach,y-ground(x+dx*d,z+dz*d));
      }
    }
    assert.ok(approach>=60,'straight approach clearance '+approach);

    // Exercise every team size through the merge, theft and return. Keep
    // collision avoidance live but omit damage so all slots stay airborne.
    for(let size=1;size<=8;size++){
      const flags=createFlags(map),rows=new Map();
      for(let slot=0;slot<2*size;slot++){
        const id='bot-'+slot;
        rows.set(id,{id,bot:true,map,slot,team:slot%2?'blue':'red',life:slot+1,
          skill:skills[(size+(slot>>1))%3],model:models[(slot>>1)%5],hp:100,shield:2000,next:0});
      }
      const arena={flags,rows};
      for(let now=0;now<=90000;now+=50){
        for(const bot of rows.values()){
          flyBot(bot,rows,now===0?0:.05,now,undefined,true,undefined,false,flags);
          bot.at=now;
          const [x,y,z]=bot.pose;
          if(!now){
            const start=flagLaunch(flags.bases,bot.team,bot.slot);
            assert.deepEqual([x,y,z],[start.x,start.y,start.z]);
          }
          minimum=Math.min(minimum,y-ground(x,z));
        }
        if(advanceFlags(arena,now,750))break;
      }
      assert.ok(minimum>=60,size+'v'+size+' clearance '+minimum);
      assert.ok(flags.red+flags.blue>0,size+'v'+size+' never completed a run');
    }
    // Divert the low flight over a real ridge. The direct gate courses
    // usually stay over water, so those alone cannot verify terrain recovery.
    let ridge=Infinity;
    for(const team of ['red','blue']){
      const slot=team==='red'?8:9;
      const start=flagLaunch(bases,team,slot);
      const range=d=>Math.hypot(d.x-start.x,d.z-start.z);
      const island=pacificMaps[map].islands.reduce((a,b)=>range(a)<range(b)?a:b);
      const bot={id:'guard',team,map,slot,bot:true,life:1,skill:'ace',hp:100};
      const bait={id:'bait',team:team==='red'?'blue':'red',hp:100,
        pose:[island.x,10,island.z,0,0,0,1,0,0,0]};
      const rows=new Map([[bot.id,bot],[bait.id,bait]]);
      const flags=createFlags(map);
      let highest=0;
      for(let now=0;now<=60000;now+=50){
        bait.at=now;
        flyBot(bot,rows,.05,now,undefined,true,{order:'attack',target:bait.id},false,flags);
        const [x,y,z]=bot.pose,h=ground(x,z);
        highest=Math.max(highest,h);
        ridge=Math.min(ridge,y-h);
      }
      assert.ok(highest>0,team+' diversion never reached land');
      assert.ok(ridge>=60,team+' diversion clearance '+ridge);
    }
    t.diagnostic('Minimum clearance (m), straight '+approach.toFixed(1)+', bots '+minimum.toFixed(1)+
      ', ridge diversion '+ridge.toFixed(1));
  });
}
