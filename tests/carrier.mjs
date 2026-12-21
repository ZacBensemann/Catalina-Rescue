import assert from 'node:assert/strict';
import test from 'node:test';
import {Vector3} from 'three';
import {pacificMaps} from '../src/world/PacificMaps.ts';
import {CarrierLaunch,carrierSite,teamCarrierSites} from '../src/game/CarrierLaunch.ts';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {computeAircraftStats} from '../src/types.ts';

const up=new Vector3(0,1,0), calm=new Vector3(), x=300,z=2100;
function rig(model='corsair',hz=60,wind=calm){
  const f=new FlightDynamics(), c=new CarrierLaunch(f,model,x,z);
  const stats=landStats(model,computeAircraftStats({airframe:'rescue'}));
  const input={pitch:0,yaw:0,roll:0,flaps:0,trimPitch:0,throttleDelta:1};
  const step=()=>c.step(1/hz,input,stats,{turbulence:0},wind,0,up,-10);
  return {f,c,input,step};
}

test('Chocks hold the running aircraft against power and wind, including yaw input',()=>{
  const {f,c,input,step}=rig('mustang',30,new Vector3(-20,2,-20));
  const start=f.position.clone();
  Object.assign(input,{useAbsoluteThrottle:true,throttle:.89,roll:1,yaw:1,pitch:1});
  for(let i=0;i<300;i++){
    f.toggleGear(false);
    step();
    assert.equal(c.impactReason,undefined);
  }
  assert.match(c.hint,/90%/);
  assert.ok(f.position.equals(start));
  assert.equal(f.gearState,'DOWN');
  assert.equal(f.velocity.length(),0);
});

for(const model of ['spitfire','corsair','mustang','zero']){
  test(model+' clears the bow under power with no required rotation input',()=>{
    for(const hz of [20,60,120]){
      for(const wind of [calm,new Vector3(9,0,-7)]){
        const {f,c,step}=rig(model,hz,wind);
        let airborne=false;
        for(let i=0;i<hz*10;i++){
          const hit=step();
          assert.equal(hit.terrainDamage,0);
          assert.equal(c.impactReason,undefined);
          if(!f.grounded && !airborne){
            assert.ok(f.position.z>z-135);
            airborne=true;
            f.toggleGear(false);
          }
        }
        assert.ok(airborne && !f.grounded && !f.onRunway && f.position.y>40);
        assert.equal(f.groundHeight,null);
        assert.equal(f.gearState,'UP');
        assert.equal(c.hint,'');
      }
    }
  });
}

test('Flyback detects tower, wings and deck, leaving an unobstructed route overhead',()=>{
  const {f,c,step}=rig();
  for(let i=0;i<600;i++)step();
  function pass(dx,y,dz){
    f.position.set(x+dx,y,z+dz);
    f.quaternion.identity();
    f.velocity.set(0,0,-80);
    step();
    return c.impactReason;
  }
  assert.match(pass(16,32,-20),/tower/);
  assert.match(pass(6,22,-20),/tower/);
  assert.match(pass(0,17,0),/deck/);
  assert.equal(pass(0,22,-20),undefined);
  assert.equal(pass(16,57,-20),undefined);
  assert.equal(pass(60,14,0),undefined);
});

test('The entire hull and launch lane are clear of every mapped island',()=>{
  for(const [map,{islands}] of Object.entries(pacificMaps)){
    const site=carrierSite(map);
    for(const island of islands){
      // Closest point on a 46 m wide rectangle extending 250 m past the bow.
      const dx=Math.max(0,Math.abs(site.x-island.x)-23);
      const dz=Math.max(0,site.z-385-island.z,island.z-site.z-135);
      assert.ok(Math.hypot(dx,dz)>island.r*1.075,map+' island '+island.seed);
    }
  }
  assert.deepEqual(carrierSite(),carrierSite('lagoon'));
});

test('Airborne wingmen retain their flight state and hit the same carrier',()=>{
  const f=new FlightDynamics(), reference=new FlightDynamics();
  const stats=landStats('zero',computeAircraftStats({airframe:'rescue'}));
  for(const plane of [f,reference])plane.configureLand('zero','air',new Vector3(x+180,160,z+100),.35);
  const c=new CarrierLaunch(f,'zero',x,z,true);
  const args=[1/60,{pitch:.3,yaw:.1,roll:-.8,flaps:0,trimPitch:0,throttleDelta:.5},
    stats,{turbulence:0},new Vector3(10,0,5),0,up,-10];
  for(let i=0;i<60;i++){
    c.step(...args);
    reference.step(...args);
    assert.equal(c.hint,'');
    assert.equal(c.impactReason,undefined);
    assert.ok(f.position.equals(reference.position) && f.quaternion.equals(reference.quaternion));
    assert.equal(f.gearState,'UP');
  }
  f.position.set(x+16,28,z-22);
  c.step(...args);
  assert.match(c.impactReason,/tower/);
});

test('Both team decks have a clear 950 m launch corridor on every map',()=>{
  for(const [map,{islands}] of Object.entries(pacificMaps)){
    const sites=teamCarrierSites(map);
    for(const [team,site] of Object.entries(sites)){
      assert.equal(site.reverse,team==='blue');
      for(const island of islands){
        const dx=Math.max(0,Math.abs(site.x-island.x)-23);
        const forward=(site.z-island.z)*(site.reverse?-1:1);
        const dz=Math.max(0,forward-950,-135-forward);
        assert.ok(Math.hypot(dx,dz)>island.r*1.075,map+' '+team+' island '+island.seed);
      }
    }
  }
});

test('Blue launches facing south and sees both towers on opposite sides of their decks',()=>{
  const {blue,red}=teamCarrierSites('coral');
  const f=new FlightDynamics();
  const c=new CarrierLaunch(f,'corsair',blue.x,blue.z,false,blue.reverse);
  c.watchOther(red);
  const stats=landStats('corsair',computeAircraftStats({airframe:'rescue'}));
  const tick=()=>c.step(1/60,{pitch:0,roll:0,yaw:0,flaps:0,trimPitch:0,throttleDelta:1},stats,{turbulence:0},calm,0,up,-10);
  assert.equal(f.position.z,blue.z-105);
  assert.equal(f.position.x,blue.x+4);
  assert.ok(f.getForwardVector().z>.99);
  for(let i=0;i<600;i++){
    tick();
    assert.equal(c.impactReason,undefined);
  }
  assert.ok(f.position.z>blue.z+275 && f.velocity.z>40 && f.position.y>40);
  assert.equal(c.hint,'');
  assert.equal(f.groundHeight,null);
  for(const site of [blue,red]){
    const side=site.reverse?-1:1;
    f.position.set(site.x+16*side,28,site.z-22*side);
    tick();
    assert.match(c.impactReason,/tower/);
    f.position.set(site.x-16*side,28,site.z-22*side);
    tick();
    assert.equal(c.impactReason,undefined);
    f.position.set(site.x,17,site.z);
    tick();
    assert.match(c.impactReason,/deck/);
  }
});
