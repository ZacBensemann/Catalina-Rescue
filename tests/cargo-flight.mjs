import test from 'node:test';
import assert from 'node:assert/strict';
import {Quaternion,Vector3} from 'three';
import {NatureMission} from '../src/game/NatureMission.ts';
import {freightCharts,metres} from '../src/game/NatureRoutes.ts';
import {CloudField} from '../src/physics/CloudField.ts';
import {WeatherSystem} from '../src/physics/WeatherSystem.ts';
import {FlightDynamics} from '../src/physics/FlightDynamics.ts';
import {AirframeContacts} from '../src/physics/AirframeContacts.ts';
import {computeAircraftStats} from '../src/types.ts';
import {evacPilot} from './evac-pilot.mjs';
import {terrain} from './nature-world.mjs';

const launch=(seed=0)=>new NatureMission('cargo','lagoon',seed,'veteran',()=>-10);
const landing=(position,speed=4,onWater=true,sink=0)=>({
  position,velocity:{x:0,y:-sink,z:-speed},bankDeg:0,onWater
});

test('The three selectable freight contracts preserve route, vary mass and reward smooth landings',()=>{
  const points=[];
  for(const [seed,weight] of [680,950,1350].entries()){
    const m=launch(seed),h=m.hud;
    assert.equal(h.payloadKg,weight);
    assert.match(h.objective,[/Medical/,/Provisions/,/Generators/][seed]);
    points.push(m.gates);
    m.dispose();
  }
  assert.deepEqual(points[0],points[1]);
  assert.deepEqual(points[0],points[2]);
  function score(sink){
    const m=launch(),p=m.gates[0];
    m.update(4,landing(p,30,false,sink));
    m.update(4,landing(p));
    m.dispose();
    return m.hud.score;
  }
  assert.ok(score(2)>score(6));
});

test('Real contact, speed and distance gate a transfer and a diversion remains optional',()=>{
  for(const divert of [false,true]){
    const m=launch(2),h=m.hud,[a,b,c]=m.gates;
    m.update(12,landing(a,12,false));
    m.update(6,landing(a,13));
    m.update(7,landing({...a,x:a.x+81}));
    assert.equal(h.progress,0);
    m.update(2,landing(a));
    assert.ok(h.progress>0 && h.progress<.5);
    m.update(.05,landing(b));
    assert.equal(h.progress,0);
    m.update(4,landing(a));
    assert.equal(h.diversion.name,b.name);
    assert.equal(h.payloadKg,835);
    const initial=h.seconds;
    if(divert){
      m.update(2,landing(b));
      assert.equal(h.payloadKg,625);
      assert.equal(h.diversion,undefined);
      assert.ok(h.seconds>initial);
      const score=h.score;
      m.update(2,landing(b));
      assert.equal(h.score,score);
    }
    m.update(5,landing(c));
    assert.equal(h.phase,'success');
    assert.equal(h.payloadKg,0);
    assert.equal(h.objective.includes('Relief served'),divert);
    m.dispose();
  }
});

test('A missed optional window keeps the required destination active',()=>{
  const m=launch(),[a,b,c]=m.gates,h=m.hud;
  m.update(3,landing(a));
  const payload=h.payloadKg;
  m.update(h.diversion.seconds-1,landing(a));
  m.update(3,landing(b));
  assert.equal(h.phase,'playing');
  assert.equal(h.payloadKg,payload);
  assert.equal(h.diversion,undefined);
  assert.equal(metres(c,h),0);
  m.update(999,landing(a));
  assert.equal(h.phase,'failed');
  m.dispose();
});

const stats=computeAircraftStats({airframe:'rescue',engines:'standard',opsGear:'fast_winch'});
const up=new Vector3(0,1,0);
function fly(world,seed,divert){
  const label=world.map+' '+seed+' '+(divert?'relief':'direct');
  const m=new NatureMission('cargo',world.map,seed,'veteran',(x,z)=>world.getIslandCollisionHeight(x,z));
  const h=m.hud,weather=new WeatherSystem('golden_clear'),sky=new CloudField({hurricane:false,seed});
  const f=new FlightDynamics(),p=f.position,v=f.velocity,contacts=new AirframeContacts();
  const pilot=evacPilot(),dt=1/20;
  const {x,y,z,heading}=m.spawn;
  f.reset(new Vector3(x,y,z));
  f.configureApproach(weather.getWindAt(p,0,world.islands).applyAxisAngle(up,-heading));
  v.applyAxisAngle(up,heading);
  f.quaternion.premultiply(new Quaternion().setFromAxisAngle(up,heading));
  f.passengerKg=h.payloadKg;
  const aim={phase:'pickup',groupsSaved:0,x:h.x,z:h.z};
  for(let i=1;h.phase==='playing';i++){
    const t=i*dt;
    const ambient=weather.update(dt,t,p),wind=weather.getWindAt(p,t,world.islands);
    const state=sky.sample(t,p,ambient,wind);
    f.icing=sky.icing;
    const wave=world.getWaveHeight(p.x,p.z,t,state.seaState);
    const normal=world.getWaveNormal(p.x,p.z,t,state.seaState);
    const target=divert&&h.diversion?h.diversion:h;
    aim.x=target.x;aim.z=target.z;
    contacts.begin(p,f.quaternion);
    const hit=f.step(dt,pilot(f,aim,t),stats,state,wind,wave,normal,-10);
    const reason=contacts.check(p,f.quaternion,world,t,state.seaState,[],false);
    assert.ok(!reason && hit.splashDamage<25,label+' '+reason+' impact '+hit.splashDamage+' at '+t);
    m.update(dt,{position:p,velocity:v,onWater:f.telemetry.isOnWater,bankDeg:f.telemetry.bankDeg});
    if(h.payloadKg<f.passengerKg)aim.groupsSaved++;
    f.passengerKg=h.payloadKg;
  }
  assert.equal(h.phase,'success',label+' '+h.objective+' · '+aim.groupsSaved+' deliveries · '+Math.round(metres(h,p))+' m remaining');
  assert.equal(aim.groupsSaved,divert?3:2,label);
  m.dispose();
}

for(const [map,charts] of Object.entries(freightCharts))test(map+' freight lanes and fully loaded Catalina',()=>{
  const world=terrain(map);
  const errors=[];
  for(let i=0;i<charts.length;i++){
    const m=new NatureMission('cargo',map,i*3,'veteran',(x,z)=>world.getIslandCollisionHeight(x,z));
    const [a,b,c]=m.gates;
    for(const [from,to] of [[m.spawn,a],[a,b],[a,c],[b,c]]){
      const d=metres(from,to),dx=(to.x-from.x)/d,dz=(to.z-from.z)/d;
      for(let step=0;step<=d;step+=12)for(const cross of [-42,0,42]){
        const x=from.x+step*dx-cross*dz,z=from.z+step*dz+cross*dx;
        assert.ok(world.getIslandCollisionHeight(x,z)<0 && Math.hypot(x,z-260)>42,map+' '+to.name);
      }
    }
    m.dispose();
    if(process.env.CARGO_ALL==='1'||i===0){
      for(const divert of [false,true]){
        try{fly(world,i*3+2,divert);}
        catch(error){errors.push(error.message);}
      }
    }
  }
  assert.deepEqual(errors,[]);
});
