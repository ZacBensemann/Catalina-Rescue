import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks, stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene} from 'three';
import {CrashReplay} from '../src/game/CrashReplay.ts';

// Resolve the arena's Vite imports and transform constructor parameter properties.
const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.[cm]?[jt]s$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('.ts'))return next(url,ctx);
    return {format:'module',shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})};
  },
});
const {Arena}=await import('../src/game/Arena.ts');
hooks.deregister();

test('a loss coinciding with an objective win or expired clock is not a final kill',t=>{
  const {arena,next,world}=fixture(t);
  for(const ending of [{flags:{}},{zone:{}},{clock:{seconds:0}},{betaEnded:true}]){
    const state={...next,...ending};
    assert.equal(arena.finalFighter(state,world),undefined);
    assert.equal(arena.finalLoss(state),undefined);
    assert.equal(arena.finalSinking(state),false);
  }
});

function fixture(t){
  const scene=new Scene();
  const row={id:'peer',slot:1,life:3,hp:20,model:'corsair',pose:[45,260,-700,0,0,0,1,0,0,-90]};
  const state={id:'round',map:'lagoon',rows:[row]};
  const arena=new Arena(scene,state,{playerId:'self',dispose(){}});
  const root=new Group(),other=new Group();
  const skin=new Mesh(new BoxGeometry(12,1,6),new MeshStandardMaterial());
  root.add(skin);
  scene.add(root,other);
  arena.models.set(row.id,{kind:row.model,root});
  arena.models.set('observer',{kind:'zero',root:other});
  const next={...state,winner:'blue',rows:[{...row,hp:0,shotDown:true}]};
  const world={getIslandCollisionHeight:()=>-10,getWaveHeight:()=>0};
  t.after(()=>{arena.dispose();skin.geometry.dispose();skin.material.dispose();});
  return {arena,next,world,scene,root,other};
}

test('a winning remote fighter kill plays once and releases its temporary fragments',t=>{
  const {arena,next,world,scene,root,other}=fixture(t);
  const replay=arena.finalFighter(next,world);
  assert.ok(replay instanceof CrashReplay);
  assert.equal(replay.label,'AIRFRAME DESTROYED');
  assert.ok(!root.visible && !other.visible);
  assert.ok(scene.children.length>2);
  arena.state=next;
  assert.equal(arena.finalFighter(next,world),undefined);
  const camera=new PerspectiveCamera();
  for(let i=0;i<35;i++)replay.update(.1,camera);
  assert.ok(replay.done && camera.position.y>200);
  replay.dispose();
  assert.deepEqual(scene.children,[root,other]);
});

test('a missing remote instance uses its cached fighter exterior',t=>{
  const {arena,next,world,root}=fixture(t);
  arena.models.delete('peer');
  arena.templates.set('corsair',root);
  root.visible=false;
  const replay=arena.finalFighter(next,world);
  assert.ok(replay instanceof CrashReplay);
  replay.dispose();
});

test('nonfinal, bailed, local, Catalina and stale casualties leave the scene unchanged',t=>{
  const {arena,next,world,scene,root,other}=fixture(t);
  const reject=state=>{
    assert.equal(arena.finalFighter(state,world),undefined);
    assert.ok(root.visible && other.visible);
    assert.equal(scene.children.length,2);
  };
  reject({...next,winner:undefined});
  reject({...next,id:'previous-round'});
  for(const patch of [{bailed:true},{shotDown:false},{hp:1},{life:4},{pose:null},{model:'catalina'},{model:undefined}]){
    reject({...next,rows:[{...next.rows[0],...patch}]});
  }
  arena.local.playerId='peer';
  reject(next);
  arena.local.playerId='self';
  arena.state.rows[0].hp=0;
  reject(next);
});

function respawn(t,model='corsair'){
  const scene=new Scene(),camera=new PerspectiveCamera();
  const pilot=(id,slot,team)=>({id,slot,team,name:id,bot:true,life:slot+1,hp:100,kills:0,deaths:0,
    seconds:0,pose:[slot*100,550,0,0,0,0,1,0,0,-72]});
  const killer=pilot('Wolf',1,'blue'),ally=pilot('Wren',2,'red');
  const own={...pilot('self',0,'red'),model,hp:0,shotDown:true,seconds:5,killerId:killer.id};
  const state={id:'battle',map:'lagoon',rows:[own,ally,killer]};
  const arena=new Arena(scene,state,{playerId:'self',dispose(){},send(){}});
  const world={getIslandCollisionHeight:()=>-10,getWaveHeight:()=>0};
  const fx={spawnWaterSplash(){},spawnSoftSmoke(){},spawnExplosion(){},spawnFireFlash(){}};
  const flight={position:scene.position,quaternion:scene.quaternion,velocity:scene.position,telemetry:{}};
  let ticks=0,impacts=0;
  function step(count=1){
    for(let i=0;i<count;i++){
      ticks++;
      own.seconds=own.hp?0:Math.max(1,Math.ceil(5-ticks/20));
      arena.update(.05,flight,fx,()=>true);
      // GameEngine owns the first 3.2 s when it has a fighter crash replay.
      if(model==='catalina'|| ticks>64)arena.lossCamera(.05,camera,world,fx,ticks/20,1,()=>impacts++);
    }
    return arena.hud.view;
  }
  t.after(()=>arena.dispose());
  return {step,own,killer,state,camera,impacts:()=>impacts};
}

test('death camera follows the live attacker after the fighter replay and releases on respawn',t=>{
  const {step,own,killer,camera}=respawn(t);
  assert.equal(step(66),'SHOT DOWN');
  assert.equal(step(6),'KILL CAM · Wolf');
  assert.equal(camera.position.x,100);
  killer.pose[0]+=20;
  assert.equal(step(2),'KILL CAM · Wolf');
  assert.ok(camera.position.x>100);
  const before=camera.position.clone();
  own.hp=100;
  own.life++;
  assert.equal(step(),'');
  assert.deepEqual(camera.position,before);
});

test('Catalina still breaks apart and hits the water before switching to the attacker',t=>{
  const {step,impacts}=respawn(t,'catalina');
  assert.match(step(),/WING LOST/);
  assert.equal(step(65),'WATER IMPACT');
  assert.equal(impacts(),1);
  assert.equal(step(6),'KILL CAM · Wolf');
  assert.equal(step(26),'KILL CAM · Wolf');
  assert.equal(impacts(),1);
});

test('disconnected, dead, missing, respawned and friendly attackers fall back to the teammate',t=>{
  for(const patch of [{hp:0},{pose:null},{life:16},{team:'red'},{bailed:true},{id:'replacement'}]){
    const {step,killer}=respawn(t);
    assert.equal(step(72),'KILL CAM · Wolf');
    Object.assign(killer,patch);
    assert.equal(step(),'WATCHING Wren');
  }
});

test('a collision, self-crash or older room without kill attribution keeps the ordinary spectator view',t=>{
  for(const patch of [{collision:true},{killerId:'self'},{killerId:undefined}]){
    const {step,own}=respawn(t);
    Object.assign(own,patch);
    assert.equal(step(72),'WATCHING Wren');
  }
});
