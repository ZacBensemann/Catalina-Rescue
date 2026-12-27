import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {modeLabel} from '../src/game/FlightLabels.ts';
import {fjordRoutes} from '../src/game/FjordRoutes.ts';
import {FjordPursuit} from '../src/game/FjordPursuit.ts';

const hooks=registerHooks({load(url,ctx,next){
  return url.endsWith('.css')?{format:'module',source:'',shortCircuit:true}:next(url,ctx);
}});
const {FjordDisplay,fjordResult}=await import('../src/ui/FjordDisplay.ts');
hooks.deregister();

function fixture(t){
  const nodes=[];
  function createElement(){
    const flags=new Set();
    const el={style:{},dataset:{},hidden:false,setAttribute(){},append(){},
      classList:{toggle(key,active){if(active)flags.add(key);else flags.delete(key);},contains:key=>flags.has(key)}};
    nodes.push(el);
    return el;
  }
  globalThis.document={createElement};
  t.after(()=>{delete globalThis.document;});
  const display=new FjordDisplay(createElement());
  const snapshot={missionState:'playing',cameraMode:'chase',headingDeg:358,altitudeMeters:140,airfield:{asl:200},
    fjord:{phase:'recon',routeIndex:0,point:0,total:9,seconds:360,score:0,lock:0,hunters:[],radius:490,pilotId:'lead',pilotAsl:200,
      bearing:9,distance:1500,y:115,routeName:'Sound to Sea',name:'Recon boat',objective:'Buzz the scout boat',
      screen:{x:.5,y:.5,inFront:true}}};
  return {display,snapshot,node:id=>nodes.find(n=>n.id==='fjord-'+id),
    contacts:nodes.filter(n=>n.className==='fjord-contact')};
}

test('Fjord recon keeps course across north, hides occluded markers and flags altitude ASL',t=>{
  const {display,snapshot:s,node}=fixture(t);
  assert.equal(display.update(s),11);
  assert.equal(node('pursuit').dataset.phase,'recon');
  assert.equal(node('objective').textContent,'Buzz the scout boat');
  assert.equal(node('timer').textContent,'6:00');
  assert.match(node('course').textContent,/Right.*11°.*009°.*1.5 km/);
  assert.match(node('altitude').textContent,/490 m.*300 m/);
  assert.match(node('bonus').textContent,/115 m ASL.*\+50 pts/);
  assert.ok(node('beacon').classList.contains('raised'));
  assert.equal(node('threat').hidden,true);
  s.fjord.pilotAsl=390;
  s.fjord.bearing=210;
  s.fjord.screen.inFront=false;
  assert.equal(display.update(s),-148);
  assert.match(node('course').textContent,/Left.*148°/);
  assert.match(node('altitude').textContent,/Descend.*390 m ASL/);
  assert.ok(node('beacon').hidden);
  s.fjord.screen.inFront=true;
  s.peekBehind=true;
  assert.equal(display.update(s),undefined);
  assert.ok(node('beacon').hidden);
});

test('Fjord escape displays lock risk for the tracked pilot and resets on a new mission',t=>{
  const {display,snapshot:s,node}=fixture(t);
  s.cameraMode='cockpit';
  Object.assign(s.fjord,{phase:'escape',name:'Mitre Peak',point:1,hunters:[{},{}],seconds:29.9,lock:.6,lockTarget:'lead'});
  display.update(s);
  assert.equal(node('objective').textContent,'Mitre Peak');
  assert.equal(node('pursuit').dataset.point,'1');
  assert.equal(node('timer').textContent,'0:30');
  assert.equal(node('lock').value,.6);
  assert.equal(node('lock').hidden,false);
  assert.equal(node('beacon').classList.contains('raised'),false);
  for(const [routeIndex,remaining] of [[0,'1.6 s'],[1,'1.2 s'],[2,'1.0 s']]){
    s.fjord.routeIndex=routeIndex;
    display.update(s);
    assert.equal(node('threat').textContent,'Bank sharply · Lock in '+remaining);
  }
  s.fjord.lockTarget='wing';
  s.fjord.targetName='Swift';
  display.update(s);
  assert.match(node('threat').textContent,/Swift.*Lock/);
  assert.ok(!node('pursuit').classList.contains('tracked'));
  s.fjord.lock=0;
  s.fjord.point=8;
  display.update(s);
  assert.equal(node('beacon').textContent,'EXIT');
  assert.ok(node('lock').hidden);
  assert.match(node('threat').textContent,/mist/);
  s.fjord.phase='safe';
  display.update(s);
  assert.ok(node('pursuit').hidden && node('beacon').hidden);
  assert.equal(node('pursuit').dataset.phase,'safe');
  delete s.fjord;
  display.update(s);
  assert.ok(node('pursuit').hidden && node('beacon').hidden);
});

test('Final approach counts to the scoring radius and previews the bend without hiding a missed altitude',t=>{
  const {display,snapshot:s,node}=fixture(t);
  const r=s.fjord;
  Object.assign(r,fjordRoutes[2].points[0],{routeIndex:2,bearing:168,distance:712});
  s.headingDeg=168;
  display.update(s);
  assert.match(node('course').textContent,/330 m to gate/);
  assert.equal(node('altitude').textContent,'200 m ASL · Limit 300 m');
  assert.equal(node('beacon').textContent,'SCOUT · THEN LEFT');
  globalThis.innerWidth=390;
  t.after(()=>{delete globalThis.innerWidth;});
  r.screen.x=.17;
  display.update(s);
  assert.equal(node('beacon').textContent,'THEN LEFT');
  r.screen.x=.5;
  r.pilotAsl=300.1;
  s.airfield.asl=Math.round(r.pilotAsl);
  display.update(s);
  assert.equal(node('beacon').textContent,'SCOUT · TOO HIGH');
  assert.match(node('altitude').textContent,/301 m ASL/);
  r.pilotAsl=300;
  Object.assign(r,fjordRoutes[0].points[5],{routeIndex:0,phase:'escape',point:5,bearing:279});
  s.headingDeg=279;
  display.update(s);
  assert.equal(node('beacon').textContent,'PASS 6 · THEN RIGHT');
  r.bearing=s.headingDeg=8;
  display.update(s);
  assert.equal(node('beacon').textContent,'PASS 6 · 140 m ASL');
  s.headingDeg=115;
  display.update(s);
  assert.equal(node('beacon').textContent,'PASS 6');
  assert.doesNotMatch(node('course').textContent,/to gate/);
});

test('Shared gate awards give way to live locks and a local escape confirmation expires on mission time',t=>{
  const {display,snapshot:s,node}=fixture(t);
  const r=s.fjord;
  display.update(s);
  Object.assign(r,{phase:'escape',point:1,score:137,seconds:340,hunters:[{},{}]});
  display.update(s);
  assert.equal(node('threat').textContent,'Fighters inbound · +137 pts');
  Object.assign(r,{point:2,score:287,seconds:325});
  display.update(s);
  assert.equal(node('threat').textContent,'Marker clear · +150 pts');
  r.lock=.2;
  r.lockTarget='lead';
  display.update(s);
  assert.match(node('threat').textContent,/Bank sharply/);
  assert.equal(node('beacon').textContent,'BREAK HARD');
  r.lock=0;
  delete r.lockTarget;
  display.update(s);
  assert.match(node('threat').textContent,/Lock broken/);
  assert.equal(node('beacon').textContent,'PASS 3');
  r.seconds-=2.1;
  display.update(s);
  assert.match(node('threat').textContent,/ridges.*mist/);
  r.lock=.3;
  r.lockTarget='wing';
  r.targetName='Swift';
  display.update(s);
  assert.equal(node('beacon').textContent,'PASS 3');
  r.lock=0;
  display.update(s);
  assert.doesNotMatch(node('threat').textContent,/Lock broken/);
});

test('Fjord gate altitude follows the exact scoring ceiling even with a rounded instrument reading',t=>{
  const {display,snapshot:s,node}=fixture(t);
  const mission=new FjordPursuit(0,()=>null);
  const boat=fjordRoutes[0].points[0];
  const pilot={id:'lead',x:boat.x,z:boat.z+boat.radius*.95,y:300.1,onWater:false,speed:90};
  s.headingDeg=0;
  s.airfield.asl=300;
  for(const height of [300.1,300]){
    pilot.y=height;
    Object.assign(s.fjord,mission.view(pilot),{pilotAsl:pilot.y});
    display.update(s);
    const accepted=mission.update(.01,[pilot],1).point===1;
    assert.equal(node('beacon').textContent.includes('TOO HIGH'),!accepted);
    assert.equal(node('pursuit').classList.contains('high'),!accepted);
  }
});

test('Wingman callsigns cannot trigger local escape instructions or claim a personal lock break',t=>{
  const {display,snapshot:s,node}=fixture(t);
  const r=s.fjord;
  Object.assign(r,{phase:'escape',point:1,lockTarget:'wing',lock:.5,hunters:[{},{}]});
  for(const name of ['You',undefined]){
    r.targetName=name;
    display.update(s);
    assert.equal(node('threat').textContent,'Wingman · Lock in 2.0 s');
    assert.equal(node('beacon').textContent,'PASS 2');
    assert.ok(node('pursuit').classList.contains('wing-tracked'));
    assert.match(fjordResult({...r,phase:'lost',reason:'tagged'}).summary,/Wingman was tracked/);
  }
  r.lock=0;
  delete r.lockTarget;
  display.update(s);
  assert.doesNotMatch(node('threat').textContent,/Lock broken/);
});

test('Rear view separates nearby ranges and immediately drops hidden or occluded pursuers',t=>{
  globalThis.innerWidth=915;
  globalThis.innerHeight=412;
  t.after(()=>{delete globalThis.innerWidth;delete globalThis.innerHeight;});
  const {display,snapshot:s,node,contacts}=fixture(t);
  const [a,b]=contacts;
  const one={x:.48,y:.44,distance:263.4},two={x:.51,y:.47,distance:520.6};
  Object.assign(s.fjord,{phase:'escape',contacts:[one,two]});
  display.update(s);
  assert.ok(a.hidden && b.hidden);
  s.peekBehind=true;
  display.update(s);
  assert.ok(!a.hidden && !b.hidden && node('beacon').hidden);
  assert.equal(a.textContent,'263 m');
  assert.equal(b.textContent,'521 m');
  assert.ok(!a.classList.contains('below') && b.classList.contains('below'));
  s.fjord.contacts=[two];
  display.update(s);
  assert.ok(!a.hidden && b.hidden);
  assert.equal(a.textContent,'521 m');
  s.fjord.contacts=[{...one,x:1.1},{...two,y:-.3}];
  display.update(s);
  assert.ok(a.hidden && b.hidden);
  s.fjord.contacts=[one,two];
  display.update(s);
  s.peekBehind=false;
  display.update(s);
  assert.ok(a.hidden && b.hidden);
  s.peekBehind=true;
  display.update(s);
  s.missionState='defeat';
  display.update(s);
  assert.ok(a.hidden && b.hidden);
});

test('Fjord log and debrief distinguish route success, lost lock challenge, timeout and impact',()=>{
  assert.equal(modeLabel({milford:true,fjord:{route:2}}),'Fjord Pursuit');
  const r={routeName:'Sound to Sea',routeIndex:0,phase:'safe',point:8,total:9,seconds:239,score:1940,name:'Tasman Sea'};
  assert.deepEqual(fjordResult(r),{title:'Escaped the fjord',summary:'Sound to Sea · Escaped in 2:01 · 9/9 markers · 1940 points'});
  r.phase='lost';
  assert.match(fjordResult({...r,reason:'tagged',pilotId:'lead',lockTarget:'wing',targetName:'Wing'}).summary,/Wing was tracked for 4 s.*8\/9/);
  assert.equal(fjordResult({...r,reason:'timeout'}).title,'Time expired');
  assert.match(fjordResult(r,'Water impact').summary,/Water impact/);
});
