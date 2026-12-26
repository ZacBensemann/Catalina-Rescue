import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
import {CrewFlood} from '../src/game/CrewFlood.ts';
import {TasmanRescue} from '../src/game/TasmanRescue.ts';

// Test the crew panel against the production pump and a stub transport.
const room='data:text/javascript,export const multiplayer={pumpTest:true}';
const hooks=registerHooks({
  resolve(name,ctx,next){
    if(name.endsWith('/MultiplayerClient'))return {url:room,shortCircuit:true};
    if(name.endsWith('.css'))return {url:'data:text/javascript,export{}',shortCircuit:true};
    return next(name.startsWith('.') && !/\.\w+$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('.ts'))return next(url,ctx);
    const source=stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'});
    return {format:'module',shortCircuit:true,source};
  }
});
const {CrewLink}=await import('../src/ui/CrewLink.ts');
const {multiplayer:net}=await import(room);
hooks.deregister();

function setup(t){
  const fields=new Map();
  const field=id=>{
    if(!fields.has(id))fields.set(id,{dataset:{},hidden:true});
    return fields.get(id);
  };
  let now=1000;
  t.mock.method(performance,'now',()=>now);
  const previous=globalThis.document;
  globalThis.document={querySelector:()=>null,hasFocus:()=>false};
  t.after(()=>{globalThis.document=previous;});
  const link=Object.assign(Object.create(CrewLink.prototype),{
    field,panel:{open:true,classList:{contains:()=>false}},received:now,
    aim:{},held:new Map(),pumpUntil:0,nextUpdate:0,
  });
  const events=[];
  let input;
  Object.assign(net,{inRoom:true,mySeat:'ops',isHost:false,playerId:'operator',
    players:['lead','operator','gun','wing'].map(id=>({id,ready:true,seat:id==='wing'?'wingman':'ops'})),
    crewSeats:()=>({ops:'operator',gunner:'gun'}),
    sendGameEvent:(kind,data,to)=>events.push({kind,data:JSON.parse(JSON.stringify(data)),to}),
    sendRemoteInput:msg=>{input=msg.ops;}});
  return {link,events,field,advance:ms=>{now+=ms;},repair:()=>{link.stream();return input.repair;},
    panel:field('#link-flood'),button:field('[data-action=repair]')};
}

test('Only the assigned Operations receiver gets flood telemetry from the pilot',t=>{
  const {link,events}=setup(t);
  net.isHost=true;
  net.mySeat='pilot';
  net.playerId='lead';
  const crewFlood={phase:'idle',water:13.2,seconds:18};
  link.update({sortie:'free',missionState:'playing',crewFlood,objectives:[],speedKnots:2,altitudeMeters:2,hullRatio:.7});
  assert.deepEqual(events.find(e=>e.to==='operator')?.data.crewFlood,crewFlood);
  assert.equal(events.length,3);
  for(const event of events){
    assert.equal(event.kind,'instruments');
    if(event.to!=='operator')assert.equal('crewFlood' in event.data,false);
  }
});

test('The shared Ops action requires separate fresh taps for SOS and flare, even without a camera',t=>{
  const {link,advance,field,repair,button}=setup(t);
  const panel=field('#link-rescue');
  const state={phase:'signal',seconds:30,distance:180,progress:0};
  link.showFlood({phase:'ready',water:95,seconds:2});
  link.startPump();
  assert.equal(repair(),true);
  link.showRescue(state);
  assert.equal(repair(),false);
  assert.equal(field('#link-flood').hidden,true);
  assert.equal(panel.dataset.phase,'signal');
  assert.equal(button.textContent,'Send SOS');
  link.startPump();
  assert.equal(repair(),true);
  advance(200);
  assert.equal(repair(),false);
  link.showRescue({...state,phase:'approach'});
  assert.equal(button.disabled,true);
  link.startPump();
  assert.equal(repair(),false);
  link.showRescue({...state,phase:'flare',distance:40});
  assert.equal(button.textContent,'Fire flare');
  assert.equal(repair(),false);
  link.startPump();
  assert.equal(repair(),true);
  link.showRescue({...state,phase:'pickup',progress:.9});
  assert.equal(repair(),false);
  assert.equal(field('#link-rescue progress').value,90);
  link.showRescue(state);
  advance(2501);
  link.startPump();
  assert.equal(repair(),false);
  link.showRescue({...state,progress:2});
  assert.equal(panel.hidden,true);
  assert.equal(button.disabled,true);
  link.showFlood();
  assert.equal(button.textContent,'Repair');
});

test('Tasman Ops gets rescue telemetry and all stations receive the final outcome',t=>{
  const {link,events,advance}=setup(t);
  net.isHost=true;
  net.mySeat='pilot';
  net.playerId='lead';
  const tasmanRescue={phase:'signal',seconds:30,distance:180,progress:0};
  const snap={sortie:'free',missionState:'playing',tasmanRescue,objectives:[],speedKnots:0,altitudeMeters:0,hullRatio:0,score:150};
  link.update(snap);
  assert.deepEqual(events.find(e=>e.to==='operator').data.tasmanRescue,tasmanRescue);
  for(const [missionState,title] of [['victory','Crew rescued'],['defeat','Rescue missed']]){
    events.length=0;
    advance(201);
    link.update({...snap,missionState});
    assert.equal(events.length,3);
    for(const event of events){
      assert.equal(event.data.result.title,title);
      assert.equal(event.data.tasmanRescue,undefined);
    }
  }
});

test('Tasman wingmen get a dedicated Catalina role only during the liferaft drill',t=>{
  const {link,field}=setup(t);
  net.mySeat='wingman';
  net.playerId='wing';
  net.players[0].host=true;
  const rows=['lead','wing'].map(kit=>({dataset:{kit}}));
  field('#link-names').querySelectorAll=()=>rows;
  link.updateVotes=()=>{};
  link.preview({map:'tasman',wingMode:'locked',leadKit:'PBY Catalina · Liferaft drill'});
  assert.match(field('[data-station=wingman]').textContent,/Catalina rescuer/);
  assert.match(field('#link-wingman p').textContent,/60 m/);
  assert.match(rows[0].textContent,/Liferaft/);
  assert.equal(rows[1].textContent,'Catalina rescuer');
  assert.equal(field('#link-kit').hidden,true);
  link.preview({map:'lagoon',wingMode:'locked',leadKit:'PBY Catalina'});
  assert.doesNotMatch(field('[data-station=wingman]').textContent,/rescuer/);
  assert.equal(rows[1].textContent,'PBY Catalina');
});

test('Ops can signal a human Catalina, monitor interrupted pickup, and fall back to the launch',t=>{
  const {link,advance,field,repair}=setup(t);
  const mission=new TasmanRescue(true);
  const pilot={id:'wing',distance:95,speed:5,wet:true};
  const tick=(seconds,contact)=>{
    mission.step(seconds,repair(),contact);
    link.showRescue(mission.status);
    advance(200);
  };
  tick(.1);
  assert.match(field('#link-rescue-range').textContent,/Awaiting Catalina/);
  link.startPump();
  tick(.1);
  assert.match(field('#link-rescue-hint').textContent,/100 m/);
  tick(.1,pilot);
  assert.equal(mission.status.phase,'flare');
  link.startPump();
  pilot.distance=40;
  tick(1.5,pilot);
  assert.match(field('#link-rescue-hold').textContent,/1\.5 \/ 3 s/);
  tick(.1,{...pilot,wet:false});
  assert.match(field('#link-rescue-hold').textContent,/0\.0 \/ 3 s/);
  mission.fallbackToLaunch();
  tick(.1);
  assert.equal(field('#link-rescue-hold').hidden,true);
  assert.doesNotMatch(field('#link-rescue-hint').textContent,/Catalina/);
  assert.equal(repair(),false);
});

test('Ops shows approach speed and credits only the current boarding pilot',t=>{
  const {link,field}=setup(t);
  const range=field('#link-rescue-range'),hold=field('#link-rescue-hold');
  net.players.find(p=>p.id==='wing').name='Silver Gull';
  const contact={phase:'approach',seconds:82,human:true,progress:.1,distance:345.3,speedKnots:78.6,hold:0};
  link.showRescue(contact);
  assert.equal(range.textContent,'345 m · 79 kt · 82 s');
  assert.equal(hold.hidden,true);
  const pickup={...contact,phase:'pickup',distance:48,speedKnots:0,hold:1.4,rescuerId:'wing',rescuer:'Old name'};
  link.showRescue(pickup);
  assert.equal(range.textContent,'48 m · 0 kt · 82 s');
  assert.equal(hold.textContent,'Silver Gull · 1.4 / 3 s');
  for(const patch of [{hold:0},{distance:61},{rescuerId:'operator'},{rescuerId:'left'},{rescuerId:5}]){
    link.showRescue({...pickup,...patch});
    assert.match(hold.textContent,/^Pickup hold/);
  }
  link.showRescue({...pickup,rescuerId:undefined,rescuer:'Falcon'});
  assert.match(hold.textContent,/^Falcon/);
  for(const name of [null,{},'X'.repeat(21),'Bad\nname','Bad\u202ename']){
    link.showRescue({...pickup,rescuerId:undefined,rescuer:name});
    assert.match(hold.textContent,/^Pickup hold/);
  }
  for(const speedKnots of [-1,NaN,'80',Infinity,501]){
    link.showRescue({...contact,speedKnots});
    assert.equal(range.textContent,'345 m · 82 s');
    assert.equal(hold.textContent,'');
  }
  link.showRescue({...contact,distance:99999});
  assert.equal(range.textContent,'Awaiting Catalina · 82 s');
});

test('Ops receives the approach instructions, can tap once, and must restart after moving',t=>{
  const {link,advance,repair,panel,button,field}=setup(t);
  const flood=new CrewFlood();
  flood.breach();
  for(const [wet,knots,level,idle,phase] of [
    [false,70,true,false,'air'],[true,15,true,false,'slow'],[true,2,false,true,'slow'],
    [true,2,true,false,'idle'],[true,2,true,true,'ready'],
  ]){
    flood.step(.2,wet,knots,level,idle,false);
    link.showFlood(flood.status);
    assert.equal(panel.hidden,false);
    assert.equal(panel.dataset.phase,phase);
    assert.equal(button.disabled,phase!=='ready');
    assert.ok(field('#link-flood-hint').textContent.length>5);
    link.startPump();
    assert.equal(repair(),phase==='ready');
  }
  assert.equal(button.textContent,'Start pump');
  advance(50);
  flood.step(.05,true,0,true,true,repair());
  link.showFlood(flood.status);
  assert.equal(button.textContent,'Pumping · 8s');
  assert.equal(repair(),false);
  flood.step(.1,true,17,true,true,false);
  link.showFlood(flood.status);
  assert.equal(panel.dataset.phase,'slow');
  assert.equal(button.disabled,true);
  flood.step(.1,true,1,true,true,false);
  link.showFlood(flood.status);
  assert.equal(repair(),false);
  link.startPump();
  flood.step(.1,true,0,true,true,repair());
  advance(200);
  assert.equal(repair(),false);
  flood.step(7.9,true,0,true,true,repair());
  link.showFlood(flood.status);
  assert.equal(panel.dataset.phase,'sealed');
  assert.equal(field('#link-flood-water').textContent,'Water 0%');
  flood.step(3,true,0,true,true,false);
  link.showFlood(flood.status);
  assert.equal(panel.hidden,true);
  assert.equal(button.textContent,'Repair');
  assert.equal(button.disabled,false);
});

test('Stale or malformed feedback clears pump input without carrying it to another seat',t=>{
  const {link,advance,repair,button,panel}=setup(t);
  const ready={phase:'ready',seconds:3,water:85};
  link.showFlood(ready);
  link.startPump();
  assert.ok(repair());
  link.showFlood(undefined,true);
  assert.equal(repair(),false);
  assert.equal(button.disabled,true);
  assert.equal(panel.hidden,true);
  for(const bad of [{phase:'__proto__'},{water:NaN},{water:101},{seconds:-1},{seconds:'5'}]){
    link.showFlood({...ready,...bad});
    assert.equal(panel.hidden,true);
    assert.equal(button.disabled,true);
  }
  link.showFlood(ready);
  net.mySeat='gunner';
  link.startPump();
  net.mySeat='ops';
  assert.equal(repair(),false);
  advance(2501);
  link.startPump();
  assert.equal(repair(),false);
  link.showFlood({phase:'sunk',water:100,seconds:0});
  assert.equal(button.disabled,true);
  assert.equal(panel.dataset.phase,'sunk');
});
