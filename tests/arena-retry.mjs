import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {Quaternion,Scene,Vector3} from 'three';

const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.[cm]?[jt]s$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('.ts'))return next(url,ctx);
    return {format:'module',shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})};
  }
});
const {Arena}=await import('../src/game/Arena.ts');
const {multiplayer:net}=await import('../src/net/MultiplayerClient.ts');
hooks.deregister();

test('Arena retries a blocked pose with fresh coordinates and backs off during prolonged congestion',t=>{
  let now=0;
  t.mock.method(performance,'now',()=>now);
  t.mock.getter(net,'playerId',()=> 'pilot');
  const own={id:'pilot',slot:0,life:1,hp:100};
  const arena=new Arena(new Scene(),{id:'round',rows:[own]});
  t.after(()=>arena.dispose());
  const flight={position:new Vector3(),quaternion:new Quaternion(),velocity:new Vector3()};
  const attempts=[],sent=[];
  t.mock.method(net,'sendGameEvent',(kind,data)=>{
    assert.equal(kind,'arenaPose');
    attempts.push(now);
    if(now===45 || (now>=150 && now<250))return false;
    sent.push([data.life,data.pose[0]]);
    return true;
  });
  // A 200 Hz render loop must not poll the socket on every draw.
  for(;now<=300;now+=5){
    if(now===250)own.life++;
    flight.position.x=now;
    arena.update(.005,flight,{},()=>true);
  }
  assert.deepEqual(attempts,[0,45,60,105,150,165,195,240,250,295]);
  assert.deepEqual(sent,[[1,0],[1,60],[1,105],[2,250],[2,295]]);
});
