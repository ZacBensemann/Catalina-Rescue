import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3,Quaternion} from 'three';
import {LandPlane} from '../src/entities/LandPlane.ts';

test.before(()=>{
  const ctx=new Proxy({}, {get:(o,k)=>o[k]??(()=>ctx)});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
});
test.after(()=>delete globalThis.document);

// Sample the rendered surface using Three's vertex evaluator with a fixed
// aircraft attitude. This also catches a surface accidentally batched away.
function sample(mesh,span,section=6){
  const station=Math.round(span*(mesh.geometry.attributes.position.count/25-1));
  return mesh.getVertexPosition(station*25+section,new Vector3());
}

function rudderEdge(rudder){
  const mesh=rudder.children[0],vertices=mesh.geometry.attributes.position;
  let aft=0;
  for(let i=1;i<vertices.count;i++)if(vertices.getZ(i)>vertices.getZ(aft))aft=i;
  return mesh.localToWorld(new Vector3().fromBufferAttribute(vertices,aft)).x;
}

for(const model of ['corsair','mustang','zero','spitfire']){
  test(model+' textured flight surfaces follow independent controls and recentre',()=>{
    const plane=new LandPlane(new Scene(),model);
    const set=(value,flaps,yaw=0)=>plane.sync(new Vector3(),new Quaternion(),1/60,0,false,false,false,0,0,1,{
      aileronDeflection:value,elevatorDeflection:value,rudderDeflection:yaw,flaps
    });
    const {airfoils,rudder}=plane;
    assert.equal(airfoils.length,2);
    assert.equal(airfoils[0].wing.geometry,airfoils[1].wing.geometry);
    const centre=rudderEdge(rudder);
    for(const yaw of [1,-1]){
      set(0,0,yaw);
      assert.ok((rudderEdge(rudder)-centre)*yaw>.15,'positive rudder moves the trailing edge right');
    }
    for(const {wing,tail,side} of airfoils){
      assert.equal(wing.parent,plane.root);
      assert.equal(tail.parent,plane.root);
      set(0,0);
      const aileron=sample(wing,.73),flap=sample(wing,.35),elevator=sample(tail,.54);
      const hinge=sample(wing,.73,2),nose=sample(tail,.54,18);
      for(const value of [1,-1]){
        set(value,0);
        assert.ok((sample(wing,.73).y-aileron.y)*side*value>.05);
        assert.ok((sample(tail,.54).y-elevator.y)*value>.05);
        assert.equal(rudderEdge(rudder),centre);
        assert.deepEqual(sample(wing,.35),flap);
        assert.deepEqual(sample(wing,.73,2),hinge);
        assert.deepEqual(sample(tail,.54,18),nose);
      }
      set(0,1);
      assert.ok(sample(wing,.35).y<flap.y-.15);
      assert.deepEqual(sample(wing,.73),aileron);
      assert.deepEqual(sample(tail,.54),elevator);
      set(0,0);
      assert.deepEqual(sample(wing,.35),flap);
    }
    const remote=new LandPlane(new Scene(),model,false);
    remote.root.traverse(object=>assert.equal(object.morphTargetInfluences,undefined));
  });
}
