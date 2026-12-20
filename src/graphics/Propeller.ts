import {BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, SRGBColorSpace} from 'three';

// Radius, half chord, half thickness, pitch in degrees, aft sweep.
// The coarse pitch at the hub unwinds as blade speed increases outboard.
const stations=[
  [.08, .024, .020, 47, 0],
  [.21, .038, .016, 38, 0],
  [.48, .063, .012, 25, -.005],
  [.76, .056, .009, 17, -.003],
  [.925,.039, .006, 13, .002],
  [.978,.026, .004, 12, .004],
];
const segments=6;

/** One vertex-coloured mesh for the entire stopped propeller. The first
 * blade points up (+Y), with its leading edge pitched toward the nose (-Z).
 * The spinner covers the roots. The host owns and disposes the geometry. */
export function propellerBlades(radius:number,count:number):BufferGeometry{
  const positions:number[]=[],indices:number[]=[],uv:number[]=[];
  for(let blade=0;blade<count;blade++){
    const angle=blade*2*Math.PI/count, c=Math.cos(angle), s=Math.sin(angle);
    const base=positions.length/3;
    const vertex=(x:number,y:number,z:number)=>{
      const u=x*c-y*s,v=x*s+y*c;
      positions.push(radius*u,radius*v,radius*z);
      uv.push(.5+.5*u,.5+.5*v);
    };
    for(const [span,chord,thickness,pitch,sweep] of stations){
      const twist=pitch*Math.PI/180;
      for(let i=0;i<segments;i++){
        const a=i*2*Math.PI/segments, x=chord*Math.cos(a), z=thickness*Math.sin(a);
        vertex(sweep+x*Math.cos(twist)-z*Math.sin(twist),span,x*Math.sin(twist)+z*Math.cos(twist));
      }
    }
    const tip=positions.length/3;
    vertex(0,1,0);
    for(let row=base;row<tip;row+=segments)for(let i=0;i<segments;i++){
      const a=row+i,b=row+(i+1)%segments;
      if(row+segments===tip)indices.push(a,tip,b);
      else indices.push(a,a+segments,b,b,a+segments,b+segments);
    }
  }
  const indexed=new BufferGeometry();
  indexed.setAttribute('position',new Float32BufferAttribute(positions,3));
  indexed.setAttribute('uv',new Float32BufferAttribute(uv,2));
  indexed.setIndex(indices);
  indexed.computeVertexNormals();
  // Split paint only after smoothing. No shared vertices across the safety
  // stripe, so yellow cannot bleed down the length of the blade.
  const mesh=indexed.toNonIndexed();
  const paint=new Float32Array(indices.length*3);
  const root=new Color(0x454c4c),black=new Color(0x20262a),edge=new Color(0x515759);
  const yellow=new Color(0xffbe35),stride=stations.length*segments+1;
  for(let i=0;i<indices.length;i+=3){
    const first=Math.min(indices[i],indices[i+1],indices[i+2])%stride;
    const band=Math.floor(first/segments);
    for(let j=i;j<i+3;j++){
      const leading=(indices[j]%stride)%segments===segments/2;
      const tint=band>=stations.length-2?yellow:band===0?root:leading?edge:black;
      tint.toArray(paint,j*3);
    }
  }
  mesh.setAttribute('color',new Float32BufferAttribute(paint,3));
  return mesh;
}

let sweep:HTMLCanvasElement|undefined;

/** Rotation-invariant blur. Share only the baked image, so closing the
 * hangar can dispose its own texture without invalidating a paused flight. */
export function propellerTexture():CanvasTexture{
  if(!sweep){
    sweep=document.createElement('canvas');
    sweep.width=sweep.height=256;
    const ctx=sweep.getContext('2d')!;
    const gradient=ctx.createRadialGradient(128,128,0,128,128,128);
    gradient.addColorStop(0,'rgba(26,32,34,0)');
    gradient.addColorStop(.17,'rgba(26,32,34,.19)');
    gradient.addColorStop(.4,'rgba(31,38,41,.14)');
    gradient.addColorStop(.68,'rgba(34,40,42,.08)');
    gradient.addColorStop(.87,'rgba(38,43,43,.044)');
    gradient.addColorStop(.92,'rgba(128,103,63,.032)');
    gradient.addColorStop(.955,'rgba(245,190,79,.108)');
    gradient.addColorStop(.975,'rgba(245,190,79,.076)');
    gradient.addColorStop(1,'rgba(245,190,79,0)');
    ctx.fillStyle=gradient;
    ctx.fillRect(0,0,256,256);
  }
  const texture=new CanvasTexture(sweep);
  texture.colorSpace=SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}
