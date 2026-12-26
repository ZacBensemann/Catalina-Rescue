import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {arenaEvent,tickArena} from '../server/arena.mjs';
import {FlightDynamics} from '../src/physics/FlightDynamics.ts';
import {WeatherSystem} from '../src/physics/WeatherSystem.ts';
import {CloudField} from '../src/physics/CloudField.ts';
import {AirframeContacts} from '../src/physics/AirframeContacts.ts';
import {computeAircraftStats} from '../src/types.ts';
import {evacPilot} from './evac-pilot.mjs';
import {terrain} from './nature-world.mjs';

// Three human seats. The opposing fighter damages the wingman and the
// referee handles the bailout, parachute drift, SOS and boarding timer.
function distress(){
  let state,now=1000;
  const room={hostId:'lead',players:new Map()};
  for(const id of ['lead','enemy','wing']){
    room.players.set(id,{id,name:id,ready:true,seat:id==='lead'?'pilot':'wingman',
      sendRawText(raw){
        if(id!=='lead')return;
        const m=JSON.parse(raw);
        if(m.kind==='arenaState')state=m.data;
      }});
  }
  const row=id=>state.rows.find(r=>r.id===id);
  const send=(id,kind,extra={})=>arenaEvent(room,room.players.get(id),kind,
    {id:state.id,life:row(id).life,...extra},now);
  const tick=()=>tickArena(room,now+=50);
  arenaEvent(room,room.players.get('lead'),'arenaOpen',{map:'lagoon',teams:true,manualRespawn:true,
    hostLoadout:{model:'catalina',weapon:'fifty_cal'}},now);
  for(let i=0;i<42;i++)tick();
  assert.equal(row('lead').model,'catalina');
  assert.equal(row('lead').team,row('wing').team);
  send('wing','arenaPose',{pose:[0,128,820,0,0,0,1,0,0,0]});
  send('enemy','arenaPose',{pose:[0,128,835,0,0,0,1,0,0,0]});
  send('enemy','arenaShot',{shot:[0,128,835,0,0,-1]});
  tick();tick();
  assert.ok(row('wing').hp>0 && row('wing').hp<100);
  send('wing','arenaBail');
  tick();
  send('wing','arenaSignal');
  tick();tick();
  assert.ok(row('wing').rescue.signal>0 && row('wing').rescue.y>0);
  return {tick,send,row,beacon:()=>row('wing').rescue};
}

const world=terrain('lagoon');
const stats=computeAircraftStats({airframe:'rescue',engines:'standard',opsGear:'fast_winch'});
for(const preset of ['golden_clear','dynamic','tropical_squall'])test('Catalina flies a '+preset+' approach and boards a teammate',t=>{
  const g=distress(),pilot=evacPilot(),weather=new WeatherSystem(preset);
  const sky=new CloudField({hurricane:false,seed:4}),contacts=new AirframeContacts();
  const f=new FlightDynamics(),p=f.position,v=f.velocity,dt=.05;
  f.reset(new Vector3(0,40,1450));
  f.configureApproach(weather.getWindAt(p,0,world.islands));
  // From here on the pilot only moves the controls. Send the real hull
  // contact, position, attitude and velocity, including the initial splash.
  let touchdown,firstHold,boarded;
  for(let i=1;i<=2200;i++){
    const time=i*dt,b=g.beacon();
    assert.ok(b?.signal>0,'SOS expired before boarding');
    const ambient=weather.update(dt,time,p),wind=weather.getWindAt(p,time,world.islands);
    const state=sky.sample(time,p,ambient,wind);
    f.icing=sky.icing;
    const wave=world.getWaveHeight(p.x,p.z,time,state.seaState);
    const normal=world.getWaveNormal(p.x,p.z,time,state.seaState);
    const controls=pilot(f,{phase:'pickup',groupsSaved:0,x:b.x,z:b.z},time);
    contacts.begin(p,f.quaternion);
    const hit=f.step(dt,controls,stats,state,wind,wave,normal,world.getIslandCollisionHeight(p.x,p.z));
    const reason=contacts.check(p,f.quaternion,world,time,state.seaState,[],false);
    assert.ok(!reason && hit.splashDamage<25,'Unsafe landing at '+time+'s: '+reason+' '+hit.splashDamage);
    const onWater=f.telemetry.isOnWater;
    if(onWater)touchdown??=time;
    g.send('lead','arenaPose',{onWater,pose:[...p.toArray(),...f.quaternion.toArray(),...v.toArray()]});
    g.tick();
    const rescue=g.beacon();
    if(rescue.by)firstHold??=time;
    if(!rescue.savedBy)continue;
    assert.equal(rescue.savedBy,'lead');
    assert.equal(rescue.y,0);
    assert.equal(rescue.progress,1);
    assert.ok(onWater && Math.hypot(v.x,v.z)<=12 && Math.abs(v.y)<=4);
    const distance=Math.hypot(p.x-rescue.x,p.z-rescue.z);
    assert.ok(distance<=60);
    boarded=time;
    t.diagnostic('Touchdown '+touchdown.toFixed(1)+'s, pickup '+time.toFixed(1)+'s, range '+distance.toFixed(1)+'m');
    break;
  }
  assert.ok(touchdown>5 && firstHold>touchdown && boarded-firstHold>=2.9,'Missing water landing or sustained pickup');
  assert.equal(g.row('lead').rescues,1);
  assert.equal(g.row('enemy').kills,1);
  assert.equal(g.row('wing').deaths,1);
});
