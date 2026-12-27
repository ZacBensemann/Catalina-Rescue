import {BufferGeometry,Float32BufferAttribute} from 'three';

/** Two staggered rings share their vertices, with a closed skirt for low
 * passes. Normals follow the crown rather than the individual facets. */
export function distantCrown(){
  const geometry=new BufferGeometry();
  const xyz:number[]=[],uv:number[]=[],normals:number[]=[],colours:number[]=[],faces:number[]=[];
  function point(x:number,y:number,z:number){
    xyz.push(x,y,z);
    const length=Math.hypot(x,y,z);
    normals.push(x/length,y/length,z/length);
    uv.push(.57*x+.24*y+.36,.58*z-.32*y+.52);
    const light=.19+(y+1)*.72;
    colours.push(light*1.18,light,light*.84);
  }
  point(0,-.98,0);
  point(.09,.97,-.08);
  for(let i=0;i<8;i++){
    const angle=Math.PI*i/4;
    const height=i%2 ? .34 : -.29;
    const radius=.95+.055*Math.cos(3*angle);
    point(radius*Math.cos(angle),height+.08*Math.sin(2*angle),radius*Math.sin(angle));
  }
  for(let i=0;i<8;i+=2){
    const lo=i+2,hi=i+3,next=2+(i+2)%8;
    faces.push(0,lo,next,lo,hi,next,next,hi,next+1,hi,1,next+1);
  }
  geometry.setIndex(faces);
  geometry.setAttribute('position',new Float32BufferAttribute(xyz,3));
  geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setAttribute('color',new Float32BufferAttribute(colours,3));
  return geometry;
}

// Leave the tender, launch water and the island summit visible.
export function openGroveSite(x:number,z:number,peakX:number,peakZ:number){
  return x*x+z*z>140**2 && x*x+(z-260)**2>135**2 &&
    (x-peakX)**2+(z-peakZ)**2>17**2;
}
