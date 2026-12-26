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
  assert.deepEqual(mission.state,{stage:'complete',route:'strike',seconds:0,scanned:[],bonus:1250,radarHp:100,scrambled:4});
});

const fighter={kind:'fighter',hp:52,id:'fighter-1',position:{x:82,z:-409},yaw:.84};
const wreck={kind:'gunboat',hp:0,id:'wreck',position:{x:82,z:-409},yaw:.84};

test('Strike scrambles pairs on a cumulative clock even while returning, without replacing losses',()=>{
  const mission=new Breakwater(),away=[pass(3000)];
  mission.update(10,boats,away);
  assert.equal(mission.state.scrambled,0);
  assert.equal(mission.update(13,[...boats.slice(1),fighter,wreck],away),250);
  assert.equal(mission.state.scrambled,2);
  assert.equal(mission.guide([fighter,...boats.slice(1),wreck],home).order,'Strike · Sink 2 remaining');
  assert.equal(mission.update(19.99,[fighter,wreck],away),500);
  assert.equal(mission.state.stage,'return');
  assert.equal(mission.state.scrambled,2);
  mission.update(20,[fighter],away);
  assert.equal(mission.state.scrambled,4);
  mission.update(26.99,[],away);
  assert.equal(mission.state.scrambled,4);
  mission.update(27,[],away);
  assert.equal(mission.state.scrambled,6);
  assert.equal(mission.update(30,[fighter],[home]),500);
  assert.equal(mission.state.bonus,1250);
  assert.equal(mission.state.stage,'complete');
});

test('Destroying radar prevents additional pairs but cannot recall fighters or cancel the first pair',()=>{
  for(const [cut,total] of [[0,2],[6.99,2],[7,4],[14,6]]){
    const m=new Breakwater();
    if(!cut)m.damageRadar(100);
    m.update(5,boats.slice(1),[]);
    m.update(5+cut,boats.slice(1),[]);
    m.damageRadar(100);
    m.update(60,boats.slice(1),[]);
    assert.equal(m.state.scrambled,total);
    assert.equal(m.state.bonus,600);
  }
});

test('Guests receive the cumulative launch total and count only living pursuit aircraft',()=>{
  const host=new Breakwater(),guest=new Breakwater();
  host.update(3,boats.slice(1),[]);
  host.update(20,boats.slice(1),[]);
  guest.sync(JSON.parse(JSON.stringify(host.state)));
  const guide=guest.guide([...boats.slice(1),fighter,{...fighter,hp:0},wreck],home);
  assert.equal(guide.scrambled,6);
  assert.equal(guide.pursuers,1);
  assert.equal(guide.target.x,2000);
  guest.sync({...host.state,scrambled:8});
  assert.equal(guest.state.scrambled,6);
  const opening=new Breakwater().guide([{...boats[0],id:'gunboat-1'},fighter,...boats.slice(1)],home);
  assert.equal(opening.pursuers,1);
  assert.equal(opening.target.x,1000);
});

test('Recon never scrambles, scans aircraft or assigns bombs to aircraft and wrecks',()=>{
  const m=new Breakwater();
  const roster=[...boats,fighter,wreck];
  m.update(45,roster,[{...fighter.position,y:100}]);
  assert.equal(m.state.stage,'recon');
  assert.deepEqual(m.state.scanned,[]);
  m.update(80,roster,[pass(1000),pass(2000)]);
  assert.equal(m.state.stage,'return');
  assert.equal(m.state.scrambled,0);
  assert.deepEqual(m.state.scanned,['1000','2000']);
  const p={x:0,y:320,z:305},v={x:0,y:0,z:-91};
  assert.ok(!onBombRun(p,v,[fighter,wreck]));
  assert.ok(onBombRun(p,v,[fighter,{...wreck,hp:1}]));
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
