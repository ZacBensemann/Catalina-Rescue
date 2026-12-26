import test from 'node:test';
import assert from 'node:assert/strict';
import {Breakwater,radarSite,fuelSite} from '../src/game/Breakwater.ts';

const mission=()=>new Breakwater(false,true);
const at=(x,y=100,z=0)=>({x,y,z});
const boats=[1000,2000,3000].map(x=>({kind:'gunboat',id:'boat-'+x,position:at(x,0),hp:30}));
const fighter={id:'interceptor',kind:'fighter',position:at(500),hp:25};
const home=at(0,100,260);
const wire=m=>JSON.parse(JSON.stringify(m.state));

test('Blackout has no deadline or automatic branch and marks the nearest installation',()=>{
  const m=mission();
  assert.equal(m.state.blackout,true);
  assert.equal(m.state.fuelHp,100);
  assert.equal(m.update(90,boats,[home]),0);
  assert.equal(m.state.stage,'opening');
  assert.equal(m.state.seconds,0);
  assert.equal(m.state.route,null);
  assert.equal(m.state.scrambled,0);
  for(const site of [fuelSite,radarSite]){
    const target=m.guide(boats,site).target;
    assert.equal(target.distance,0);
  }
  const midpoint=at(radarSite.x,100,(radarSite.z+fuelSite.z)/2);
  assert.equal(m.guide(boats,midpoint).target.z,radarSite.z);
});

test('Radar first weakens ship guns, leaves reinforcements active and needs just two sinkings',()=>{
  const m=mission(),interval=m.gunInterval;
  m.damageRadar(100);
  assert.equal(m.update(5,boats,[]),350);
  assert.equal(m.state.route,'strike');
  assert.equal(m.state.firstSite,'radar');
  assert.equal(m.gunRange,260);
  assert.ok(m.gunInterval>interval);
  assert.equal(m.update(20,[...boats.slice(1),fighter],[home]),0);
  assert.equal(m.state.scrambled,4);
  assert.equal(m.state.stage,'strike');
  const survivors=[{...boats[1],hp:0},boats[2],fighter];
  assert.equal(m.update(35,survivors,[home]),600);
  assert.equal(m.state.scrambled,6);
  assert.equal(m.state.stage,'return');
  assert.equal(m.guide(survivors,home).target.distance,0);
  assert.equal(m.update(36,survivors,[at(301,100,260),at(0,59,260),at(0,451,260)]),0);
  assert.equal(m.update(37,survivors,[at(300,450,260)]),500);
  assert.equal(m.state.stage,'complete');
  assert.equal(m.state.fuelHp,100);
  assert.equal(m.state.bonus,1450);
  assert.equal(m.update(38,survivors,[home]),0);
});

test('Fuel first keeps radar online and credits distinct, in-band crew passes only',()=>{
  const m=mission(),roster=[fighter,...boats];
  m.damageFuel(150);
  assert.equal(m.update(1,roster,[fighter.position,at(1231),at(2000,59),at(3000,451)]),450);
  assert.equal(m.state.route,'recon');
  assert.equal(m.state.firstSite,'fuel');
  assert.equal(m.gunRange,550);
  assert.deepEqual(m.state.scanned,[]);
  assert.equal(m.update(2,roster,[at(1230,60),at(1000)]),0);
  assert.deepEqual(m.state.scanned,[boats[0].id]);
  assert.equal(m.guide(roster,at(1000)).target.x,2000);
  assert.equal(m.update(35,roster,[at(1000),at(2230,450)]),600);
  assert.equal(m.state.stage,'return');
  assert.equal(m.state.scrambled,0);
  assert.equal(m.update(36,roster,[at(0,60,260)]),500);
  assert.equal(m.state.stage,'complete');
  assert.equal(m.state.bonus,1550);
});

test('A pre-strike sinking triggers pursuit and counts toward recon without double-counting a scanned wreck',()=>{
  const m=mission();
  m.update(3,boats.slice(1),[]);
  assert.equal(m.state.scrambled,2);
  assert.equal(m.state.route,null);
  m.damageFuel(100);
  assert.equal(m.update(5,boats.slice(1),[at(3000)]),1050);
  assert.equal(m.state.stage,'return');
  assert.deepEqual(m.state.scanned,[boats[2].id]);
  m.update(70,boats.slice(1),[]);
  assert.equal(m.state.scrambled,2);

  const other=mission();
  other.damageFuel(100);
  other.update(1,boats,[at(1000)]);
  assert.equal(other.update(2,boats.slice(1),[at(1000)]),0);
  assert.equal(other.state.stage,'recon');
});

test('Damage starts one cumulative launch clock, and fuel destruction freezes its total',()=>{
  for(const [source,time,total] of [['radar',14.99,2],['fuel',15,4],['radar',29.99,4],['fuel',30,6]]){
    const m=mission();
    if(source==='radar')m.damageRadar(1);
    else m.damageFuel(1);
    m.update(50,boats,[]);
    assert.equal(m.state.scrambled,2);
    m.update(50+time,boats,[]);
    assert.equal(m.state.scrambled,total);
    m.damageFuel(100);
    m.update(100,boats,[]);
    assert.equal(m.state.scrambled,total);
  }
});

test('Damage to a boat alerts the air patrol without choosing a mission branch',()=>{
  const m=mission();
  const fleet=boats.map(b=>({...b,hp:95,maxHp:95}));
  m.update(2,[...fleet,{...fighter,hp:1,maxHp:50}],[]);
  assert.equal(m.state.scrambled,0);
  fleet[0].hp=94;
  assert.equal(m.update(3,fleet,[]),0);
  assert.equal(m.state.scrambled,2);
  assert.equal(m.state.route,null);
  assert.equal(m.state.stage,'opening');
  m.update(18,fleet,[]);
  assert.equal(m.state.scrambled,4);
});

test('The first destruction within a single frame locks the route and each optional bonus pays once',()=>{
  for(const first of ['fuel','radar']){
    const m=mission();
    if(first==='radar')m.damageRadar(100);
    m.damageFuel(100);
    m.damageRadar(100);
    assert.equal(m.state.firstSite,first);
    assert.equal(m.update(10,boats,[]),800);
    assert.equal(m.state.route,first==='fuel'?'recon':'strike');
    m.damageFuel(100);
    m.damageRadar(100);
    assert.equal(m.update(11,boats,[]),0);
    assert.equal(m.update(12,boats.slice(2),[]),600);
    assert.equal(m.update(13,boats.slice(2),[home]),500);
    assert.equal(m.state.bonus,1900);
  }
});

test('Fuel tank collision, swept hits and bomb sight follow the live installation and its wreck',()=>{
  const m=mission(),{x,z}=fuelSite;
  const shot=at(x,15,z-32),v={x:0,y:0,z:-400};
  const drop=at(x,18+4.905*64,z+720),velocity={x:0,y:0,z:-90};
  assert.equal(m.radarHeight(x+42,z),5);
  assert.equal(m.radarHeight(x+43,z),-10);
  assert.equal(m.radarHeight(x+22,z),18);
  assert.equal(m.hitsFuel(shot,v,.16),true);
  assert.equal(m.hitsFuel({...shot,y:19},v,.16),false);
  assert.equal(m.fuelRun({...drop,x:x+21},velocity),true);
  assert.equal(m.fuelRun({...drop,x:x+23},velocity),false);
  for(const damage of [NaN,Infinity,-20,0])m.damageFuel(damage);
  assert.equal(m.state.fuelHp,100);
  m.damageFuel(100);
  assert.equal(m.radarHeight(x,z),7);
  assert.equal(m.hitsFuel(shot,v,.16),false);
  assert.equal(m.fuelRun(drop,velocity),false);
  for(const original of [new Breakwater(),new Breakwater(true)]){
    assert.equal(original.radarHeight(x,z),-10);
    assert.equal(original.hitsFuel(shot,v,.16),false);
    assert.equal(original.fuelRun(drop,velocity),false);
  }
});

test('A wing follows the lead through damage, launch waves, branch selection and recovery',()=>{
  const lead=mission(),wing=new Breakwater();
  const sync=()=>{
    const snapshot=wire(lead);
    wing.sync(snapshot);
    assert.deepEqual(wire(wing),snapshot);
    assert.equal(wing.gunRange,lead.gunRange);
    assert.deepEqual(wing.guide(boats,home),lead.guide(boats,home));
  };
  sync();
  lead.damageFuel(19);
  lead.update(1,boats,[]);
  sync();
  lead.damageFuel(100);
  lead.update(4,boats,[at(2000)]);
  sync();
  assert.equal(wing.state.scrambled,2);
  lead.damageRadar(100);
  lead.update(5,boats,[at(1000)]);
  sync();
  lead.update(6,boats,[home]);
  sync();
  const final=wire(wing);
  wing.sync(wire(new Breakwater()));
  for(const invalid of [{fuelHp:-1},{fuelHp:101},{route:'strike'},{firstSite:'radar'},
    {stage:'strike',route:'strike',firstSite:'radar',coastalStrike:true}]){
    wing.sync({...wire(lead),...invalid,bonus:99999});
    assert.deepEqual(wire(wing),final);
  }
});

test('Blackout release sequence advances before the aircraft passes the mast',()=>{
  const op=mission(),v={x:0,y:0,z:-90};
  const start=at(radarSite.x,5+4.905*64,radarSite.z+1080);
  const countdown=op.approach(start,v);
  assert.equal(countdown.name,'Radar');
  assert.ok(Math.abs(countdown.seconds-4)<.001);
  assert.equal(op.approach({...start,x:start.x-40},v).lateral,40);
  assert.equal(op.approach({...start,x:start.x+20},v).lateral,-20);
  assert.equal(op.approach({...start,z:radarSite.z+630},v).name,'Fuel depot');
  assert.equal(op.approach({...start,z:fuelSite.z},v),undefined);
  assert.equal(op.approach(start,{x:0,y:0,z:0}),undefined);
  op.damageFuel(100);
  assert.equal(op.approach({...start,z:radarSite.z+630},v),undefined);
  assert.equal(new Breakwater().approach(start,v),undefined);
});

test('All shore sites and circular patrols have open water on every Pacific map',async()=>{
  const {terrain}=await import('./nature-world.mjs');
  const {pacificMaps}=await import('../src/world/PacificMaps.ts');
  for(const map of Object.keys(pacificMaps)){
    const world=terrain(map);
    const op=new Breakwater(false,true,map);
    const open=(x,z)=>assert.ok(world.getIslandCollisionHeight(x,z)<0,map+' blocked at '+x+', '+z);
    for(const site of [op.radarSite,op.fuelSite]){
      const radius=site===op.fuelSite?43:32;
      for(let dx=-radius;dx<=radius;dx+=4)
        for(let dz=-radius;dz<=radius;dz+=4)open(site.x+dx,site.z+dz);
      assert.equal(op.guide(boats,site).target.distance,0);
    }
    for(const [x,z] of op.patrols){
      for(let a=0;a<2*Math.PI;a+=.06){
        for(const r of [64,79,94])open(x-11/.14+Math.cos(a)*r,z-Math.sin(a)*r);
      }
    }
  }
});
