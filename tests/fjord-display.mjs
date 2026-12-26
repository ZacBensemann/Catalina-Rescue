import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {modeLabel} from '../src/game/FlightLabels.ts';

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
    fjord:{phase:'recon',routeIndex:0,point:0,total:9,seconds:360,score:0,lock:0,hunters:[],radius:490,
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
  s.airfield.asl=390;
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
  Object.assign(s.fjord,{phase:'escape',name:'Mitre Peak',point:1,hunters:[{},{}],seconds:29.9,lock:.6,targetName:'You'});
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
  assert.match(fjordResult({...r,reason:'tagged',targetName:'Wing'}).summary,/Wing was tracked for 4 s.*8\/9/);
  assert.equal(fjordResult({...r,reason:'timeout'}).title,'Time expired');
  assert.match(fjordResult(r,'Water impact').summary,/Water impact/);
});
