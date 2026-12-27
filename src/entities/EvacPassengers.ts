import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The pilot and his waving arm are already part of the raft. Fill opposite
// sides first, leaving the port survival pack and the centre thwart clear.
const seats=[
  {x:-1.54,z:1.01,yaw:.99,turn:-.65,size:1,skin:0x884e32,suit:0x254c66,vest:0xff6717,hat:'watch',hair:0x251d1b,tilt:.24},
  {x:1.43,z:-.99,yaw:-2.09,turn:.74,size:1.05,skin:0xc28359,suit:0x736251,vest:0xffb51b,hat:'cap',hair:0x756b5f,tilt:.12},
  {x:1.08,z:1.17,yaw:1.88,turn:-.73,size:.91,skin:0xe6aa7d,suit:0x3c6052,vest:0xff5315,hat:'bun',hair:0x573224,tilt:.32},
  {x:-.86,z:-1.29,yaw:1.48,turn:.69,size:.97,skin:0xb57249,suit:0x573a3b,vest:0xffbe26,hat:'watch',hair:0x47342a,tilt:.08},
  {x:2.12,z:.05,yaw:-1.43,turn:-.29,size:1,skin:0x754730,suit:0x47515c,vest:0xff7119,hat:'cap',hair:0x281d16,tilt:.21}
];

/** Local +Z is the gaze direction. Keep the facial planes and features
 * together so that the same expression works at any head angle. */
export function survivorFace(add:(g:THREE.BufferGeometry,hex:number)=>void,
  skin:number,hair:number,calling:boolean){
  const face=new THREE.SphereGeometry(1,12,8);
  const p=face.attributes.position,n=face.attributes.normal;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const jaw=THREE.MathUtils.smoothstep(-y,.15,1);
    p.setXYZ(i,.207*x*(1-.25*jaw),.255*y,.211*z+.052*jaw);
    // Radial shading across the duplicated meridian and polar vertices.
    const nx=x/(1-.25*jaw),ny=.82*y;
    const length=Math.hypot(nx,ny,z);
    n.setXYZ(i,nx/length,ny/length,z/length);
  }
  add(face,skin);
  for(const side of [-1,1]){
    add(new THREE.SphereGeometry(1,5,3).scale(.041,.064,.041).translate(.201*side,-.019,.006),skin);
    // A light sclera, dark iris and raised inner brow keep the gaze visible.
    const mark=(x:number,y:number,z:number,w:number,h:number,roll:number,tint:number)=>
      add(new THREE.PlaneGeometry(w,h).rotateZ(roll*side).rotateY(.36*side)
        .translate(side*x,y,z),tint);
    mark(.074,.012,.199,.065,.023,.025,0xffe6c4);
    mark(.072,.015,.201,.03,.026,.025,0x2b201e);
    mark(.079,.05,.198,.083,.018,calling?-.22:-.09,hair);
    if(!calling)mark(.022,-.105,.198,.048,.014,.18,0x562f26);
  }
  add(new THREE.SphereGeometry(1,6,4).scale(.033,.054,.04).translate(0,-.031,.207),skin);
  if(calling){
    add(new THREE.SphereGeometry(1,7,3).scale(.058,.037,.016).translate(0,-.103,.19),0x4b251f);
    add(new THREE.PlaneGeometry(.066,.013).translate(0,-.088,.207),0xffecd5);
  }
}

/** One indexed mesh. Each seat ends on a triangle boundary so changing the
 * party size only changes the draw range, even when the next group grows. */
export function buildEvacPassengers(material:THREE.Mesh['material']){
  const pieces:THREE.BufferGeometry[]=[];
  const ends=[0];
  const shell=new THREE.SphereGeometry(1,6,4);
  const small=new THREE.SphereGeometry(1,5,3);
  const block=new THREE.BoxGeometry();
  const belt=0x243038,boots=0x392c26,tape=0xfff5d3;
  let count=0;
  for(const seat of seats){
    const {skin,suit,vest,size,hair}=seat;
    const pose=new THREE.Matrix4().makeRotationY(seat.yaw)
      .scale(new THREE.Vector3(size,size,size)).setPosition(seat.x,.64,seat.z);
    const head=new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-seat.tilt,seat.turn,
      .1*seat.turn,'YXZ')).setPosition(0,1.27,-.024);
    const add=(shape:THREE.BufferGeometry,color:number,face=false)=>{
      if(face)shape.applyMatrix4(head);
      shape.applyMatrix4(pose);
      const tint=new THREE.Color(color);
      const rgb=new Float32Array(shape.attributes.position.count*3);
      const n=shape.attributes.normal;
      for(let i=0;i<n.count;i++){
        const light=.87+.13*n.getY(i);
        rgb[3*i]=tint.r*light;
        rgb[3*i+1]=tint.g*light;
        rgb[3*i+2]=tint.b*light;
      }
      shape.setAttribute('color',new THREE.BufferAttribute(rgb,3));
      pieces.push(shape);
      count+=shape.index!.count;
    };
    const oval=(x:number,y:number,z:number,w:number,h:number,d:number,color:number,roll=0)=>
      add((h<=.11?small:shell).clone().scale(w,h,d).rotateZ(roll).translate(x,y,z),color);
    const box=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>
      add(block.clone().scale(w,h,d).translate(x,y,z),color);
    const sleeve=(a:THREE.Vector3,b:THREE.Vector3,r:number,end:number,color:number)=>{
      const direction=b.clone().sub(a);
      const mid=a.clone().lerp(b,.5);
      const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize());
      add(new THREE.CylinderGeometry(end,r,a.distanceTo(b),7).applyQuaternion(q)
        .translate(mid.x,mid.y,mid.z),color);
    };

    // Tucked knees and boot soles on the canvas, shoulders above the tube.
    box(0,.075,.03,.55,.15,.38,0x455846);
    oval(0,.66,0,.36,.53,.27,suit);
    oval(0,.87,-.055,.39,.25,.283,vest);
    // Sink each tape strip into its curved flotation panel, including the
    // rear patch seen by the overhead rescue camera.
    box(0,.905,-.282,.273,.063,.072,tape);
    oval(0,1.058,-.046,.136,.143,.13,skin);
    for(const side of [-1,1]){
      const x=side*.164;
      add(shell.clone().scale(.153,.148,.34).rotateX(-.39).translate(x,.256,.214),suit);
      sleeve(new THREE.Vector3(x,.42,.47),new THREE.Vector3(x,.13,.54),.135,.096,suit);
      box(x,.091,.575,.237,.182,.357,boots);
      box(x,.029,.581,.24,.047,.37,0x221d1a);
      oval(x,.805,.177,.16,.329,.151,vest,side*.1);
      box(x,.923,.295,.136,.073,.058,tape);
      // Brace one hand against the vest or clasp the dry bag at the knees.
      const grip=seat.hat!=='watch' && (side===1 || seat.hat==='bun');
      const elbow=new THREE.Vector3(side*.418,.532,.09);
      const hand=grip ? new THREE.Vector3(.223*side,.814,.344)
        : new THREE.Vector3(.283*side,.552,.435);
      sleeve(new THREE.Vector3(side*.337,.94,0),elbow,.131,.108,suit);
      oval(elbow.x,elbow.y,elbow.z,.111,.111,.111,suit);
      sleeve(elbow,hand,.108,.084,suit);
      sleeve(elbow.clone().lerp(hand,.69),elbow.clone().lerp(hand,.8),.097,.094,belt);
      oval(hand.x,hand.y,hand.z,.078,.1,.079,skin,-side*.4);
      oval(hand.x-side*.052,hand.y+.039,hand.z+.041,.038,.062,.038,skin,side*.5);
    }
    box(0,.646,.257,.62,.083,.094,belt);
    box(0,.646,.313,.093,.083,.034,0xb0bcbb);
    // Two travellers hold strapped canvas bundles on their laps.
    if(seat.hat==='watch'){
      box(0,.55,.443,.498,.205,.23,0x999064);
      for(const x of [-.155,.155])box(x,.55,.443,.045,.214,.24,belt);
    }
    survivorFace((g,c)=>add(g,c,true),skin,hair,seat.tilt>.2);
    if(seat.hat==='bun'){
      // A swept hairline clears the brows and covers the entire scalp.
      add(new THREE.SphereGeometry(1,10,5,0,Math.PI*2,0,1.71)
        .scale(.231,.275,.243).rotateX(-.55).translate(0,.011,-.008),hair,true);
      add(shell.clone().scale(.13,.141,.122).translate(0,.156,-.232),hair,true);
    }else{
      add(shell.clone().scale(.235,.192,.222).translate(0,.083,-.042),hair,true);
      const wool=seat.hat==='watch';
      const fabric=wool?(seat.turn<0?0x214563:0x874429):suit;
      add(shell.clone().scale(.246,.181,.246).translate(0,.151,0),fabric,true);
      if(wool)add(new THREE.CylinderGeometry(.242,.238,.061,10).translate(0,.116,0),
        seat.turn<0?0x396289:0xb66436,true);
      else add(shell.clone().scale(.218,.025,.158).translate(0,.116,.206),belt,true);
      add(block.clone().scale(.074,.049,.057).translate(0,.148,.218),tape,true);
    }
    ends.push(count);
  }
  const mesh=new THREE.Mesh(mergeGeometries(pieces),material);
  mesh.name='Evacuation passengers';
  return {mesh,show(extra:number){
    const count=ends[extra]??0;
    mesh.visible=count>0;
    mesh.geometry.setDrawRange(0,count);
  }};
}
