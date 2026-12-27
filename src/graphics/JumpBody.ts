import * as T from 'three';
import {attachArt} from './BlenderArt.ts';

// Provide the same joint pivots during loading and on offline flights.
function substitute(){
  const model=new T.Group();
  function part(name:string,color:number,x:number,y:number,w:number,h:number,d:number,dy=0){
    const geo=new T.SphereGeometry(1,8,6).scale(w,h,d).translate(0,dy,0);
    const mesh=new T.Mesh(geo,new T.MeshLambertMaterial({color}));
    mesh.name=name;
    mesh.position.set(x,y,0);
    model.add(mesh);
  }
  part('Rig',0x173758,0,1,.23,.34,.21,.21);
  part('Helmet',0xff6112,0,1.555,.121,.148,.14,.115);
  for(const s of [-1,1]){
    const key=s<0?'L':'R';
    part('Arm'+key,0xff6112,.211*s,1.443,.09,.21,.085,-.14);
    part('Glove'+key,0x223a54,.211*s,1.14,.071,.24,.072,-.19);
    part('Thigh'+key,0x294e6e,.098*s,1,.101,.27,.116,-.21);
    part('Shin'+key,0x274461,.098*s,.57,.077,.25,.08,-.21);
    part('Boot'+key,0x161c24,.098*s,.13,.074,.08,.141,-.05);
  }
  return model;
}

function bind(model:T.Group){
  const node=(name:string)=>model.getObjectByName(name)!;
  const torso=node('Rig'),head=node('Helmet');
  head.position.sub(torso.position);
  torso.add(head);
  const sides=[-1,1].map(side=>{
    const key=side<0?'L':'R';
    const arm=node('Arm'+key),hand=node('Glove'+key);
    const thigh=node('Thigh'+key),shin=node('Shin'+key),boot=node('Boot'+key);
    boot.position.sub(shin.position);
    shin.position.sub(thigh.position);
    shin.add(boot);
    thigh.add(shin);
    arm.position.sub(torso.position);
    torso.add(arm,hand);
    return {side,arm,hand,thigh,shin,boot};
  });
  return {model,torso,head,sides};
}

function release(model:T.Group){
  model.removeFromParent();
  model.traverse(m=>{
    if(m instanceof T.Mesh){m.geometry.dispose();m.material.dispose();}
  });
}

const down=new T.Vector3(0,-1,0);
const mix=T.MathUtils.lerp;

/** +Y up, -Z forward. Only the caller moves or banks the flight frame. */
export class JumpBody{
  readonly root=new T.Group();
  readonly gripLeft=new T.Vector3();
  readonly gripRight=new T.Vector3();
  private readonly direction=new T.Vector3();
  private pose=bind(substitute());
  private touchdown?:number;
  private approachBrake=0;

  constructor(){
    this.root.name='Skydiver';
    this.root.add(this.pose.model);
    this.update(0,0,0,0,false);
    attachArt(this.root,'jumper',model=>{
      const previous=this.pose;
      this.pose=bind(model);
      // The asset may finish loading mid-turn or while the game is paused.
      previous.model.traverse(o=>{
        if(!(o instanceof T.Mesh))return;
        const bone=model.getObjectByName(o.name)!;
        bone.position.copy(o.position);
        bone.quaternion.copy(o.quaternion);
      });
      release(previous.model);
    });
  }

  update(open:number,bank:number,brake:number,time:number,landed:boolean){
    const {torso,head,sides}=this.pose;
    const free=1-open,shock=Math.sin(Math.PI*open);
    if(!landed){
      this.touchdown=undefined;
      this.approachBrake=brake;
    }
    const elapsed=landed?Math.max(0,time-(this.touchdown??=time)):0;
    const plant=T.MathUtils.smoothstep(elapsed,0,.32);
    const recover=T.MathUtils.smoothstep(elapsed,.32,1.08);
    const thighAngle=mix(.39+.52*this.approachBrake,.84,plant)-.58*recover;
    const shinAngle=mix(-.17+.63*this.approachBrake,-.72,plant)+.46*recover;
    const hip=landed?.13+.43*Math.cos(thighAngle)+.44*Math.cos(shinAngle):1;
    torso.position.y=hip;
    torso.rotation.x=landed?-.34*plant+.26*recover:-1.48*free+.13*shock;
    head.rotation.set(.84*free-.1*open+.035*Math.sin(time*2),-.3*bank,.07*free*bank);
    for(const {side,arm,hand,thigh,shin,boot} of sides){
      const sway=Math.sin(time*3.9+side*1.7),pull=landed?1:Math.min(1,brake+.74*Math.max(0,side*bank));
      // Aim both segments in torso space, keeping the elbow on a constant
      // radius even through the rapid pitch change at line stretch.
      const dir=this.direction.set(
        side*mix(.95,.77-.45*pull,open),
        mix(.18+.12*side*bank,.23-1.12*pull,open),
        mix(.16+.09*sway,-.29+.1*pull,open)
      ).normalize();
      arm.quaternion.setFromUnitVectors(down,dir);
      hand.position.copy(arm.position).addScaledVector(dir,.303);
      dir.set(side*mix(.14,-.44+.38*pull,open),
        mix(.94+.06*sway,.93-1.45*pull,open),
        mix(.21+.13*side*bank,-.14-.75*pull,open)).normalize();
      hand.quaternion.setFromUnitVectors(down,dir);
      const grip=side<0?this.gripLeft:this.gripRight;
      grip.copy(hand.position).addScaledVector(dir,.353).applyQuaternion(torso.quaternion).add(torso.position);
      // Bend the knees into the slipstream, then swing forward in the
      // harness. Solve hip height from both leg lengths as the knees
      // absorb the impact and recover, keeping both soles flat at Y=0.
      thigh.position.y=hip;
      thigh.rotation.set(landed?thighAngle:mix(-1.37+.08*sway,.41+.78*brake+.05*sway,open)+.16*shock,
        0,landed?0:side*mix(.41+.08*bank*side,.087,open),'XYZ');
      shin.rotation.x=landed?shinAngle-thighAngle:mix(-.83+.11*sway,-.57+.37*brake,open);
      boot.rotation.x=landed?-shinAngle:mix(-.19,.1+.19*brake,open);
    }
  }

  dispose(){
    this.root.removeFromParent();
    release(this.pose.model);
  }
}
