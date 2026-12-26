import * as T from 'three';
import type {IslandInfo} from '../types';

// Flocks are scenery. Their short avoidance manoeuvres are local to the pilot
// and never take part in collision, targeting or network replication.
type Flock={
  x:number;y:number;z:number;id:number;count:number;
  fright:number;sideX:number;sideZ:number;armed:boolean;
  ridge?:{outX:number;outZ:number};
};
type Ground=(x:number,z:number)=>number;
const reach=480,near=164;
const smooth=T.MathUtils.smoothstep;

// A gull faces -Z with the shoulders along X. The dark primary feathers
// extend beyond the silver coverts. A folded wing still shows both surfaces.
function gull(){
  const vertices:number[]=[],colours:number[]=[];
  const colour=new T.Color();
  type Point=[number,number,number];
  function triangle(hex:number,a:Point,b:Point,c:Point){
    vertices.push(...a,...b,...c);
    colour.setHex(hex);
    for(let i=0;i<3;i++)colours.push(colour.r,colour.g,colour.b);
  }
  const black=0x252f3b,slate=0x7f8e9e,grey=0xb6c7d1,white=0xfffaf0,belly=0xeaede5;
  for(const side of [-1,1]){
    const p=(x:number,y:number,z:number):Point=>[side*x,y,z];
    const neck=p(0,.04,-.22),back=p(0,.093,.02),under=p(0,-.085,-.02);
    const flank=p(.092,0,-.03),rump=p(0,.013,.283);
    triangle(white,neck,flank,back);
    triangle(belly,neck,under,flank);
    triangle(grey,back,flank,rump);
    triangle(belly,flank,under,rump);
    const temple=p(.065,.067,-.267),crown=p(0,.136,-.263),chin=p(0,.012,-.29);
    const nose=p(0,.065,-.335);
    triangle(white,back,temple,crown);
    triangle(white,flank,temple,back);
    triangle(white,temple,crown,nose);
    triangle(belly,flank,temple,chin);
    triangle(belly,temple,nose,chin);
    triangle(belly,under,chin,flank);
    triangle(0xf0a439,p(0,.066,-.421),p(.024,.044,-.31),nose);
    triangle(black,p(.058,.075,-.291),p(.056,.093,-.276),p(.063,.074,-.271));
    triangle(white,p(0,.021,.145),p(.134,.04,.355),p(0,.014,.316));
    const shoulder=p(.05,.04,-.13),root=p(.044,.05,.13),elbow=p(.45,.096,-.15);
    const bend=p(.485,.083,.043),tip=p(.913,-.038,.178),rear=p(.396,.075,.154);
    triangle(grey,shoulder,elbow,root);
    triangle(white,root,elbow,bend);
    triangle(slate,root,bend,rear);
    triangle(grey,elbow,p(.72,.047,-.017),bend);
    triangle(black,p(.72,.047,-.017),tip,bend);
    triangle(slate,bend,rear,p(.798,-.028,.186));
    triangle(black,bend,p(.798,-.028,.186),tip);
    triangle(white,p(.634,.049,.035),p(.693,.025,.064),p(.639,.037,.074));
  }
  const full=vertices.length/3;
  // Beyond the close fly-by the body is subpixel. Retain the characteristic
  // kink in the wings and a high-contrast trailing edge at six triangles.
  for(const side of [-1,1]){
    const a:Point=[side*.46,.104,-.17],b:Point=[side*.48,.082,.14];
    triangle(white,[0,0,-.16],a,[0,0,.24]);
    triangle(grey,[0,0,.24],a,b);
    triangle(black,a,b,[side*.93,-.05,.18]);
  }
  const geo=new T.InstancedBufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colours,3));
  return {geo,full};
}

function plumage(){
  return new T.ShaderMaterial({
    side:T.DoubleSide,vertexColors:true,fog:true,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),daylight:{value:1}},
    vertexShader:/* glsl */`
      #include <fog_pars_vertex>
      attribute vec4 anchor;
      attribute vec4 bearing;
      attribute vec2 wings;
      varying vec3 feathers;
      uniform float daylight;
      void main(){
        vec3 p=position;
        // Rotate the inner wing at the shoulder and lag the outer primaries
        // around the wrist. Wing length is preserved on both strokes.
        float span=abs(p.x);
        float upper=clamp(span-.1,0.,.36), outer=max(0.,span-.46);
        p.y+=upper*sin(wings.x)+outer*sin(wings.y);
        p.x=sign(p.x)*(min(.1,span)+upper*cos(wings.x)+outer*cos(wings.y));
        float bank=bearing.w, pitch=bearing.z;
        p.xy=mat2(cos(bank),sin(bank),-sin(bank),cos(bank))*p.xy;
        p.yz=mat2(cos(pitch),sin(pitch),-sin(pitch),cos(pitch))*p.yz;
        p.xz=mat2(-bearing.y,bearing.x,-bearing.x,-bearing.y)*p.xz;
        vec4 mvPosition=modelViewMatrix*vec4(anchor.xyz+p*anchor.w,1.);
        gl_Position=projectionMatrix*mvPosition;
        feathers=color*(.26+.84*daylight)*(.9+.19*sign(position.x)*sin(bank+wings.x));
        #include <fog_vertex>
      }`,
    fragmentShader:/* glsl */`
      #include <fog_pars_fragment>
      varying vec3 feathers;
      void main(){
        gl_FragColor=vec4(feathers,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
}

function stream(geo:T.InstancedBufferGeometry,name:string,size:number,count:number){
  const value=new T.InstancedBufferAttribute(new Float32Array(size*count),size).setUsage(T.DynamicDrawUsage);
  geo.setAttribute(name,value);
  return value;
}

/** One resident, opaque batch. No per-bird Object3D, shadow map, materials,
 * textures, per-frame allocations or updates to distant individual birds. */
export class Seabirds{
  readonly mesh:T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>;
  private readonly flocks:Flock[]=[];
  private readonly anchor:T.InstancedBufferAttribute;
  private readonly bearing:T.InstancedBufferAttribute;
  private readonly wings:T.InstancedBufferAttribute;
  private readonly full:number;
  private previousTime=-1;
  private driftX=0;
  private driftZ=0;
  private readonly ground?:Ground;
  private ceiling=815;

  constructor(islands:readonly IslandInfo[],ground?:Ground){
    this.ground=ground;
    const add=(x:number,y:number,z:number,id:number,count:number,ridge?:Flock['ridge'])=>{
      this.flocks.push({x,y,z,id,count,ridge,fright:-100,sideX:1,sideZ:0,armed:true});
      this.ceiling=Math.max(this.ceiling,y+reach);
    };
    // A fishing party in the central channel and birds soaring on rising
    // air at the height of a departing flight. Keep the tender clear.
    add(8,27,-84,0,9);
    add(-25,306,-145,1,6);
    for(let i=0;i<islands.length;i++){
      const a=islands[i],towardBay=Math.atan2(-a.z,-a.x);
      if(ground){
        // Fly along the contours on the bay-facing shoulder. Sample the
        // inner edge of the turn too, so a pilot sees a smooth dive over
        // the trees rather than birds tracking every bump in the mesh.
        const heading=towardBay+(i%2?-.22:.22);
        const outX=Math.cos(heading),outZ=Math.sin(heading);
        const dist=a.radius*(a.radius>1000?.48:.68);
        const x=a.x+outX*dist,z=a.z+outZ*dist;
        let height=ground(x,z)+45;
        for(let k=0;k<20;k++){
          const arc=k*Math.PI/10,c=Math.cos(arc),s=Math.sin(arc);
          const along=82*s,across=40*c-14;
          const h=ground(x+outX*across-outZ*along,z+outZ*across+outX*along);
          height=Math.max(height,h+42+22*c);
        }
        add(x,height+i%3*9,z,2+islands.length+i,7,{outX,outZ});
      }
      // Place circles on the seaward side of each headland. The radius
      // includes drift, the split on approach, and the rough coast of a reef.
      for(let n=0;n<16;n++){
        const theta=towardBay+(n%2===0?1:-1)*Math.ceil(n/2)*Math.PI/8;
        const dist=a.radius*1.1+128;
        const x=a.x+Math.cos(theta)*dist,z=a.z+Math.sin(theta)*dist;
        if(islands.some(b=>Math.hypot(x-b.x,z-b.z)<b.radius*1.1+113))continue;
        if(Math.hypot(x,z-245)<160 || this.flocks.some(f=>Math.hypot(x-f.x,z-f.z)<190))continue;
        add(x,19+(i*19)%50,z,2+i,5+(i*3)%5);
        break;
      }
    }
    const {geo,full}=gull();
    this.full=full;
    const capacity=this.flocks.reduce((sum,f)=>sum+f.count,0);
    this.anchor=stream(geo,'anchor',4,capacity);
    this.bearing=stream(geo,'bearing',4,capacity);
    this.wings=stream(geo,'wings',2,capacity);
    geo.instanceCount=0;
    this.mesh=new T.Mesh(geo,plumage());
    this.mesh.frustumCulled=false;
    this.mesh.visible=false;
    this.mesh.name='Island gulls';
  }

  update(time:number,focus:T.Vector3|undefined,orientation:T.Quaternion|undefined,
         windX:number,windZ:number,rain:number,day:number,ash:number){
    const mesh=this.mesh,geo=mesh.geometry;
    mesh.visible=false;
    geo.instanceCount=0;
    const dt=this.previousTime<0?0:Math.max(0,Math.min(.1,time-this.previousTime));
    this.previousTime=time;
    if(!focus || focus.y>this.ceiling || day<=.08 || rain>=.64 || ash>=.5)return;
    const wind=Math.min(1,Math.hypot(windX,windZ)/19);
    const visibility=smooth(day,.08,.36)*(1-smooth(rain,.16,.64))*(1-smooth(ash,.05,.5));
    const lag=1-Math.exp(-dt*.62);
    this.driftX+=(T.MathUtils.clamp(windX,-14,14)-this.driftX)*lag;
    this.driftZ+=(T.MathUtils.clamp(windZ,-14,14)-this.driftZ)*lag;
    let count=0,close=false;
    for(const f of this.flocks){
      const dx=focus.x-f.x,dy=focus.y-f.y,dz=focus.z-f.z;
      const d2=dx*dx+dy*dy+dz*dz;
      if(d2>reach*reach){
        f.armed=true;
        continue;
      }
      const distance=Math.sqrt(d2);
      const range=(1-smooth(distance,reach*.67,reach))*visibility;
      if(range<.04)continue;
      if(distance<near)close=true;
      const approach=d2+dy*dy*3.8;
      if(approach>180**2)f.armed=true;
      if(f.armed && approach<119**2 && time-f.fright>7){
        f.fright=time;
        f.armed=false;
        // Split across the oncoming heading rather than along the pilot's
        // path. Roll is irrelevant, including in an inverted pass.
        const q=orientation;
        const sx=q?1-2*(q.x*q.x+q.y*q.y):1,sz=q?-2*(q.x*q.z+q.w*q.y):0;
        const norm=Math.hypot(sx,sz);
        f.sideX=norm>.01?sx/norm:1;
        f.sideZ=norm>.01?sz/norm:0;
      }
      const age=time-f.fright;
      const ridge=f.ridge;
      const total=distance>310?Math.min(f.count,5):f.count;
      for(let i=0;i<total;i++){
        const id=f.id*11+i;
        const phase=id*2.39996;
        const dir=f.id%2===0?1:-1;
        // Staggered pairs trail a leader. A shared angular speed keeps
        // the formation together through the turn and the following dive.
        const rank=(i+1)>>1;
        const speed=dir*(ridge?.205:.31+.023*(id%4));
        const angle=(ridge?f.id*2.39996-dir*rank*.19:phase)+time*speed;
        const radius=21+id*7%18;
        const s=Math.sin(angle),c=Math.cos(angle);
        const t=age-i*.033;
        const away=t>0 && t<7;
        const climb=away?smooth(t,0,2.4)*(1-smooth(t,2.4,7)):0;
        const u=t<2.4?t/2.4:(7-t)/4.6;
        const rate=away?6*u*(1-u)/(t<2.4?2.4:-4.6):0;
        const sign=(i%2===0?1:-1);
        const split=sign*(32+id%10);
        const rise=13+id%11;
        let x=f.x+this.driftX+f.sideX*split*climb;
        let z=f.z+this.driftZ+f.sideZ*split*climb;
        let y=f.y+wind*4+rise*climb;
        let vx=f.sideX*split*rate,vz=f.sideZ*split*rate,vy=rate*rise;
        if(ridge){
          const {outX,outZ}=ridge;
          const offset=sign*rank*4,wide=76+offset,deep=40+offset;
          x+=outX*deep*c-outZ*wide*s;
          z+=outZ*deep*c+outX*wide*s;
          vx-=speed*(outX*deep*s+outZ*wide*c);
          vz+=speed*(outX*wide*c-outZ*deep*s);
          y+=rank*2-22*c+3*Math.sin(time*.49+phase);
          vy+=22*s*speed+1.47*Math.cos(time*.49+phase);
          // Wind and the evasive split can carry a gull off its surveyed
          // lane. Only sample the rendered birds, never distant roosts.
          y=Math.max(y,this.ground!(x,z)+30);
        }else{
          x+=radius*c;
          z+=radius*s;
          y+=(id%5)*2+4*Math.sin(phase+time*.83);
          vx-=s*radius*speed;
          vz+=c*radius*speed;
          vy+=2.3*Math.cos(phase+time*.83);
        }
        const norm=Math.max(.01,Math.hypot(vx,vz));
        const pitch=T.MathUtils.clamp(vy/norm,-.38,.62);
        const bank=-dir*(ridge?.16+.39*s*s:.32)+sign*climb*.48+.09*Math.sin(phase+time*1.6);
        const flurry=away?1-smooth(t,1.5,4):0;
        const flap=Math.max(flurry,smooth(Math.sin(phase+time*.91),.13,.65)*
          (ridge?.82*smooth(vy,-1,3):.73));
        const beat=time*(16+id%3)+phase;
        this.anchor.setXYZW(count,x,y,z,range*((ridge?1.2:.93)+.046*(id%6)));
        this.bearing.setXYZW(count,vx/norm,vz/norm,pitch,bank);
        this.wings.setXY(count,.05+flap*.59*Math.sin(beat),-.09+flap*.89*Math.sin(beat-.52));
        count++;
      }
    }
    if(!count)return;
    mesh.material.uniforms.daylight.value=day;
    geo.instanceCount=count;
    geo.setDrawRange(close?0:this.full,close?this.full:18);
    this.anchor.needsUpdate=this.bearing.needsUpdate=this.wings.needsUpdate=true;
    mesh.visible=true;
  }
}
