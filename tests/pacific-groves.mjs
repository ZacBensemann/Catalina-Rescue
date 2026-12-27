import assert from 'node:assert/strict';
import test from 'node:test';
import {Matrix4,Vector3} from 'three';
import {distantCrown} from '../src/world/PacificGroves.ts';
import {terrain} from './nature-world.mjs';

test('distant crowns have an outward, closed skirt with shared vertices',()=>{
  const g=distantCrown(),edges=new Set();
  const point=i=>new Vector3().fromBufferAttribute(g.attributes.position,g.index.getX(i));
  assert.equal(g.attributes.position.count,10);
  for(let i=0;i<g.index.count;i+=3){
    const a=point(i),b=point(i+1),c=point(i+2);
    assert.ok(b.sub(a).cross(c.sub(a)).dot(a)>0);
    const [p,q,r]=g.index.array.slice(i,i+3);
    edges.add(p+','+q).add(q+','+r).add(r+','+p);
  }
  assert.equal(edges.size,g.index.count);
  for(const edge of edges)assert.ok(edges.has(edge.split(',').reverse().join(',')));
});

// Measured before the denser groves. Count only the submitted draw range
// because the trunk mesh skips its buried cap.
const original={
  lagoon:[978,11203,398144],spires:[477,1834,121586],reach:[548,12063,338804],
  coral:[1220,4015,297460],fjord:[184,6234,157432],rift:[185,5569,144310]
};
test('all island forests add terrain-bound growth inside the distant triangle budget',()=>{
  for(const [map,[palms,trees,cost]] of Object.entries(original)){
    const w=terrain(map);
    const [trunk,frond,canopy]=['trunk','frond','canopy'].map(k=>w.group.getObjectByName('coast-'+k));
    const triangles=[trunk,frond,canopy].reduce((total,{geometry:g,count})=>
      total+Math.min(g.drawRange.count,g.index.count)*count/3,0);
    assert.ok(triangles<cost+30000,map);
    assert.ok(trunk.count>palms && canopy.count>trees,map);
    assert.equal(frond.count,trunk.count*8);
    const m=new Matrix4(),tip=new Vector3(),anchor=new Vector3();
    for(let i=0;i<trunk.count;i++){
      trunk.getMatrixAt(i,m);
      const {x,y,z}=anchor.setFromMatrixPosition(m);
      assert.ok(w.getIslandCollisionHeight(x,z)>=y+.5,map);
      tip.set(0,8.92,0).applyMatrix4(m);
      for(let j=0;j<8;j++){
        frond.getMatrixAt(i*8+j,m);
        assert.ok(anchor.setFromMatrixPosition(m).distanceTo(tip)<.002,map);
      }
    }
    for(let i=0;i<canopy.count;i++){
      canopy.getMatrixAt(i,m);
      const {x,y,z}=anchor.setFromMatrixPosition(m);
      const ground=w.getIslandCollisionHeight(x,z);
      assert.ok(ground>5 && y-.98*m.elements[5]<ground,map);
      assert.ok(x*x+z*z>140**2 && x*x+(z-260)**2>135**2,map);
    }
  }
});
