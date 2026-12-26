import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry,Quaternion} from 'three';
import {ArchContacts} from '../src/game/NatureContacts.ts';
import {itinerary,metres} from '../src/game/NatureRoutes.ts';
import {rescueGround} from '../server/rescue-ground.mjs';

test('cave contacts include distant shoulders and the full depth of a tunnel',()=>{
  const g={x:40,y:60,z:120,nx:0,nz:1};
  const q=new Quaternion();
  for(const side of [-1,1]){
    const wall=new BoxGeometry(8,32,12).translate(310*side,65,128*side);
    const contacts=new ArchContacts(g,wall);
    const at=(d,y=60)=>({x:g.x+310*side,y,z:g.z+side*d});
    assert.ok(contacts.intersects(at(100),at(155),q,q));
    assert.ok(!contacts.intersects(at(100,105),at(155,105),q,q));
    wall.dispose();
  }
});

for(const map of ['fjord','rift']){
  test(map+' has distinct openings and a clear 120 m corridor through both mountain routes',()=>{
    for(const seed of [0,1]){
      const ground=(x,z)=>rescueGround(map,x,z);
      const {origin,gates}=itinerary('canyon',map,seed,ground);
      assert.equal(new Set(gates.map(g=>g.name)).size,gates.length);
      assert.ok(new Set(gates.map(g=>g.radius)).size>=6);
      assert.ok(Math.max(...gates.map(g=>g.y))-Math.min(...gates.map(g=>g.y))>48);
      let length=0;
      for(const [i,g] of gates.entries()){
        const a=gates[i-1]??origin,leg=metres(a,g);
        length+=leg;
        const dx=g.x-a.x,dz=g.z-a.z;
        assert.ok((g.nx*dx+g.nz*dz)/leg>.89);
        for(let t=0;t<=100;t++)for(const offset of [-60,-30,0,30,60]){
          const x=a.x+dx*t/100+offset*dz/leg,z=a.z+dz*t/100-offset*dx/leg;
          assert.ok(ground(x,z)<0,g.name+' obstructed at '+[x,z]);
        }
      }
      assert.ok(length>10500 && length<11000);
    }
  });
}
