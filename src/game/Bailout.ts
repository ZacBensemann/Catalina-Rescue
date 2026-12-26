import * as T from 'three';
import type {PacificWorld} from '../world/PacificWorld';
import {rescueFlare} from '../graphics/RescueFlare.ts';

type RescueState = {x:number,y:number,z:number,signal:number,progress:number,by?:string,savedBy?:string,onLand?:boolean};

const gores=20, radius=4.3, skirt=6.6;

function mesh(vertices:number[],colors:number[],indices:number[]){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
}

// Independently stitched gores with a vent, scalloped hem and contrasting band.
function silk(){
  const v:number[]=[],c:number[]=[],idx:number[]=[];
  const orange=new T.Color(0xff5919), ivory=new T.Color(0xffefd2);
  for(let i=0;i<gores;i++){
    const start=v.length/3;
    for(let j=0;j<=10;j++){
      const angle=.08+j*.149;
      for(let k=0;k<=4;k++){
        const a=(i+k/4)*2*Math.PI/gores;
        const puff=Math.sin(Math.PI*k/4)*Math.sin(angle);
        const r=radius*Math.sin(angle)+.14*puff;
        v.push(r*Math.cos(a),skirt+3.1*Math.cos(angle)+.18*puff,r*Math.sin(a));
        const paint=(i%4<2)!==(j===9)?orange:ivory;
        const shade=(k===0 || k===4) ? .75 : 1;
        c.push(paint.r*shade,paint.g*shade,paint.b*shade);
        const n=start+5*j+k;
        if(j<10 && k<4)idx.push(n,n+1,n+5,n+1,n+6,n+5);
      }
    }
  }
  return mesh(v,c,idx);
}

// Batch the helmet, goggles, flight suit, life vest and boots in one draw.
function pilot(seated=false){
  const v:number[]=[],c:number[]=[],idx:number[]=[];
  const unit=new T.SphereGeometry(1,8,6);
  const p=unit.attributes.position,color=new T.Color();
  function part(hex:number,x:number,y:number,z:number,w:number,h:number,d:number,tilt=0,lean=0){
    const base=v.length/3;
    color.setHex(hex);
    for(let i=0;i<p.count;i++){
      const dy=p.getY(i)*h;
      v.push(x+p.getX(i)*w+dy*lean,y+dy,z+p.getZ(i)*d+dy*tilt);
      c.push(color.r,color.g,color.b);
    }
    for(const n of unit.index!.array)idx.push(base+n);
  }
  const leather=0x39281d,suit=0x566443;
  if(seated){
    // The floor, inflatable tubes, reinforcement bands and grab line all
    // share the seated airman's vertex buffer. Origin at the pilot's chest.
    part(0x514829,0,-.39,-.29,.77,.09,1.05);
    part(0xf34013,-.42,-.22,-.5,.15,.13,.24);
    part(0xffefd2,-.42,-.215,-.5,.155,.135,.05);
    const tube=(size:number,offset:number,y:number,rope:boolean)=>{
      for(let j=0;j<48;j++){
        const base=v.length/3;
        color.setHex(rope?0xffebbd:j%6===0?0x39342e:j%6===1?0xffefbb:0xffbc0b);
        for(let k=j;k<=j+1;k++){
          const angle=k*Math.PI/24;
          for(let i=0;i<8;i++){
            const a=i*Math.PI/4,r=offset+size*Math.cos(a);
            v.push((.7+r)*Math.sin(angle),y+size*Math.sin(a)-(rope ? .095*Math.abs(Math.sin(4*angle)) : 0),
              (1+r)*Math.cos(angle)-.29);
            c.push(color.r,color.g,color.b);
            const n=base+i,m=base+(i+1)%8;
            if(k===j)idx.push(n,n+8,m,m,n+8,m+8);
          }
        }
      }
    };
    tube(.2,0,-.29,false);
    tube(.014,.2,-.21,true);
  }
  part(suit,0,0,0,.26,.43,.17);
  part(leather,0,.09,.17,.24,.28,.11);
  part(0xffbb26,0,.27,0,.28,.16,.21);
  part(leather,0,.47,0,.15,.18,.16);
  part(0xfee1a6,0,.54,0,.16,.13,.17);
  part(0x1a3040,0,.48,-.1,.16,.07,.1);
  for(const s of [-1,1]){
    if(seated){
      part(suit,s*.29,.21,0,.09,.17,.09,0,s*.35);
      part(suit,s*.37,.51,0,.08,.19,.08,-.3,s*.15);
      part(leather,s*.4,.71,-.05,.08,.1,.08);
      part(suit,s*.14,-.18,-.2,.13,.13,.26);
      part(suit,s*.15,-.18,-.53,.1,.1,.22);
      part(leather,s*.15,-.135,-.76,.105,.15,.115);
      continue;
    }
    part(suit,s*.31,.39,0,.09,.24,.08,.15,.4*s);
    part(leather,s*.39,.59,0,.08,.095,.08);
    part(0x242927,s*.14,.03,-.14,.035,.28,.045);
    part(suit,s*.13,-.43,-.12,.115,.26,.12,.68);
    part(suit,s*.14,-.77,-.2,.09,.23,.09,-.27);
    part(leather,s*.14,-.99,-.2,.1,.11,.16);
  }
  unit.dispose();
  return mesh(v,c,idx);
}

export class Bailout {
  readonly root=new T.Group();
  private readonly canopy=silk();
  private readonly jumper=pilot();
  private readonly lines=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:0x585043}));
  private readonly cords=new T.BufferAttribute(new Float32Array(gores*6),3);
  private readonly velocity=new T.Vector3();
  private readonly target=new T.Vector3();
  private age=0;
  private grounded=false;
  private tracking=false;
  private raft?:ReturnType<typeof pilot>;
  private flare?:ReturnType<typeof rescueFlare>;

  constructor(scene:T.Scene,pose:number[]){
    this.root.position.fromArray(pose);
    this.velocity.fromArray(pose,7).clampLength(0,95);
    this.velocity.y=T.MathUtils.clamp(this.velocity.y,-25,12);
    this.root.rotation.y=Math.atan2(-this.velocity.x,-this.velocity.z);
    this.lines.geometry.setAttribute('position',this.cords.setUsage(T.DynamicDrawUsage));
    this.lines.frustumCulled=false;
    this.root.add(this.jumper,this.canopy,this.lines);
    this.rig(0);
    scene.add(this.root);
  }

  private rig(open:number){
    const width=.055+.945*open,height=.13+.87*open;
    this.canopy.scale.set(width,height,width);
    this.canopy.position.y=.7*(1-height);
    for(let i=0;i<gores;i++){
      const a=2*Math.PI*i/gores;
      this.cords.setXYZ(i*2,Math.cos(a)>=0 ? .39 : -.39,.6,0);
      this.cords.setXYZ(i*2+1,radius*width*Math.cos(a),this.canopy.position.y+skirt*height,radius*width*Math.sin(a));
    }
    this.cords.needsUpdate=true;
  }

  update(dt:number,world:PacificWorld,time:number,sea:number,camera?:T.PerspectiveCamera,rescue?:RescueState){
    const p=this.root.position;
    this.root.visible=!rescue?.savedBy;
    if(!this.root.visible)return;
    if(rescue){
      this.age+=dt;
      this.target.set(rescue.x,rescue.y,rescue.z);
      const snap=!this.tracking || p.distanceToSquared(this.target)>60*60;
      p.lerp(this.target,snap?1:1-Math.exp(-18*dt));
      this.tracking=true;
      const ground=world.getIslandCollisionHeight(p.x,p.z);
      const afloat=!rescue.onLand && rescue.y<=0;
      this.grounded=afloat || !!rescue.onLand || (ground>0 && rescue.y<=ground+1.1);
      if(afloat){
        if(!this.raft){
          this.raft=pilot(true);
          this.raft.name='Survivor raft';
          this.root.add(this.raft);
        }
        p.y=world.getWaveHeight(p.x,p.z,time,sea)+.46;
      }else if(this.grounded)p.y=Math.max(ground,rescue.y)+1.1;
      else p.y=Math.max(p.y,world.getWaveHeight(p.x,p.z,time,sea)+1.1);
      if(rescue.signal>0){
        if(!this.flare){
          this.flare=rescueFlare();
          this.root.add(this.flare);
        }
        this.flare.material.uniforms.time.value=time;
        const wind=world.windVector;
        this.flare.material.uniforms.wind.value.set(wind?.x??2,wind?.z??-1);
      }
      if(this.flare)this.flare.visible=rescue.signal>0;
      if(this.raft)this.raft.visible=afloat;
      this.jumper.visible=!afloat;
      this.canopy.visible=this.lines.visible=!this.grounded;
      if(this.grounded){
        this.root.rotation.x=afloat ? .06*Math.sin(time*1.7) : 0;
        this.root.rotation.z=afloat ? .085*Math.cos(time*1.2) : 0;
        if(camera)this.follow(camera,world,6,.5,2.45,Math.PI+.45*Math.sin(time*.35));
        return;
      }
    }else{
      this.tracking=false;
      if(this.flare)this.flare.visible=false;
      if(this.raft)this.raft.visible=false;
      this.jumper.visible=this.canopy.visible=this.lines.visible=true;
      this.integrate(dt,world,time,sea);
    }
    const t=this.age,open=T.MathUtils.smoothstep(t,.15,1.05);
    if(this.canopy.scale.x<1)this.rig(open);
    this.root.rotation.x=.42*(1-open)+open*.28*Math.sin(3.4*t)*Math.exp(-.48*t);
    this.root.rotation.z=.11*Math.sin(2.6*t)*open;
    if(camera){
      const span=Math.max(5+11*open,11*open/Math.max(.3,camera.aspect));
      const range=span/Math.tan(T.MathUtils.degToRad(camera.fov/2))*.55;
      this.follow(camera,world,range,4.2*open,2+4*open,1.03+.22*t);
    }
  }

  private integrate(dt:number,world:PacificWorld,time:number,sea:number){
    const p=this.root.position,v=this.velocity;
    // Integrate the opening shock in short steps, converging to a 5.2 m/s descent.
    for(let remaining=Math.min(.25,dt);remaining>0;){
      const h=Math.min(1/90,remaining);
      remaining-=h;
      this.age+=h;
      if(this.grounded)continue;
      const area=T.MathUtils.smoothstep(this.age,.15,1.05);
      const drag=1-Math.exp(-h*(.25+area*2.6));
      v.x+=(2.3-v.x)*drag;
      v.z+=(-1.1-v.z)*drag;
      v.y-=9.81*h;
      v.y/=1+h*area*9.81*Math.abs(v.y)/(5.2*5.2);
      p.addScaledVector(v,h);
    }
    const floor=Math.max(world.getIslandCollisionHeight(p.x,p.z),world.getWaveHeight(p.x,p.z,time,sea))+1.1;
    if(p.y<=floor || this.grounded){
      p.y=floor;
      this.grounded=true;
      v.setScalar(0);
    }
  }

  private follow(camera:T.PerspectiveCamera,world:PacificWorld,range:number,aim:number,height:number,angle:number){
    const p=this.root.position,yaw=this.root.rotation.y+angle;
    camera.position.set(p.x+range*Math.sin(yaw),p.y+height,p.z+range*Math.cos(yaw));
    camera.position.y=Math.max(camera.position.y,world.getIslandCollisionHeight(camera.position.x,camera.position.z)+2);
    camera.up.set(0,1,0);
    camera.lookAt(this.target.copy(p).setY(p.y+aim));
    camera.updateMatrixWorld();
  }

  dispose(){
    this.root.removeFromParent();
    for(const part of [this.jumper,this.lines,this.canopy,this.raft,this.flare]){
      if(!part)continue;
      part.geometry.dispose();
      part.material.dispose();
    }
  }
}
