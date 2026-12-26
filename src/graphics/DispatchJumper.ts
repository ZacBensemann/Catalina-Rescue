import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Point=[number,number,number];
const navy=0x092842,blue=0x006998,orange=0xff5012,gold=0xffbb1e,white=0xfff6df,black=0x121923;

/** A single static mesh for the distant menu fly-by. Facing -Z. */
export function dispatchJumper(){
  const parts:T.BufferGeometry[]=[];
  function add(g:T.BufferGeometry,tint:number){
    const color=new T.Color(tint);
    const colors=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<colors.length;i+=3)color.toArray(colors,i);
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    g.deleteAttribute('uv');
    parts.push(g);
  }
  const up=new T.Vector3(0,1,0);
  function line(a:Point,b:Point,r:number,color:number,end=r){
    const origin=new T.Vector3(...a),axis=new T.Vector3(...b).sub(origin);
    const mid=origin.addScaledVector(axis,.5);
    const wire=r<.025;
    const shape=new T.CylinderGeometry(end,r,axis.length(),wire?4:7,1,wire);
    shape.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,axis.normalize()));
    add(shape.translate(mid.x,mid.y,mid.z),color);
  }
  function oval(x:number,y:number,z:number,w:number,h:number,d:number,color:number){
    add(new T.SphereGeometry(1,8,5).scale(w,h,d).translate(x,y,z),color);
  }

  // Nine pressurised cells. The nose is broad and open, while the trailing
  // edge tapers to a seam and curls down at the brake-line attachment.
  const cells=[navy,blue,white,orange,gold,orange,white,blue,navy];
  function skin(span:number,t:number,top:boolean):Point{
    const u=span*2/cells.length-1;
    const tip=u*u;
    const puff=Math.abs(Math.sin(Math.PI*span));
    const thickness=(.12+.21*Math.sqrt(t))*(1-t*t);
    const y=3.34-1.27*tip-.28*tip*tip+.18*Math.sin(Math.PI*t)-.3*tip*t*t;
    return [4*u*(1-.055*t),y+thickness*(top?1+.64*puff:-.63-.38*puff),
      (t-.5)*(3.06-.58*tip)+.35*tip];
  }
  function panel(a:Point,b:Point,c:Point,d:Point,tint:number){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute([...a,...b,...c,...d],3));
    g.setIndex([0,1,2,0,2,3]);
    g.computeVertexNormals();
    add(g,tint);
  }
  const chord=[0,.065,.22,.48,.73,.84,.96,1];
  for(const [i,color] of cells.entries()){
    for(let j=0;j<3;j++){
      const a=i+j/3,b=a+1/3;
      panel(skin(a,0,false),skin(a,0,true),skin(b,0,true),skin(b,0,false),black);
    }
    for(const top of [true,false]){
      const pos:number[]=[],indices:number[]=[];
      for(const [j,t] of chord.entries())for(let k=0;k<=4;k++){
        pos.push(...skin(i+k/4,t,top));
        if(!j || !k)continue;
        const n=pos.length/3-1;
        indices.push(...(top?[n-6,n-1,n,n-6,n,n-5]:[n-6,n,n-1,n-6,n-5,n]));
      }
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      g.setIndex(indices);
      g.computeVertexNormals();
      add(g,color);
    }
  }
  // Taut risers split into thin suspension cascades above the toggles.
  for(const side of [-1,1]){
    const edge=side<0?0:9;
    for(let i=1;i<chord.length;i++){
      const a=chord[i-1],b=chord[i];
      panel(skin(edge,a,true),skin(edge,b,true),skin(edge,b,false),skin(edge,a,false),orange);
    }
    const shoulder:Point=[side*.215,-2.22,.14];
    for(const t of [.15,.74]){
      const riser:Point=[side*.32,-1.48,t*.26-.04];
      line(shoulder,riser,.034,black);
      for(const i of [1,3]){
        const split:Point=[side*(4-i)*.43,.1,t*1.2-.55];
        line(riser,split,.014,navy);
        for(const j of [i,i+1])line(split,skin(side<0?j:9-j,t,false),.011,navy);
      }
    }
    const hand:Point=[side*.445,-1.86+side*.07,.07];
    const elbow:Point=[side*.47,-2.28,.22];
    line(hand,skin(edge,1,false),.012,orange);
    line(shoulder,elbow,.094,blue,.078);
    line(elbow,hand,.084,orange,.056);
    oval(...hand,.079,.095,.08,black);

    const hip:Point=[side*.13,-2.76,.18];
    const knee:Point=[side*.245,-3.05+side*.08,-.13];
    const ankle:Point=[side*.28,-3.49+side*.08,.08+side*.12];
    line(hip,knee,.126,navy,.096);
    line(knee,ankle,.098,blue,.066);
    oval(...knee,.115,.11,.108,black);
    oval(ankle[0],ankle[1],ankle[2]-.07,.095,.093,.165,black);
    line([side*.23,-2.2,.205],[side*.18,-2.8,.29],.04,black);
    line([side*.18,-2.8,.29],[side*.245,-2.95,-.085],.035,gold);
  }
  oval(0,-2.45,.13,.27,.4,.2,blue);
  oval(0,-2.75,.17,.24,.17,.17,black);
  oval(0,-2,.12,.16,.185,.177,white);
  oval(0,-2.015,.045,.166,.087,.17,navy);
  add(new T.BoxGeometry(.37,.5,.21).translate(0,-2.43,.34),orange);
  add(new T.BoxGeometry(.38,.088,.224).translate(0,-2.41,.34),white);
  add(new T.BoxGeometry(.395,.065,.23).translate(0,-2.63,.34),black);
  const geometry=mergeGeometries(parts);
  for(const part of parts)part.dispose();
  geometry.center();
  const mesh=new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
  mesh.name='Dispatch · Ram-air jumper';
  return mesh;
}
