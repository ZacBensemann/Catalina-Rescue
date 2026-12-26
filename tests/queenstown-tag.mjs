import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Quaternion,Vector3} from 'three';
import {queenstownGrid,queenstownHeight} from '../src/world/QueenstownGrid.ts';
import {packWorldSnapshot,unpackWorldSnapshot} from '../src/net/MultiplayerProtocol.ts';
import {joinPosition} from '../src/game/JoinPosition.ts';
import {TagBot,TagRound,arenaRadius,tagBoundary,tagReentry,queenstownTagStart,readTagFrame,outside} from '../src/game/TagRound.ts';

const grid=queenstownGrid(new Int16Array(readFileSync(new URL('../public/queenstown.bin',import.meta.url)).buffer));
const ground=(x,z)=>queenstownHeight(grid,x,z)??0;
const start=queenstownTagStart(ground);
const quat=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),start.heading);
const ship={pos:start.pos,vel:new Vector3(0,0,-72).applyQuaternion(quat),quat,throttle:.85,hull:1,flaps:0};

test('Queenstown opens toward Frankton Arm with 16 clear flight paths and safe reentry sectors',()=>{
  assert.ok(ship.vel.x< -68 && ship.vel.z>12);
  const traffic=[];
  for(let i=0;i<15;i++){
    const {pos,velocity}=joinPosition(ship,i,ground,traffic);
    assert.ok([...traffic,ship.pos].every(p=>pos.distanceTo(p)>45));
    traffic.push(pos);
    for(let t=0;t<=6;t+=.2){
      const p=pos.clone().addScaledVector(velocity,t);
      assert.ok(!outside(p) && p.y>ground(p.x,p.z)+100);
    }
  }
  const starts=[];
  for(let i=0;i<16;i++){
    const {pos,heading}=tagReentry(0,ground,starts);
    assert.ok(!outside(pos)&&starts.every(p=>pos.distanceTo(p)>240));
    starts.push(pos);
    for(let d=0;d<=650;d+=10){
      const h=ground(pos.x-d*Math.sin(heading),pos.z-d*Math.cos(heading));
      assert.ok(pos.y>=h+95);
    }
  }
  for(const p of tagBoundary(ground)){
    assert.ok(Math.abs(Math.hypot(p.x,p.z)-arenaRadius)<1e-6);
    assert.ok(p.y>ground(p.x,p.z));
  }
});

test('Queenstown pilots share a tag and rejoin penalty over the packed world snapshot',()=>{
  const match=new TagRound();
  const wing=joinPosition(ship,0,ground,[]);
  const pilots=[{id:'lead',position:ship.pos,velocity:ship.vel},{id:'wing',position:wing.pos,velocity:wing.velocity}];
  for(let i=0;i<120;i++)match.advance(.05,pilots,ground);
  assert.equal(match.frame.it,'wing');
  assert.equal(match.frame.rows[0].points,10);
  match.crash('lead');
  const packet=packWorldSnapshot({
    tick:120,ship,turret:{yaw:0,pitch:0,firing:false},objectives:[],enemies:[],
    mission:{state:'playing',missionTime:6,score:0,rescued:0,defused:0,enemiesDestroyed:0},
    extra:{sortie:'free',nature:'tag',flightId:23,map:'lagoon',tasmanArena:true,queenstown:true,airTag:match.frame}
  },6000);
  const {extra}=unpackWorldSnapshot(JSON.parse(JSON.stringify(packet)));
  assert.equal(extra.queenstown,true);
  assert.equal(extra.tasmanArena,true);
  assert.equal(extra.map,'lagoon');
  assert.deepEqual(readTagFrame(extra.airTag),match.frame);
  assert.equal(extra.airTag.rows[0].penalty,5);
});

test('The ridge southwest of NZQN breaks a tag until both pilots climb clear',()=>{
  const match=new TagRound();
  const pilots=[-1,1].map(i=>({id:String(i),position:new Vector3(-1050+43*i,28,650+42*i),velocity:new Vector3()}));
  assert.ok(pilots.every(({position:p})=>ground(p.x,p.z)<p.y));
  assert.ok(ground(-1050,650)>28);
  match.advance(6,pilots,ground);
  assert.equal(match.frame.target,'');
  assert.equal(match.frame.rows[0].tags,0);
  for(const p of pilots)p.position.y=70;
  match.advance(2,pilots,ground);
  assert.equal(match.frame.rows[0].tags,1);
});

test('Queenstown runners exchange tags without entering rock or leaving the court',()=>{
  for(const skill of ['cadet','veteran','ace']){
    const bots=[0,1,2].map(i=>new TagBot(i,skill,ground,true));
    const pilot={id:'lead',position:new Vector3(),velocity:new Vector3()};
    const match=new TagRound(),poses=[...bots,pilot];
    for(const b of bots)assert.ok(b.velocity.clone().normalize().dot(ship.vel)>71);
    for(let i=0;i<5400;i++){
      const t=i/30;
      pilot.position.set(610*Math.sin(t*.17),285,610*Math.cos(t*.17));
      pilot.velocity.set(103.7*Math.cos(t*.17),0,-103.7*Math.sin(t*.17));
      for(const b of bots){
        b.step(1/30,t,match.frame.it||bots[0].id,poses);
        const p=b.position;
        assert.ok(!outside(p)&&p.y>ground(p.x,p.z)+60);
      }
      match.advance(1/30,poses,ground);
    }
    assert.equal(match.frame.time,0);
    assert.ok(match.frame.rows.filter(r=>r.tags).length>=2,skill);
  }
});
