import assert from 'node:assert/strict';
import test from 'node:test';
import {flyBot} from '../server/bots.mjs';

function freeForAll(){
  const rows=new Map();
  function add(id,x,z,bot=true){
    const row={id,slot:rows.size,life:1,bot,skill:'veteran',hp:100,at:1000,next:0,
      pose:[x,550,z,0,0,0,1,0,0,-72]};
    rows.set(id,row);
    return row;
  }
  const pilot=add('pilot',0,460);
  return {rows,add,pilot};
}

test('FFA redirects a third pursuer to a similarly placed free opponent regardless of who is flying',()=>{
  function choose(nearIsBot,pursuit,nearZ=110){
    const {rows,pilot,add}=freeForAll();
    // Both in front, equal lateral offset. The nearer aircraft wins by
    // ten metres before we account for the pilots already pursuing it.
    add('near',-36,nearZ,nearIsBot);
    add('far',36,100,!nearIsBot);
    for(const side of [-1,1]){
      const other=add('pursuer'+side,side*270,550);
      other.flight={life:1,focus:pursuit?'near':null,breakUntil:0};
    }
    flyBot(pilot,rows,.05,1000);
    return pilot.flight.focus;
  }
  for(const nearIsBot of [false,true]){
    assert.equal(choose(nearIsBot,false),'near');
    assert.equal(choose(nearIsBot,true),'far');
    // Pressure is a preference. A close target is still fair game.
    assert.equal(choose(nearIsBot,true,310),'near');
  }
});

test('a lone human in the firing cone still draws an aimed FFA burst',()=>{
  const {rows,pilot,add}=freeForAll();
  const human=add('human',0,110,false);
  let shots=0;
  for(let now=1000;now<=2000;now+=50){
    human.at=now;
    const shot=flyBot(pilot,rows,.05,now);
    assert.equal(pilot.flight.focus,human.id);
    if(shot){
      assert.ok(shot[5]<-.99);
      shots++;
    }
    human.pose[2]-=72*.05;
  }
  assert.ok(shots>0);
});
