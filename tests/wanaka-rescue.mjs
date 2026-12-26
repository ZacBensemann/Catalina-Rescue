import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,Quaternion} from 'three';
import {AirframeContacts} from '../src/physics/AirframeContacts.ts';
import {rescueWaterLevel} from '../server/rescue-ground.mjs';
import {advanceRescue,rescueInput,rescueSnapshot,startRescue} from '../server/rescue.mjs';

for(const sunk of [true,false])for(const [lake,x,h] of [['Hāwea',2400,65],['Wānaka',-8000,0]]){
  test(lake+' · '+(sunk?'sinking':'parachute')+' through three-second float pickup',()=>{
    const row={id:'pilot',hp:0,team:1,sunk,bailed:!sunk,onWater:sunk,model:'catalina',
      pose:[x,h+(sunk?2:120),-24000,0,0,0,1,0,0,0]};
    const room={rows:new Map([[row.id,row]])};
    startRescue(row,0,'wanaka');
    assert.ok(row.rescue);
    rescueInput(row,'arenaSignal',{},10);
    advanceRescue(room,row,16000);
    const s=row.rescue;
    assert.equal(rescueSnapshot(s).y,0);
    assert.ok(!s.onLand && s.signal>0);
    assert.equal(rescueWaterLevel('wanaka',s.x,s.z),h);
    const wing={id:'other',life:1,team:1,hp:90,model:'catalina',at:16000,onWater:true,shield:0,
      pose:[s.x,h?2:67,s.z,0,0,0,1,0,0,0]};
    room.rows.set(wing.id,wing);
    advanceRescue(room,row,16000);
    assert.equal(s.by,undefined);
    wing.pose[1]=h+2;
    for(let t=16000;t<=19000;t+=250){
      wing.at=t;
      advanceRescue(room,row,t);
      if(t<19000)assert.equal(s.savedBy,undefined);
    }
    assert.equal(s.savedBy,wing.id);
    assert.equal(wing.rescues,1);
  });
}

test('Upper lake allows a level Catalina to float but catches a submerged wing',()=>{
  const p=new Vector3(2400,67.15,-24000),q=new Quaternion();
  const world={hasTender:false,tenderPosition:new Vector3(),getIslandCollisionHeight:()=>-10,
    elevatedWater:(x,z)=>rescueWaterLevel('wanaka',x,z),getWaveHeight:()=>65};
  const contacts=new AirframeContacts();
  contacts.begin(p,q);
  assert.ok(!contacts.check(p,q,world,.02,1,[]));
  q.setFromAxisAngle(new Vector3(0,0,1),1.1);
  assert.equal(contacts.check(p,q,world,.04,1,[]),'Wing or tail submerged');
});
