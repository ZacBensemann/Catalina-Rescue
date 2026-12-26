import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {fuelSite} from '../game/Breakwater.ts';

type Point=[number,number,number];
const steel=0x474f51, rust=0xa03921, enamel=0xe5e0ca, gold=0xf3ad32, tar=0x292728;
const tau=Math.PI*2;
const tanks=[[-8.6,-8.6],[8.6,-8.6],[-8.6,8.6],[8.6,8.6]];

// Bake the permanent shore, intact installation and wreck independently so
// a remote damage update can switch the silhouette with no new allocations.
class Batch {
  private pieces:T.BufferGeometry[]=[];
  add(g:T.BufferGeometry,p:Point,tint:number){
    g.translate(...p);
    g.deleteAttribute('uv');
    const count=g.attributes.position.count, colors=new Float32Array(count*3);
    const c=new T.Color(tint);
    for(let i=0;i<count;i++)c.toArray(colors,3*i);
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    this.pieces.push(g.index?g.toNonIndexed():g);
  }
  box(p:Point,size:Point,tint:number,yaw=0){
    this.add(new T.BoxGeometry(...size).rotateY(yaw),p,tint);
  }
  cylinder(p:Point,r:number,h:number,tint:number,n=24){
    this.add(new T.CylinderGeometry(r,r,h,n),p,tint);
  }
  pipe(a:Point,b:Point,r:number,tint:number){
    const start=new T.Vector3(...a),end=new T.Vector3(...b);
    const axis=end.clone().sub(start);
    const tube=new T.CylinderGeometry(r,r,axis.length(),6);
    tube.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize()));
    this.add(tube,start.lerp(end,.5).toArray(),tint);
  }
  mesh(name:string,material:T.Material){
    const mesh=new T.Mesh(mergeGeometries(this.pieces),material);
    mesh.name=name;
    mesh.receiveShadow=true;
    return mesh;
  }
}

function shore(){
  const b=new Batch();
  b.add(new T.CylinderGeometry(35,45,10,32),[0,-5,0],0x584e45);
  b.cylinder([0,-.25,0],31,.56,0x85806e,32);
  // Interlocking basalt, ochre weathering and pale submerged shelf.
  b.add(new T.CylinderGeometry(43,51,3,28),[0,-6.9,0],0xc1b591);
  for(let i=0;i<63;i++){
    const a=i*2.4,d=36+3*Math.sin(i*3.7),s=3.1+1.65*Math.cos(i*1.7);
    if(Math.sin(a)>.96)continue;
    const rock=new T.DodecahedronGeometry(1).scale(s*1.5,2.9,s)
      .rotateZ(.41*Math.sin(i)).rotateY(-a);
    b.add(rock,[d*Math.cos(a),-3.27+Math.cos(i),d*Math.sin(a)],
      [0x53534a,0x746855,0x615c52,0x4c524c][i%4]);
  }
  // Terraced wharf and fuel lines down to the mooring dolphins.
  b.add(new T.BoxGeometry(7,.56,17).rotateX(.18),[0,-1.65,36],0x806748);
  b.box([0,-3.13,50],[8,.62,12],0x795a42);
  b.box([0,-3.1,57],[23,.7,6],0x988066);
  for(const side of [-1,1]){
    for(let i=0;i<6;i++){
      const y=Math.max(-3,-.36-.72*i),z=29+i*5;
      b.cylinder([side*3,y-3,z],.42,7,0x47382e,7);
      b.cylinder([side*3,y+.48,z],.46,.22,enamel,7);
    }
    b.pipe([side*2.25,.7,24],[side*2.25,-2.28,45],.27,rust);
    b.pipe([side*2.25,-2.28,45],[side*2.25,-2.28,56],.27,rust);
    b.box([side*10,-3.6,60],[2.3,2,.65],tar);
    b.box([side*10,-5.7,57],[1.2,7,1.2],steel);
    b.box([side*10,-2.11,57],[1.3,.27,1.3],gold);
    for(let i=0;i<6;i++)b.box([side*24,.07,-13+i*5],[.32,.12,2.8],enamel);
  }
  return b;
}

function installation(){
  const b=new Batch();
  for(const [x,z] of tanks){
    const sign=Math.sign(x);
    b.cylinder([x,.36,z],7.75,.68,0x50524c);
    b.cylinder([x,5.54,z],7.1,9.78,enamel);
    b.cylinder([x,8.65,z],7.16,1.83,rust);
    for(const y of [1.1,4.1,7.37,10.4])b.cylinder([x,y,z],7.21,.16,steel);
    b.add(new T.CylinderGeometry(.82,7.16,1.15,24),[x,11.04,z],0xb7b6a9);
    b.cylinder([x,11.82,z],.86,.52,steel,12);
    b.cylinder([x,12.16,z],1.02,.2,rust,12);
    for(let i=0;i<12;i++){
      const a=i*tau/12;
      b.pipe([x,11.66,z],[x+7*Math.cos(a),10.5,z+7*Math.sin(a)],.065,enamel);
    }
    // Inspection ladder, feed and contrasting safety curb.
    for(const s of [-1,1])b.box([x+.49*s,5.93,z+7.29],[.11,10.9,.11],gold);
    for(let i=0;i<13;i++)b.box([x,1+i*.79,z+7.29],[.92,.09,.1],steel);
    b.pipe([x-sign*6.75,1.26,z],[0,1.26,z],.38,rust);
    b.cylinder([x-sign*7.7,1.67,z],.33,1.3,steel,8);
    b.cylinder([x-sign*7.7,2.35,z],.53,.15,gold,8);
    b.box([sign*16.3,.51,z*.75],[.3,.92,14],0xafa188);
  }
  // Braced valve tower and a spine of pipe linking all four tanks.
  b.pipe([0,1.26,-10],[0,1.26,20],.49,steel);
  for(const s of [-1,1]){
    b.pipe([0,1.26,20],[s*2.25,.7,24],.28,rust);
    for(const t of [-1,1])b.box([s*1.35,5.5,t*1.35],[.25,11,.25],steel);
    for(let i=0;i<3;i++){
      const y=i*3.6;
      b.pipe([s*1.35,y,-1.35],[s*1.35,y+3.6,1.35],.14,gold);
      b.pipe([-1.35,y,s*1.35],[1.35,y+3.6,s*1.35],.14,steel);
    }
  }
  b.box([0,11,0],[4,.45,4],steel);
  b.cylinder([0,12,0],.58,1.6,gold,10);
  b.cylinder([0,12.87,0],.66,.26,0xe23c1c,10);
  return b;
}

function wreckage(){
  const b=new Batch();
  b.cylinder([0,.075,0],22,.08,0x352e28,28);
  for(const [x,z] of tanks){
    b.cylinder([x,.16,z],7.75,.23,0x121210);
    b.cylinder([x,.3,z],5,.12,0x702508,12);
    for(let i=0;i<12;i++){
      const a=i*tau/12+.04*x,h=1+.68*Math.sin(i*4+z);
      const plate=new T.BoxGeometry(3.4,h,.26).rotateX(.59*Math.sin(i+x)).rotateY(a);
      b.add(plate,[x+6.9*Math.sin(a),.19+h*.5,z+6.9*Math.cos(a)],i%3?steel:tar);
    }
    b.box([x,.58,z],[1.2,.54,12],tar,x+z);
  }
  for(let i=0;i<11;i++)b.box([0,.39+i*.1,.48*Math.sin(i)],[.41,.32,6+i*.51],i%2?tar:rust,i*1.3);
  return b;
}

// A single draw for the four pool fires. Billboards grow, drift together
// and darken as they rise, with no particles to simulate or recycle on CPU.
function plume(){
  const p:number[]=[],uv:number[]=[],phase:number[]=[],idx:number[]=[];
  for(let i=11;i>=0;i--)for(const [x,z] of tanks){
    const base=phase.length;
    for(let j=0;j<4;j++){
      p.push(x,1.7,z);
      phase.push(i/12);
    }
    uv.push(-1,-1,1,-1,1,1,-1,1);
    idx.push(base,base+1,base+2,base,base+2,base+3);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('phase',new T.Float32BufferAttribute(phase,1));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(idx);
  g.boundingSphere=new T.Sphere(new T.Vector3(12,34,0),66);
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{clock:{value:0}},
    vertexShader:`
      attribute float phase;
      uniform float clock;
      varying vec2 disk;
      varying float age;
      void main(){
        age=fract(phase+.143*clock+position.x*.013+position.z*.027);
        disk=uv;
        float wobble=position.z+phase*54.+clock*2.;
        vec3 center=position+vec3(29.*age*age,65.*age,6.*age);
        center.xz+=vec2(sin(wobble),cos(wobble*.73))*(1.+5.*age);
        vec4 view=modelViewMatrix*vec4(center,1.);
        view.xy+=uv*vec2(1.,1.25)*(5.2+age*14.+sin(wobble));
        gl_Position=projectionMatrix*view;
      }
    `,
    fragmentShader:`
      varying vec2 disk;
      varying float age;
      void main(){
        float r=dot(disk,disk);
        float heat=1.-smoothstep(.055,.21,age+.09*r);
        vec3 smoke=mix(vec3(.026,.019,.018),vec3(.15,.14,.13),age);
        vec3 flame=mix(vec3(3.,.12,.004),vec3(6.,1.65,.09),heat*heat);
        float alpha=(1.-smoothstep(.08,1.,r))*(1.-age)*.88;
        gl_FragColor=vec4(mix(smoke,flame,heat*heat),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  return new T.Mesh(g,mat);
}

export class FuelDepot {
  readonly root=new T.Group();
  private readonly paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.84});
  private readonly base=shore().mesh('Basalt shelf and fuel jetty',this.paint);
  private readonly yard=installation().mesh('Fuel tanks and valve tower',this.paint);
  private readonly debris=wreckage().mesh('Ruptured tank farm',this.paint);
  private readonly fires=plume();

  constructor(scene:T.Object3D){
    this.root.name='Blackout fuel depot';
    this.root.position.copy(fuelSite);
    this.root.add(this.base,this.yard,this.debris,this.fires);
    this.update(0,100);
    scene.add(this.root);
  }

  update(dt:number,hp:number):void{
    this.yard.visible=hp>0;
    this.debris.visible=this.fires.visible=!this.yard.visible;
    if(this.fires.visible)this.fires.material.uniforms.clock.value+=dt;
  }

  dispose():void{
    this.root.removeFromParent();
    for(const part of [this.base,this.yard,this.debris,this.fires])part.geometry.dispose();
    this.paint.dispose();
    this.fires.material.dispose();
    this.root.clear();
  }
}
