import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {Scene,Vector3,Quaternion} from 'three';
import {wanakaGrid,wanakaHeight,haweaLevel} from '../src/world/WanakaGrid.ts';
import {packWorldSnapshot,unpackWorldSnapshot} from '../src/net/MultiplayerProtocol.ts';
import {FlightDynamics} from '../src/physics/FlightDynamics.ts';
import {joinPosition} from '../src/game/JoinPosition.ts';
import {TagBot,TagRound,tagBoundary,tagDistance,tagReentry,wanakaTagCenter,wanakaTagStart,readTagFrame,outside} from '../src/game/TagRound.ts';

const bytes=readFileSync(new URL('../public/wanaka.bin',import.meta.url));
const grid=wanakaGrid(new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2));
const ground=(x,z)=>wanakaHeight(grid,x,z)??haweaLevel(grid,x,z);
const start=wanakaTagStart(ground);
const quat=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),start.heading);
const ship={pos:start.pos,vel:new Vector3(0,0,-72).applyQuaternion(quat),quat,throttle:.85,hull:1,flaps:0};

test('Lake Wānaka court straddles headlands with 16 clear starts and reentry sectors',()=>{
  assert.ok(ship.vel.x< -60 && ship.vel.z>20);
  assert.ok(outside(start.pos) && !outside(start.pos,true));
  const traffic=[ship.pos],entries=[];
  for(let i=0;i<15;i++){
    const {pos,velocity}=joinPosition(ship,i,ground,traffic);
    assert.ok(traffic.every(p=>pos.distanceTo(p)>45));
    traffic.push(pos);
    for(let t=0;t<=6;t+=.2){
      const p=pos.clone().addScaledVector(velocity,t);
      assert.ok(!outside(p,true) && p.y>ground(p.x,p.z)+100);
    }
  }
  for(let i=0;i<16;i++){
    const {pos,heading}=tagReentry(0,ground,entries,true);
    assert.ok(!outside(pos,true) && entries.every(p=>pos.distanceTo(p)>240));
    entries.push(pos);
    for(let d=0;d<=650;d+=10){
      assert.ok(pos.y>=ground(pos.x-d*Math.sin(heading),pos.z-d*Math.cos(heading))+95);
    }
  }
  const rails=tagBoundary(ground,true);
  assert.ok(rails.some(p=>ground(p.x,p.z)>50) && rails.some(p=>ground(p.x,p.z)===0));
  for(const p of rails){
    assert.ok(Math.abs(tagDistance(p,true)-2000)<1e-6);
    assert.ok(p.y>ground(p.x,p.z));
  }
});

test('Runners exchange tags over Lake Wānaka for three full rounds',()=>{
  for(const skill of ['cadet','veteran','ace']){
    const bots=[0,1,2].map(i=>new TagBot(i,skill,ground,false,true));
    const pilot={id:'lead',position:new Vector3(),velocity:new Vector3()};
    const match=new TagRound(true),poses=[...bots,pilot];
    for(const b of bots)assert.ok(b.velocity.clone().normalize().dot(ship.vel)>71);
    for(let i=0;i<5400;i++){
      const t=i/30;
      pilot.position.set(wanakaTagCenter.x+610*Math.sin(t*.17),285,wanakaTagCenter.z+610*Math.cos(t*.17));
      pilot.velocity.set(103.7*Math.cos(t*.17),0,-103.7*Math.sin(t*.17));
      for(const b of bots){
        b.step(1/30,t,match.frame.it||bots[0].id,poses);
        const p=b.position;
        assert.ok(!outside(p,true) && p.y>ground(p.x,p.z)+60);
      }
      match.advance(1/30,poses,ground);
    }
    assert.equal(match.frame.time,0);
    assert.ok(match.frame.rows.filter(r=>r.tags).length>=2,skill);
  }
});

test('Formation accepts only matching Wānaka tag flights and recovers late guests inside the court',async t=>{
  const hooks=registerHooks({
    resolve(name,ctx,next){return next(name.startsWith('.') && !/\.\w+$/.test(name)?name+'.ts':name,ctx);},
    load(url,ctx,next){
      if(!url.endsWith('.ts'))return next(url,ctx);
      return {format:'module',shortCircuit:true,
        source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})};
    }
  });
  const {Formation}=await import('../src/game/Formation.ts');
  const {multiplayer:net}=await import('../src/net/MultiplayerClient.ts');
  hooks.deregister();
  net._room={hostId:'h',players:[{id:'h',host:true,name:'Lead',seat:'pilot',ready:true},
    {id:'w',host:false,name:'Wing',seat:'wingman',ready:true}]};
  net._playerId='h';
  let world;
  t.mock.method(net,'broadcastWorldSnapshot',msg=>{
    world=unpackWorldSnapshot(packWorldSnapshot({...msg,tick:1},1));return true;
  });
  t.mock.method(net,'getInterpolatedWingmen',()=>[]);
  const make=()=>Object.assign(new Formation(new Scene(),'free',0,start.pos,ground),
    {nature:'tag',tasmanArena:true,wanaka:true,fighter:'corsair'});
  const host=make(),lead=new FlightDynamics(),wing=new FlightDynamics();
  lead.configureLand('corsair','air',start.pos,start.heading);
  const round=new TagRound(true);
  round.advance(6,[{id:'h',position:ship.pos},{id:'w',position:joinPosition(ship,0,ground,[]).pos}],ground);
  assert.equal(round.frame.it,'w');
  host.airTag=round.frame;
  const publish=()=>host.publish(lead,1,{enemies:[],sunkBoats:[]},{missionTime:6,state:'playing',score:0},{formationSample:()=>({})});
  host.queenstown=true;
  publish();
  assert.equal(world,undefined);
  host.queenstown=false;
  publish();
  net._playerId='w';
  const guest=make();
  t.after(()=>{guest.dispose();host.dispose();net.resetRoomState();net._playerId=null;});
  assert.deepEqual(readTagFrame(world.extra.airTag),round.frame);
  assert.ok(world.extra.wanaka && world.extra.tasmanArena && !world.extra.alpineFlight && !world.extra.queenstown);
  for(const patch of [{wanaka:false},{queenstown:true},{tasmanArena:false},{map:'rift'},{nature:undefined},{alpineFlight:true}]){
    const mixed={...world,extra:{...world.extra,...patch}};
    assert.equal(guest.matchesTag(mixed),false);
    guest.join(wing,mixed,ground);
    assert.equal(guest.joinedId,undefined);
  }
  guest.join(wing,world,ground);
  assert.equal(guest.joinedId,host.flightId);
  assert.ok(wing.position.distanceTo(ship.pos)<150);
  guest.joinedId=undefined;
  world.ship.pos={x:0,y:310,z:0};
  guest.join(wing,world,ground);
  assert.equal(guest.joinedId,host.flightId);
  assert.ok(Math.abs(tagDistance(wing.position,true)-650)<.001);
});
