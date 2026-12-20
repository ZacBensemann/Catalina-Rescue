import {BufferGeometry, Float32BufferAttribute, MathUtils, Mesh, ShaderMaterial, Vector2, Vector3, Vector4, type Quaternion} from 'three';
import {course} from '../world/Tasman.ts';

// LandPlane and Mitchell tyre centres in aircraft metres, plus tyre radii.
const gear = new Map<string,readonly number[]>([
  // half track, main Z, main radius, end Z, end radius, wheel datum
  ['cessna',   [1.22, .62,.29, -1.89,.235,1.5]],
  ['spitfire', [ .95,-.92,.33,  4.28,.165,1.5]],
  ['corsair',  [2.04,-1.16,.325,4.96,.16, 1.5]],
  ['mustang',  [1.73,-.92,.305,4.41,.14, 1.5]],
  ['zero',     [1.73,-.92,.305,4.41,.14, 1.5]],
  ['mitchell', [3.45, .28,.465,-5.55,.32,2.35]],
]);
const c=Math.cos(course),s=Math.sin(course);

/** Shadow receivers in NZMK's local X/Z, including the different heights
 * of the stacked runway surfaces. Opaque pavement hides the lower layers. */
function receivers(){
  const positions:number[]=[],indices:number[]=[];
  function surface(x:number,z:number,width:number,length:number,top:number){
    const a=positions.length/3;
    for(const dz of [-1,1])for(const dx of [-1,1]){
      positions.push(x+dx*width/2,top+.003,z+dz*length/2);
    }
    indices.push(a,a+2,a+1,a+1,a+2,a+3);
  }
  surface(-5,0,145,881,.02);      // verge
  surface(-32,0,30,733,.042);     // grass
  surface(43,45,55,280,.048);     // apron
  surface(0,15,12,811,.069);      // seal
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(positions,3));
  geo.setIndex(indices);
  return geo;
}

/** A small patch of ambient occlusion that also works with shadow maps off. */
export class GearContact {
  readonly mesh:Mesh<BufferGeometry,ShaderMaterial>;
  private readonly center=new Vector2();
  private readonly right=new Vector2();
  private readonly point=new Vector3();
  private readonly patches=[new Vector4(),new Vector4(),new Vector4(),new Vector4()];

  constructor(){
    const material=new ShaderMaterial({
      transparent:true,depthWrite:false,
      uniforms:{origin:{value:this.center},across:{value:this.right},patches:{value:this.patches}},
      vertexShader:`
        uniform vec2 origin;
        varying vec2 offset;
        void main(){
          // Restrict fill to 16 m around the aircraft, including across seams.
          offset=clamp(position.xz-origin,vec2(-8.),vec2(8.));
          vec3 p=vec3(origin.x+offset.x,position.y,origin.y+offset.y);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }
      `,
      fragmentShader:`
        varying vec2 offset;
        uniform vec2 across;
        uniform vec4 patches[4];
        void main(){
          vec2 local=vec2(dot(offset,across),dot(offset,vec2(-across.y,across.x)));
          float shade=0.;
          for(int i=0;i<4;i++){
            vec2 p=(local-patches[i].xy)*patches[i].z;
            p.y*=i==3?.34:.66;
            float edge=max(0.,1.-dot(p,p));
            shade+=patches[i].w*edge*edge;
          }
          gl_FragColor=vec4(0.,0.,0.,shade);
        }
      `,
    });
    this.mesh=new Mesh(receivers(),material);
    this.mesh.name='Motueka gear contact';
    this.mesh.rotation.y=course;
    this.mesh.position.y=11;
    this.mesh.visible=false;
    this.mesh.raycast=()=>{};
  }

  update(model:string,position:Vector3,orientation:Quaternion,extension:number):void {
    this.mesh.visible=false;
    const layout=gear.get(model);
    if(!layout || position.y>17 || position.y<11 || extension<=.8) return;
    const {x,z}=position;
    this.center.set(c*x-s*z,s*x+c*z);
    if(Math.abs(this.center.x+5)>85.5 || Math.abs(this.center.y)>448.5)return;
    const up=this.point.set(0,1,0).applyQuaternion(orientation);
    if(up.y<.85)return;
    const axis=this.point.set(1,0,0).applyQuaternion(orientation);
    const span=Math.hypot(axis.x,axis.z),rx=axis.x/span,rz=axis.z/span;
    this.right.set(c*rx-s*rz,s*rx+c*rz);
    const [track,mainZ,mainR,endZ,endR,datum]=layout;
    const gearFade=MathUtils.smoothstep(extension,.8,1);
    for(let i=0;i<3;i++){
      const r=i===2?endR:mainR;
      const p=this.point.set(i===2?0:(i*2-1)*track,r-datum,i===2?endZ:mainZ).applyQuaternion(orientation);
      const gap=Math.max(0,position.y+p.y-r-11);
      const opacity=.58*gearFade*(1-MathUtils.smoothstep(gap,0,1.7));
      this.patches[i].set(rx*p.x+rz*p.z,rx*p.z-rz*p.x,1/(1.55*r+.27*gap),opacity);
      if(opacity>0)this.mesh.visible=true;
    }
    const belly=.17*gearFade*(1-MathUtils.smoothstep(position.y-11-datum,0,3.5));
    this.patches[3].set(0,0,1/datum,belly);
    if(belly>0)this.mesh.visible=true;
  }
}
