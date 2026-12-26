import test from 'node:test';
import assert from 'node:assert/strict';
import {highlands,highlandHeight} from '../server/highlands.mjs';

for(const [map,islands] of Object.entries(highlands)){
  test(map+' retains distinct mountain silhouettes and deep flyable valleys',()=>{
    for(const island of islands){
      const {r,h,seed}=island;
      const height=(x,z)=>highlandHeight(map,island,x,z);
      assert.equal(height(0,0),h);
      // Use the coarsest rendered mesh spacing. Measure slopes across two
      // cells and sample both walls of valleys about a third of a radius wide.
      const step=2.2*r/96;
      let dry=0,high=0,steep=0,plateau=0,valley=0;
      for(let i=-47;i<=47;i++)for(let j=-47;j<=47;j++){
        const x=i*step,z=j*step,y=height(x,z);
        if(y<=0)continue;
        dry++;
        const dx=height(x+step,z)-height(x-step,z);
        const dz=height(x,z+step)-height(x,z-step);
        const slope=Math.hypot(dx,dz)/(2*step);
        if(slope>1.8)steep++;
        if(y>.55*h){
          high++;
          if(slope<.22)plateau++;
        }
        const wallsX=Math.min(height(x-8*step,z),height(x+8*step,z));
        const wallsZ=Math.min(height(x,z-8*step),height(x,z+8*step));
        if(Math.max(wallsX,wallsZ)>y+.36*h)valley++;
      }
      assert.ok(high/dry>.27,seed+' high shoulders');
      assert.ok(steep/dry>.08,seed+' escarpments');
      assert.ok(valley/dry>.025,seed+' deep cuts');
      assert.ok(map==='rift' ? plateau/dry>.07 : plateau/dry<.06,seed+' summit profile');
    }
  });
}
