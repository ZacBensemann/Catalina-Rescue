import test from 'node:test';
import assert from 'node:assert/strict';
import {teamCarrierSites} from '../server/carrier-sites.mjs';
import {flyBot} from '../server/bots.mjs';

test('A powerless wingman steers clear of both decks even under attack orders',()=>{
  for(const map of ['lagoon','rift','fjord','coral','spires','reach']){
    for(const site of Object.values(teamCarrierSites(map))){
      for(const yaw of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
        const dx=-Math.sin(yaw),dz=-Math.cos(yaw);
        const bot={id:'b',slot:1,hp:100,map,skill:'cadet',model:'mustang',team:'red',life:1,engines:[100,100]};
        const enemy={id:'p',hp:100,team:'blue',pose:[site.x+dx*600,20,site.z+dz*600,0,0,0,1,0,0,0]};
        const rows=new Map([[bot.id,bot],[enemy.id,enemy]]);
        flyBot(bot,rows,0,0);
        bot.pose.splice(0,3,site.x-dx*740,115,site.z-dz*740);
        Object.assign(bot.flight,{yaw,pitch:-.11,speed:60});
        const order={order:'attack',target:enemy.id,pilot:bot};
        for(let now=50;now<=24000;now+=50){
          enemy.at=now;
          flyBot(bot,rows,.05,now,undefined,false,order,true);
          const [x,y,z]=bot.pose;
          if(y<=2)break;
          assert.ok(y>=75 || Math.abs(site.x-x)>44 || Math.abs(site.z-z)>160,map+' yaw '+yaw);
        }
      }
    }
  }
});

test('An attack order cannot focus a protected pilot on the rail',()=>{
  const bot={id:'b',slot:1,hp:100,map:'fjord',skill:'ace',team:'red',life:1};
  const enemy={id:'p',hp:100,team:'blue',at:0,onDeck:true,shield:10000,pose:[0,20,-1380,0,0,0,1,0,0,0]};
  const rows=new Map([[bot.id,bot],[enemy.id,enemy]]);
  const order={order:'attack',target:enemy.id,pilot:bot};
  flyBot(bot,rows,.05,50,undefined,false,order,true);
  assert.equal(bot.flight.focus,undefined);
  flyBot(bot,rows,.05,100,undefined,false,order,false);
  assert.equal(bot.flight.focus,enemy.id);
  enemy.onDeck=false;
  enemy.shield=150;
  flyBot(bot,rows,.05,150,undefined,false,order,true);
  assert.equal(bot.flight.focus,enemy.id);
});
