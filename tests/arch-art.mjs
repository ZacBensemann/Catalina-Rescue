import test from 'node:test';
import assert from 'node:assert/strict';
import {MeshStandardMaterial,Quaternion,ShaderLib,Vector3} from 'three';
import {dressCave} from '../src/graphics/CaveSurface.ts';
import {ArchContacts} from '../src/game/NatureContacts.ts';
import {itinerary} from '../src/game/NatureRoutes.ts';
import {arch,stoneAt} from '../src/graphics/NatureArch.ts';

for(const range of [false,true])test((range?'Ridges':'Caverns')+' reuse filtered relief across shader variants and release it',()=>{
  const material=new MeshStandardMaterial({vertexColors:true});
  dressCave(material,range);
  const compile=()=>{
    const shader={...ShaderLib.standard,uniforms:{}};
    material.onBeforeCompile(shader);
    assert.match(shader.vertexShader,/vCave=\(modelMatrix/);
    assert.equal(shader.fragmentShader.match(/texture2D\(caveField/g).length,3);
    assert.match(shader.fragmentShader,/roughnessFactor-=.43\*wet/);
    assert.equal(shader.fragmentShader.includes('float ledge='),range);
    return shader.uniforms.caveField.value;
  };
  const first=compile();
  assert.equal(first,compile());
  assert.equal(first.generateMipmaps,true);
  let disposed=0;
  first.addEventListener('dispose',()=>disposed++);
  material.dispose();
  assert.equal(disposed,1);
});

// The free corner of each hanging ribbon belongs to a single triangle.
// Follow indexed edges back to the vault. A visually close but detached
// ribbon would otherwise be a separate collision obstacle in midair.
function checkVines(geometry,vault,label){
  const parent=Int32Array.from({length:geometry.attributes.position.count},(_,i)=>i);
  const refs=new Uint16Array(parent.length);
  const root=i=>{
    while(parent[i]!==i){
      parent[i]=parent[parent[i]];
      i=parent[i];
    }
    return i;
  };
  const idx=geometry.index.array;
  for(let t=0;t<idx.length;t+=3){
    const a=idx[t],b=idx[t+1],c=idx[t+2];
    refs[a]++;refs[b]++;refs[c]++;
    parent[root(b)]=root(a);
    parent[root(c)]=root(a);
  }
  const shell=root(vault);
  let tips=0;
  for(let i=0;i<refs.length;i++)if(refs[i]===1){
    assert.equal(root(i),shell,label+' detached vine at vertex '+i);
    tips++;
  }
  return tips;
}

test('Canyon Run retains the surveyed roof and clear Catalina lanes at every stone gate',()=>{
  for(const map of ['lagoon','spires','reach','coral','fjord','rift'])for(const seed of [0,1]){
    const {origin,gates}=itinerary('canyon',map,seed,()=>0);
    let triangles=0,tips=0;
    for(const [i,g] of gates.entries()){
      if(g.maneuver)continue;
      const geometry=arch(g,i),surface=geometry.attributes.position;
      const label=[map,seed,g.name].join(' ');
      const contacts=new ArchContacts(g,geometry);
      const yaw=(x,z)=>new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.atan2(-x,-z));
      const q=yaw(g.nx,g.nz);
      // A straight approach and departure can be oblique to the gate.
      const prev=gates[i-1]??origin,next=gates[i+1];
      const arrival=yaw(g.x-prev.x,g.z-prev.z);
      assert.equal(contacts.intersects(prev,g,arrival,arrival),false,label+' inbound');
      if(next){
        const departure=yaw(next.x-g.x,next.z-g.z);
        assert.equal(contacts.intersects(g,next,departure,departure),false,label+' outbound');
      }
      const point=(x,z,y=g.y)=>({x:g.x+x*g.nz+z*g.nx,y,z:g.z-x*g.nx+z*g.nz});
      for(const x of [-.4*g.radius,0,.4*g.radius]){
        assert.equal(contacts.intersects(point(x,-220),point(x,220),q,q),false,label);
      }
      assert.ok(contacts.intersects(point(0,0),point(0,0,2.5*g.y),q,q),label);
      // Every knot of the scoring curve must lie on the actual collision shell.
      let knots=0,vault=-1;
      for(let v=0;v<surface.count;v++){
        const x=surface.getX(v);
        if(surface.getZ(v)!==0||Math.abs(x)>g.radius)continue;
        if(Math.abs(surface.getY(v)-stoneAt(g,x,i))<.001){knots++;vault=v;}
      }
      assert.equal(knots,37,label);
      tips+=checkVines(geometry,vault,label);
      assert.equal(geometry.groups.length,0,label);
      triangles+=geometry.index.count/3;
      geometry.dispose();
    }
    assert.ok(tips>0,map+' missing hanging vines');
    assert.ok(triangles<120000,map+' geometry budget exceeded');
  }
});
