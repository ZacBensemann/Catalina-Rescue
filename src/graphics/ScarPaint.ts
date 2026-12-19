import {DataTexture,LinearFilter,LinearMipmapLinearFilter,SRGBColorSpace} from 'three';

// Local texel centres and puncture radii. The upper row carries the heavier hits.
const clusters=[
  [[39,53,5],[68,64,7],[92,78,3]],
  [[60,74,8],[79,45,5],[49,88,2]],
  [[32,79,5],[53,68,10],[71,59,8],[90,51,5],[81,34,3]],
  [[42,36,4],[54,55,8],[59,75,11],[82,88,6],[88,62,5],[39,91,3]]
];

/** One straight-alpha 2x2 atlas. UV origin is bottom left, cells advance along +U.
 * Share between marks on one aircraft and dispose with its decal material. */
export function createScarAtlas():DataTexture{
  const pixels=new Uint8Array(256*256*4);
  let seed=0x2155;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const tears=new Float32Array(16);
  for(let cell=0;cell<clusters.length;cell++){
    const start=(cell%2)*128+(cell>>1)*128*256;
    for(const [x,y,r] of clusters[cell]){
      // An uneven torn lip with sharp radial splits and chipped paint flakes.
      for(let i=0;i<16;i++)tears[i]=.76+random()*(i%2?.32:.83);
      for(let v=Math.max(8,y-5*r);v<=Math.min(119,y+3*r);v++){
        for(let u=Math.max(8,x-3*r);u<=Math.min(119,x+3*r);u++){
          const dx=(u-x)/r,dy=(v-y)/r;
          const grit=random();
          // Airflow carries powder aft (-V) from the strike.
          const stain=1-dx*dx/9-dy*dy/(dy<0?25:9);
          if(stain<=0)continue;
          const offset=(start+v*256+u)*4;
          let shade=20,alpha=stain*stain*(88+52*grit);
          if(dx*dx+dy*dy<4){
            const sector=(Math.atan2(dy,dx)/Math.PI+1)*8;
            const i=Math.floor(sector),f=sector-i;
            const edge=tears[i%16]*(1-f)+tears[(i+1)%16]*f;
            const distance=Math.sqrt(dx*dx+dy*dy)-edge;
            if(distance<0){
              shade=5+grit*6;
              alpha=255;
            }else if(distance<.22+grit*.23 || (distance<.72 && grit>.96)){
              // Cool exposed metal on light-facing edges, dark folded metal opposite.
              shade=Math.min(238,153+42*(dy-dx)+grit*37);
              alpha=234;
            }
          }
          alpha*=Math.min(1,(u-8)/8,(119-u)/8,(v-8)/8,(119-v)/8);
          // Overlapping stains must never wash out another puncture.
          if(alpha<=pixels[offset+3])continue;
          pixels[offset]=shade;
          pixels[offset+1]=shade+3;
          pixels[offset+2]=shade+7;
          pixels[offset+3]=alpha;
        }
      }
    }
  }
  const atlas=new DataTexture(pixels,256,256);
  atlas.name='Battle scars';
  atlas.colorSpace=SRGBColorSpace;
  atlas.magFilter=LinearFilter;
  atlas.minFilter=LinearMipmapLinearFilter;
  atlas.generateMipmaps=true;
  atlas.needsUpdate=true;
  return atlas;
}
