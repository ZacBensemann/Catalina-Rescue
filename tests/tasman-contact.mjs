import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {raftX,raftZ,rescueStart,readRescueOrder,rescueContact,pickupRank} from '../src/game/TasmanContact.ts';
import {TasmanRescue} from '../src/game/TasmanRescue.ts';
import {packWingmanState,unpackWingmanState} from '../src/net/MultiplayerProtocol.ts';
import {coastalHeights} from '../src/world/CoastalHeights.ts';

test('All 15 surface and airborne starts point at the raft over actual Tasman open water',()=>{
  const bytes=readFileSync(new URL('../public/tasman.bin',import.meta.url));
  assert.equal(bytes.length,601*801*2);
  const grid=coastalHeights(new Int16Array(bytes.buffer,bytes.byteOffset,bytes.length/2),601);
  // Tasman.ts uses two triangles per 80 m cell. Check all four corners so
  // neither the hull nor its wingtips path can fall on an interpolated beach.
  function sea(x,z){
    const u=Math.floor((x+24000)/80),v=Math.floor((z+40000)/80);
    assert.ok(u>=0 && u<600 && v>=0 && v<800);
    const i=u+v*601;
    assert.ok(Math.max(grid[i],grid[i+1],grid[i+601],grid[i+602])<=0,
      'Land on rescue approach at '+x+', '+z);
  }
  sea(raftX,raftZ);
  for(const air of [false,true]){
    const starts=[];
    for(let slot=0;slot<15;slot++){
      const s=rescueStart(slot,air),range=air?2000:145;
      const sin=Math.sin(s.heading),cos=Math.cos(s.heading);
      assert.equal(s.y,air?145:2.15);
      assert.ok(Math.hypot(s.x-sin*range-raftX,s.z-cos*range-raftZ)<1e-6);
      for(const other of starts)assert.ok(Math.hypot(s.x-other.x,s.z-other.z)>32);
      starts.push(s);
      for(let d=0;d<=range;d+=5)for(const offset of [-16,0,16]){
        sea(s.x-d*sin+offset*cos,s.z-d*cos-offset*sin);
      }
    }
  }
});

test('Rescue orders survive JSON transport including the no-contact sentinel and last crew slot',()=>{
  const mission=new TasmanRescue(true);
  for(const [dt,signal] of [[.1,false],[.1,true],[1,false],[1,true],[2,false]]){
    mission.step(dt,signal,dt===.1?undefined:{id:'wing',speed:1,distance:20,wet:true});
    const order={flightId:21,slot:14,air:true,status:mission.status};
    assert.deepEqual(readRescueOrder(JSON.parse(JSON.stringify(order))),order);
  }
  assert.equal(mission.status.phase,'saved');
  const order={flightId:1,slot:0,air:false,status:new TasmanRescue().status};
  assert.deepEqual(readRescueOrder(order),order);
});

test('Invalid flight identifiers, spawn slots and status ranges cannot produce rescue orders',()=>{
  const order={flightId:4,slot:2,air:true,status:new TasmanRescue(true).status};
  for(const bad of [null,undefined,{},...[
    {flightId:0},{flightId:1.5},{flightId:Number.MAX_SAFE_INTEGER+1},
    {slot:-1},{slot:15},{slot:1.5},{air:'false'},{status:null}
  ].map(p=>({...order,...p}))])assert.equal(readRescueOrder(bad),undefined);
  for(const patch of [{phase:'missing'},{seconds:-1},{seconds:181},{seconds:NaN},
    {distance:-1},{distance:100000},{distance:Infinity},{progress:-.1},{progress:1.1},
    {progress:NaN},{human:1},{hold:-.1},{hold:3.01},{hold:NaN}]){
    assert.equal(readRescueOrder({...order,status:{...order.status,...patch}}),undefined);
  }
});

function wing(){
  const state={flightId:7,name:'tasman',airframe:'rescue',onWater:true,
    pose:{pos:{x:raftX+36,y:2.15,z:raftZ+48},quat:{x:0,y:0,z:0,w:1},
      vel:{x:0,y:-4,z:-12},throttle:.1,hull:.8,flaps:1},
    turret:{yaw:0,pitch:0,firing:false}};
  return unpackWingmanState({...packWingmanState(state,100),from:'wing'});
}

test('A genuine wing packet preserves contact id, 3D range and horizontal speed',()=>{
  const w=wing();
  assert.deepEqual(rescueContact(w,7),{id:'wing',distance:60,speed:12,wet:true});
  w.pose.pos.y+=80;
  assert.deepEqual(rescueContact(w,7),{id:'wing',distance:100,speed:12,wet:false});
});

test('A parachute order uses both coordinates within the 1800 m rescue circle',()=>{
  const base={flightId:7,slot:14,air:true,status:new TasmanRescue(true).status};
  for(const position of [{},{x:raftX+1800,z:raftZ},{x:raftX-1080,z:raftZ+1440},{x:raftX,z:0}]){
    const order={...base,...position};
    assert.deepEqual(readRescueOrder(JSON.parse(JSON.stringify(order))),order);
  }
  for(const position of [{x:raftX},{z:raftZ},{x:null,z:raftZ},{x:raftX,z:'0'},
    {x:Infinity,z:raftZ},{x:raftX,z:NaN},{x:raftX-1800.01,z:raftZ},
    {x:raftX+1300,z:raftZ-1300}]){
    assert.equal(readRescueOrder({...base,...position}),undefined);
  }
});

test('Launches and pilot ranges share the new touchdown point without shifting legacy missions',()=>{
  const x=raftX+325.5,z=raftZ-170.25;
  for(let slot=0;slot<15;slot++)for(const air of [true,false]){
    const a=rescueStart(slot,air),b=rescueStart(slot,air,x,z);
    assert.equal(b.heading,a.heading);
    assert.equal(b.y,a.y);
    assert.ok(Math.abs(b.x-a.x-(x-raftX))<1e-6);
    assert.ok(Math.abs(b.z-a.z-(z-raftZ))<1e-6);
    const w=wing();
    w.pose.pos=b;
    assert.ok(Math.abs(rescueContact(w,7,x,z).distance-Math.hypot(air?2000:145,b.y-2.15))<1e-6);
  }
  const w=wing();
  w.pose.pos={x,y:2.15,z};
  assert.equal(rescueContact(w,7,x,z).distance,0);
  assert.ok(rescueContact(w,7).distance>100);
});

test('A mismatched, destroyed or nonfinite aircraft cannot advance the pickup',()=>{
  const w=wing();
  for(const patch of [{flightId:6},{name:'lagoon'},{airframe:'escort'},{airframe:'gunship'}]){
    assert.equal(rescueContact({...w,...patch},7),undefined);
  }
  for(const patch of [{hull:0},{throttle:Infinity},{vel:{...w.pose.vel,x:NaN}},
    {pos:{...w.pose.pos,z:Infinity}},{quat:{...w.pose.quat,y:NaN}}]){
    assert.equal(rescueContact({...w,pose:{...w.pose,...patch}},7),undefined);
  }
});

test('False water contact, excessive descent and an overturned hull all block boarding',()=>{
  for(const change of [w=>w.onWater=false,w=>w.pose.vel.y=-4.01,w=>w.pose.pos.y=5.2,
    w=>w.pose.quat={x:0,y:0,z:1,w:0}]){
    const w=wing();
    change(w);
    assert.equal(rescueContact(w,7).wet,false);
  }
});

test('Eligible crews outrank closer flypasts and fast taxis, with nearest eligible winning',()=>{
  const edge=rescueContact(wing(),7);
  const near={...edge,distance:49};
  assert.ok(pickupRank(near)<pickupRank(edge));
  for(const other of [{...edge,distance:1,wet:false},{...edge,distance:0,speed:12.01},
    {...edge,distance:60.01}])assert.ok(pickupRank(edge)<pickupRank(other));
  assert.ok(pickupRank({...edge,distance:61})<pickupRank({...edge,distance:90}));
});

test('Out-of-range speed and malformed rescuer details never reach the pilot readout',()=>{
  const order={flightId:5,slot:0,air:true,status:{phase:'pickup',distance:48,seconds:76,human:true,
    hold:2,progress:.85,rescuerId:'pilot',rescuer:'Kea',speedKnots:14}};
  assert.deepEqual(readRescueOrder(order),order);
  for(const invalid of [{speedKnots:-1},{speedKnots:Infinity},{rescuer:{}},{rescuerId:[]},{rescuer:'x'.repeat(49)}]){
    assert.equal(readRescueOrder({...order,status:{...order.status,...invalid}}),undefined);
  }
});
