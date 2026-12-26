import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3} from 'three';
import {torpedoCue} from '../src/game/TorpedoLead.ts';
import {TorpedoRack,torpedoWarning} from '../src/game/TorpedoRack.ts';

const project=p=>({x:.5+p.x/3000,y:.5+p.z/3000,inFront:true});
const sea=()=>-10;
const origin=new Vector3(0,19.62,0);
const velocity=new Vector3(0,0,-60);

function sail(boat,dt){
  boat.yaw+=.14*dt;
  boat.position.x-=11*Math.sin(boat.yaw)*dt;
  boat.position.z-=11*Math.cos(boat.yaw)*dt;
}

// At 19.62 m the simulated drop lasts two seconds. Rewind the boat's
// position from a chosen crossing by integrating its patrol independently.
function patrol(run,yaw=.84,v=velocity){
  const ticks=Math.round((2+run/40)*600);
  const end={position:new Vector3(),yaw};
  for(let i=0;i<ticks;i++)sail(end,1/600);
  const position=v.clone().normalize().multiplyScalar(120+run).sub(end.position);
  return {id:'boat',kind:'gunboat',hp:100,yaw,position};
}

test('Lead ignores unsuitable targets, lost projections and runs outside the armed window',()=>{
  const boat=patrol(400);
  const invalid=[{...boat,hp:0},{...boat,kind:'fighter'},patrol(65),patrol(1100),
    {...boat,position:new Vector3(0,0,600)}];
  assert.equal(torpedoCue(origin,velocity,invalid,true,project,sea).lead,undefined);
  const behind=()=>({x:0,y:0,inFront:false});
  assert.equal(torpedoCue(origin,velocity,[boat],true,behind,sea).lead,undefined);
});

test('Assistance off skips projections and terrain work but retains every release warning',()=>{
  const boat=patrol(420),fail=()=>assert.fail('disabled lead evaluation');
  for(const [y,vy,speed] of [[7,0,75],[86,0,75],[40,0,29],[40,0,111],[40,16,60],[40,-16,60],[40,0,70]]){
    const p=new Vector3(0,y,0),v=new Vector3(speed,vy,0);
    assert.deepEqual(torpedoCue(p,v,[boat],false,fail,fail),{warning:torpedoWarning(p,v)});
  }
});

test('Closest alignment wins and a headland cancels release alignment',()=>{
  const boat=patrol(400),other=patrol(180);
  other.position.x+=70;
  other.id='other';
  for(const boats of [[boat,other],[other,boat]]){
    const {lead}=torpedoCue(origin,velocity,boats,true,project,sea);
    assert.equal(lead.id,'boat');
    assert.equal(lead.aligned,true);
    assert.equal(lead.fromX,project(boat.position).x);
    assert.ok(Math.abs(lead.aimX-lead.x)<.0001);
    assert.ok(Math.abs(lead.aimY-lead.y)<.0001);
  }
  const blocked=torpedoCue(origin,velocity,[boat],true,project,(_,z)=>Math.abs(z+250)<15?10:-10);
  assert.ok(blocked.warning);
  assert.equal(blocked.lead.aligned,false);
  assert.equal(torpedoCue(origin,velocity,[other],true,project,sea).lead.aligned,false);
});

for(const [run,yaw,v] of [[100,-1,velocity],[470,.56,new Vector3(36,0,-48)],[950,2.2,new Vector3(-60,0,0)]]){
  test('Projected patrol crossing at '+run+' m produces a game hit at both 30 and 60 Hz',()=>{
    for(const hz of [30,60]){
      const boat=patrol(run,yaw,v);
      const {warning,lead}=torpedoCue(origin,v,[boat],true,project,sea);
      assert.equal(warning,'');
      assert.ok(lead.aligned && lead.miss<.1);
      assert.ok(Math.abs(lead.seconds-(2+run/40))<.004);
      const rack=new TorpedoRack(new Scene());
      assert.equal(rack.release(origin,v),true);
      const world={getWaveHeight:()=>0,getIslandCollisionHeight:sea};
      const entities={enemies:[boat],spawnWaterSplash(){},spawnExplosion(){}};
      for(let i=0;i<Math.ceil(lead.seconds*hz) && boat.hp>0;i++){
        sail(boat,1/hz);
        rack.step(1/hz,world,entities,(i+1)/hz,0,true,()=>{});
      }
      assert.ok(boat.hp<=0);
      rack.dispose();
    }
  });
}
