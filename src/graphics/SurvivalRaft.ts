import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Point=[number,number,number];

// The same aircrew member under silk and in the raft. Origin at the
// chest, 46 cm above the water when seated. Local -Z faces forward.
function build(airborne:boolean){
  const parts:T.BufferGeometry[]=[];
  const tint=new T.Color();
  function add(g:T.BufferGeometry,hex:number){
    g.deleteAttribute('uv');
    const p=g.attributes.position,colors=new Float32Array(p.count*3);
    tint.setHex(hex);
    for(let i=0;i<p.count;i++){
      // Darken the wet fabric near the waterline and the recessed footwell.
      const light=airborne?1:.6+.4*T.MathUtils.smoothstep(p.getY(i),-.47,-.08);
      colors[3*i]=tint.r*light;
      colors[3*i+1]=tint.g*light;
      colors[3*i+2]=tint.b*light;
    }
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    parts.push(g);
  }
  function box(hex:number,x:number,y:number,z:number,w:number,h:number,d:number,roll=0){
    add(new T.BoxGeometry(w,h,d).rotateZ(roll).translate(x,y,z),hex);
  }
  function oval(hex:number,x:number,y:number,z:number,w:number,h:number,d:number,sides=6,rows=3){
    add(new T.SphereGeometry(1,sides,rows).scale(w,h,d).translate(x,y,z),hex);
  }
  function rod(hex:number,a:Point,b:Point,r:number,end=r,caps=false){
    const from=new T.Vector3(...a),to=new T.Vector3(...b),axis=to.clone().sub(from);
    const g=new T.CylinderGeometry(end,r,axis.length(),caps?7:5,1,!caps);
    const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize());
    const middle=from.lerp(to,.5);
    add(g.applyQuaternion(q).translate(middle.x,middle.y,middle.z),hex);
  }
  const rubber=0x292d2d,ivory=0xfff3ce,yellow=0xffc20e,orange=0xff5910;
  const olive=0x526043,leather=0x3d281e,wood=0xd89344;
  if(!airborne){
    oval(0x5c5139,0,-.39,-.29,.75,.095,1.02,8,5);
    for(let i=-2;i<=2;i++)box(0x8f7946,0,-.305,-.27+i*.23,.96,.053,.21);

    // Lift straps with small retroreflective panels over the yellow tube.
    function ring(radius:number,arc:number,segments:number,angle:number,hex:number){
      const g=new T.TorusGeometry(.74,radius,8,segments,arc);
      g.rotateZ(angle-arc/2).rotateX(Math.PI/2).scale(1,1,1.31).translate(0,-.29,-.29);
      add(g,hex);
    }
    ring(.21,Math.PI*2,40,0,yellow);
    const line:T.Vector3[]=[];
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4;
      ring(.215,.15,2,a,rubber);
      ring(.219,.087,1,a,ivory);
      for(let j=0;j<4;j++){
        const f=a+j*Math.PI/16;
        line.push(new T.Vector3(.971*Math.cos(f),-.18-.122*Math.sin(j*Math.PI/4),1.275*Math.sin(f)-.29));
      }
    }
    add(new T.TubeGeometry(new T.CatmullRomCurve3(line,true),40,.015,4,true),ivory);
    // Rescue kit and strapped wooden paddle.
    box(0xb62613,.406,-.172,-.49,.218,.24,.36);
    box(orange,.406,-.052,-.49,.227,.043,.37);
    box(ivory,.406,-.029,-.49,.135,.006,.042);
    box(ivory,.406,-.029,-.49,.042,.006,.165);
    rod(wood,[-.64,-.029,.42],[-.64,-.029,-.875],.024,.024,true);
    rod(leather,[-.717,-.029,.42],[-.563,-.029,.42],.031,.031,true);
    oval(wood,-.64,-.029,-.976,.108,.027,.276,8,5);
    box(orange,-.64,-.029,-1.121,.157,.048,.062);
    for(const z of [.12,-.65])box(rubber,-.64,-.075,z,.12,.163,.048);

  }

  // Tapered cross sections shape a short naval jacket, jaw and helmet.
  // Each profile row specifies height, half-width, half-depth and centre Z.
  function profile(hex:number,rows:[number,number,number,number][],sides=8){
    const vertices:number[]=[],indices:number[]=[];
    for(const [y,w,d,cz] of rows){
      const start=vertices.length/3;
      for(let i=0;i<sides;i++){
        const a=i*2*Math.PI/sides;
        vertices.push(w*Math.sin(a),y,cz+d*Math.cos(a));
        if(start){
          const j=start+i,k=start+(i+1)%sides;
          indices.push(j-sides,k-sides,j,j,k-sides,k);
        }
      }
    }
    const last=vertices.length/3-sides;
    for(let i=1;i<sides-1;i++)indices.push(0,i+1,i,last,last+i,last+i+1);
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    g.setIndex(indices);
    g.computeVertexNormals();
    add(g,hex);
  }
  const canvas=0x8c946b,web=0x242f2f,steel=0xb5c2b7,hide=0x5b3926;
  profile(olive,[[-.27,.149,.11,.021],[-.205,.212,.139,.021],[-.11,.18,.126,.02],
    [.135,.226,.156,0],[.218,.232,.135,.015],[.284,.108,.103,.014]]);
  profile(web,[[-.169,.209,.147,.021],[-.114,.195,.138,.02]]);
  box(steel,0,-.141,-.127,.075,.047,.014);
  oval(orange,0,.241,.058,.248,.098,.175,8,4);
  // Cast shadow under the helmet rim, visible cheeks, nose and chin.
  profile(leather,[[.217,.093,.08,.011],[.344,.09,.094,.008],[.48,.129,.138,.014]]);
  profile(0xd79769,[[.31,.043,.043,-.073],[.333,.073,.078,-.057],
    [.409,.106,.114,-.046],[.49,.105,.098,-.043]]);
  oval(0xd18d5c,0,.407,-.157,.022,.028,.03);
  box(0x7b4936,0,.367,-.148,.044,.006,.009);
  profile(leather,[[.469,.137,.159,.001],[.51,.148,.167,.001]],10);
  profile(ivory,[[.5,.149,.169,0],[.565,.146,.157,.003],
    [.618,.11,.118,.011],[.647,.044,.065,.013]],10);
  // Rescue stripe follows the crown all the way to the back of the shell.
  box(orange,0,.641,.01,.055,.023,.153);
  for(const s of [-1,1]){
    rod(orange,[0,.636,s*.07],[0,.523,s*.154],.023,.024);
    oval(leather,s*.125,.44,.012,.034,.076,.064);
    oval(web,s*.147,.44,.012,.016,.049,.044,5);
    box(leather,s*.094,.387,-.086,.022,.133,.031,-s*.36);
    oval(rubber,s*.053,.465,-.154,.069,.055,.034,8);
    oval(0x153849,s*.054,.468,-.173,.055,.041,.029,8);
    box(0xbce9e7,s*.052,.481,-.198,.047,.009,.006,s*.14);

    // Split flotation chambers, reflective shoulders, grab straps and waist
    // cinch remain identifiable as the pilot changes from descent to rescue.
    oval(orange,s*.111,.107,-.114,.109,.208,.098,7,4);
    box(yellow,s*.112,.123,-.195,.112,.187,.025,-s*.08);
    box(ivory,s*.113,.181,-.21,.095,.039,.013,-s*.08);
    box(web,s*.18,.1,-.171,.037,.264,.033,-s*.14);
    box(steel,s*.177,.093,-.19,.049,.052,.015);
    box(web,s*.111,.031,-.211,.221,.043,.022);
    const shoulder:Point=[s*.185,.2,.01];
    const elbow:Point=airborne?[s*.398,.311,-.066]:s<0?[-.381,.037,-.063]:[.377,.395,.018];
    const hand:Point=airborne?[s*.39,.6,0]:s<0?[-.633,.002,-.208]:[.405,.696,-.045];
    const wrist=new T.Vector3(...hand).lerp(new T.Vector3(...elbow),.22).toArray();
    rod(olive,shoulder,elbow,.095,.073);
    oval(olive,...elbow,.074,.081,.074);
    rod(canvas,elbow,wrist,.075,.057);
    rod(leather,wrist,hand,.066,.048);
    oval(hide,...hand,.064,.081,.058);
    oval(leather,hand[0]-s*.045,hand[1]-.012,hand[2]-.03,.034,.048,.029,5);

    // Knees bend forward under load. The raft pose extends the legs just
    // above the floor, keeping both boot heels inside the flotation tube.
    const knee:Point=airborne?[s*.152,-.55,-.242]:[s*.134,-.057,-.36];
    const ankle:Point=airborne?[s*.165,-.945,-.121]:[s*.158,-.202,-.713];
    rod(olive,[s*.11,-.187,0],knee,.115,.091);
    oval(olive,...knee,.095,.089,.096);
    rod(olive,knee,ankle,.094,.064);
    const cuff=new T.Vector3(...ankle).lerp(new T.Vector3(...knee),.33).toArray();
    rod(leather,cuff,ankle,.08,.075);
    if(airborne){
      oval(hide,s*.165,-1.001,-.176,.088,.081,.14);
      box(rubber,s*.165,-1.073,-.176,.152,.054,.247);
      // Webbing continues across the pack and into the two cord bundles.
      rod(web,[s*.169,.19,-.104],hand,.021);
      box(web,s*.128,.044,.266,.05,.407,.033);
      box(steel,s*.128,.153,.287,.059,.046,.012);
    }else{
      oval(hide,s*.158,-.144,-.764,.084,.138,.104);
      box(rubber,s*.158,-.146,-.851,.15,.23,.034);
      box(canvas,s*.158,-.058,-.705,.081,.021,.018);
    }
  }
  box(steel,0,.031,-.231,.074,.057,.021);
  box(web,0,.031,-.244,.043,.028,.007);
  if(airborne){
    box(0x686549,0,.036,.188,.345,.4,.157);
    box(leather,0,-.047,.276,.336,.052,.018);
    box(orange,0,.177,.276,.151,.033,.006);
  }else{
    // RescueFlare emits at the tip of this handle.
    rod(0xcb2a16,[.394,.619,-.044],[.42,.78,-.05],.036,.036,true);
    box(ivory,-.122,-.044,-.194,.035,.06,.017,.2);
  }
  const geometry=mergeGeometries(parts);
  for(const part of parts)part.dispose();
  geometry.computeBoundingSphere();
  return {geometry,material:new T.MeshLambertMaterial({vertexColors:true}),users:new Set<T.Mesh>()};
}

// One immutable geometry and material for the whole room. Each survivor
// has its own transform and signal without duplicating the underlying mesh.
let shared:ReturnType<typeof build>|undefined;
export function survivalRaft(){
  const assets=shared??=build(false);
  const raft=new T.Mesh(assets.geometry,assets.material);
  assets.users.add(raft);
  raft.name='Survivor raft';
  return raft;
}

export function releaseRaft(raft:ReturnType<typeof survivalRaft>){
  raft.removeFromParent();
  if(shared && shared.users.delete(raft) && shared.users.size===0){
    shared.geometry.dispose();
    shared.material.dispose();
    shared=undefined;
  }
}

// Suspended pilots share their equipment across an entire arena wave.
let airborneKit:ReturnType<typeof build>|undefined;
export function descendingPilot(){
  const assets=airborneKit??=build(true);
  const pilot=new T.Mesh(assets.geometry,assets.material);
  pilot.name='Parachute pilot';
  assets.users.add(pilot);
  return pilot;
}

export function releasePilot(pilot:ReturnType<typeof descendingPilot>){
  pilot.removeFromParent();
  if(airborneKit && airborneKit.users.delete(pilot) && airborneKit.users.size===0){
    airborneKit.geometry.dispose();
    airborneKit.material.dispose();
    airborneKit=undefined;
  }
}
