import assert from 'node:assert/strict';
import test from 'node:test';
import {Vector3} from 'three';
import {createFlyingBoatHull} from '../src/graphics/FlyingBoatHull.ts';

test('The Catalina skin and chine form one closed hull with no inverted seams or degenerate faces',()=>{
  const {shell,keel}=createFlyingBoatHull();
  const edges=new Set();
  try{
    assert.ok((shell.index.count+keel.index.count)/3<=800);
    assert.equal(keel.attributes.color.count,keel.attributes.position.count);
    for(const geometry of [shell,keel]){
      const {position,normal,uv}=geometry.attributes;
      const id=i=>geometry.index.getX(i);
      const point=i=>new Vector3().fromBufferAttribute(position,id(i));
      for(let i=0;i<position.count;i++){
        assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal,i).length()-1)<1e-5);
      }
      for(let i=0;i<geometry.index.count;i+=3){
        const a=point(i),b=point(i+1),c=point(i+2);
        const face=b.clone().sub(a).cross(c.clone().sub(a));
        assert.ok(face.length()>1e-8);
        const u=j=>uv.getX(id(i+j)),v=j=>uv.getY(id(i+j));
        assert.ok(Math.abs((u(1)-u(0))*(v(2)-v(0))-(u(2)-u(0))*(v(1)-v(0)))>1e-10);
        for(const [p,q] of [[a,b],[b,c],[c,a]]){
          const key=p.toArray()+':'+q.toArray();
          assert.ok(!edges.has(key),key);
          if(!edges.delete(q.toArray()+':'+p.toArray()))edges.add(key);
        }
      }
    }
    assert.equal(edges.size,0);
  }finally{shell.dispose();keel.dispose();}
});

test('Keel narrows into the bow and stern, reaches full draft near the beam and steps aft',()=>{
  const {shell,keel}=createFlyingBoatHull();
  try{
    const p=keel.attributes.position;
    const widths=new Map(),step=new Set();
    let depth=0;
    for(let i=0;i<p.count;i++){
      const x=Math.abs(p.getX(i)),y=p.getY(i),z=p.getZ(i).toFixed(2);
      widths.set(z,Math.max(widths.get(z)??0,x));
      if(z==='0.80' && x===0)step.add(y.toFixed(2));
      depth=Math.min(depth,y);
    }
    assert.ok(widths.get('-9.40')<.7 && widths.get('8.80')<.5);
    assert.ok(widths.get('-1.20')>1.5);
    assert.ok(depth<-1.9 && depth>-2.15);
    assert.deepEqual(step,new Set(['-1.94','-1.61']));
  }finally{shell.dispose();keel.dispose();}
});
