import * as T from 'three';
import {aviator} from './Aviator.ts';
import {propRpmScale} from '../game/EngineControls.ts';
import type {Livery} from '../game/Livery';
import type {FlightTelemetry} from '../types';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {FlightPanel} from './FlightPanel.ts';
import {propellerBlades,propellerTexture} from '../graphics/Propeller.ts';

type Point=[number,number,number];
type Ring=[number,number,number,number];
const olive=0x646744, moss=0x50583c, belly=0xa8afa7, black=0x222826, alloy=0x9ca4a7, gold=0xffb52d, navy=0x183154;
const tau=Math.PI*2;
const ringSteps=24;
const vec=(p:Point)=>new T.Vector3(...p);

// Remote B-25s share one stock shell. Keep the paint mask on the CPU:
// positive values carry panel lighting, -1 identifies trim, zero preserves
// insignia, glazing, the belly and all other non-paint surfaces.
let stockShell:T.BufferGeometry|undefined;
const masks=new WeakMap<T.BufferGeometry,Float32Array>();
export function remoteMitchellSkin(source:T.BufferGeometry,paint:Livery){
  const skin=source.clone(),mask=masks.get(source);
  if(!mask || paint.id==='stock')return skin;
  const colors=skin.attributes.color,trim=new T.Color(paint.accent);
  const primary=new T.Color(paint.primary),base=new T.Color(olive);
  const dr=primary.r-base.r,dg=primary.g-base.g,db=primary.b-base.b;
  for(let i=0;i<mask.length;i++){
    const weight=mask[i];
    if(weight<0)colors.setXYZ(i,trim.r,trim.g,trim.b);
    else if(weight===2)colors.setXYZ(i,primary.r,primary.g,primary.b);
    else if(weight>0)colors.setXYZ(i,Math.min(1,colors.getX(i)+dr*weight),
      Math.min(1,colors.getY(i)+dg*weight),Math.min(1,colors.getZ(i)+db*weight));
  }
  return skin;
}

// A single greyscale sheet modulates the pilot's chosen colour. Each region
// runs root to tip horizontally, leading to trailing edge vertically.
const sheets={wing:[16,16,992,264],tail:[16,304,432,192],fin:[480,304,352,192]};
function panelPaint(){
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=1024;
  const c=canvas.getContext('2d')!;
  c.fillStyle='#fff';c.fillRect(0,0,1024,1024);
  for(const [part,[x,y,w,h]] of Object.entries(sheets)){
    c.save();c.translate(x,y);
    const wing=part==='wing',fin=part==='fin';
    const hinge=fin?145:wing?189:126;
    const shade=(left:number,right:number,alpha:number)=>{
      const gradient=c.createLinearGradient(left,0,right,0);
      gradient.addColorStop(0,`rgba(0,0,0,${alpha})`);
      gradient.addColorStop(1,'rgba(0,0,0,0)');
      c.fillStyle=gradient;c.fillRect(Math.min(left,right),0,Math.abs(right-left),h);
    };
    if(wing){
      c.fillStyle='#0006';c.fillRect(0,0,92,h);
      shade(92,170,.39);
      shade(332,230,.34);shade(332,432,.34);
    }else if(fin){
      shade(138,79,.32);shade(138,196,.32);
    }else{
      c.fillStyle='#0007';c.fillRect(0,0,40,h);
      shade(40,116,.42);shade(397,344,.31);
    }
    const start=wing?111:fin?23:45,end=w-(wing?48:26);
    // Spar and rib laps, with a broken second row of flush fasteners.
    c.fillStyle='#0004';
    c.fillRect(start,Math.round(h*.24),end-start,3);
    for(let u=start;u<end;u+=wing?108:77){
      c.fillRect(u,4,3,hinge-4);
      for(let v=9;v<hinge;v+=12)c.fillRect(u+6,v,2,3);
    }
    c.fillStyle='#0002';c.fillRect(start,hinge,end-start,h-hinge);
    c.fillStyle='#000b';c.fillRect(start,hinge,end-start,wing?7:6);
    for(const u of [start,end,...(wing?[255,411,554]:[])]){
      c.fillRect(u,hinge,4,h-hinge);
    }
    for(const u of wing?[148,438,594,760,907]:[78,end-37]){
      c.fillStyle='#888';c.fillRect(u,hinge-6,15,17);
      c.fillStyle='#eee';c.fillRect(u+3,hinge-4,9,12);
    }
    const tab=wing?659:fin?73:120, width=wing?132:103;
    c.fillStyle='#555';c.fillRect(tab,h-30,width,30);
    c.fillStyle='#eee';c.fillRect(tab+4,h-26,width-8,26);
    if(wing){
      // Fuel filler covers with a recessed latch, walkway and anti-slip tread.
      for(const u of [176,464,514]){
        for(const [radius,ink] of [[11,'#444'],[9,'#999'],[6,'#555']] as const){
          c.fillStyle=ink;c.beginPath();c.arc(u,87,radius,0,tau);c.fill();
        }
        c.fillStyle='#ddd';c.fillRect(u-4,86,8,2);
      }
      c.fillStyle='#6c6c6c';c.fillRect(121,103,34,84);
      for(let v=105;v<186;v+=5){c.fillStyle='#4c4c4c';c.fillRect(123,v,30,2);}
      c.font='bold 11px sans-serif';c.fillStyle='#393939';
      for(const u of [433,638,815])c.fillText('NO STEP',u,177);
    }
    c.restore();
  }
  // The bottom half packs a repeating fuselage seam sheet, fin stencils
  // and engraved cockpit placards into the same material as the airframe.
  for(let x=16;x<1009;x+=62){
    c.fillStyle='#999';c.fillRect(x,528,1,240);
    c.fillStyle='#aaa';
    for(let y=529;y<768;y+=6)c.fillRect(x+3,y,1.5,1.5);
  }
  for(let y=528;y<=768;y+=40){
    c.fillStyle='#aaa';c.fillRect(16,y,992,1.5);
    for(let x=18;x<1008;x+=7)c.fillRect(x,y+4,1.5,1.5);
  }
  for(const x of [103,390,511,879]){
    c.strokeStyle='#949494';c.lineWidth=2;c.strokeRect(x,660,29,22);
    c.fillStyle='#777';c.fillRect(x+20,668,5,3);
  }
  c.fillStyle='#1c1c1c';c.fillRect(16,792,992,216);
  c.textAlign='center';c.fillStyle='#fafafa';c.font='bold 91px monospace';
  c.fillText('3271',144,878);
  for(const [i,title] of ['B-25','FUEL','MIXTURE','GENERATOR'].entries()){
    const x=288+i*180;
    c.strokeStyle='#aaa';c.strokeRect(x+4,797,172,58);
    c.font='bold 25px monospace';c.fillText(title,x+90,835);
  }
  c.font='bold 19px monospace';
  for(const [i,title] of ['RADIO','TUNING','GAIN','LIGHTS','VOL','COMM'].entries()){
    const x=352+i*116;
    c.fillText(title,x,994);
    c.save();c.translate(x,919);
    c.lineWidth=4;c.beginPath();c.arc(0,0,48,0,tau);c.stroke();
    c.rotate(-2.15);
    for(let j=0;j<21;j++){
      c.fillRect(-1,-42,2,j%5===0?10:5);c.rotate(.215);
    }
    c.restore();
  }
  const texture=new T.CanvasTexture(canvas);
  texture.flipY=false;texture.anisotropy=4;
  return texture;
}

// Elliptical sections along the local Z axis. Split paint at the belly line.
function loft(rows:Ring[],top:number,bottom=top,sheet?:keyof typeof sheets,side=1){
  const pos:number[]=[], indices:number[]=[], colors:number[]=[], uv:number[]=[];
  const n=ringSteps;
  for(const [z,w,h,y] of rows){
    for(let i=0;i<n;i++){
      const a=i*tau/n, s=Math.sin(a);
      pos.push(w*Math.cos(a),y+h*s,z);
      const c=new T.Color(s<-.25?bottom:top);
      colors.push(c.r,c.g,c.b);
      if(sheet){
        const [x,y,width,height]=sheets[sheet];
        const span=(z-rows[0][0])/(rows[rows.length-1][0]-rows[0][0]);
        const chord=.5+.5*(sheet==='fin'?s:-Math.cos(a)*side);
        uv.push((x+span*width)/1024,(y+chord*height)/1024);
      }
    }
  }
  for(let r=1;r<rows.length;r++)for(let i=0;i<n;i++){
    const a=(r-1)*n+i,b=(r-1)*n+(i+1)%n;
    indices.push(a,b,a+n,b,b+n,a+n);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  if(sheet)g.setAttribute('panelUV',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Colour the existing triangles after smooth normals have been computed.
// Adjacent sheets can have different finishes without adding seams to the
// silhouette, a texture lookup, or another draw in either cockpit view.
function weatherSkin(g:T.BufferGeometry,part:'body'|'wing'|'engine',side=1,paintBody=false,mask=false){
  const mesh=g.toNonIndexed(), colors=mesh.attributes.color;
  const weights=mask?new Float32Array(colors.count):undefined;
  const c=new T.Color();
  if(paintBody){
    const uv=new Float32Array(colors.count*2);
    for(let i=0;i<colors.count;i++){
      // Unwrap each side from the spine to the keel. Use actual station
      // distance so the close-set windshield rings do not stretch rivets.
      const angle=(g.index!.getX(i)%ringSteps)*tau/ringSteps;
      uv[i*2]=(16+(mesh.attributes.position.getZ(i)+6.47)*992/14.53)/1024;
      uv[i*2+1]=(528+240*Math.acos(Math.sin(angle))/Math.PI)/1024;
    }
    mesh.setAttribute('panelUV',new T.BufferAttribute(uv,2));
  }
  for(let i=0;i<colors.count;i+=6){
    // Each pair of triangles is one strip between the two loft stations.
    const strip=i/6, bay=Math.floor(strip/ringSteps), arc=strip%ringSteps;
    const panel=part==='wing' ? Math.floor(arc/4) : Math.floor(arc/3);
    const finish=.94+((bay*17+panel*7+bay*panel*3)%13)*.01;
    for(let j=i;j<i+6;j++){
      const id=g.index!.getX(j), station=Math.floor(id/ringSteps);
      const angle=(id%ringSteps)*tau/ringSteps;
      const up=Math.sin(angle), across=Math.cos(angle);
      // Sun-bleached tops, duller under the belly and at the wing roots.
      let tint=finish*(1+.075*up);
      let wear=0, soot=0;
      if(part==='engine'){
        // The fourteen cowl outlets end at Z -2.12, just ahead of station 2.
        // Exhaust trails are strongest behind the lip and fade along the pod.
        const trail=station===2?.47:station===3?.28:station===4?.09:0;
        soot=trail*(.65+.35*Math.cos(14*angle))*(1-.4*Math.max(0,up));
        if(station===1)wear=.025;
      }else if(part==='wing'){
        // Each half is rotated in the opposite direction after lofting.
        const forward=across*side;
        if(forward>.92)wear=.028*(forward-.92)/.08;
        if(station===0)tint*=.83;
        if(station===1 && up>0)soot=.19*(1-forward)*.5;
      }else if(up>.7)wear=.009*(up-.7)/.3;
      c.fromBufferAttribute(colors,j).multiplyScalar(tint*(1-soot));
      if(weights && up>=-.25)weights[j]=tint*(1-soot);
      colors.setXYZ(j,Math.min(1,c.r+wear),Math.min(1,c.g+wear),Math.min(1,c.b+wear*.9));
    }
  }
  if(weights)masks.set(mesh,weights);
  return mesh;
}

// Batch painted parts by pivot, including the cylinder banks and gear struts.
class Parts {
  private pieces:T.BufferGeometry[]=[];
  mapped=false;
  add(g:T.BufferGeometry,color?:number,p:Point=[0,0,0],fin=false){
    g.translate(...p);
    if(color!==undefined){
      const c=new T.Color(color), rgb=new Float32Array(g.attributes.position.count*3);
      for(let i=0;i<rgb.length;i+=3)c.toArray(rgb,i);
      g.setAttribute('color',new T.BufferAttribute(rgb,3));
    }
    if(this.mapped){
      // Markings and solid metalwork sample the white corner of the sheet.
      g.setAttribute('uv',g.attributes.panelUV??new T.BufferAttribute(new Float32Array(g.attributes.position.count*2),2));
      g.deleteAttribute('panelUV');
    }else g.deleteAttribute('uv');
    const part=g.index?g.toNonIndexed():g;
    // Both fin surfaces take the custom primary coat, including the moss face.
    if(fin)masks.set(part,new Float32Array(part.attributes.color.count).fill(2));
    this.pieces.push(part);
  }
  box(p:Point,size:Point,c:number){this.add(new T.BoxGeometry(...size),c,p);}
  placard(p:Point,w:number,h:number,rect:[number,number,number,number],color:number,yaw=0){
    const g=new T.PlaneGeometry(w,h).rotateY(yaw);
    const [x,y,a,b]=rect;
    const uv=g.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,(x+a*uv.getX(i))/1024,(y+b*(1-uv.getY(i)))/1024);
    g.setAttribute('panelUV',uv);
    this.add(g,color,p);
  }
  rod(a:Point,b:Point,r:number,c:number,n=8){
    const d=vec(b).sub(vec(a));
    const g=new T.CylinderGeometry(r,r,d.length(),n);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize()));
    this.add(g,c,vec(a).lerp(vec(b),.5).toArray());
  }
  flush(group:T.Group,mat:T.Material,shared=false){
    const geometry=shared && stockShell || mergeGeometries(this.pieces);
    if(shared && !stockShell){
      const colors=geometry.attributes.color,mask=new Float32Array(colors.count),sample=new T.Color();
      let offset=0;
      for(const part of this.pieces){
        const weights=masks.get(part),end=offset+part.attributes.color.count;
        if(weights)mask.set(weights,offset);
        else for(let i=offset;i<end;i++){
          const hex=sample.fromBufferAttribute(colors,i).getHex();
          if(hex===gold)mask[i]=-1;
          else if(hex===olive)mask[i]=1;
        }
        offset=end;
      }
      masks.set(geometry,mask);
      stockShell=geometry;
    }
    const mesh=new T.Mesh(geometry,mat);
    mesh.castShadow=mesh.receiveShadow=true;
    group.add(mesh);
    this.pieces=[];
    return mesh;
  }
}
export class Mitchell {
  readonly root=new T.Group();
  readonly eye=new T.Vector3(-.34,1.35,-2.89);
  private readonly turret=new T.Group();
  private readonly guns=new T.Group();
  private readonly legs:T.Group[]=[];
  private readonly props:T.Group[]=[];
  private readonly blur=new T.MeshBasicMaterial({transparent:true,map:propellerTexture(),side:T.DoubleSide,depthWrite:false});
  private readonly pilots=new T.Group();
  readonly cockpitGroup=new T.Group();
  private readonly instruments?:FlightPanel;
  private readonly throttles=new T.Group();
  private readonly propLevers=new T.Group();
  private readonly wheels:T.Group[]=[];
  private readonly columns=new T.Group();
  private readonly pedals:T.Group[]=[];
  private readonly paint=new T.MeshStandardMaterial({vertexColors:true,metalness:.23,roughness:.53});
  private readonly lamp=new T.MeshBasicMaterial({color:0xbbb8aa});
  private panelTime=1;

  constructor(scene:T.Scene,detailed=true,livery?:Livery){
    // Bake paint into the existing batches. Keep markings and prop safety tips intact.
    const custom=livery?.id==='stock' ? undefined : livery;
    const remote=!detailed && !custom,mask=remote && !stockShell;
    if(remote)this.root.name='mitchell';
    const primary=custom?.primary??olive, accent=custom?.accent??gold;
    this.cockpitGroup.userData.interior=true;
    const skin=new Parts(), windows=new Parts(), pilots=new Parts();
    skin.mapped=detailed;
    const glass=0x5c8296;
    skin.add(weatherSkin(loft([[-6.47,.78,.68,-.13],[-5.35,.9,.8,-.1],[-4.45,.94,.88,-.1],[-4.21,.96,.67,-.31],[-2.72,.98,.68,-.32],
      [-2.1,1,1.08,.03],[.9,1,1.08,.03],[3.8,.79,.82,.23],[6.7,.47,.54,.44],[7.76,.32,.35,.49],[8.06,.02,.03,.5]],primary,belly),'body',1,detailed,mask));
    windows.add(loft([[-8.18,.03,.03,-.18],[-8,.4,.38,-.18],[-7.4,.67,.59,-.15],[-6.47,.78,.68,-.13]],glass));
    skin.add(loft([[-6.55,.79,.69,-.13],[-6.4,.8,.7,-.13]],moss));
    skin.add(loft([[-7.45,.68,.6,-.15],[-7.39,.69,.61,-.15]],moss));
    skin.box([0,-.34,-7.06],[1.1,.09,1.65],black);
    windows.add(loft([[-4.57,.93,.09,.69],[-3.74,.94,.58,1.03],[-2.51,.9,.63,1.03],[-1.9,.82,.31,.87]],glass));
    skin.box([0,1.63,-3.08],[1.38,.09,1.38],primary);
    skin.rod([0,1.61,-3.76],[0,.71,-4.59],.044,black);
    skin.box([0,.78,-4.4],[1.83,.62,.38],black);
    skin.box([0,1.085,-4.36],[1.9,.055,.47],moss);
    skin.rod([0,1.07,1.26],[0,2,1.63],.046,moss);
    skin.rod([0,2,1.63],[0,.95,6.54],.008,black);
    // Twin gun mount. The gunner looks out just beyond the transparent blister.
    this.turret.position.set(0,1.63,-1.3);
    this.root.add(this.turret);
    this.turret.add(this.guns);
    skin.rod([0,1,-1.3],[0,1.33,-1.3],.66,moss,24);
    windows.add(new T.SphereGeometry(.64,20,12),glass,[0,1.49,-1.3]);
    const guns=new Parts();
    guns.box([0,-.08,0],[.53,.29,.64],black);
    // One exterior-only crew batch. Keep the remote formation mesh cheap
    // and leave the traversing dorsal gun and cockpit cameras unobstructed.
    const crew=detailed?aviator('period',true):undefined;
    if(crew)pilots.add(crew.clone().scale(.87,.81,.87).rotateX(-.12),undefined,[0,.237,-6.97]);
    this.blur.forceSinglePass=true;
    const blades=propellerBlades(1.81,3), disc=new T.CircleGeometry(1.81,48);
    for(const s of [-1,1]){
      guns.rod([s*.18,0,0],[s*.18,0,-1.55],.042,black);
      guns.rod([s*.18,0,-1.4],[s*.18,0,-1.56],.054,0x526063);
      skin.rod([s*.5,0,-6.66],[s*.5,0,-8.35],.048,black);
      if(detailed){
        // Separate glazing ribs over the bombardier's station. Keep the
        // framing on the canopy surface so it casts shadows onto the floor.
        for(const a of [.72,1.57,-.78]){
          const u=s*Math.cos(a),v=Math.sin(a);
          if(a===1.57 && s<0)continue;
          const front:Point=[.41*u,-.18+.39*v,-8];
          const mid:Point=[.687*u,-.15+.606*v,-7.4];
          skin.rod([0,-.18,-8.18],front,.022,moss,6);
          skin.rod(front,mid,.023,moss,6);
          skin.rod(mid,[.79*u,-.13+.69*v,-6.47],.025,moss,6);
        }
        // Engine intake lips and bolt-on face plates on the reduction gear.
        const nacelle=s*3.45;
        skin.box([nacelle,1.045,-2.9],[.44,.22,.92],primary);
        skin.box([nacelle,1.065,-3.367],[.352,.13,.024],black);
        skin.box([nacelle,1.06,-3.381],[.016,.13,.012],alloy);
        skin.rod([nacelle,.14,-4.21],[nacelle,.14,-4.24],.172,black,14);
        skin.rod([nacelle,.14,-4.24],[nacelle,.14,-4.29],.103,alloy,10);
        for(let i=0;i<7;i++){
          const a=i*tau/7,x=nacelle+.136*Math.cos(a),y=.14+.136*Math.sin(a);
          skin.rod([x,y,-4.239],[x,y,-4.25],.018,alloy,6);
        }
        // Opposed navigation lamps and a registration on each outer fin.
        skin.placard([s*3.535,1.706,7.07],.93,.35,[16,792,256,100],accent,s*Math.PI/2);
        skin.box([s*3.4,2.49,7.54],[.11,.064,.16],s<0?0xd13f35:0x449c83);
        for(const z of [1.8,2.53,3.26]){
          const x=s*(1.09-z*.079);
          skin.box([x,.45,z],[.03,.472,.505],moss);
          skin.box([x+s*.02,.45,z],[.028,.36,.396],0x34556a);
          skin.box([x+s*.038,.555,z],[.008,.035,.392],0x6595a6);
        }
        // Recoil sleeves, worn collars and dark bores on the existing axes.
        guns.rod([s*.18,0,-.49],[s*.18,0,-.82],.061,0x394345);
        guns.rod([s*.18,0,-.8],[s*.18,0,-.84],.065,alloy);
        guns.rod([s*.18,0,-1.56],[s*.18,0,-1.565],.032,0x080b0c);
        skin.rod([s*.5,0,-7.84],[s*.5,0,-8.02],.069,0x465258);
        skin.rod([s*.5,0,-8.29],[s*.5,0,-8.34],.057,alloy);
      }
      skin.rod([s*.76,-.12,-6.46],[s*.65,-.12,-7.42],.028,moss);
      skin.rod([s*.65,-.12,-7.42],[0,-.13,-8.18],.028,moss);
      skin.rod([s*.88,.68,-4.58],[s*.68,1.61,-3.76],.054,black);
      skin.rod([s*.68,1.61,-3.76],[s*.68,1.62,-2.46],.047,moss);
      for(const z of [-3.7,-2.5])skin.rod([s*.94,.68,z],[s*.68,1.61,z],.045,moss);
      if(crew)pilots.add(crew.clone().rotateY(s>0?-.14:0),undefined,[s*.4,1.32,-3.22]);
      else{
        // Keep the distant pilot's leather hood, headset, oxygen mask and
        // webbing readable at the original 192 triangles per station.
        const x=s*.4;
        pilots.add(new T.CylinderGeometry(.24,.165,.53,6).scale(1,1,.73),0x676846,[x,.933,-3.17]);
        pilots.add(new T.SphereGeometry(.137,8,5),0xb87754,[x,1.32,-3.22]);
        pilots.add(new T.SphereGeometry(.15,8,3,0,tau,0,1.68),0x644334,[x,1.32,-3.22]);
        pilots.rod([x-.167,1.31,-3.21],[x+.167,1.31,-3.21],.068,black,4);
        pilots.box([x,1.33,-3.35],[.242,.079,.062],0x203e4c);
        pilots.box([x,1.249,-3.345],[.13,.104,.097],0x50553e);
        for(const t of [-1,1])pilots.add(new T.BoxGeometry(.046,.435,.044)
          .rotateX(-.09).rotateZ(-t*.18),0xd4b472,[x+t*.096,.961,-3.296]);
      }
      for(const z of [1.8,2.53,3.26])skin.box([s*(1.09-z*.079),.45,z],[.035,.39,.43],navy);

      // Cranked wing panels with shallow outboard anhedral.
      const wing=loft([[0,2.05,.32,.18],[3.45,1.73,.265,.61],[7,1.31,.18,.56],[9.98,.91,.105,.51],[10.29,.67,.07,.5],[10.32,.01,.01,.5]],primary,belly,detailed?'wing':undefined,s);
      const points=wing.attributes.position;
      for(let i=0;i<points.count;i++)points.setX(i,points.getX(i)+s*(.5-.086*points.getZ(i)));
      wing.computeVertexNormals();
      skin.add(weatherSkin(wing,'wing',s,false,mask).rotateY(s*Math.PI/2));
      skin.box([s*9.83,.525,.32],[.25,.21,1.45],accent);
      skin.add(new T.SphereGeometry(.09,8,6),s<0?0xed3639:0x33ec97,[s*10.26,.5,.36]);
      const x=s*3.45;
      skin.add(weatherSkin(loft([[-3.71,.82,.82,.14],[-3.59,.91,.91,.14],[-2,.91,.91,.14],[-.74,.85,.81,.13],[1.23,.53,.47,.15],[2.8,.03,.03,.28]],primary,belly),'engine',1,false,mask),undefined,[x,0,0]);
      skin.rod([x,.14,-3.72],[x,.14,-3.57],.846,accent,24);
      skin.rod([x,.14,-3.73],[x,.14,-3.72],.742,black,24);
      for(let i=0;i<14;i++){
        const a=i*tau/14,c=Math.cos(a),v=Math.sin(a);
        skin.rod([x+c*.27,.14+v*.27,-3.76],[x+c*.65,.14+v*.65,-3.76],.094,alloy,6);
        skin.rod([x+c*.9,.14+v*.9,-2.38],[x+c*.96,.14+v*.96,-2.12],.085,moss,6);
      }
      skin.rod([x,.14,-3.7],[x,.14,-4.21],.22,alloy,14);
      const hub=new T.Group();
      hub.position.set(x,.14,-4);
      // Independent parked phases. The radial blur stays fixed while running.
      hub.rotation.z=s<0?.12:-.46;
      const stopped=new T.Mesh(blades,this.paint), running=new T.Mesh(disc,this.blur);
      stopped.castShadow=stopped.receiveShadow=true;
      running.visible=false;
      hub.add(stopped,running);
      this.props.push(hub);this.root.add(hub);
      this.wheel(x,-.45,.28,.465);
      skin.add(loft([[0,1.17,.13,.78],[2.84,.92,.104,.78],[3.62,.74,.076,.78],[3.7,.01,.01,.78]],primary,belly,detailed?'tail':undefined,s).rotateY(s*Math.PI/2),undefined,[0,0,6.61]);
      const fin=loft([[-.34,.038,.05,7.16],[-.15,.13,.83,7.19],[1.63,.13,.89,7.03],[2.48,.1,.62,7.18],[2.7,.014,.28,7.32]],custom?.primary??moss,primary,detailed?'fin':undefined);
      skin.add(fin.rotateX(-Math.PI/2).rotateY(Math.PI),undefined,[s*3.4,0,0],mask);
      skin.box([s*3.4,2.18,7.14],[.237,.25,1.36],accent);
      const light=new T.Mesh(new T.SphereGeometry(.094,10,6),this.lamp);
      light.position.set(s*5.25,.57,-1.58);this.root.add(light);
    }
    // US star and bars painted above the port wing.
    skin.box([-7.37,.747,.11],[2.61,.018,.54],navy);
    skin.box([-7.37,.76,.11],[2.49,.014,.39],0xeeeede);
    skin.rod([-7.37,.735,.11],[-7.37,.774,.11],.77,navy,32);
    const star=new T.Shape();
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5, r=i%2?.284:.72;
      if(i===0)star.moveTo(0,r);else star.lineTo(Math.sin(a)*r,Math.cos(a)*r);
    }
    star.closePath();
    skin.add(new T.ShapeGeometry(star).rotateX(-Math.PI/2),0xffffff,[-7.37,.78,.11]);
    this.wheel(0,-.66,-5.55,.32);
    const outerPaint=detailed?this.paint.clone():this.paint;
    if(detailed)outerPaint.map=panelPaint();
    skin.flush(this.root,outerPaint,remote).name='Mitchell airframe';
    pilots.flush(this.pilots,this.paint).name='Mitchell crew';
    this.root.add(this.pilots);
    guns.flush(this.guns,this.paint);
    // These lofts face outwards. The far panes otherwise add a second
    // layer of sky tint behind the crew and cost another transparency pass.
    windows.flush(this.pilots,new T.MeshStandardMaterial({vertexColors:true,roughness:.15,transparent:true,opacity:.23,depthWrite:false}));
    if(detailed){
      this.instruments=new FlightPanel('mitchell');
      this.buildCabin(this.instruments.texture,outerPaint.map!);
      this.cockpitGroup.visible=false;
      this.root.add(this.cockpitGroup);
    }
    scene.add(this.root);
  }

  private buildCabin(texture:T.Texture,atlas:T.Texture){
    const fixed=new Parts(), handles=new Parts(), props=new Parts(), shafts=new Parts(), cabin=this.cockpitGroup;
    fixed.mapped=true;
    const floorY=.5435, columnZ=-3.756, pedalZ=-4.025;
    this.columns.position.set(0,floorY+.029,columnZ);
    // Keep the interior on existing world lights, with a little warm fill
    // inside the closed cabin. Static metalwork shares one vertex-colour draw.
    const trim=new T.MeshStandardMaterial({vertexColors:true,metalness:.26,roughness:.62,emissive:0x120f09});
    const leather=0x593a29, zinc=0x657151, cream=0xe3d9bd, red=0xbe3320, steel=0x656d6c;
    const panel=new T.Mesh(new T.PlaneGeometry(1.52,.38),new T.MeshBasicMaterial({map:texture,toneMapped:false}));
    panel.position.set(0,.86,-4.192);
    cabin.add(panel);
    fixed.box([0,.855,-4.207],[1.62,.419,.025],steel);
    fixed.rod([-.915,1.08,-4.116],[.915,1.08,-4.116],.029,leather,12);
    // Piped leather glare shield with retaining straps. Keep the metalwork
    // below the top edge of the coaming and clear of all six dial faces.
    fixed.rod([-.85,1.091,-4.09],[.85,1.091,-4.09],.003,0xb48954,6);
    for(const x of [-.788,-.51,-.253,0,.253,.51,.788]){
      fixed.rod([x-.011,1.08,-4.116],[x+.011,1.08,-4.116],.032,black,12);
      fixed.rod([x,1.079,-4.086],[x,1.079,-4.081],.005,alloy,6);
    }
    for(let i=0;i<6;i++){
      const x=(i-2.5)*1.52/6;
      fixed.add(new T.TorusGeometry(.117,.006,5,32),black,[x,.875,-4.188]);
      for(const s of [-1,1])for(const t of [-1,1])
        fixed.rod([x+s*.103,.875+t*.101,-4.193],[x+s*.103,.875+t*.101,-4.186],.005,alloy,6);
    }
    // Reinforced roof, front beam and overhead engine cut-out switches.
    fixed.box([0,1.574,-3.735],[1.37,.049,.054],zinc);
    // Recess the switch bank so its tips stay above the windscreen header.
    fixed.box([0,1.571,-3.515],[.201,.032,.226],black);
    fixed.box([0,floorY-.0275,-3.59],[1.79,.055,1.27],moss);
    for(let i=-8;i<=8;i++){
      const x=i*.075;
      fixed.rod([x,1.564,-3.703],[x,1.564,-3.696],.006,alloy,6);
    }
    for(const s of [-1,1]){
      for(const z of [-3.588,-3.515,-3.442]){
        const x=s*.048;
        fixed.box([x,1.552,z],[.074,.008,.05],steel);
        fixed.rod([x,1.549,z],[x,1.532,z+.009],.004,alloy);
        fixed.rod([x-.015,1.532,z+.009],[x+.015,1.532,z+.009],.007,z<-3.56?red:cream,10);
      }
      fixed.box([s*.568,1.571,-3.382],[.042,.033,.783],zinc);
      fixed.rod([s*.648,1.583,-3.735],[s*.82,.937,-4.3],.014,steel);
      // Sidewalls close the gaps between the instrument coaming and skin.
      fixed.box([s*.899,.743,-3.57],[.068,.58,1.46],moss);
      fixed.box([s*.85,1.022,-3.57],[.136,.051,1.46],zinc);
      fixed.rod([s*.802,1.033,-4.26],[s*.802,1.033,-2.91],.017,leather);
      fixed.box([s*.862,.866,-3.994],[.083,.32,.39],black);
      // Recessed side consoles with guarded, colour-keyed toggles. The rails
      // frame the switch row when looking down past either window sill.
      const side=s*.813;
      fixed.box([side,.884,-3.996],[.018,.181,.329],steel);
      fixed.box([s*.802,.884,-3.996],[.008,.149,.309],black);
      for(const z of [-4.126,-4.009,-3.875]){
        fixed.rod([s*.799,.831,z],[s*.76,.831,z],.006,alloy,6);
        fixed.rod([s*.76,.831,z],[s*.76,.935,z],.006,alloy,6);
        fixed.rod([s*.76,.935,z],[s*.799,.935,z],.006,alloy,6);
      }
      for(const [i,z] of [-4.095,-4.043,-3.97,-3.911].entries()){
        const y=i===0?.861:.907;
        fixed.rod([s*.799,.884,z],[s*.792,.884,z],.018,steel);
        fixed.rod([s*.792,.884,z],[s*.767,y,z],.006,alloy,6);
        fixed.box([s*.765,y,z],[.015,.016,.026],i===0?red:cream);
        fixed.box([s*.797,.936,z],[.004,.008,.029],i===0?gold:cream);
      }
      for(let i=0;i<8;i++){
        const z=-4.17+i*.153;
        fixed.rod([s*.837,1.046,z],[s*.837,1.051,z],.009,alloy,6);
      }
      for(let i=0;i<2;i++){
        const x=s*(.562+i*.126);
        fixed.box([x,.583,-4.155],[.113,.104,.116],steel);
        fixed.rod([x,.588,-4.096],[x,.588,-4.069],.035,black,12);
        fixed.box([x,.602,-4.064],[.005,.026,.009],cream);
      }
      // Both pilot stations share each rudder linkage, with opposed travel.
      const linkage=new T.Group(), tread=new Parts();
      linkage.position.set(0,floorY+.018,pedalZ);
      for(const seat of [-1,1]){
        const x=seat*.386+s*.105;
        fixed.box([x,floorY+.002,pedalZ+.137],[.116,.006,.342],black);
        fixed.box([x,floorY+.009,pedalZ],[.111,.017,.053],zinc);
        fixed.rod([x-.048,linkage.position.y,pedalZ],[x+.048,linkage.position.y,pedalZ],.014,steel);
        tread.rod([x,0,0],[x,.057,-.015],.013,alloy);
        tread.box([x,.058,-.012],[.093,.071,.014],steel);
        tread.box([x,.058,-.003],[.082,.062,.007],black);
        for(let i=-2;i<=2;i++)tread.box([x,.058+i*.012,.001],[.075,.003,.003],alloy);
      }
      tread.flush(linkage,trim);
      cabin.add(linkage);
      this.pedals.push(linkage);
      // The linked columns pivot at the floor and the wheels turn on the hubs.
      const wheel=new T.Group(), rim=new Parts();
      const x=.386*s;
      // Bolt the pivot bearing to the deck, with space for both heel rails.
      fixed.box([x,floorY+.007,columnZ],[.094,.016,.132],steel);
      fixed.rod([x-.044,this.columns.position.y,columnZ],[x+.044,this.columns.position.y,columnZ],.026,black,12);
      for(const t of [-1,1]){
        fixed.rod([x+t*.044,this.columns.position.y,columnZ],[x+t*.048,this.columns.position.y,columnZ],.015,alloy,8);
        for(const z of [columnZ-.048,columnZ+.048])
          fixed.rod([x+t*.031,floorY+.014,z],[x+t*.031,floorY+.019,z],.007,alloy,6);
      }
      // Keep the wheel centre at its original height below the gauges.
      const hubY=.759-this.columns.position.y;
      wheel.position.set(x,hubY,.059);
      wheel.scale.setScalar(.82);
      shafts.rod([x,0,0],[x,hubY,.013],.031,black,12);
      shafts.rod([x,hubY-.076,.008],[x,hubY-.048,.01],.034,steel,12);
      shafts.rod([x,hubY,0],[x,hubY,.055],.039,steel,12);
      shafts.box([x,hubY+.039,.017],[.008,.004,.02],cream);
      rim.rod([0,0,-.04],[0,0,.025],.056,black,16);
      rim.rod([0,0,.025],[0,0,.028],.034,alloy,16);
      rim.rod([0,0,.028],[0,0,.032],.018,steel,6);
      // Index stripe and inset spoke ribs rotate with the yoke, so even a
      // small roll input is legible against the darker lower panel.
      rim.box([0,.044,.026],[.012,.021,.005],cream);
      for(const t of [-1,1]){
        rim.rod([0,0,0],[t*.143,-.028,0],.018,steel);
        rim.rod([t*.054,-.011,.016],[t*.134,-.026,.016],.005,alloy,6);
        rim.rod([t*.143,-.028,0],[t*.173,.023,.015],.017,black);
        rim.rod([t*.173,.023,.015],[t*.173,.132,.027],.022,leather,12);
        for(let i=1;i<=6;i++){
          const y=.023+i*.0155,z=.015+i*.0017;
          rim.rod([t*.173,y,z],[t*.173,y+.004,z+.00045],.0235,black,12);
        }
        rim.rod([t*.173,.124,.026],[t*.173,.132,.027],.0235,alloy,10);
        rim.rod([t*.173,.132,.027],[t*.173,.145,.027],.022,black);
        rim.box([t*.173,.149,.027],[.02,.01,.019],t===s?red:steel);
      }
      rim.flush(wheel,trim);
      this.columns.add(wheel);
      this.wheels.push(wheel);
    }
    shafts.flush(this.columns,trim);
    cabin.add(this.columns);
    // Both throttles follow the common power channel. Blue prop and red
    // mixture knobs flank them, distinct from the black throttle grips.
    fixed.box([0,.629,-3.769],[.315,.222,.571],black);
    fixed.box([0,.739,-3.769],[.298,.025,.545],steel);
    for(const s of [-1,1]){
      const x=s*.032;
      fixed.box([x,.754,-3.789],[.023,.007,.307],black);
      for(let i=0;i<=10;i++)fixed.box([s*.057,.754,-3.93+i*.028],[i%5?.011:.021,.006,.004],cream);
      handles.rod([x,0,0],[x,.188,0],.009,alloy);
      handles.rod([x-.027,.188,0],[x+.027,.188,0],.034,black,16);
      handles.rod([x+s*.027,.188,0],[x+s*.029,.188,0],.018,cream);
      handles.rod([x-.005,.188,0],[x+.005,.188,0],.035,cream,16);
      handles.rod([x+s*.029,.188,0],[x+s*.031,.188,0],.008,steel,6);
      for(const z of [-3.86,-3.675])fixed.box([s*.107,.754,z],[.015,.006,.145],black);
      fixed.rod([s*.107,.754,-3.675],[s*.107,.819,-3.705],.007,alloy);
      fixed.add(new T.SphereGeometry(.025,10,6),red,[s*.107,.827,-3.705]);
      props.rod([s*.107,0,0],[s*.107,.065,-.03],.007,alloy);
      props.add(new T.SphereGeometry(.025,10,6),0x326ba6,[s*.107,.073,-.03]);
    }
    this.throttles.position.set(0,.626,-3.789);
    handles.flush(this.throttles,trim);
    cabin.add(this.throttles);
    this.propLevers.position.set(0,.754,-3.86);
    props.flush(this.propLevers,trim);
    cabin.add(this.propLevers);
    // Knurled radio selectors, etched plates and overhead check rails. Use
    // the exterior sheet's white texel for all plain interior metalwork.
    fixed.box([0,.607,-4.114],[.934,.138,.126],black);
    fixed.box([0,.607,-4.044],[.916,.128,.016],steel);
    for(let i=0;i<6;i++){
      const x=(i-2.5)*.147;
      fixed.rod([x,.619,-4.033],[x,.619,-4.018],.031,black,12);
      fixed.rod([x,.619,-4.018],[x,.619,-4.013],.021,steel,10);
      fixed.box([x,.631,-4.01],[.004,.016,.005],cream);
    }
    for(const s of [-1,1]){
      fixed.rod([s*.39,1.523,-3.695],[s*.39,1.523,-3.142],.014,leather);
      for(const z of [-3.695,-3.142])fixed.rod([s*.39,1.523,z],[s*.39,1.612,z],.012,steel);
      fixed.rod([s*.646,1.206,-3.926],[s*.721,1.075,-4.096],.009,black);
      fixed.rod([s*.721,1.075,-4.096],[s*.46,1.075,-4.096],.009,black);
    }
    // Bind the shared atlas before adding the printed faces, retaining a
    // single static interior draw including the controls added above.
    fixed.placard([0,.606,-4.034],.883,.123,[294,864,696,139],cream);
    for(const s of [-1,1]){
      fixed.placard([s*.255,1.574,-3.706],.17,.045,[s<0?288:828,792,180,68],cream);
      fixed.placard([s*.131,.70,-3.48],.05,.021,[s<0?468:648,792,180,68],cream);
    }
    const fascia=trim.clone();
    fascia.map=atlas;
    fixed.flush(cabin,fascia);
    cabin.traverse(obj=>{if(obj instanceof T.Mesh)obj.castShadow=false;});
  }

  private wheel(x:number,y:number,z:number,r:number){
    const leg=new T.Group(), parts=new Parts(), h=-2.35+r-y;
    leg.position.set(x,y,z);
    parts.add(new T.TorusGeometry(r*.68,r*.32,10,20).rotateY(Math.PI/2),black,[0,h,0]);
    parts.rod([-.35*r,h,0],[.35*r,h,0],r*.44,alloy);
    parts.rod([0,0,0],[0,h,0],.082,alloy);
    parts.rod([0,0,.56],[0,h*.72,0],.048,moss);
    parts.box([r*.51,h*.42,0],[.055,-h*.77,r*1.32],belly);
    parts.flush(leg,this.paint);
    this.root.add(leg);this.legs.push(leg);
  }

  aim(yaw:number,pitch:number){
    this.turret.rotation.y=-yaw;
    this.guns.rotation.x=pitch;
  }

  /** Exterior windows and crew share the pilots group. */
  beginPhoto():()=>void {
    const cockpit=this.cockpitGroup.visible, pilots=this.pilots.visible;
    this.cockpitGroup.visible=false;
    this.pilots.visible=true;
    return ()=>{
      this.cockpitGroup.visible=cockpit;
      this.pilots.visible=pilots;
    };
  }

  sync(position:T.Vector3, quaternion:T.Quaternion, dt:number, power:number, running:boolean,
       cockpit:boolean, night:boolean, speed:number, altitude:number, gearExtension:number,
       controls?:Pick<FlightTelemetry,'elevatorDeflection'|'aileronDeflection'|'rudderDeflection'>,propFine?:number){
    this.root.position.copy(position);
    this.root.quaternion.copy(quaternion);
    this.pilots.visible=!cockpit;
    this.lamp.color.setHex(night&&running?0xfff8d6:0xbfcac9);
    for(const leg of this.legs){
      leg.visible=gearExtension>.04;
      leg.rotation.x=-Math.PI*.5*(1-T.MathUtils.smoothstep(gearExtension,0,1));
    }
    // Both discs share the same rotation-invariant blur. Keep parked blade
    // phases fixed, varying only the amount of sweep visible while running.
    this.blur.opacity=propRpmScale(propFine);
    for(const prop of this.props){
      prop.children[0].visible=!running;
      prop.children[1].visible=running;
    }
    if(!this.instruments)return;
    const entering=cockpit && !this.cockpitGroup.visible;
    this.cockpitGroup.visible=cockpit;
    this.panelTime+=dt;
    if(cockpit){
      this.throttles.rotation.x=.64-power*1.28;
      this.propLevers.rotation.x=propFine===undefined?0:.8*(1-T.MathUtils.clamp(propFine,0,1));
      // Surface travel already includes pilot input smoothing. A gust alone
      // should not move the yoke, and the first cockpit frame must be current.
      const pitch=(controls?.elevatorDeflection??0)*.18;
      const roll=-(controls?.aileronDeflection??0)*.84;
      const rudder=(controls?.rudderDeflection??0)*.42;
      this.columns.rotation.x=pitch;
      for(const wheel of this.wheels)wheel.rotation.set(-pitch,0,roll);
      this.pedals[0].rotation.x=rudder;
      this.pedals[1].rotation.x=-rudder;
      if(entering || this.panelTime>=.07){
        this.panelTime=0;
        this.instruments.update(quaternion,power,speed,altitude,night,running,gearExtension);
      }
    }
  }

  dispose(){
    const materials=new Set<T.Material>();
    const geometries=new Set<T.BufferGeometry>();
    this.root.traverse(o=>{
      if(o instanceof T.Mesh){
        geometries.add(o.geometry);
        materials.add(o.material);
      }
    });
    for(const geo of geometries)if(geo!==stockShell)geo.dispose();
    const maps=new Set<T.Texture>();
    for(const mat of materials){
      if(mat instanceof T.MeshStandardMaterial && mat.map)maps.add(mat.map);
      mat.dispose();
    }
    for(const map of maps)map.dispose();
    this.blur.map?.dispose();
    this.instruments?.texture.dispose();
    this.root.removeFromParent();
  }
}
