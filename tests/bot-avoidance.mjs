import test from 'node:test';
import assert from 'node:assert/strict';
import {flyBot} from '../server/bots.mjs';
import {contactPairs} from '../server/contacts.mjs';

function encounter(speed=72){
  const bot={id:'bot',team:'red',slot:0,skill:'veteran',life:1,hp:100,at:0,shield:0,next:0};
  const foe={...bot,id:'foe',team:'blue',slot:1,pose:[0,550,110,0,1,0,0,0,0,speed]};
  const rows=new Map([[bot.id,bot],[foe.id,foe]]);
  return {bot,foe,rows};
}

test('Only contact-enabled battles trigger an early break for a closing enemy at 350 m',()=>{
  for(const [enabled,speed,evade] of [[false,72,false],[true,-72,false],[true,72,true]]){
    const {bot,rows}=encounter(speed);
    flyBot(bot,rows,.05,50,undefined,enabled);
    if(evade){
      assert.ok(bot.pose[7]>0,'break right');
      assert.ok(bot.pose[8]>0,'lower numbered slot climbs');
    }else{
      assert.ok(Math.abs(bot.pose[7])<1e-6);
      assert.ok(Math.abs(bot.pose[8])<1e-6);
    }
  }
});

test('Opposing bots split vertically and clear one another without clipping wings',()=>{
  const {bot,foe,rows}=encounter();
  for(const plane of rows.values())flyBot(plane,new Map([[plane.id,plane]]),0,0);
  bot.pose[2]=175;
  foe.pose[2]=-175;
  for(let t=50;t<=3000;t+=50){
    bot.at=foe.at=t;
    for(const plane of rows.values())flyBot(plane,rows,.05,t,undefined,true);
    assert.equal(contactPairs(rows.values(),t).length,0);
    if(t===500){
      assert.ok(bot.pose[1]>550);
      assert.ok(foe.pose[1]<550);
    }
  }
  assert.ok(bot.pose[2]<foe.pose[2]);
});
