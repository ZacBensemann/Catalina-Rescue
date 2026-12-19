import test from 'node:test';
import assert from 'node:assert/strict';
import {Quaternion, Vector3} from 'three';
import {Escorts} from '../src/game/Escorts.ts';
import {EnemyTacticsAI,fighterAim} from '../src/ai/EnemyTacticsAI.ts';

const levels=['cadet','veteran','ace'];

test('Every duel fighter targets the closer living pilot, including a lone fighter',()=>{
  const lead=new Vector3(0,100,0), rival=new Vector3(0,100,-400);
  const group=new Escorts(0,lead,undefined,'veteran',true);
  const bandit=new Vector3(0,100,-300);
  group.trackWing('downed',bandit,new Vector3(),0);
  group.trackWing('rival',rival,new Vector3(),1);
  for(const index of [0,1,2]){
    assert.equal(group.opponent(index,bandit,lead).pilotId,'rival');
    assert.equal(group.opponent(index,bandit,new Vector3(0,100,-250)),undefined);
  }
  group.update(.016,lead,new Quaternion(),{});
  assert.equal(group.opponent(0,bandit,lead),undefined);
});

test('Enemy rounds sweep the moving rival with the same 10.5 m allowance as the lead',()=>{
  const group=new Escorts(0,new Vector3(),undefined,'veteran',true);
  const hits=[];
  group.onWingHit=(id,dmg)=>hits.push([id,dmg]);
  group.trackWing('rival',new Vector3(14,100,0),new Vector3(90,0,0),1);
  const hit=x=>group.absorb(new Vector3(x,100,-9),new Vector3(0,0,-180),.05,8,{spawnFireFlash(){}});
  assert.equal(hit(-2),false);
  assert.equal(hit(0),true);
  assert.deepEqual(hits,[['rival',8]]);
});

test('Fighter rounds lead crossing targets more and disperse less at higher skill',t=>{
  const origin=new Vector3(),target=new Vector3(0,0,-200);
  const aim=velocity=>levels.map(skill=>fighterAim(origin,target,velocity,185,skill).x);
  const random=t.mock.method(Math,'random',()=>.5);
  const [low,mid,high]=aim(new Vector3(60,0,0));
  assert.ok(0<low && low<mid && mid<high);
  random.mock.mockImplementation(()=>.9);
  const [wide,normal,tight]=aim(new Vector3());
  assert.ok(wide>normal && normal>tight && tight>0);
});

function engage(skill, distance=165) {
  const lead=new Vector3(0,100,0);
  const escorts=new Escorts(1,lead,undefined,skill);
  const ship=escorts.ships[0];
  ship.cooldown=0;
  const enemy={position:ship.position.clone().add(new Vector3(0,0,-distance)),
    velocity:new Vector3(55,0,0), hp:10};
  let shot;
  escorts.update(1/60,lead,new Quaternion(),{
    enemies:[enemy],
    spawnPlayerProjectile(origin,aim,speed,damage){shot={lead:aim.x,speed,damage};}
  });
  return {shot, cooldown:ship.cooldown, turn:Math.abs(ship.yaw)};
}

test('Escort skill changes pursuit, aim and cadence independently of projectile power',()=>{
  const [cadet,veteran,ace]=levels.map(skill=>engage(skill));
  assert.deepEqual(engage(),veteran);
  assert.ok(cadet.turn<veteran.turn && veteran.turn<ace.turn);
  assert.ok(cadet.shot.lead<veteran.shot.lead && veteran.shot.lead<ace.shot.lead);
  assert.ok(cadet.cooldown>veteran.cooldown && veteran.cooldown>ace.cooldown);
  for(const {shot} of [cadet,veteran,ace]){
    assert.equal(shot.damage,6);
    assert.equal(shot.speed,270);
  }
  assert.deepEqual(levels.map(skill=>!!engage(skill,215).shot),[false,true,true]);
  assert.deepEqual(levels.map(skill=>!!engage(skill,260).shot),[false,false,true]);
});

test('Enemy dive passes anticipate crossing traffic more at higher skill',()=>{
  const passes=levels.map(skill=>{
    const tactics=new EnemyTacticsAI();
    const brain=tactics.registerEnemy('fighter-1','fighter',0);
    brain.maneuver='boom_dive';
    brain.maneuverDuration=5;
    const fighter={id:brain.id,position:new Vector3(0,155,300),velocity:new Vector3(0,0,-60),
      hp:100,maxHp:100,fireCooldown:1,orbitOffset:0,yaw:0,pitch:0};
    return tactics.stepFighter(fighter,.1,1,new Vector3(0,100,0),new Vector3(25,0,0),skill,[]);
  });
  const [cadet,veteran,ace]=passes;
  assert.ok(passes.every(p=>p.maneuver==='boom_dive'));
  assert.ok(0>cadet.yaw && cadet.yaw>veteran.yaw && veteran.yaw>ace.yaw);
});
