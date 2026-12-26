import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks,stripTypeScriptTypes} from 'node:module';

const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.[cm]?[jt]s$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('.ts'))return next(url,ctx);
    return {format:'module',shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})};
  }
});
const {EvacCoop}=await import('../src/game/EvacCoop.ts');
const {EvacMission}=await import('../src/game/EvacMission.ts');
const {packWingmanState,unpackWingmanState}=await import('../src/net/MultiplayerProtocol.ts');
hooks.deregister();

const sites=[{x:500,z:-900,people:2,name:'One'},{x:1600,z:0,people:3,name:'Two'},{x:850,z:1400,people:4,name:'Three'}];
const wet=i=>({...sites[i],speed:12,y:1,onWater:true});
const away={x:-1200,z:-500,y:100,speed:95,onWater:false};
const tender={x:550,z:450,y:50,speed:95,onWater:false};
const mission=()=>new EvacMission(sites,tender,{x:0,z:0},'veteran');

function pair(){
  const a=mission(),b=mission();
  const pilot={id:'guest',name:'Tui',seat:'wingman',ready:true};
  let world,planes=[];
  const lead=new EvacCoop({flightId:12},a,{seed:1},{mySeat:'pilot',playerId:'lead',players:[pilot],getInterpolatedWingmen:()=>planes});
  const wing=new EvacCoop({joinedId:12},b,{seed:1},{mySeat:'wingman',playerId:'guest',players:[pilot],getLatestSnapshot:()=>world});
  function advance(seconds,host,guest,id=12){
    const raw=packWingmanState({name:'free',flightId:id,onWater:guest.onWater,airframe:'rescue',
      pose:{pos:guest,quat:{x:0,y:0,z:0,w:1},vel:{x:guest.speed/1.94384,y:0,z:0},hull:1,throttle:.2,flaps:1},
      turret:{yaw:0,pitch:0,firing:false}},0);
    planes=[unpackWingmanState({...raw,from:pilot.id})];
    lead.update(seconds,host);
    world={extra:{flightId:12,evac:structuredClone(lead.snapshot())}};
    wing.update(seconds,guest);
    assert.equal(b.hud.aboard,a.hud.aboard);
    assert.equal(b.hud.phase,a.hud.phase);
    assert.equal(b.hud.site,a.hud.site);
  }
  return {lead,wing,a,b,advance,pilot};
}

test('Shared pickups have one owner, per-plane mass and independent tender passes',()=>{
  const {lead,wing,a,b,advance}=pair();
  advance(1,away,wet(0));
  assert.equal(a.hud.team.boarding,'Tui');
  assert.equal(b.hud.hint,'loading');
  assert.equal(a.hud.hint,'approach');
  advance(2,wet(0),wet(0));
  assert.equal(wing.passengers,2);
  assert.equal(lead.passengers,0);
  advance(3,wet(1),away);
  advance(3,away,wet(2));
  assert.equal(wing.passengers,6);
  assert.equal(lead.passengers,3);
  advance(1,tender,away);
  assert.equal(a.hud.phase,'extract');
  assert.equal(lead.passengers,0);
  assert.equal(b.hud.team.delivered,3);
  advance(1,away,tender);
  assert.equal(wing.passengers,0);
  assert.equal(b.hud.phase,'success');
  assert.equal(b.delivered,9);
});

test('One pilot cannot finish a different pilot’s boarding timer',()=>{
  const {lead,wing,advance}=pair();
  advance(2,away,wet(0));
  advance(1,wet(0),away);
  assert.equal(lead.passengers,0);
  advance(2,wet(0),away);
  assert.equal(lead.passengers,2);
  assert.equal(wing.passengers,0);
});

test('An old pose, high pass, speedboat or unready wingman cannot collect a group',()=>{
  const {a,b,advance,pilot}=pair();
  advance(3,away,wet(0),11);
  advance(3,away,{...wet(0),y:45});
  advance(3,away,{...wet(0),speed:58});
  advance(3,away,{...wet(0),onWater:false});
  pilot.ready=false;
  advance(3,away,wet(0));
  assert.equal(a.hud.loading,0);
  assert.equal(b.hud.site,1);
});

test('A lost wingman transfers passengers to the lead instead of blocking extraction',()=>{
  const {a,lead,advance,pilot}=pair();
  advance(3,away,wet(0));
  advance(a.hud.seconds,away,away);
  advance(a.hud.seconds,away,away);
  pilot.seat='none';
  advance(1,away,away);
  assert.equal(lead.passengers,2);
  advance(1,tender,away);
  assert.equal(a.hud.phase,'success');
  assert.equal(a.delivered,2);
});

test('Three missed stops end both flights without creating a phantom extraction',()=>{
  const {a,b,advance}=pair();
  for(let i=0;i<3;i++)advance(a.hud.seconds,away,away);
  assert.equal(a.hud.phase,'failed');
  assert.equal(b.hud.missed,9);
  assert.equal(b.delivered,0);
});
