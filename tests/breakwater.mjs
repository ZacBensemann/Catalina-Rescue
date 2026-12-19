import test from 'node:test';
import assert from 'node:assert/strict';
import {Breakwater,onBombRun,radarSite} from '../src/game/Breakwater.ts';

const boats=[1000,2000,3000].map(x=>({id:String(x),position:{x,z:0}}));
const home={x:0,y:100,z:260};
const pass=(x,y=120)=>({x,y,z:0});

test('Breakwater credits an exact-deadline kill and awards each strike step once',()=>{
  const mission=new Breakwater();
  assert.equal(mission.update(44.9,boats,[pass(1000)]),0);
  assert.equal(mission.state.seconds,1);
  assert.equal(mission.update(45,boats.slice(1),[home]),250);
  assert.equal(mission.state.stage,'strike');
  assert.equal(mission.update(51,boats.slice(2),[home]),0);
  assert.equal(mission.update(52,[],[home]),500);
  assert.equal(mission.state.stage,'return');
  assert.equal(mission.update(53,[],[home,home]),500);
  assert.equal(mission.update(54,[],[home]),0);
  assert.deepEqual(mission.state,{stage:'complete',route:'strike',seconds:0,scanned:[],bonus:1250,radarHp:100});
});

test('Breakwater locks recon at timeout and credits distinct passes across pilots',()=>{
  const mission=new Breakwater();
  mission.update(45,boats,[pass(1231),pass(2000,59),pass(3000,451)]);
  assert.equal(mission.state.route,'recon');
  assert.deepEqual(mission.state.scanned,[]);
  assert.equal(mission.update(46,boats,[pass(1230,60),pass(1000)]),0);
  assert.deepEqual(mission.state.scanned,['1000']);
  assert.equal(mission.update(48,boats.slice(1),[pass(1000)]),0);
  assert.equal(mission.state.stage,'recon');
  assert.equal(mission.update(50,boats.slice(1),[pass(1000),pass(2000,450)]),500);
  assert.deepEqual(mission.state.scanned,['1000','2000']);
  assert.equal(mission.update(51,[],[{...home,z:561},{...home,y:59}]),0);
  assert.equal(mission.update(52,[],[{...home,z:560}]),500);
  assert.equal(mission.state.stage,'complete');
  assert.equal(mission.state.bonus,1000);
});

test('Breakwater counts a late sinking and a scan without adding a wreck to scans',()=>{
  const mission=new Breakwater();
  assert.equal(mission.update(45.01,boats.slice(1),[pass(3000)]),500);
  assert.equal(mission.state.route,'recon');
  assert.equal(mission.state.stage,'return');
  assert.deepEqual(mission.state.scanned,['3000']);
});

test('Breakwater guest follows host scans and chooses its own closest unresolved contact',()=>{
  const lead=new Breakwater(), wing=new Breakwater();
  lead.update(46,boats,[pass(1000)]);
  wing.sync(JSON.parse(JSON.stringify(lead.state)));
  assert.equal(wing.guide(boats,pass(1000)).target.x,2000);
  assert.equal(wing.guide(boats,pass(2900)).target.x,3000);
  assert.equal(wing.guide(boats,pass(2900)).target.bearing,90);
  wing.sync({stage:'complete'});
  assert.equal(wing.state.stage,'recon');
  lead.update(47,boats,[pass(3000)]);
  wing.sync(lead.state);
  assert.deepEqual(wing.guide(boats,home).target,{x:0,z:260,distance:0,bearing:0});
});

test('Breakwater lead calculates the moving patrol release window',()=>{
  const v={x:0,y:0,z:-91},target=[{id:'gunboat-1',position:{x:82,z:-409},yaw:.84}];
  assert.ok(onBombRun({x:0,y:320,z:305},v,target));
  assert.ok(!onBombRun({x:0,y:320,z:480},v,target));
});

test('Radar damage is replicated, reduces naval range and grants one team bonus',()=>{
  const lead=new Breakwater(), wing=new Breakwater();
  assert.equal(lead.gunRange,550);
  const initial=lead.gunInterval;
  lead.damageRadar(14);
  lead.damageRadar(NaN);
  wing.sync(JSON.parse(JSON.stringify(lead.state)));
  assert.equal(wing.state.radarHp,86);
  assert.equal(lead.update(10,boats,[]),0);
  lead.damageRadar(100);
  assert.equal(lead.update(11,boats,[]),350);
  assert.equal(lead.update(12,boats,[]),0);
  wing.sync(lead.state);
  assert.equal(wing.gunRange,260);
  assert.ok(wing.gunInterval>initial);
  assert.equal(wing.state.bonus,350);
  assert.equal(lead.update(42,boats.slice(1),[]),250);
  assert.equal(lead.state.bonus,600);
});

test('Swept fire crosses the tower, clears the wreck and preserves the pier',()=>{
  const op=new Breakwater();
  const {x,z}=radarSite;
  const v={x:0,y:0,z:-250}, p={x,y:24,z:z-9};
  assert.ok(op.hitsRadar(p,v,.08));
  assert.ok(!op.hitsRadar({...p,x:x+10},v,.08));
  assert.ok(op.radarRun({x,y:319,z:z+720},{x:0,y:0,z:-90}));
  op.damageRadar(100);
  assert.ok(!op.hitsRadar(p,v,.08));
  assert.equal(op.radarHeight(x,z+26),2.6);
  assert.equal(op.radarHeight(x+50,z),-10);
  assert.ok(!op.radarRun({x,y:319,z:z+720},{x:0,y:0,z:-90}));
});
