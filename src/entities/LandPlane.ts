import * as THREE from 'three';
import {attachArt} from '../graphics/BlenderArt.ts';
import {propRpmScale} from '../game/EngineControls.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ExteriorKit } from './ExteriorKit.ts';
import { cessnaExterior } from './CessnaExterior.ts';
import { spitfireExterior } from './SpitfireExterior.ts';
import { deflectAirfoil, hingeAirfoil } from './FighterControls.ts';
import { FlightPanel } from './FlightPanel.ts';
import { addCockpitDetails } from './CockpitDetails.ts';
import { propellerBlades, propellerTexture } from '../graphics/Propeller.ts';
import type { Livery } from '../game/Livery';

type Model = 'cessna' | 'spitfire' | 'corsair' | 'zero' | 'mustang';
type XYZ = [number, number, number];
type Station = [z: number, width: number, height: number, centre: number];
const tau = Math.PI * 2;
const cockpitPropOpacity = .62;
const vec = (...xyz: XYZ) => new THREE.Vector3(...xyz);
const finish = (color: number, metalness = 0.24, roughness = 0.45) =>
  new THREE.MeshStandardMaterial({color, metalness, roughness});

function canvasMap(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return {texture, ctx: canvas.getContext('2d')!};
}

// Rings with a duplicated UV seam, joined in the same order for all lofts.
function loft(count: number, segments: number, point: (i:number,a:number) => XYZ) {
  const xyz: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0; i < count; i++) {
    for (let j = 0; j <= segments; j++) {
      xyz.push(...point(i, j * tau / segments));
      uv.push(i / (count - 1), j / segments);
      if (!i || !j) continue;
      const b = i * (segments + 1) + j, a = b - segments - 1;
      index.push(a-1, a, b, a-1, b, b-1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // The UV split crosses the most exposed part of the wing. Give both
  // copies of each seam vertex one continuous specular response.
  const n=geo.attributes.normal,average=new THREE.Vector3(),other=new THREE.Vector3();
  for(let i=0;i<count;i++){
    const a=i*(segments+1),b=a+segments;
    average.fromBufferAttribute(n,a).add(other.fromBufferAttribute(n,b)).normalize();
    n.setXYZ(a,average.x,average.y,average.z);
    n.setXYZ(b,average.x,average.y,average.z);
  }
  return geo;
}

function body(stations: Station[], cockpit?:'fighter'|'cessna') {
  return loft(stations.length, 32, (i,a) => {
    const [z,w,h,y] = stations[i];
    // Recess the cockpit floor so the fuselage skin stays below the panel.
    const top=cockpit==='fighter' && z>=.14 && z<=2.1 ? .48 :
      cockpit==='cessna' && z>=-.96 && z<=.31 ? .42 : Infinity;
    return [w*Math.cos(a),Math.min(top,y+h*Math.sin(a)),z];
  });
}

function wing(span:number, chord:number, elliptical:boolean, rise:number) {
  return loft(37, 24, (i,a) => {
    const t = i/36;
    const scale = elliptical ? Math.sqrt(1 - 0.999*t*t) :
      (1 - Math.max(0,t-0.44)*0.52) * (1-Math.max(0,t-0.96)*20);
    const u = (1+Math.sin(a))/2;
    const camber = (0.018 - 0.04*(u-0.4)**2);
    return [span*t, rise*t + chord*scale*(camber + 0.064*Math.cos(a)*(1.38-0.82*u)),
      chord*((u-0.47)*scale+0.07*t)];
  });
}

// Split at the undercarriage station so the inner anhedral and outer
// dihedral meet at the same ring, without a seam in the skin.
function gull(detailed:boolean){
  return loft(51,detailed?24:22,(i,a)=>{
    const x=i*.125;
    const outer=Math.max(0,(x-2)/4.25);
    const chord=(2.61-1.38*outer)*Math.sqrt(1-.998*Math.max(0,(x-5.7)/.55)**2);
    const y=-.08-.275*Math.min(x,2)+.89*outer;
    const u=(1+Math.sin(a))/2;
    return [x,y+chord*(.014+.069*Math.cos(a)*(1.38-.82*u)), -.55+.35*outer+chord*(u-.47)];
  });
}

function mustangWing(){
  return loft(49,24,(i,a)=>{
    const t=i/48, x=5.65*t;
    const u=(1+Math.sin(a))/2;
    const chord=(2.61-1.45*t)*Math.sqrt(1-.999*Math.max(0,(t-.95)/.05)**2);
    return [x,.085*x+chord*(.011+.061*Math.cos(a)),chord*(u-.5)-.09*t];
  });
}

// Colour the base coats before applying insignia, stencils and rivets.
// Material tinting would also recolour those markings.
function colours(livery:Livery){
  const primary=new THREE.Color(livery.primary);
  const accent=new THREE.Color(livery.accent);
  return {primary:primary.getStyle(),accent:accent.getStyle(),
    muted:primary.clone().lerp(accent,.24).getStyle(),
    ink:.2126*primary.r+.7152*primary.g+.0722*primary.b>.2?'#18202b':'#faf1d7'};
}
type Coats=ReturnType<typeof colours>;

// Paint into the existing skin before the squadron markings. Keep the wear
// repeatable across the player's model, remote templates and respawns.
function weatherSkin(c:CanvasRenderingContext2D,isWing:boolean,model:Exclude<Model,'cessna'>){
  // Fuselage U follows the station index, not distance along the aircraft.
  const stack={spitfire:203,mustang:240,corsair:258,zero:16}[model];
  let seed=stack+(isWing?1024:0);
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  c.save();
  // Match the riveted sheets below and keep the UV seam continuous.
  for(let x=0;x<1024;x+=64){
    const first=random()-.5;
    for(let y=0;y<512;y+=64){
      const tint=y===0||y===448?first:random()-.5;
      c.fillStyle=tint>0?'#ffeed1':'#102136';
      c.globalAlpha=Math.abs(tint)*.105;
      c.fillRect(x,y,64,64);
    }
  }
  c.globalAlpha=1;
  // CanvasTexture flips V. The spine is at y=384 and the top of the wing
  // straddles y=0/512, with the leading edge at y=128.
  const fade=c.createLinearGradient(0,0,0,512);
  if(isWing){
    fade.addColorStop(0,'#ffedc91e');
    fade.addColorStop(.25,'#ffedc900');
    fade.addColorStop(.75,'#ffedc900');
    fade.addColorStop(1,'#ffedc91e');
  }else{
    fade.addColorStop(.5,'#ffedc900');
    fade.addColorStop(.75,'#ffedc921');
    fade.addColorStop(1,'#ffedc900');
  }
  c.fillStyle=fade;
  c.fillRect(0,0,1024,512);

  const smudge=(x:number,y:number,w:number,h:number,tint:string)=>{
    c.save();
    c.translate(x,y);
    c.scale(w,h);
    const g=c.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,tint);
    g.addColorStop(1,tint.slice(0,7)+'00');
    c.fillStyle=g;
    c.fillRect(-1,-1,2,2);
    c.restore();
  };
  if(isWing){
    // Boot-polished wing roots with scattered chips along the walkway.
    for(const seam of [0,512]){
      smudge(94,seam,58,117,'#10151b88');
      smudge(152,seam-18,46,81,'#b7ac9057');
    }
    for(let i=0;i<155;i++){
      const x=149+(random()+random()-1)*50;
      const y=(512-21+(random()+random()-1)*82)%512;
      c.fillStyle=i%3?'#e3decc91':'#17212893';
      c.fillRect(x,y,1+random()*4,1+random()*1.6);
    }
    // Wind-polished leading edge.
    for(let i=0;i<115;i++){
      c.fillStyle='#e8e2ce87';
      c.fillRect(97+random()*844,119+random()*18,2+random()*8,1+random());
    }
    // Powder deposits concentrate at the actual gun mouths and disperse
    // aft over the upper skin. Keep the insignia and team bands over them.
    const guns={corsair:[446,487,528],mustang:[428,473,519],zero:[423],spitfire:[426]}[model];
    for(const x of guns){
      smudge(x,108,12,48,'#151618b3');
      smudge(x,75,21,74,'#241d1866');
      for(let j=0;j<8;j++){
        c.fillStyle='#211b1633';
        c.fillRect(x+random()*13-7,118,1+random(),-30-random()*56);
      }
    }
    if(model==='corsair'){
      // Oil dragged downstream from the fold locks and bare alloy around
      // the release catches, wrapped over the wing crown.
      for(const y of [0,512]){
        smudge(329,y,30,134,'#111a2490');
        smudge(202,y-14,72,84,'#bea47542');
      }
      for(let j=0;j<86;j++){
        c.fillStyle=j%3?'#d8dac68c':'#091826b3';
        c.fillRect(327+(random()+random()-1)*19,random()*512,1+random()*5,1+random()*4);
      }
    }
  }else{
    // Radials vent lower than the inline stacks. Mirror each plume onto
    // both flanks, including the half that crosses the starboard UV seam.
    const offset=model==='zero'||model==='corsair'?-22:17;
    for(const centre of [-offset,256+offset,512-offset]){
      smudge(stack+154,centre,174,22,'#2a201964');
      smudge(stack+68,centre,82,11,'#12131a88');
      for(let i=0;i<14;i++){
        c.fillStyle='#1f161423';
        c.fillRect(stack+random()*78,centre+random()*15-7,26+random()*102,1+random());
      }
    }
  }
  c.restore();
}

function navy(c:CanvasRenderingContext2D,isWing:boolean,mustang=false,coat?:Coats){
  c.fillStyle=coat?.primary??'#183956';
  c.fillRect(0,0,1024,512);
  c.fillStyle=coat?.accent??'#476987';
  c.fillRect(0,isWing?128:0,1024,isWing?256:266);
  c.fillStyle=coat?.muted??'#a1b5be';
  c.fillRect(0,isWing?149:40,1024,isWing?214:186);
  if(mustang){
    for(let x=0;x<1024;x+=64){
      c.fillStyle=['#d0d6da','#c0c9d1','#dbe0e3','#c8ced2'][x/64%4];
      if(coat)c.fillStyle=x%128?coat.primary:coat.muted;
      c.fillRect(x,0,64,512);
    }
  }
  weatherSkin(c,isWing,mustang?'mustang':'corsair');
  if(mustang){
    if(!isWing){
      c.fillStyle='#363e30'; c.fillRect(0,330,376,107);
      for(let i=0;i<4;i++)for(let j=0;j<16;j++){
        c.fillStyle=(i+j)%2?'#edb729':'#171b22';c.fillRect(32*i,32*j,32,32);
      }
    }
    c.fillStyle=coat?.accent??'#ac1f29'; c.fillRect(isWing?928:848,0,176,512);
    c.fillStyle='#151a21'; c.fillRect(isWing?391:742,0,40,512);
  }
  c.fillStyle='#faf1d7';
  if(isWing){
    c.fillRect(320,0,6,512);
    c.fillStyle='#132438';
    c.fillRect(330,0,4,512);
    for(const y of [0,512]){
      c.save();
      c.translate(718,y);
      c.scale(1,.63);
      c.fillStyle='#102542'; c.fillRect(-167,-39,334,78);
      c.beginPath();c.arc(0,0,86,0,tau);c.fill();
      c.fillStyle='#f8f4e2';
      for(const x of [-157,84])c.fillRect(x,-31,73,62);
      c.beginPath();
      for(let i=0;i<10;i++){
        // On the upper wing, increasing canvas Y runs toward the nose.
        const r=i%2?30:80,a=i*Math.PI/5+Math.PI/2;
        c.lineTo(Math.cos(a)*r,Math.sin(a)*r);
      }
      c.closePath(); c.fill();
      c.restore();
    }
    c.fillStyle='#ffcf64';c.fillRect(990,0,10,512);
  }else{
    c.fillRect(765,0,26,512);
    c.fillRect(810,0,8,512);
    c.font='bold 78px Arial';c.textAlign='center';
    // Port runs aft and up. Starboard wraps across the texture seam, so
    // paint the same mirrored number at both edges to join its two halves.
    for(const y of [0,256,512]){
      c.save(); c.translate(673,y);
      if(y===256)c.scale(1,-1);
      else c.scale(-1,1);
      if(coat)c.fillStyle=coat.ink;
      else if(mustang)c.fillStyle='#18202b';
      c.fillText(mustang?'51':'27',0,27);
      c.restore();
    }
  }
}

function zeroWing(){
  return loft(49,24,(i,a)=>{
    const t=i/48;
    const tip=Math.max(0,(t-.88)/.12);
    const chord=(2.58-1.29*t)*Math.sqrt(1-.999*tip*tip);
    const u=(1+Math.sin(a))/2;
    return [6*t,.47*t+chord*(.012+.061*Math.cos(a)*(1.38-.82*u)),.27*t+chord*(u-.47)];
  });
}

function zeroPaint(c:CanvasRenderingContext2D,isWing:boolean,coat?:Coats){
  c.fillStyle=coat?.primary??'#17473e';
  c.fillRect(0,0,1024,512);
  c.fillStyle=coat?.accent??'#c2cabd';
  c.fillRect(0,isWing?128:13,1024,isWing?256:230);
  weatherSkin(c,isWing,'zero');
  if(isWing){
    c.fillStyle='#efad28';
    c.fillRect(84,98,675,59);
    c.fillStyle='#192925';
    c.fillRect(104,0,19,512);
    c.fillRect(92,469,127,5);
  }else{
    c.fillStyle='#ece3c7';
    c.fillRect(779,0,25,512);
    c.fillRect(815,0,7,512);
  }
  // UV seams bisect both upper wing insignia and the starboard fuselage mark.
  for(const y of [0,256,512]){
    for(const [scale,color] of [[1.09,'#f1ecdc'],[1,'#bb1d28']] as const){
      c.fillStyle=color;
      c.beginPath();
      c.ellipse(isWing?695:682,y,(isWing?98:36)*scale,(isWing?59:56)*scale,0,0,tau);
      c.fill();
    }
  }
}

// Lightly used enamel on the trainer. Keep the stock colour or pilot paint
// underneath the panel shadows, and keep the stripe colours opaque.
function trainerSkin(c:CanvasRenderingContext2D,isWing:boolean,accent:string){
  c.save();
  for(let x=0;x<1024;x+=64){
    const sheet=c.createLinearGradient(x,0,x+64,0);
    sheet.addColorStop(0,'#25374823');
    sheet.addColorStop(.11,'#25374808');
    sheet.addColorStop(.80,'#fff8de00');
    sheet.addColorStop(1,'#fff8de35');
    c.fillStyle=sheet;
    c.fillRect(x,0,64,512);
  }
  if(isWing){
    // Folded leading edge and the shadow in the aileron/elevator hinge.
    const fold=c.createLinearGradient(0,0,0,512);
    for(const [y,color] of [[0,'#fdf6de00'],[101,'#fff7d530'],[137,'#53626937'],
      [256,'#34415428'],[384,'#3843513d'],[434,'#3b464d10'],[448,'#15293683'],
      [453,'#fff8e15e'],[478,'#fdf6de00']] as const)fold.addColorStop(y/512,color);
    c.fillStyle=fold;
    c.fillRect(0,0,1024,512);
    c.fillStyle=accent;
    c.fillRect(932,0,92,512);
    c.fillRect(884,0,6,512);
    c.fillStyle='#ca5630';
    c.fillRect(908,0,17,512);
    // Flush filler cap and the slight stain aft of it on the upper tank panel.
    for(const seam of [0,512]){
      c.save();
      c.translate(215,seam+25);
      c.scale(1,2.3);
      const stain=c.createRadialGradient(0,-7,0,0,-7,17);
      stain.addColorStop(0,'#72553752');
      stain.addColorStop(1,'#72553700');
      c.fillStyle=stain;
      c.fillRect(-17,-24,34,34);
      for(const [radius,color] of [[10,'#37434b'],[8,'#b3b4a9'],[6,'#575b5b']] as const){
        c.beginPath();
        c.arc(0,0,radius,0,tau);
        c.fillStyle=color;
        c.fill();
      }
      c.fillStyle='#e2dccd';
      c.fillRect(-5,-1,10,2);
      c.restore();
    }
  }else{
    // Sweep the beltline up the tail cone on both sides of the cabin.
    for(const y of [248,496]){
      c.fillStyle=accent;
      c.fillRect(0,y-8,1024,18);
      c.fillStyle='#ca5630';
      c.fillRect(0,y-17,1024,6);
      c.save();
      c.translate(0,y);
      if(y===496)c.scale(1,-1);
      c.fillStyle=accent;
      c.beginPath();
      c.moveTo(531,4);
      c.bezierCurveTo(690,9,809,69,973,77);
      c.bezierCurveTo(795,82,657,28,531,10);
      c.fill();
      c.restore();
    }
  }
  c.restore();
}

// These markings live in the existing atlases. A parked or local airframe
// gets a second detail pass; remote aircraft use the original skin verbatim.
function servicePaint(ctx:CanvasRenderingContext2D,model:Model,wing:boolean,coat?:Coats){
  const trainer=model==='cessna', naval=model==='corsair', aluminium=model==='mustang';
  const ink=coat?.ink??(trainer||aluminium?'#172836':'#eee8cf');
  const seam='#081523a6', edge='#fff9e572';
  const rect=(color:string,x:number,y:number,w:number,h:number)=>{
    ctx.fillStyle=color;
    ctx.fillRect(x,y,w,h);
  };
  const disc=(color:string,x:number,y:number,r:number)=>{
    ctx.fillStyle=color;
    ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();
  };
  const hatch=(x:number,y:number,w:number,h:number)=>{
    rect(edge,x+1,y+1,w,h);
    rect(seam,x,y,w,h);
    rect('#86908b',x+2,y+2,w-4,h-4);
    for(const dx of [4,w-4])for(const dy of [4,h-4])disc('#202b31',x+dx,y+dy,1.5);
  };
  ctx.save();
  if(wing){
    // Folded sheet over the leading edge, then control hinges and ribs
    // visible in raking light on the trailing quarter of the wing.
    const shade=ctx.createLinearGradient(0,0,0,512);
    for(const [y,tone] of [[0,'#fff7d700'],[.14,'#fff7d70d'],[.2,'#fff7d745'],
      [.26,'#151b2533'],[.74,'#151b2520'],[.86,'#151b2538'],[.89,'#fff7d72b'],[1,'#fff7d700']] as const){
      shade.addColorStop(y,tone);
    }
    ctx.fillStyle=shade;ctx.fillRect(0,0,1024,512);
    const hinge=trainer?448:469;
    for(let x=100;x<960;x+=28){
      rect('#15293739',x,391,2,hinge-392);
      rect('#fff1d339',x+2,391,3,hinge-392);
    }
    for(const x of [164,318,486,602,823,927]){
      rect(seam,x,hinge-7,17,13);rect(edge,x+2,hinge-5,13,3);
    }
    if(!trainer){
      for(const x of [151,563,961]){
        rect('#06111caa',x,299,4,171);
        rect('#f4ead85e',x+4,299,2,171);
      }
      // Paired inspection covers beside the aileron linkage.
      for(const x of [634,881]){
        disc(seam,x,482,10);disc(edge,x,482,8);
        disc('#273746',x,482,6);rect(edge,x-3,481,6,2);
      }
    }
    // A narrow non-slip walkway, with a broken border and fasteners.
    const walk=naval?136:105;
    rect('#13202ccc',walk,453,48,102);
    rect('#13202ccc',walk,0,48,43);
    for(const y of [0,453]){
      for(let dy=0;dy<(y?59:43);dy+=5)rect('#ccbca655',walk+4,y+dy,40,1);
      for(let dy=1;dy<(y?59:43);dy+=11)rect('#eee6ba',walk+46,y+dy,3,7);
    }
    // Split access lids at the shared UV seam, over the actual armament.
    const station=naval?446:model==='zero'?423:aluminium?428:426;
    if(!trainer){
      for(const y of [0,512]){
        for(let i=0;i<(model==='zero'?1:3);i++){
          const w=model==='zero'?52:37;
          const x=station-Math.round(w/2)+i*(naval?41:aluminium?45:39);
          rect(seam,x,y-37,w,74);
          rect(edge,x+1,y-36,w-2,72);
          ctx.fillStyle=coat?.primary??(aluminium?'#bdc6cd':naval?'#254462':model==='zero'?'#274d41':'#546456');
          ctx.fillRect(x+2,y-35,w-4,70);
          for(const dy of [-30,30]){
            disc('#121e29',x+6,y+dy,1.5);
            disc('#121e29',x+w-6,y+dy,1.5);
          }
          // The ejection port sits on the lower face only.
          if(!y){
            rect(seam,x+9,240,17,36);
            rect('#090f14',x+12,242,11,30);
          }
        }
      }
      for(const y of [0,512]){
        for(const [r,color] of [[12,seam],[10,'#a1a097'],[8,'#82322c']] as const)disc(color,241,y+19,r);
        rect(edge,235,y+18,12,2);
      }
      if(naval){
        for(const x of [326,330])rect(seam,x,0,2,512);
        for(const y of [16,154,257,467])hatch(316,y,25,16);
      }
    }else{
      for(let x=343;x<837;x+=128)hatch(x,241,21,30);
      for(const y of [0,512]){
        for(const x of [158,281])rect(seam,x,y-42,2,84);
        rect(seam,158,y+41,125,2);
        rect(seam,158,y-42,125,2);
      }
    }
  }else{
    // Port is inverted in V; starboard wraps over the texture edge.
    for(const y of [0,256,512]){
      ctx.save();
      ctx.translate(0,y);
      if(y===256)ctx.scale(1,-1);
      const engine=trainer?194:aluminium?306:naval?240:model==='zero'?62:267;
      for(let i=0;i<6;i++){
        rect(seam,engine+6*i,16,4,15);
        rect(edge,engine+6*i+3,16,1,15);
      }
      // Fast-release catches at the edge of the cowling.
      for(let dy=-44;dy<=45;dy+=22)hatch(engine-21,dy,14,9);
      const label=(x:number,dy:number,size:number,text:string)=>{
        ctx.save();ctx.translate(x,dy);
        if(y!==256)ctx.scale(-1,1);
        ctx.fillStyle=ink;
        ctx.font='bold '+size+'px Arial';
        ctx.textAlign='center';
        ctx.fillText(text,0,0);
        ctx.restore();
      };
      if(trainer){
        label(730,56,39,'ZK–172');
        label(127,-10,12,'SKY 172');
      }else{
        const tag={spitfire:'MK IX   74',mustang:'P–51   51',corsair:'F4U   27',zero:'A6M   12'}[model];
        label(873,11,13,tag);
        const aft=naval||aluminium?551:522;
        if(naval||aluminium){
          ctx.save();
          ctx.translate(aft,4);ctx.scale(.87,1);
          rect('#0d2441',-72,-16,144,32);
          rect('#f1ecdb',-69,-12,138,24);
          disc('#0d2441',0,0,36);
          ctx.beginPath();
          for(let i=0;i<10;i++){
            const a=i*Math.PI/5-Math.PI/2,r=i%2?12:32;
            ctx.lineTo(Math.cos(a)*r,Math.sin(a)*r);
          }
          ctx.fillStyle='#f1ecdb';ctx.closePath();ctx.fill();
          ctx.restore();
        }else label(aft,13,35,model==='spitfire'?'QJ':'12');
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

export const fighterBands={red:0xf44236,blue:0x259cff} as const;
function paint(cessna:boolean, isWing:boolean,corsair=false,zero=false,mustang=false,coat?:Coats,detail?:Model,team?:keyof typeof fighterBands) {
  const {texture,ctx:c} = canvasMap(1024,512);
  c.fillStyle = coat?.primary??(cessna ? '#ede9dd' : '#68716a');
  c.fillRect(0,0,1024,512);
  if(zero) zeroPaint(c,isWing,coat);
  else if(corsair||mustang) navy(c,isWing,mustang,coat);
  else if (!cessna) {
    c.fillStyle = coat?.muted??'#394b3e';
    for (let i=0; i<6; i++) {
      c.beginPath();
      c.ellipse(i*222,218+(i%2)*110,95,355,0.3+Math.sin(i)*0.4,0,tau);
      c.fill();
    }
    c.fillStyle = coat?.accent??'#adbec0';
    if (isWing) c.fillRect(0,128,1024,256);
    else c.fillRect(0,12,1024,230);
    weatherSkin(c,isWing,'spitfire');
    if (isWing) {
      c.fillStyle = '#e2ad44';
      c.fillRect(310,116,714,23);
      for (const y of [0,512]) {
        for(const [r,color] of [[125,'#182b46'],[51,'#a13c2c']] as const) {
          c.beginPath();
          c.ellipse(734,y,r*0.74,r*0.41,0,0,tau);
          c.fillStyle = color;
          c.fill();
        }
      }
    }
  } else trainerSkin(c,isWing,coat?.accent??'#173e62');
  if(team){
    // Wrap the entire airfoil and the rear fuselage. These UV stations
    // clear the outer roundels, serials and star-and-bar on all four types.
    const x=isWing?348:750,width=isWing?188:88;
    c.fillStyle='#15222a';
    c.fillRect(x-4,0,width+8,512);
    c.fillStyle='#fff3d5';
    c.fillRect(x,0,width,512);
    c.fillStyle='#'+fighterBands[team].toString(16);
    c.fillRect(x+9,0,width-18,512);
    if(team==='blue'){
      // A split stripe distinguishes the two teams without relying on hue.
      c.fillStyle='#fff3d5';
      c.fillRect(x+width/2-6,0,12,512);
    }
  }
  for(let x=0; x<1024; x+=64) {
    c.fillStyle = '#111c2638';
    c.fillRect(x,0,1.7,512);
    c.fillStyle = '#ffffff5c';
    for(let y=0;y<512;y+=7) c.fillRect(x+3,y,1.5,1.5);
  }
  for(let y=0;y<512;y+=64) {
    c.fillStyle = '#17202944';
    c.fillRect(0,y,1024,1.4);
  }
  if(isWing) {
    const hinge=detail && !cessna?469:448;
    c.fillStyle = '#16212bbb';
    c.fillRect(80,hinge,910,3);
    // Detailed fighter hinges sit on sections 2 and 10 of the 24-point
    // airfoil. CanvasTexture flips V, so the underside sits at 14/24.
    c.fillRect(80,detail && !cessna?298:509-hinge,910,3);
  }
  if(detail)servicePaint(c,detail,isWing,coat);
  const bareAlloy=mustang && !coat;
  const material=new THREE.MeshStandardMaterial({map:texture,roughness:bareAlloy?.32:corsair?.49:.45,
    metalness:bareAlloy?.47:cessna?.28:.16});
  material.userData.airframePanel=isWing?'wing':'body';
  return material;
}

// Remote templates share the same painted panels without the cockpit or
// close-up stencil pass used on the player's own aircraft.
export function remotePanel(model:Exclude<Model,'cessna'>,wing:boolean,livery?:Livery,team?:keyof typeof fighterBands){
  return paint(false,wing,model==='corsair',model==='zero',model==='mustang',livery && colours(livery),undefined,team);
}

// A single player-only atlas. The top half follows the chord on both faces
// of each tapered stabilizer. The lower half spans the fin and moving rudder
// in metres so their ribs line up with the rudder centred.
function tailPaint(model:Model,base:THREE.Color,trim:THREE.Color,tail:THREE.BufferGeometry) {
  const {texture,ctx:g}=canvasMap(512,512);
  const primary=base.getStyle(), accent=trim.getStyle();
  const rect=(ink:string,x:number,y:number,w:number,h:number)=>{
    g.fillStyle=ink;
    g.fillRect(x,y,w,h);
  };
  rect(primary,0,0,512,256);
  if(model==='cessna'){
    // Match the trainer's striped wing tips, excluding the tank cap.
    rect(accent,438,0,74,256);
    rect(accent,402,0,5,256);
    rect('#ca5630',420,0,12,256);
  }
  const root=g.createLinearGradient(0,0,146,0);
  root.addColorStop(0,'#091420bc');
  root.addColorStop(.35,'#0a162355');
  root.addColorStop(1,'#0a162300');
  g.fillStyle=root;
  g.fillRect(0,0,146,256);
  // Slightly bleached leading edge, alternating metal sheets and rivets.
  const edge=g.createLinearGradient(0,10,0,75);
  edge.addColorStop(0,'#ffefca43');
  edge.addColorStop(1,'#ffefca00');
  g.fillStyle=edge;
  g.fillRect(0,0,512,75);
  for(let x=62;x<490;x+=60){
    rect(x%120>60?'#0819280c':'#fff6ce07',x,0,60,162);
    rect('#0816265e',x,0,2,162);
    rect('#ffefd62d',x+2,0,1,162);
    for(let y=16;y<160;y+=9)rect('#f4e7cc60',x+5,y,2,2);
    // Fabric-covered elevator ribs catch light along their raised edge.
    rect('#131e2c39',x,169,3,80);
    rect('#ffefdd26',x+3,169,3,80);
  }
  rect('#17223153',0,51,512,2);
  rect('#e9e9dd16',0,167,512,89);
  rect('#081421bf',0,161,512,5);
  rect('#fff2d95e',0,166,512,2);
  for(const x of [96,278,448]){
    rect('#07101b9c',x,155,14,20);
    rect('#a9b5a8b5',x+2,156,10,16);
  }
  rect('#111f2bd1',167,207,126,49);
  rect(primary,170,211,120,45);
  rect('#f3ead526',170,211,120,45);
  rect('#fff1d591',170,211,120,2);
  const uv=tail.attributes.uv;
  for(let i=0;i<uv.count;i++){
    const chord=(1+Math.sin(uv.getY(i)*tau))*.5;
    uv.setXY(i,(6+500*uv.getX(i))/512,1-(12+232*chord)/512);
  }

  rect(model==='mustang'?accent:primary,0,256,334,256);
  rect(model==='zero'?primary:accent,334,256,178,256);
  for(let y=286;y<480;y+=28){
    rect('#06152545',0,y,512,2);
    rect('#fdf5da3b',0,y+2,512,2);
    for(let x=210;x<334;x+=9)rect('#ffebc657',x,y-3,2,2);
  }
  rect('#12202c52',277,256,2,256);
  rect('#071420b3',329,256,12,256);
  rect('#fff4db72',341,256,2,256);
  if(model!=='cessna'){
    // Trim tab and recessed hinge knuckles sit entirely on the rudder.
    rect('#091a2a99',392,369,6,68);
    for(const y of [369,434])rect('#091a2a99',392,y,41,3);
    rect('#f9f5d98c',398,371,2,63);
    for(const y of [328,395,453]){
      rect('#101927cb',329,y,14,13);
      rect('#bec7c4',332,y+2,8,8);
    }
    if(model==='corsair'){
      // Tie the stabilizer tips into the two recognition bands on the fin.
      for(const [x,w] of [[433,8],[451,24]]){
        rect(accent,x,0,w,256);
        rect('#16263850',x,0,2,256);
      }
    }
  }
  const foot=g.createLinearGradient(0,415,0,485);
  foot.addColorStop(0,'#111b2d00');
  foot.addColorStop(1,'#07111f96');
  g.fillStyle=foot;
  g.fillRect(0,415,512,97);
  return new THREE.MeshStandardMaterial({map:texture,metalness:model==='mustang'?.39:.24,roughness:.48});
}

function finUV(geo:THREE.BufferGeometry){
  const {position,uv}=geo.attributes;
  for(let i=0;i<position.count;i++){
    uv.setXY(i,(334+170*position.getZ(i))/512,1-(480-119*position.getY(i))/512);
  }
}

export class LandPlane {
  readonly root = new THREE.Group();
  readonly eye: THREE.Vector3;
  private readonly prop = new THREE.Group();
  private readonly cabin = new THREE.Group();
  readonly cockpitGroup = new THREE.Group();
  private readonly pilot = new THREE.Group();
  private tailPivot?:THREE.Group;
  private readonly gear = new THREE.Group();
  private readonly yoke = new THREE.Group();
  private readonly pedals:THREE.Group[]=[];
  private readonly rudder = new THREE.Group();
  private readonly controls: THREE.Group[] = [];
  private readonly airfoils: {wing:THREE.Mesh,tail:THREE.Mesh,side:number}[]=[];
  private readonly dash?:FlightPanel;
  private readonly throttle = new THREE.Group();
  private readonly gearLamp = new THREE.MeshBasicMaterial();
  private readonly glow = new THREE.MeshBasicMaterial({color:0xffeac5});
  private readonly beam = new THREE.SpotLight(0xffedcc,0,110,0.24,0.7,1.5);
  private readonly previous = new THREE.Quaternion();
  private readonly rate = new THREE.Quaternion();
  private readonly rubber = finish(0x161819,0.05,0.88);
  private readonly alloy = finish(0xa2a49e,0.74,0.29);
  private readonly trim = finish(0x323534);
  private readonly blur = new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide});
  private readonly blades = new THREE.Group();
  private readonly cessna:boolean;
  private readonly corsair:boolean;
  private readonly zero:boolean;
  private readonly mustang:boolean;
  private panelTime = 1;
  private readonly legs: {pivot: THREE.Group, side: number}[] = [];
  private previousValid = false;

  constructor(scene: THREE.Scene, model:Model, detailed=true, livery?:Livery) {
    const m=this.mustang=model==='mustang';
    const zero=this.zero=model==='zero';
    const f=this.corsair=model==='corsair';
    this.cessna = model === 'cessna';
    const c = this.cessna;
    this.eye = c ? vec(-0.17,0.94,-0.11) : vec(0,1.02,1.14);
    this.root.name = model;
    this.root.add(this.cabin,this.prop,this.pilot,this.gear,this.rudder);
    this.cockpitGroup.userData.interior=true;
    this.cockpitGroup.visible=false;
    if(detailed){
      this.dash=new FlightPanel(model);
      this.root.add(this.cockpitGroup);
    }
    this.prop.add(this.blades);
    const custom=detailed && livery?.id!=='stock'?livery:undefined;
    const coat=custom && colours(custom);
    const detail=detailed?model:undefined;
    const skin = paint(c,false,f,zero,m,coat,detail), foil = paint(c,true,f,zero,m,coat,detail);
    const color = finish(custom?.primary??(m?0xc5cfd6:zero?0x17473e:f?0x183956:c ? 0xf3eddf : 0x53634d));
    const accent = finish(custom?.accent??(m?0xb01a27:zero?0xc2cabd:f?0xe9e8d6:c ? 0x163b5e : 0x9c3528));
    if(!detailed && !c){
      color.userData.remoteCoat='primary';
      accent.userData.remoteCoat='accent';
    }
    const glass = new THREE.MeshPhysicalMaterial({color:0x86adbd,transparent:true,opacity:0.38,
      depthWrite:false,metalness:0.24,roughness:0.11,clearcoat:1,side:THREE.DoubleSide});
    const stations: Station[] = m ? [
      [-3.81,.304,.317,.22],[-3.67,.35,.41,.17],[-3.46,.387,.47,.13],[-3.22,.398,.53,.1],
      [-2.47,.422,.57,.1],[-1.57,.472,.616,.08],[-.83,.507,.663,.065],[-.09,.541,.68,.07],
      [.29,.53,.676,.058],[.87,.509,.64,.06],[1.52,.489,.612,.088],[2.07,.443,.592,.106],
      [2.48,.407,.517,.135],[3.24,.313,.426,.14],[4.06,.235,.321,.157],[4.86,.125,.213,.185],[5.38,.013,.026,.2]
    ] : zero ? [
      [-2.21,.58,.59,.16],[-1.84,.585,.62,.14],[-1.25,.57,.64,.13],[-.68,.55,.63,.11],
      [-.12,.54,.62,.08],[.33,.525,.62,.07],[.82,.52,.6,.06],[1.33,.49,.59,.08],
      [1.92,.46,.58,.105],[2.29,.426,.56,.14],[2.67,.39,.51,.16],[3.23,.324,.45,.18],
      [3.75,.269,.39,.19],[4.26,.20,.30,.21],[4.88,.124,.18,.235],[5.22,.01,.02,.245]
    ] : f ? [
      [-3.59,.65,.65,.16],[-3.53,.73,.73,.16],[-3.37,.77,.77,.16],[-2.34,.77,.77,.16],
      [-2.25,.69,.7,.15],[-1.8,.67,.68,.14],[-.52,.62,.68,.13],[.36,.57,.62,.09],
      [1.1,.54,.56,.07],[1.95,.48,.54,.10],[2.66,.42,.53,.16],[3.54,.31,.41,.21],
      [4.32,.235,.31,.25],[5.21,.15,.23,.28],[5.64,.045,.083,.29],[5.8,.01,.01,.3]
    ] : c ? [
      [-2.54,.28,.3,.15],[-2.38,.42,.43,.14],[-1.87,.48,.48,.13],
      [-1.07,.56,.51,.11],[-.96,.57,.51,.10],[-.54,.61,.49,.05],[.31,.62,.5,.03],[1.02,.59,.46,.06],
      [1.65,.46,.43,.12],[2.33,.32,.32,.16],[3.65,.19,.22,.2],[4.9,.11,.13,.21],[5.25,.01,.02,.23]
    ] : [
      [-3.42,.28,.33,.22],[-3.24,.41,.46,.21],[-2.88,.47,.54,.18],[-1.89,.52,.59,.15],
      [-.67,.54,.65,.12],[.15,.54,.64,.07],[.78,.53,.6,.05],[1.55,.48,.58,.08],
      [2.08,.44,.58,.15],[2.88,.35,.47,.18],[4.3,.2,.29,.19],[5.04,.075,.16,.19],[5.26,.01,.01,.24]
    ];
    this.part(body(stations,c?'cessna':'fighter'),skin);
    if(m){
      // Ventral radiator fairing, intake lip, core and outlet door.
      this.part(body([[.23,.345,.146,-.715],[.41,.374,.194,-.714],[.84,.415,.32,-.626],
        [1.31,.43,.371,-.589],[1.98,.36,.317,-.49],[2.68,.241,.135,-.255]]),color);
      const inlet=this.part(new THREE.CircleGeometry(.317,24),this.rubber,[0,-.715,.228]);
      inlet.rotation.y=Math.PI; inlet.scale.y=.39;
      this.box([.024,.26,.051],[0,-.71,.22],this.alloy);
      this.box([.63,.04,.66],[0,-.84,1.98],this.trim).rotation.x=-.19;
      this.box([.32,.12,.52],[0,-.285,-3.31],color);
      this.box([.29,.085,.026],[0,-.286,-3.572],this.rubber);
      this.rod([0,.592,2.56],[0,1.26,2.66],.023,this.trim);
    }
    if(zero)this.zeroEngine(color);
    if(f){
      this.part(new THREE.CircleGeometry(.658,32),this.rubber,[0,.16,-3.59]).rotation.y=Math.PI;
      this.part(new THREE.TorusGeometry(.66,.035,8,36),color,[0,.16,-3.59]);
      for(let j=0;j<18;j++){
        const a=j*tau/18,x=Math.cos(a),y=Math.sin(a);
        this.rod([.22*x,.16+.22*y,-3.62],[.57*x,.16+.57*y,-3.62],.065,this.trim);
        this.rod([.22*x,.16+.22*y,-3.69],[.53*x,.16+.53*y,-3.69],.014,this.alloy);
        const flap=this.box([.23,.042,.25],[.746*x,.16+.746*y,-2.3],color);
        flap.rotation.z=a-Math.PI/2;
      }
      this.rod([0,.63,2.49],[0,1.71,2.83],.026,color);
      this.rod([0,1.71,2.83],[0,1.9,5.18],.006,this.trim);
      this.rod([0,-.28,3.28],[0,.015,5.21],.034,this.alloy);
    }
    const span = m?5.65:zero?6:f?6.25:c ? 5.5 : 5.62;
    const wingY = f?0:c ? 1.27 : -0.23, wingZ = m?-.5:f?0:c ? 0.14 : -0.45;
    const main = m?mustangWing():zero?zeroWing():f?gull(detailed):wing(span,c?1.68:2.45,!c,c?0.11:0.47);
    const tail = m?wing(2.01,1.19,false,.04):wing(zero?1.87:f?2.13:c?1.7:1.78,f?1.44:1.08,!c&&!f,0.03);
    const tailSkin=detailed?tailPaint(model,color.color,accent.color,tail):undefined;
    if(detailed && !c){
      hingeAirfoil(main);
      hingeAirfoil(tail,true);
    }
    if(c && !tailSkin){
      // Share only the outer wing panels and tip paint, excluding the tank.
      const uv=tail.attributes.uv;
      for(let i=0;i<uv.count;i++)uv.setX(i,.375+.625*uv.getX(i));
    }
    for(const side of [-1,1]) {
      const wingMesh=this.part(main,foil,[0,wingY,wingZ]);
      const tailMesh=this.part(tail,tailSkin??(c?foil:color),[0,0.39,m?4.47:f?4.75:4.17]);
      wingMesh.scale.x=tailMesh.scale.x=side;
      if(detailed && !c)this.airfoils.push({wing:wingMesh,tail:tailMesh,side});
      if(f){
        // Leading-edge intakes, three gun ports per panel, and flap lines.
        for(let j=0;j<3;j++){
          const x=2.72+j*.25,y=-.45+j*.052;
          this.rod([side*x,y,-1.43],[side*x,y,-1.65+j*.046],.047,this.rubber);
        }
        const inlet=this.box([.91,.146,.105],[side*1.27,-.40,-1.756],this.rubber);
        inlet.rotation.z=-side*.264;
        for(let i=0;i<6;i++){
          const x=.89+i*.15;
          this.box([.027,.144,.13],[side*x,-.055-.27*x,-1.759],color).rotation.z=-side*.264;
        }
        this.rod([side*.51,.086,-2.01],[side*.658,.096,-1.58],.086,this.trim);
        this.box([.14,.038,.67],[side*1.55,-.34,-.48],this.rubber).rotation.z=-side*.26;
      } else if(m){
        for(let j=0;j<3;j++){
          const x=side*(2.36+.25*j),y=-.03+.02*j,z=-1.57+.04*j;
          this.rod([x,y,-1.24],[x,y,z+.029],.058,this.trim);
          this.rod([x,y,z+.036],[x,y,z],.039,this.rubber);
        }
        for(let j=0;j<6;j++){
          const z=-3.15+j*.205,x=.392+j*.009;
          this.rod([side*x,.226,z],[side*(x+.086),.208,z+.137],.059,this.trim);
        }
        this.box([.16,.038,1.51],[side*.704,-.106,-.41],this.rubber).rotation.z=side*.085;
      } else if(zero){
        this.rod([side*2.48,-.035,-1.21],[side*2.48,-.035,-1.68],.041,this.trim);
        this.rod([side*2.48,-.035,-1.56],[side*2.48,-.035,-1.68],.057,this.rubber);
        this.rod([side*.19,.75,-2.24],[side*.19,.75,-3.26],.043,this.rubber);
        this.rod([side*.19,.75,-2.12],[side*.19,.75,-2.96],.056,this.trim);
        this.rod([side*.434,.91,.68],[side*.434,.91,1.65],.015,color,this.cabin);
        this.rod([side*.266,1.19,.65],[side*.266,1.23,1.64],.016,color,this.cabin);
        this.rod([side*.266,1.23,1.64],[side*.225,1.07,2.11],.016,color,this.cabin);
      } else if (c) {
        this.rod([side*.5,-.25,.2],[side*3.57,1.27,-.06],.046,color);
        this.rod([side*.5,-.25,.2],[side*3.57,1.30,.48],.027,color);
      } else {
        this.rod([side*2.34,-.04,-1],[side*2.34,-.04,-2.04],.053,this.rubber);
        this.rod([side*2.34,-.04,-1.91],[side*2.34,-.04,-2.04],.072,this.trim);
        this.box([.69,.22,1.18],[side*2,-.22,-.06],color);
        this.box([.54,.115,.025],[side*2,-.224,-.66],this.rubber);
        for(let j=0;j<6;j++) this.rod([side*.495,.33,-2.69+j*.235],[side*.558,.31,-2.50+j*.235],.055,this.trim);
        const badge = new THREE.Group();
        badge.position.set(side*.434,.19,2.12);
        badge.rotation.y = side*(Math.PI/2-.13);
        this.root.add(badge);
        for(const [r,tint] of [[.408,0xdab24d],[.37,0x1e3347],[.253,0xe9e3ce],[.127,0xa63424]]) {
          this.part(new THREE.CircleGeometry(r,36),finish(tint),[0,0,.04-.06*r],badge);
        }
      }
      const tip = this.part(new THREE.SphereGeometry(.059,10,8),
        new THREE.MeshBasicMaterial({color:side<0?0xff3624:0x4aff90}),[side*(span-.045),f?.265:wingY+(c?.11:.47),f?-.2:wingZ+.13]);
      tip.scale.z=1.48;
      this.landingGear(side);
      if(detailed && !c)continue;
      const control = new THREE.Group();
      if(m) control.position.set(side*4.23,.135,-.052);
      else if(zero) control.position.set(side*4.08,.108,.472);
      else if(f) control.position.set(side*4.52,-.078,.49);
      else control.position.set(side*(c?3.9:3.79),wingY+(c?.08:.33),wingZ+(c?.72:.915));
      this.controls.push(control);
      this.root.add(control);
      const flap = this.box([m?2.24:zero?2.68:f?2.54:c?2.4:1.86,.045,.24],[0,0,.12],color,control);
      if(m)control.rotation.set(0,side*.145,side*.085,'YZX');
      else if(zero)control.rotation.set(0,side*.069,side*.078,'YZX');
      else if(f)control.rotation.set(0,side*.092,side*.205,'YZX');
      else if(!c) control.rotation.y = side*.22;
      flap.scale.y=.85;
    }
    const fin = new THREE.Shape();
    fin.moveTo(0,0);
    if(m){
      fin.lineTo(1.77,0);fin.lineTo(.85,.58);fin.lineTo(.41,1.66);fin.lineTo(0,1.66);
    }else if(f){
      fin.lineTo(1.63,0);fin.lineTo(.88,.65);fin.bezierCurveTo(.54,1.48,.63,1.75,0,1.75);
    }else if(c) {
      fin.lineTo(1.7,0); fin.lineTo(.62,1.61); fin.lineTo(-.04,1.61);
    } else {
      fin.lineTo(1.08,0); fin.bezierCurveTo(.66,.71,.81,1.45,0,1.48);
    }
    fin.closePath();
    const finGeo = new THREE.ExtrudeGeometry(fin,{depth:.095,bevelSize:.027,bevelThickness:.03});
    finGeo.rotateY(Math.PI/2);
    if(tailSkin)finUV(finGeo);
    this.part(finGeo,tailSkin??(m?accent:color),[-.047,.235,f?5.33:4.84]);
    this.rudder.position.set(0,.24,f?5.33:4.84);
    const profile = new THREE.Shape();
    profile.moveTo(0,-.11);
    if(m){
      profile.lineTo(-.579,.01);profile.lineTo(-.46,1.42);profile.quadraticCurveTo(-.426,1.66,0,1.66);
    }else if(f){
      profile.lineTo(-.56,.01);profile.lineTo(-.43,1.55);profile.lineTo(0,1.75);
    }else profile.bezierCurveTo(-.63,-.08,-.65,c?1.62:1.45,0,c?1.62:1.45);
    profile.closePath();
    const rudderGeo = new THREE.ExtrudeGeometry(profile,{depth:.064,bevelSize:.02,bevelThickness:.02});
    rudderGeo.rotateY(Math.PI/2);
    if(tailSkin)finUV(rudderGeo);
    this.part(rudderGeo,tailSkin??(zero?color:accent),[-.032,0,0],this.rudder);
    if(m){
      for(const y of [1.36,1.49])this.box([.168,.059,.485],[0,y,4.595],color);
    }else if(f){
      this.box([.168,.135,.59],[0,1.75,5.13],accent);
      this.box([.166,.069,.72],[0,1.53,5.06],accent);
    }else if(zero){
      this.box([.165,.059,.51],[0,1.34,4.605],accent);
      this.box([.165,.042,.59],[0,1.23,4.565],accent);
    }else this.rod([0,1.73,4.37],[0,1.73,4.83],.046,accent);
    this.part(new THREE.SphereGeometry(.052,8,6),this.glow,[0,m?1.92:zero?1.713:f?2:1.86,zero?4.8:f?5.3:4.69]);
    const frame=m?this.trim:color;
    this.buildCabin(frame,glass);
    if(detailed){
      this.exterior(model,color);
      if(model==='cessna' || model==='spitfire'){
        const kit:ExteriorKit={
          box:this.box.bind(this),rod:this.rod.bind(this),part:this.part.bind(this),
          paint:color,trim:this.trim,alloy:this.alloy,rubber:this.rubber
        };
        if(c)cessnaExterior(kit);
        else spitfireExterior(kit);
      }
      addCockpitDetails(this.cockpitGroup,model);
    }
    this.buildProp(zero?this.alloy:accent);
    this.beam.position.set(0,.2,-3.7);
    this.beam.target.position.set(0,-1.5,-38);
    this.root.add(this.beam,this.beam.target);
    for (const group of [this.root,this.gear,this.cabin,this.blades,this.pilot,this.yoke,this.cockpitGroup]) this.batch(group);
    if(detailed && !c)this.shadeCanopy(frame);
    scene.add(this.root);
    if(detailed && f){
      attachArt(this.pilot,'corsair');
      attachArt(this.cockpitGroup,'cockpit');
    }
  }

  // Local model only. Reuse existing finishes so fittings are merged with
  // the airframe, wheel or pilot they move with.
  private exterior(model:Model,paint:THREE.Material){
    const {trim,alloy,rubber}=this;
    const c=this.cessna,f=this.corsair,m=this.mustang;
    const {x,y,z}=this.eye;
    for(const side of [-1,1]){
      // Headset, chin strap, webbing and buckle. Keep these on the pilot
      // object so changing to first person never puts them across the lens.
      this.rod([x+side*.119,y,z],[x+side*.169,y,z],.067,rubber,this.pilot);
      this.rod([x+side*.165,y,z],[x+side*.18,y,z],.047,trim,this.pilot);
      this.rod([x+side*.139,y-.041,z],[x+side*.063,y-.143,z-.062],.012,rubber,this.pilot);
      this.rod([x+side*.109,y-.12,z+.087],[x+side*.104,.69,z+.15],.031,alloy,this.pilot);
      this.box([.071,.047,.028],[x+side*.104,.71,z+.15],trim,this.pilot);
      if(c){
        // Cabin access tread and its two brackets, sill latch and cowling vents.
        this.box([.18,.027,.45],[side*.747,-.665,.31],trim);
        for(const dz of [-.13,.13]){
          this.rod([side*.424,-.138,.31+dz],[side*.721,-.659,.31+dz],.017,alloy);
        }
        this.box([.026,.034,.16],[side*.566,.523,.254],alloy);
        this.box([.058,.041,.032],[side*.558,.515,.188],trim);
        const intake=this.part(new THREE.SphereGeometry(1,12,6),rubber,[side*.256,.151,-2.51]);
        intake.scale.set(.097,.071,.042);
        this.rod([side*.191,.15,-2.55],[side*.321,.15,-2.55],.009,alloy);
        this.rod([side*.231,-.208,-2.02],[side*.275,-.444,-1.86],.054,trim);
        // Radiused fairing where the strut meets the high wing.
        const fairing=this.part(new THREE.SphereGeometry(1,10,6),paint,[side*3.51,1.205,-.03]);
        fairing.scale.set(.168,.066,.22);
      }else if(m){
        // Individual exhaust lips and soot-dark bores.
        for(let i=0;i<6;i++){
          const a=side*(.478+i*.009),b=-3.013+i*.205;
          this.rod([a,.208,b],[a+side*.024,.205,b+.045],.062,alloy);
          this.rod([a+side*.024,.205,b+.045],[a+side*.027,.205,b+.051],.044,rubber);
        }
        for(let i=1;i<6;i++)this.box([.009,.14,.024],[side*i*.047,-.715,.218],trim);
      }else if(f){
        // Split intake lip, drain and hinge blocks at the gull-wing fold.
        for(const dy of [-.076,.076]){
          this.rod([side*.834,-.282+dy,-1.811],[side*1.71,-.518+dy,-1.811],.015,alloy);
        }
        for(const dz of [-1.24,-.5,.17]){
          this.rod([side*2.014,-.413,dz],[side*2.014,-.413,dz+.162],.041,trim);
          this.rod([side*2.014,-.413,dz+.043],[side*2.014,-.413,dz+.12],.047,alloy);
        }
      }else if(model==='zero'){
        // Paired raised gun trough shoulders on the radial cowl.
        this.rod([side*.279,.717,-3.115],[side*.279,.73,-2.276],.029,paint);
        this.rod([side*.556,.032,-2.18],[side*.71,-.018,-1.847],.071,trim);
        this.rod([side*.71,-.018,-1.847],[side*.719,-.021,-1.815],.052,rubber);
      }else{
        // Radiator cores and outlet shutters below the elliptical wing.
        for(let i=-3;i<=3;i++)this.box([.016,.108,.019],[side*2+i*.066,-.224,-.677],alloy);
        this.box([.607,.025,.303],[side*2,-.331,.608],trim).rotation.x=.17;
        for(let j=0;j<6;j++){
          const b=-2.50+j*.235;
          this.rod([side*.558,.31,b],[side*.564,.308,b+.023],.041,rubber);
        }
      }
    }
    if(c){
      this.rod([0,1.372,.28],[0,1.837,.491],.019,trim);
      this.rod([0,.51,2.261],[0,1.054,2.52],.021,paint);
      this.rod([0,1.054,2.52],[0,1.87,4.71],.005,trim);
    }else if(model==='spitfire'){
      this.rod([0,.638,2.416],[0,1.758,2.643],.025,paint);
      this.rod([0,1.758,2.643],[0,1.732,4.75],.005,trim);
      this.box([.344,.145,.43],[0,-.437,-2.296],paint);
      this.box([.293,.098,.034],[0,-.439,-2.514],rubber);
    }else if(m){
      this.rod([0,1.252,2.653],[0,1.873,4.723],.005,trim);
    }
    // Pitot stalk, polished tip and bracket below the port leading edge.
    const pitot:Record<Model,XYZ>={
      cessna:[-3.9,1.237,-.237],mustang:[-4.43,.063,-1.042],
      corsair:[-5.067,-.113,-.91],zero:[-4.934,.016,-.851],spitfire:[-4.21,.025,-.81]
    };
    const [px,py,pz]=pitot[model];
    this.rod([px,py+.11,pz],[px,py-.144,pz-.07],.025,trim);
    this.rod([px,py-.144,pz-.07],[px,py-.144,pz-.691],.019,alloy);
    this.rod([px,py-.144,pz-.69],[px,py-.144,pz-.83],.011,trim);
  }

  private zeroEngine(color:THREE.Material){
    const cowl=finish(0x1a232c,.43,.33);
    this.part(body([[-3.21,.508,.508,.16],[-3.15,.59,.59,.16],[-3.01,.625,.625,.16],
      [-2.23,.625,.625,.16],[-2.13,.603,.603,.16]]),cowl);
    this.part(new THREE.CircleGeometry(.516,32),this.rubber,[0,.16,-3.21]).rotation.y=Math.PI;
    this.part(new THREE.TorusGeometry(.509,.024,8,36),cowl,[0,.16,-3.21]);
    for(let i=0;i<14;i++){
      const a=tau*i/14,x=Math.cos(a),y=Math.sin(a);
      this.rod([.13*x,.16+.13*y,-3.22],[.45*x,.16+.45*y,-3.22],.061,this.trim);
      this.rod([.17*x,.16+.17*y,-3.28],[.44*x,.16+.44*y,-3.28],.012,this.alloy);
      this.box([.261,.038,.22],[.615*x,.16+.615*y,-2.16],cowl).rotation.z=a-Math.PI/2;
      if(y<.4)this.rod([.58*x,.16+.58*y,-2.1],[.641*x,.16+.641*y,-1.9],.046,this.trim);
    }
    this.rod([0,.16,-3.45],[0,.16,-3.2],.15,this.alloy);
    this.box([.32,.127,.47],[0,-.448,-2.83],cowl);
    this.box([.25,.086,.02],[0,-.45,-3.07],this.rubber);
    this.rod([0,1.03,2.1],[0,1.85,2.18],.023,color);
    this.rod([0,1.85,2.18],[0,1.73,4.82],.005,this.trim);
    this.rod([0,-.19,3.37],[0,.025,5.11],.025,this.alloy);
  }

  private part(geo:THREE.BufferGeometry,mat:THREE.Material,pos:XYZ=[0,0,0],group:THREE.Group=this.root) {
    const m = new THREE.Mesh(geo,mat);
    m.position.set(...pos);
    m.castShadow = !mat.transparent;
    m.receiveShadow = true;
    group.add(m);
    return m;
  }
  private box(size:XYZ,pos:XYZ,mat:THREE.Material,group:THREE.Group=this.root) {
    return this.part(new THREE.BoxGeometry(...size),mat,pos,group);
  }
  private rod(a:XYZ,b:XYZ,r:number,mat:THREE.Material,group:THREE.Group=this.root) {
    const length = vec(...b).sub(vec(...a));
    const mesh = this.part(new THREE.CylinderGeometry(r,r,length.length(),10),mat,[0,0,0],group);
    mesh.position.copy(vec(...a)).lerp(vec(...b),.5);
    mesh.quaternion.setFromUnitVectors(vec(0,1,0),length.normalize());
    return mesh;
  }

  // Consolidate repeated static cabin framing and landing gear by material.
  private batch(group:THREE.Group) {
    const sets = new Map<THREE.Material,THREE.Mesh[]>();
    for(const child of group.children) {
      if(!(child instanceof THREE.Mesh) || child.material.transparent || child.scale.x < 0 || child.morphTargetInfluences) continue;
      const list = sets.get(child.material) ?? [];
      list.push(child);
      sets.set(child.material,list);
    }
    for(const [mat,meshes] of sets) {
      if(meshes.length < 2) continue;
      const sources = meshes.map(m=>{
        m.updateMatrix();
        const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        return geo.applyMatrix4(m.matrix);
      });
      const combined = mergeGeometries(sources);
      if(combined) {
        group.remove(...meshes);
        this.part(combined,mat,[0,0,0],group);
      }
      sources.forEach(g=>g.dispose());
    }
  }

  private landingGear(side:number) {
    const c = this.cessna;
    // Preserve the model-space wheel coordinates inside each wing hinge.
    let assembly = this.gear;
    if (!c) {
      const pivot = new THREE.Group();
      if(this.mustang||this.zero)pivot.position.set(side*1.73,-.16,-.89);
      else if(this.corsair)pivot.position.set(side*2.04,-.63,-1.11);
      else pivot.position.set(side*1.41,-.21,-.51);
      this.gear.add(pivot);
      assembly = new THREE.Group();
      assembly.position.copy(pivot.position).negate();
      pivot.add(assembly);
      this.legs.push({pivot, side});
    }
    const wheel = (x:number,z:number,r:number) => {
      const y = -1.5+r;
      const tire = this.part(new THREE.TorusGeometry(r*.685,r*.315,12,24),this.rubber,[x,y,z],assembly);
      tire.rotation.y = Math.PI/2;
      this.rod([x-r*.3,y,z],[x+r*.3,y,z],r*.46,this.alloy,assembly);
      this.rod([x-r*.33,y,z],[x+r*.33,y,z],r*.23,this.trim,assembly);
      if(this.dash && x!==0){
        const outer=x+side*r*.32;
        for(let i=0;i<6;i++){
          const angle=tau*i/6;
          this.box([.018,.021,.021],[outer,y+r*.344*Math.cos(angle),z+r*.344*Math.sin(angle)],this.trim,assembly);
        }
        this.rod([outer,y,z],[outer+side*.023,y,z],r*.131,this.alloy,assembly);
      }
    };
    const tailWheel=(z:number,r:number)=>{
      const pivot=this.tailPivot=new THREE.Group();
      pivot.position.set(0,0,z-.1);
      this.gear.add(pivot);
      assembly=new THREE.Group();
      assembly.position.copy(pivot.position).negate();
      pivot.add(assembly);
      wheel(0,z,r);
      for(const s of [-1,1]){
        this.rod([s*.12,0,z-.24],[0,-.84,z-.08],.036,this.trim,assembly);
        this.rod([0,-1.08,z-.06],[s*r*.32,-1.5+r,z],.025,this.trim,assembly);
      }
      this.rod([0,.05,z-.1],[0,-.85,z-.08],.061,this.trim,assembly);
      this.rod([0,-.82,z-.08],[0,-1.12,z-.06],.043,this.alloy,assembly);
      this.batch(assembly);
    };
    if(this.mustang||this.zero){
      const x=side*1.73;
      wheel(x,-.92,.305);
      this.rod([x,-1.19,-.92],[x,-.13,-.89],.06,this.alloy,assembly);
      this.rod([x,-.89,-.92],[x-side*.36,-.18,-.86],.034,this.trim,assembly);
      this.box([.052,.86,.426],[x+side*.15,-.62,-.91],this.alloy,assembly);
      this.batch(assembly);
      if(side<0)tailWheel(4.41,.14);
      return;
    }
    if(this.corsair){
      const x=side*2.04;
      wheel(x,-1.16,.325);
      this.rod([x,-1.2,-1.16],[x,-.56,-1.11],.069,this.alloy,assembly);
      this.rod([x,-1.08,-1.15],[x,-.64,-.65],.032,this.trim,assembly);
      this.box([.045,.46,.49],[x+side*.18,-.86,-1.12],this.trim,assembly);
      this.batch(assembly);
      if(side<0)tailWheel(4.96,.16);
      return;
    }
    const x = (c?1.22:.95)*side, z = c?.62:-.92;
    wheel(x,z,c?.29:.33);
    this.rod([x,-1.2,z],[side*(c?.39:1.41),-.21,c?.3:-.51],.058,this.alloy,assembly);
    if(!c) {
      const door = this.box([.066,.89,.39],[x+side*.25,-.78,-.72],this.trim,assembly);
      door.rotation.z = -side*.41;
      door.rotation.x = .38;
      this.batch(assembly);
      assembly = this.gear; // fixed tail wheel
    }
    if(side<0) {
      if(c) {
        wheel(0,-1.89,.235);
        this.rod([0,-.19,-1.72],[0,-1.2,-1.89],.064,this.alloy,this.gear);
        for(const s of [-1,1]) this.rod([0,-.99,-1.89],[s*.078,-1.28,-1.89],.024,this.trim,this.gear);
      } else {
        wheel(0,4.28,.165);
        this.rod([0,0,4.21],[0,-1.34,4.28],.046,this.trim,this.gear);
      }
    }
  }

  // The cabin is already merged by material. Bake the dark sill, recessed
  // joints and exposed bevels into the one frame batch, away from the skin.
  private shadeCanopy(paint:THREE.MeshStandardMaterial){
    for(const mesh of this.cabin.children){
      if(!(mesh instanceof THREE.Mesh) || mesh.material!==paint)continue;
      const {position,normal}=mesh.geometry.attributes;
      const rgb=new Float32Array(position.count*3);
      for(let i=0;i<position.count;i++){
        const height=THREE.MathUtils.smoothstep(position.getY(i),.65,1.19);
        const exposed=.72+.4*height+.18*normal.getY(i)+.12*normal.getZ(i);
        const radius=Math.hypot(position.getX(i),(position.getY(i)-.63)/1.34);
        const onBow=Math.abs(position.getZ(i)-.68)<.024 && Math.abs(radius-.482)<.024;
        const bevel=onBow?THREE.MathUtils.smoothstep(radius,.48,.502):0;
        const tone=exposed*(onBow && radius<.47 ? .64 : 1);
        rgb[i*3]=tone+.52*bevel;
        rgb[i*3+1]=tone+.46*bevel;
        rgb[i*3+2]=tone+.34*bevel;
      }
      mesh.geometry.setAttribute('color',new THREE.BufferAttribute(rgb,3));
      mesh.material=paint.clone();
      mesh.material.vertexColors=true;
    }
  }

  private buildCabin(paint:THREE.Material,glass:THREE.Material) {
    const c = this.cessna;
    const dashZ = c ? -.92 : .46;
    const dashY = c ? .623 : .72;
    const width = c ? 1.02 : .88;
    const height = width/3;
    const cabin = this.cabin;
    // Closed canopy for the external model. Clear sightline from the pilot seat.
    const shell = c ? new THREE.BoxGeometry(1.09,.7,1.99) :
      new THREE.SphereGeometry(1,24,14,0,tau,0,Math.PI/2);
    const canopy = this.part(shell,glass,[0,c?.86:.61,c?.19:1.25],this.pilot);
    if (!c) canopy.scale.set(.50,.72,1.22);
    const upholstery = finish(c?0x825c43:0x4d4230,0.04,.82);
    const cap = finish(0x584b38,.14,.78);
    for (const s of [-1,1]) {
      if(c) {
        this.rod([s*.54,.51,-1.02],[s*.52,1.24,-.58],.035,paint,cabin);
        this.rod([s*.56,1.23,-.59],[s*.56,1.24,1.28],.035,paint,cabin);
        this.rod([s*.54,.47,1.46],[s*.52,1.24,1.01],.044,paint,cabin);
        this.box([.079,.79,.083],[s*.55,.87,.44],paint,cabin);
        this.box([.074,.064,2.44],[s*.543,.516,.18],this.trim,cabin);
        this.box([.4,.59,.115],[s*.251,.61,.44],upholstery,cabin);
        this.box([.28,.18,.116],[s*.251,.93,.44],upholstery,cabin);
      } else {
        // Land each brace on the front bow, inside its silhouette.
        const foot:XYZ=[s*.451,.64,.21], head:XYZ=[s*.334,1.095,.68];
        this.rod(foot,head,.024,paint,cabin);
        if(this.dash){
          const along=(t:number):XYZ=>vec(...foot).lerp(vec(...head),t).toArray();
          const pit=this.cockpitGroup;
          this.rod(along(.51),along(.61),.030,this.trim,pit);
          this.rod(along(.60),along(.614),.0305,this.alloy,pit);
          this.rod(along(.84),along(.96),.028,this.trim,pit);
          this.rod(along(.84),along(.854),.0285,this.alloy,pit);
        }
        this.rod([s*.456,.624,.18],[s*.434,.63,2.34],.038,this.trim,cabin);
      }
    }
    if(!c) {
      for(const z of this.mustang?[.68]:[.68,1.65,2.12]) {
        const close=z===.68 && this.dash;
        const band=new THREE.TorusGeometry(.482,.022,close?12:8,close?36:28,Math.PI);
        if(close){
          // A flattened mounting face with rolled edges for the windscreen.
          const p=band.attributes.position;
          for(let i=0;i<p.count;i++)if(p.getZ(i)>0)p.setZ(i,Math.min(.0195,p.getZ(i)*1.55));
          band.computeVertexNormals();
        }
        const hoop = this.part(band,paint,[0,.63,z],cabin);
        hoop.scale.y = z === 2.12 ? .92 : 1.34;
      }
      this.box([.47,.58,.118],[0,.68,1.6],upholstery,cabin);
    }
    const jacket = this.part(new THREE.SphereGeometry(.245,16,10),cap,[this.eye.x,.651,this.eye.z],this.pilot);
    jacket.scale.set(.88,1.35,.67);
    const helmet = this.part(new THREE.SphereGeometry(.149,18,12),upholstery,[this.eye.x,this.eye.y,this.eye.z],this.pilot);
    helmet.scale.y = 1.11;
    this.box([.244,.063,.119],[this.eye.x,this.eye.y+.014,this.eye.z-.078],this.rubber,this.pilot);
    // The cockpit panel is wider than the tapered front of the Corsair's
    // windscreen. Use a rounded shroud under the glass for the exterior.
    const panel=this.corsair && this.dash ? this.cockpitGroup : cabin;
    if(panel!==cabin){
      this.part(new THREE.SphereGeometry(1,20,8,0,tau,0,Math.PI/2),
        this.rubber,[0,.61,.49],this.pilot).scale.set(.305,.262,.306);
    }
    this.box([width+.055,.47,.12],[0,dashY-.04,dashZ-.078],this.trim,panel);
    this.box([width+.047,.038,.181],[0,dashY+height/2+.019,dashZ-.042],this.rubber,panel);
    if(!this.dash)return;
    const pit=this.cockpitGroup;
    this.part(new THREE.PlaneGeometry(width,height),
      new THREE.MeshBasicMaterial({map:this.dash.texture,toneMapped:false}),[0,dashY,dashZ],pit);
    this.buildPanelTrim(width,height,dashY,dashZ);
    // Cover the flattened fuselage skin up to the seat backs. Reuse the
    // existing cockpit batches so a different exterior paint never shows here.
    const floorY=c?.424:.484, floorDepth=c?1.24:1.04;
    this.box([width,.022,floorDepth],[0,floorY-.011,dashZ-.021+floorDepth/2],this.rubber,pit);
    for(const side of [-1,1]){
      const x=side*(width/2-.031);
      this.box([.036,.084,floorDepth],[x,floorY+.031,dashZ-.021+floorDepth/2],this.trim,pit);
      this.box([.11,.005,.32],[this.eye.x+side*.118,floorY+.002,dashZ+.273],this.trim,pit);
    }
    const yokeY=c?.472:.594;
    this.yoke.position.set(this.eye.x,yokeY,dashZ+.23);
    pit.add(this.yoke);
    if(c) {
      // Sliding column. Its forward end stays inside the instrument panel.
      this.rod([0,0,-.28],[0,0,0],.016,this.alloy,this.yoke);
      this.rod([this.eye.x,yokeY,dashZ-.022],[this.eye.x,yokeY,dashZ+.063],.022,this.trim,pit);
      this.rod([this.eye.x,yokeY,dashZ+.055],[this.eye.x,yokeY,dashZ+.066],.025,this.rubber,pit);
      this.rod([-.125,0,0],[.125,0,0],.014,this.alloy,this.yoke);
      for(const side of [-1,1]) this.rod([side*.121,-.025,0],[side*.135,.092,0],.018,this.rubber,this.yoke);
    } else {
      if(!this.mustang && !this.corsair && !this.zero){
        this.part(new THREE.TorusGeometry(.078,.013,8,24),this.rubber,[0,0,0],this.yoke);
        this.rod([-.06,0,0],[.06,0,0],.012,this.trim,this.yoke);
        this.rod([.047,-.054,.012],[.058,.047,.012],.006,this.alloy,this.yoke);
      }else if(this.zero){
        this.rod([0,-.06,0],[0,.064,-.012],.018,this.trim,this.yoke);
        this.part(new THREE.SphereGeometry(.032,12,8),this.rubber,[0,.053,-.012],this.yoke);
        this.rod([-.029,.016,0],[-.029,.06,-.01],.006,this.alloy,this.yoke);
      }else{
        this.rod([0,-.06,0],[0,.077,-.016],.026,this.rubber,this.yoke);
        for(let i=-2;i<4;i++)
          this.rod([0,i*.014,-.007],[0,i*.014+.005,-.007],.027,this.trim,this.yoke);
        if(this.mustang){
          this.box([.085,.038,.045],[-.009,.054,-.011],this.trim,this.yoke);
          this.rod([-.036,.054,.009],[-.036,.054,.017],.011,this.alloy,this.yoke);
        }else{
          this.rod([-.036,.055,-.01],[.036,.055,-.01],.019,this.trim,this.yoke);
        }
      }
      this.box([.042,.022,.039],[0,.077,-.014],finish(0xb5311e),this.yoke);
      this.rod([0,0,0],[0,-.104,0],.018,this.trim,this.yoke);
    }
    this.part(new THREE.SphereGeometry(.027,10,8),this.alloy,[0,0,.01],this.yoke);
    if(!c){
      // Pivot at the floor bearing rather than twisting the grip in place.
      for(const part of this.yoke.children)part.position.y+=.104;
      this.yoke.position.y-=.104;
      this.box([.126,.012,.124],[this.eye.x,floorY+.005,dashZ+.23],this.trim,pit);
      this.part(new THREE.CylinderGeometry(.032,.055,.032,12),this.rubber,
        [this.eye.x,this.yoke.position.y,dashZ+.23],pit);
    }
    for(const side of [-1,1]){
      const pedal=new THREE.Group();
      const x=this.eye.x+side*.118, axleY=floorY+.013, axleZ=dashZ+.125;
      pedal.position.set(x,axleY,axleZ);
      this.box([.096,.014,.042],[x,floorY+.006,axleZ],this.rubber,pit);
      this.rod([x-.045,axleY,axleZ],[x+.045,axleY,axleZ],.009,this.alloy,pit);
      pit.add(pedal);
      this.pedals.push(pedal);
      this.box([.078,.057,.011],[0,.041,0],this.trim,pedal);
      for(let j=0;j<4;j++)this.box([.074,.004,.006],[0,.019+j*.014,.008],this.trim,pedal);
      this.rod([0,-.008,0],[0,.02,0],.01,this.trim,pedal);
      this.batch(pedal);
    }
  }

  private buildProp(paint:THREE.Material) {
    const c = this.cessna;
    this.prop.position.set(0,this.zero||this.corsair?.16:c?.15:.22,this.mustang?-3.875:this.zero?-3.44:this.corsair?-3.88:c?-2.58:-3.48);
    const spinner = this.part(body([[-.47,.007, .007,0],[-.36,.153,.153,0],[-.15,.242,.242,0],
      [.075,.286,.286,0]]),paint,[0,0,0],this.prop);
    if(c || this.corsair) spinner.scale.setScalar(.77);
    const radius = this.zero?1.45:this.corsair?1.62:c?.946:1.52;
    const n = this.mustang?4:c ? 2 : 3;
    if(this.dash){
      this.part(propellerBlades(radius,n),new THREE.MeshStandardMaterial({
        vertexColors:true,roughness:.52,metalness:.28
      }),[0,0,0],this.blades);
    }else{
      const tip = finish(0xe8af38);
      for(let i=0;i<n;i++) {
        const angle = i*tau/n;
        const blade = this.part(new THREE.SphereGeometry(1,12,12),this.rubber,
          [-Math.sin(angle)*radius*.55,Math.cos(angle)*radius*.55,0],this.blades);
        blade.scale.set(.075,radius*.45,.024);
        blade.rotation.z = angle;
        const edge = this.box([.085,.069,.022],[-Math.sin(angle)*(radius-.048),
          Math.cos(angle)*(radius-.048),0],tip,this.blades);
        edge.rotation.z=angle;
      }
    }
    this.blur.map=propellerTexture();
    this.part(new THREE.CircleGeometry(radius,48),this.blur,[0,0,0],this.prop);
  }

  // A single small static face replaces the separate grip material draw.
  // The trainer's frequency windows are decorative, not network controls.
  private equipmentFace(width:number,height:number,pos:XYZ){
    const {texture,ctx:g}=canvasMap(256,64);
    g.fillStyle='#101518';
    g.fillRect(0,0,256,64);
    g.textAlign='center';
    if(this.cessna){
      g.fillStyle='#cad4c8';
      g.font='bold 16px monospace';
      g.fillText('COM',77,19);
      g.fillText('NAV',179,19);
      g.font='bold 26px monospace';
      g.fillStyle='#ffad50';
      g.fillText('122.80',77,47);
      g.fillText('113.60',179,47);
    }else{
      g.fillStyle=this.zero?'#eed99d':'#ebe4c9';
      g.font='bold 34px monospace';
      g.fillText(this.mustang?'K-14':this.corsair?'MK 8':this.zero?'TYPE 98':'MK II',128,39);
      for(let i=0;i<=20;i++)g.fillRect(38+i*9,54-i%2*4,3,7+i%2*4);
    }
    this.part(new THREE.PlaneGeometry(width,height),
      new THREE.MeshBasicMaterial({map:texture,toneMapped:false}),pos,this.cockpitGroup);
  }

  private buildPanelTrim(w:number,h:number,y:number,z:number){
    const pit=this.cockpitGroup,c=this.cessna;
    const apron=finish(c?0xb69673:this.zero?0x346860:this.mustang?0x414b33:this.corsair?0x294751:0x57715f,.32,.54);
    const warning=finish(c?0xd44128:0xf6a72b,.14,.4);
    const grip=this.rubber;
    const edge=w/2;
    const dialY=y+h*.04;
    const rail=y+h*.5;
    const stripY=y-h*.39;
    // The five dial centres and scale match the 3:1 FlightPanel artwork.
    for(let i=-2;i<=2;i++){
      const x=i*w/5;
      this.part(new THREE.TorusGeometry(h*.28,.005,6,40),this.rubber,[x,dialY,z+.003],pit);
      this.part(new THREE.TorusGeometry(h*.27,.0016,5,40),this.alloy,[x,dialY,z+.007],pit);
      for(const side of [-1,1])for(const top of [-1,1])
        this.part(new THREE.SphereGeometry(.0038,6,4),this.alloy,[x+side*h*.235,dialY+top*h*.226,z+.002],pit);
    }
    // Rolled glare shield, side consoles and the padded canopy sill.
    this.rod([-edge,rail+.016,z+.05],[edge,rail+.016,z+.05],.013,grip,pit);
    if(!c){
      const bow=this.part(new THREE.TorusGeometry(.463,.007,6,36,Math.PI),this.trim,[0,.63,.689],pit);
      bow.scale.y=1.34;
      const lip=this.part(new THREE.TorusGeometry(.496,.0013,4,36,Math.PI),this.alloy,[0,.63,.6994],pit);
      lip.scale.y=1.34;
    }else{
      // Headliner rail joins the windshield pillars above the sun visors.
      this.box([1.04,.052,.072],[0,1.226,-.582],grip,pit);
    }
    for(const s of [-1,1]){
      this.box([.022,h+.02,.038],[s*(edge+.011),y,z],apron,pit);
      this.box([.085,.138,.53],[s*(edge-.019),y-.145,z+.324],apron,pit);
      this.rod([s*(edge-.007),y-.065,z+.044],[s*(edge-.007),y-.065,z+.60],.018,grip,pit);
      for(let i=0;i<4;i++){
        this.part(new THREE.SphereGeometry(.0038,6,4),this.alloy,[s*(edge+.011),y-.103+i*.072,z+.018],pit);
      }
      if(!c){
        // Recessed slotted fasteners on the pilot-facing flange.
        for(let j=1;j<=5;j++){
          const a=j*.27;
          const x=s*.482*Math.cos(a),y=.63+.646*Math.sin(a);
          this.part(new THREE.CircleGeometry(.007,10),this.rubber,[x,y,.7005],pit);
          this.part(new THREE.CylinderGeometry(.0047,.0058,.0018,8),this.alloy,[x,y,.7013],pit).rotation.x=Math.PI/2;
          this.box([.007,.0014,.0006],[x,y,.7024],this.trim,pit).rotation.z=s*(a+.26*j);
        }
      }else{
        this.rod([s*.513,.704,-.95],[s*.49,1.20,-.58],.018,grip,pit);
        this.box([.26,.07,.018],[s*.267,1.165,-.573],apron,pit);
        this.rod([s*.142,1.198,-.564],[s*.392,1.198,-.564],.005,this.trim,pit);
        for(const x of [.167,.367]){
          this.box([.018,.02,.016],[s*x,1.204,-.556],this.alloy,pit);
        }
      }
    }
    // Inset switch plates and guarded ignition toggle.
    for(const side of [-1,1]){
      const x=side*w*.292;
      if(c && side===1){
        this.box([.246,.069,.025],[x,stripY,z+.014],this.rubber,pit);
        this.equipmentFace(.234,.061,[x,stripY,z+.027]);
        for(const s of [-1,1]){
          const knob=x+s*.098;
          this.rod([knob,stripY,z+.027],[knob,stripY,z+.034],.018,this.alloy,pit);
          this.rod([knob,stripY,z+.034],[knob,stripY,z+.053],.014,this.trim,pit);
          this.box([.003,.008,.002],[knob,stripY+.007,z+.053],this.alloy,pit);
        }
        continue;
      }
      this.box([w*.212,.054,.009],[x,stripY,z+.005],this.trim,pit);
      for(let i=-2;i<=2;i++){
        const px=x+i*w*.039;
        this.rod([px,stripY,z+.01],[px,stripY,z+.02],.010,this.rubber,pit);
        this.rod([px,stripY,z+.018],[px,stripY+(i===1?-.012:.012),z+.036],.004,
          side===1 && i===2?warning:this.alloy,pit);
      }
    }
    pit.add(this.throttle);
    if(c){
      // The trainer uses push-pull throttle and mixture knobs below the stack.
      this.rod([0,stripY,z],[0,stripY,z+.105],.008,this.alloy,this.throttle);
      this.rod([0,stripY,z+.094],[0,stripY,z+.12],.021,this.rubber,this.throttle);
      this.rod([.072,stripY,z],[.072,stripY,z+.044],.008,this.alloy,pit);
      this.rod([.072,stripY,z+.044],[.072,stripY,z+.066],.019,warning,pit);
    }else{
      // Mechanical power lever and retractable gear status jewel.
      this.throttle.position.set(-w*.443,y-.19,z+.23);
      this.rod([0,0,0],[0,.18,0],.008,this.alloy,this.throttle);
      this.rod([-.032,.18,0],[.032,.18,0],.024,grip,this.throttle);
      this.rod([.027,.18,0],[.034,.18,0],.021,warning,this.throttle);
      this.box([.060,.071,.235],[-w*.443,y-.106,z+.23],this.rubber,pit);
      this.box([.013,.004,.184],[-w*.443,y-.07,z+.23],this.alloy,pit);
      this.rod([w*.14,stripY,z],[w*.14,stripY,z+.016],.015,this.rubber,pit);
      this.rod([w*.14,stripY,z+.016],[w*.14,stripY,z+.019],.010,this.gearLamp,pit);
      // Reflector sight leaves the centre open for the projected weapon cue.
      const half=this.zero?.072:this.corsair?.098:.084;
      const sightZ=z-.017;
      const baseY=rail+.049;
      const width=this.mustang?.202:this.corsair?.228:this.zero?.155:.182;
      this.box([width,.046,.091],[0,baseY,sightZ],this.trim,pit);
      this.equipmentFace(width-.012,.038,[0,baseY,sightZ+.046]);
      for(const s of [-1,1]){
        // Shape the armour edges against the existing bow. Leave the centre
        // clear for the reflector and its projected lead marker.
        const base:XYZ=[s*(this.zero?.236:this.corsair?.329:.277),rail+.028,z+.022];
        const top:XYZ=[s*(this.zero?.207:this.corsair?.307:.254),
          this.zero?1.211:this.corsair?1.11:1.172,.684];
        if(this.zero){
          this.rod(base,top,.009,apron,pit);
          this.rod([s*.223,1.031,.569],[s*.35,1.031,.614],.008,apron,pit);
        }else if(this.corsair){
          this.rod(base,top,.018,apron,pit);
          this.rod([s*.275,rail+.03,z+.025],[s*.321,.989,.582],.013,this.trim,pit);
        }else if(this.mustang){
          this.rod([s*.318,rail+.027,z+.034],[s*.334,1.095,.68],.01,this.alloy,pit);
        }else{
          this.rod(base,top,.014,apron,pit);
          this.rod([s*.271,.963,.532],[s*.368,.963,.544],.009,this.trim,pit);
        }
        const x=s*(width/2-.017);
        const r=this.corsair?.015:this.zero?.007:.01;
        this.rod([x,baseY,sightZ+.046],[x,baseY,sightZ+.061],r,this.alloy,pit);
        this.rod([x,baseY,sightZ+.061],[x,baseY,sightZ+.064],r*.74,this.rubber,pit);
        this.rod([s*half,rail+.047,sightZ],[s*half,1.074,sightZ-.022],.004,this.trim,pit);
        this.rod([s*half,rail+.047,sightZ],[s*half,.966,sightZ-.007],.009,this.alloy,pit);
      }
      const lens=this.part(new THREE.PlaneGeometry(half*2,.153),
        new THREE.MeshBasicMaterial({color:0x91c8ba,transparent:true,opacity:.074,depthWrite:false}),
        [0,.998,sightZ-.011],pit);
      lens.rotation.x=-.15;
      this.rod([-half,1.073,sightZ-.022],[half,1.073,sightZ-.022],.0015,this.alloy,pit);
    }
  }

  /** Show the exterior without stepping the controls or the propeller. */
  beginPhoto():()=>void {
    const cockpit=this.cockpitGroup.visible, pilot=this.pilot.visible, opacity=this.blur.opacity;
    this.cockpitGroup.visible=false;
    this.pilot.visible=true;
    if(cockpit && this.blur.visible)this.blur.opacity=opacity/cockpitPropOpacity;
    return ()=>{
      this.cockpitGroup.visible=cockpit;
      this.pilot.visible=pilot;
      this.blur.opacity=opacity;
    };
  }

  sync(position:THREE.Vector3, quaternion:THREE.Quaternion, dt:number, power:number, running:boolean,
       cockpit:boolean, night:boolean, speed:number, altitude:number, gearExtension:number,
       input?:{aileronDeflection:number,elevatorDeflection:number,rudderDeflection:number,flaps?:number},propFine?:number):void {
    this.root.position.copy(position);
    this.root.quaternion.copy(quaternion);
    this.pilot.visible=!cockpit;
    const entering=cockpit && !this.cockpitGroup.visible;
    this.cockpitGroup.visible=cockpit;
    if(cockpit){
      // Flight dynamics already smooths control travel. Read actual deflection
      // so the stick moves during a ground check and centres during a steady bank.
      if(input && this.dash){
        const {aileronDeflection:roll,elevatorDeflection:pitch,rudderDeflection:yaw}=input;
        if(this.cessna){
          this.yoke.rotation.z=-roll*.38;
          this.yoke.position.z=-.69+pitch*.042;
        }else{
          this.yoke.rotation.set(pitch*.27,0,-roll*.42);
        }
        this.pedals[0].rotation.x=.16+yaw*.42;
        this.pedals[1].rotation.x=.16-yaw*.42;
      }
      if(this.cessna)this.throttle.position.z=-power*.06;
      else{
        this.throttle.rotation.x=.52-power*1.04;
        this.gearLamp.color.setHex(!running?0x211f1d:gearExtension>.99?0x64ed8d:gearExtension<.01?0x24302c:0xffb034);
      }
    }
    this.blades.visible=!running;
    this.blur.visible=running;
    if(running) {
      const rpm=propRpmScale(propFine);
      this.prop.rotation.z += dt*(13+power*27)*rpm;
      this.blur.opacity=(cockpit ? cockpitPropOpacity : 1)*(1-.28*power)*rpm;
    }
    this.beam.intensity=night&&running?3200:0;
    this.glow.color.setHex(night && running ? 0xffefd0 : 0x937568);
    const travel = 1 - gearExtension;
    for (const {pivot, side} of this.legs) {
      if(this.corsair){
        const fold=travel*travel*(3-2*travel);
        pivot.rotation.set(-1.57*fold,side*1.57*fold,0);
      }else pivot.rotation.z = side * (this.zero||this.mustang?-1.57:2.03) * travel * travel * (3 - 2 * travel);
      pivot.visible = gearExtension > .04;
    }
    if(this.tailPivot){
      this.tailPivot.rotation.x=1.57*travel*travel*(3-2*travel);
      this.gear.visible=gearExtension>.04;
    }
    if(this.previousValid && dt>0) {
      const delta = this.rate.copy(this.previous).invert().multiply(quaternion);
      const scale=(delta.w<0?-2:2)/dt;
      const roll=THREE.MathUtils.clamp(delta.z*scale,-1,1);
      const yaw=THREE.MathUtils.clamp(delta.y*scale,-1,1);
      const alpha=1-Math.exp(-10*dt);
      if(!input && cockpit){
        this.yoke.rotation.z += (roll*.38-this.yoke.rotation.z)*alpha;
        this.yoke.rotation.x += (THREE.MathUtils.clamp(delta.x*scale,-1,1)*.28-this.yoke.rotation.x)*alpha;
      }
      if(!input || !this.airfoils.length)this.rudder.rotation.y += (yaw*.48-this.rudder.rotation.y)*alpha;
      if(this.controls.length){
        this.controls[0].rotation.x += (-roll*.37-this.controls[0].rotation.x)*alpha;
        this.controls[1].rotation.x = -this.controls[0].rotation.x;
      }
    }
    if(input && this.airfoils.length){
      const roll=THREE.MathUtils.clamp(input.aileronDeflection,-1,1)*.37;
      const pitch=THREE.MathUtils.clamp(input.elevatorDeflection,-1,1)*.44;
      const flaps=THREE.MathUtils.clamp(input.flaps??0,0,1)*.68;
      // The trailing edge extends aft (+Z). Positive rudder moves it right (+X).
      this.rudder.rotation.y=THREE.MathUtils.clamp(input.rudderDeflection,-1,1)*.46;
      for(const {wing,tail,side} of this.airfoils){
        deflectAirfoil(wing,-side*roll);
        deflectAirfoil(wing,flaps,2);
        deflectAirfoil(tail,-pitch);
      }
    }
    this.previous.copy(quaternion);
    this.previousValid=true;
    this.panelTime+=dt;
    if(cockpit && (entering || this.panelTime>=.06)) {
      this.panelTime=0;
      this.dash?.update(quaternion,power,speed,altitude,night,running,gearExtension);
    }
  }
}
