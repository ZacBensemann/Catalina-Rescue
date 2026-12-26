import {BufferGeometry,CylinderGeometry,Float32BufferAttribute,SphereGeometry,Vector3} from 'three';
import type {ExteriorKit} from './ExteriorKit.ts';

// Fixed-gear speed fairing. Each section gives distance aft of the axle,
// half-width, crown and cutaway height in wheel radii. The open lower
// contour leaves the tyre tread exposed and sweeps up at the trailing tip.
const sections=[
  [-1.34,.02,.38,.34],[-1.21,.34,.77,.05],[-.91,.46,1.01,-.15],
  [-.49,.52,1.15,-.23],[0,.53,1.2,-.23],[.62,.48,1.04,-.16],
  [1.16,.34,.75,.04],[1.72,.17,.53,.23],[2.13,.016,.4,.35],
];

function fairing(r:number){
  const xyz:number[]=[],uv:number[]=[],index:number[]=[];
  const segments=14;
  for(const [i,[z,width,top,bottom]] of sections.entries()){
    for(let j=0;j<=segments;j++){
      const angle=(j/segments-.5)*Math.PI;
      xyz.push(width*r*Math.sin(angle),r*(bottom+(top-bottom)*Math.cos(angle)),z*r);
      uv.push(j/segments,i/(sections.length-1));
      if(!i || !j)continue;
      const b=i*(segments+1)+j,a=b-segments-1;
      index.push(a-1,b-1,b,a-1,b,a);
    }
  }
  const shell=new BufferGeometry();
  shell.setAttribute('position',new Float32BufferAttribute(xyz,3));
  shell.setAttribute('uv',new Float32BufferAttribute(uv,2));
  shell.setIndex(index);
  shell.computeVertexNormals();
  return shell;
}

export function cessnaExterior(kit:ExteriorKit){
  const {box,rod,part,paint,trim,alloy,rubber}=kit;
  for(const side of [-1,0,1]){
    const r=side?.29:.235,x=side*1.22,y=-1.5+r,z=side?.62:-1.89;
    part(fairing(r),paint,[x,y,z]);
    // Recessed access cap on the exposed side of the axle.
    for(const facing of side?[side]:[-1,1]){
      const cap=new CylinderGeometry(r*.19,r*.19,r*.07,10);
      part(cap,trim,[x+facing*r*.51,y+.052,z]).rotation.z=Math.PI/2;
    }
  }
  for(const side of [-1,1]){
    // A streamlined spring-leg cuff wraps the existing round load member.
    const upper=new Vector3(side*.39,-.21,.30),lower=new Vector3(side*1.22,-1.2,.62);
    const axis=upper.clone().sub(lower);
    const cuff=new CylinderGeometry(.083,.06,axis.length(),10).scale(1,1,1.72);
    const center=upper.lerp(lower,.5);
    part(cuff,paint,center.toArray()).quaternion.setFromUnitVectors(new Vector3(0,1,0),axis.normalize());
    for(let i=-2;i<=2;i++)box([.14,.009,.019],[side*.747,-.65,.31+i*.074],rubber);

    // Flap tracks below the constant-chord inboard wing and aft hinge pins.
    for(const span of [1.04,2.41]){
      const x=side*span,y=1.27+.11*span/5.5,z=.14+1.68*.07*span/5.5;
      box([.046,.098,.344],[x,y-.067,z+.61],paint).rotation.x=.08;
      box([.05,.026,.243],[x,y-.094,z+.658],trim).rotation.x=.08;
      rod([x-.042,y-.085,z+.734],[x+.042,y-.085,z+.734],.021,alloy);
    }
    // Paired VOR whiskers, mounted below the tail beacon on the fixed fin.
    rod([side*.05,1.612,4.474],[side*.56,1.655,4.867],.012,trim);
    rod([side*.05,1.612,4.474],[side*.148,1.62,4.55],.032,paint);
  }

  // Port landing/taxi light recess follows the leading-edge taper. Bright
  // reflector cups use the existing alloy, without a second dynamic light.
  for(const span of [3.06,3.255]){
    const t=span/5.5,y=1.27+.11*t+.019;
    const z=.14+1.68*(-.47*(1-(t-.44)*.52)+.07*t);
    part(new SphereGeometry(1,10,6),rubber,[-span,y,z]).scale.set(.11,.083,.048);
    part(new SphereGeometry(1,10,6),alloy,[-span,y,z-.026]).scale.set(.078,.068,.034);
    box([.029,.022,.008],[-span,y,z-.058],paint);
  }
}
