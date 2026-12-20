import {MathUtils, Quaternion, Vector3, type PerspectiveCamera} from 'three';

// Airframe-local metres: half span, wing height, leading/trailing edges,
// nose, tail, highest point and lowest point (wheels down). Use the wings
// and fuselage separately so an oblique view doesn't frame empty box corners.
type Shape=[number,number,number,number,number,number,number,number];
const shapes=new Map<string,Shape>([
  ['catalina',[13.7,3.2,-3.2,1.1,-10.8,10.1,5.9,-2.85]],
  ['cessna',[5.5,1.4,-.4,1.1,-3,5.4,1.9,-1.5]],
  ['corsair',[6.3,.15,-.9,.6,-4.3,5.9,2.1,-1.5]],
  ['spitfire',[5.65,.2,-.8,.3,-4,5.35,1.9,-1.5]],
  ['zero',[6,.2,-.9,.6,-4,5.35,1.9,-1.5]],
  ['mustang',[5.7,.2,-1.2,.1,-4.4,5.45,2,-1.5]],
  ['mitchell',[10.4,.5,-.6,1.3,-8.4,8.1,2.7,-2.35]],
]);
const tau=2*Math.PI;
const forwardAxis=new Vector3(0,0,-1);

/** Independent still camera. Angles are in radians, with a level horizon
 * by default even if the pilot paused during a steep bank. */
export class PhotoOrbit {
  private readonly camera:PerspectiveCamera;
  private readonly ground:(x:number,z:number)=>number;
  private readonly target:Vector3;
  private readonly radius:number;
  private readonly outline:Vector3[]=[];
  private readonly home:number;
  private readonly offset=new Vector3();
  private readonly correction=new Quaternion();
  private yaw=0;
  private pitch=0;
  private tilt=0;
  private scale=1;

  constructor(camera:PerspectiveCamera,center:Vector3,attitude:Quaternion,model:string,
              ground:(x:number,z:number)=>number){
    this.camera=camera;
    this.ground=ground;
    const [span,wing,lead,trail,nose,tail,high,low]=shapes.get(model)??shapes.get('catalina')!;
    const focus=new Vector3(0,(high+low)*.5,(tail+nose)*.35);
    this.target=focus.clone().applyQuaternion(attitude).add(center);
    this.radius=span;
    const forward=new Vector3(0,0,-1).applyQuaternion(attitude);
    this.home=Math.atan2(-forward.x,-forward.z)+.73;
    const pair=(width:number,y:number,z:number)=>{
      for(const side of [-1,1])
        this.outline.push(new Vector3(side*width,y,z).sub(focus).applyQuaternion(attitude));
    };
    pair(span,wing,lead);
    pair(span,wing,trail);
    pair(span*.16,0,nose);
    pair(span*.36,high*.36,tail*.91);
    pair(model==='mitchell'?3.5:.12,high,tail);
    pair(model==='mitchell'?3.5:.12,-.3,tail);
    pair(span*.24,low,nose*.19);
    if(model==='catalina'||model==='mitchell'){
      pair(span*.48,low*.45,nose*.53);
      pair(span*.36,wing+1.65,nose*.47);
      pair(.4,low,nose*.68);
    }else{
      if(model!=='cessna')pair(.1,low,tail*.86);
      pair(.12,high*.88,nose*.91);
      pair(.12,low,nose*.91);
      pair(span*.27,.15,nose*.91);
    }
    this.reset();
  }

  reset(){
    this.yaw=this.home;
    this.pitch=.26;
    this.tilt=0;
    this.scale=1;
  }

  rotate(dx:number,dy:number){
    if(!Number.isFinite(dx)||!Number.isFinite(dy))return;
    this.yaw=(this.yaw+dx)%tau;
    this.pitch=MathUtils.clamp(this.pitch+dy,-1.52,1.52);
  }

  zoom(factor:number){
    if(Number.isFinite(factor)&&factor>0)this.scale=MathUtils.clamp(this.scale*factor,.45,4);
  }

  roll(radians:number){
    if(Number.isFinite(radians))this.tilt=(this.tilt+radians)%tau;
  }

  update(){
    const {camera,target,offset}=this;
    if(!Number.isFinite(camera.aspect)||camera.aspect<=0)camera.aspect=1;
    // A longer lens in portrait keeps the tips in frame without stretching
    // the foreground. Stop the physical dolly outside the airframe, then
    // use optical zoom for tight detail shots.
    const base=this.radius*3.1/MathUtils.clamp(camera.aspect,.35,1);
    const distance=Math.max(this.radius*1.31+camera.near,base/this.scale);
    let elevation=this.pitch;
    const sx=-Math.sin(this.yaw),sz=-Math.cos(this.yaw);
    // Raise the orbit on a hill instead of letting it collapse through a wing
    // when the pilot looks up from below a low-flying or parked aircraft.
    for(let pass=0;pass<5;pass++){
      const flat=distance*Math.cos(elevation);
      const x=target.x+sx*flat,z=target.z+sz*flat;
      const surface=this.ground(x,z);
      const floor=Math.max(0,Number.isFinite(surface)?surface:0)+1.4;
      const y=target.y+distance*Math.sin(elevation);
      camera.position.set(x,Math.max(floor,y),z);
      if(y>=floor-.001)break;
      elevation=Math.asin(Math.min(.999,(floor-target.y)/distance));
    }
    camera.lookAt(target);
    camera.rotateZ(this.tilt);
    camera.updateMatrixWorld();

    // Project the outline at the unzoomed distance. Shift the optical axis
    // slightly toward the near wing, then fit both dimensions after roll.
    const view=camera.matrixWorldInverse.elements;
    let left=0,right=0,top=0,bottom=0;
    for(const p of this.outline){
      const z=base-(view[2]*p.x+view[6]*p.y+view[10]*p.z);
      const x=(view[0]*p.x+view[4]*p.y+view[8]*p.z)/z;
      const y=(view[1]*p.x+view[5]*p.y+view[9]*p.z)/z;
      left=Math.min(left,x);right=Math.max(right,x);
      bottom=Math.min(bottom,y);top=Math.max(top,y);
    }
    const dx=(right+left)*.45,dy=(top+bottom)*.45;
    offset.set(dx,dy,-1).normalize();
    camera.quaternion.multiply(this.correction.setFromUnitVectors(forwardAxis,offset));
    const slope=Math.max(Math.max(right-dx,dx-left)/camera.aspect,top-dy,dy-bottom);
    const optical=Math.max(1,distance*this.scale/base);
    camera.fov=MathUtils.radToDeg(2*Math.atan(slope*camera.zoom/(.82*optical)));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
