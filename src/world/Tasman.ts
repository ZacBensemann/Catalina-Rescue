import { SceneryContacts } from './SceneryContacts.ts';
import * as T from 'three';

// Local tangent plane, X east, -Z north. NZMK airfield datum ~11 m ASL.
export const course = -42*Math.PI/180;
export const runwayPosition = (cross:number, along:number, y=11) =>
  new T.Vector3(cross,y,-along).applyAxisAngle(new T.Vector3(0,1,0),course);
export { landmarks } from './landmarks.ts';
let data:Int16Array;
export async function loadTerrain(){
  if(data) return;
  const r=await fetch(new URL('tasman.bin',document.baseURI));
  if(!r.ok)throw Error('Terrain unavailable');
  const buf=await r.arrayBuffer();
  if(buf.byteLength!==601*801*2)throw Error('Invalid elevation grid');
  data=new Int16Array(buf);
}
const c=Math.cos(course),s=Math.sin(course);
export function strip(x:number,z:number){
  const cross=x*c-z*s, along=-x*s-z*c;
  return {cross,along, sealed:Math.abs(cross)<=6 && along>=-420.5 && along<=390.5,
    grass:Math.abs(cross+32)<=15 && Math.abs(along)<366.5};
}

/** One velocity/time uniform shared by every instanced plant on a map.
 * Displace after the instance transform so rotated plants agree on wind direction.
 * Mesh origins stay in scene coordinates. Flex is metres at maximum wind. */
export class FoliageWind {
  private readonly field={value:new T.Vector3()};
  update(x:number,z:number,t:number){
    const scale=1/Math.max(18,Math.hypot(x,z));
    this.field.value.set(x*scale,z*scale,t);
  }
  bind(geo:T.BufferGeometry,mat:T.MeshStandardMaterial,flex:(y:number,z:number)=>number){
    const p=geo.attributes.position;
    const weights=Float32Array.from({length:p.count},(_,i)=>flex(p.getY(i),p.getZ(i)));
    geo.setAttribute('flex',new T.BufferAttribute(weights,1));
    mat.onBeforeCompile=shader=>{
      shader.uniforms.groveWind=this.field;
      shader.vertexShader='uniform vec3 groveWind; attribute float flex;\n'+shader.vertexShader.replace(
        '#include <project_vertex>',T.ShaderChunk.project_vertex.replace(
          'mvPosition = modelViewMatrix * mvPosition;',`
          float phase=dot(mvPosition.xz,vec2(.113,.079));
          float gust=.64+.30*sin(phase-groveWind.z*2.2)+.15*sin(phase*3.7+groveWind.z*4.4);
          mvPosition.xz+=groveWind.xy*flex*gust;
          mvPosition = modelViewMatrix * mvPosition;`));
    };
  }
}

export class Tasman {
  readonly contacts = new SceneryContacts();
  private readonly wind=new FoliageWind();
  private grid=new Float32Array(601*801);
  private lights=new T.Group();
  readonly chart=document.createElement('canvas');
  constructor(scene:T.Scene){
    const chart=this.chart;
    chart.width=601;chart.height=801;
    const ctx=chart.getContext('2d')!;
    const pixels=ctx.createImageData(601,801);
    const colors=new Float32Array(this.grid.length*3);
    const color=new T.Color();
    const shingle=new T.Color(0x998f73),sand=new T.Color(0xe0ce9f);
    const pasture=new T.Color(0xa7a87d),beech=new T.Color(0x315540);
    const tussock=new T.Color(0x93905d),rock=new T.Color(0x787972);
    const fade=T.MathUtils.smoothstep;
    let seed=1408;
    const rand=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
    for(let j=0;j<=800;j++)for(let i=0;i<=600;i++){
      const k=i+j*601,x=i*80-24000,z=j*80-40000;
      const {cross,along}=strip(x,z);
      const feather=Math.max(Math.abs(cross)-210,Math.abs(along)-540);
      const h=this.grid[k]=T.MathUtils.lerp(11,data[k]<=0?-4:data[k],T.MathUtils.smoothstep(feather,0,210));
      // Adjacent 80 m samples distinguish shaded gullies from exposed spurs.
      // Use the same neighbours across tile seams and leave the height grid intact.
      const variation=rand()-.5;
      if(h<3)color.copy(shingle).lerp(sand,fade(h,-3,2));
      else {
        // The source also includes deep bathymetry. Stop shore slopes at sea level.
        const west=i?Math.max(0,data[k-1]):h,east=i<600?Math.max(0,data[k+1]):h;
        const north=j?Math.max(0,data[k-601]):h,south=j<800?Math.max(0,data[k+601]):h;
        const relief=Math.max(Math.abs(east-west),Math.abs(north-south));
        const ridge=T.MathUtils.clamp((4*h-west-east-north-south)/95,-1,1);
        color.copy(pasture).lerp(beech,Math.max(fade(h,35,140),fade(relief,12,52)));
        if(h<9)color.lerp(sand,1-fade(h,2,9));
        if(h>800)color.lerp(tussock,fade(h+ridge*95+variation*100,900,1210));
        if(relief>70)color.lerp(rock,fade(relief,70,155)*.78);
        color.multiplyScalar(1+ridge*.18);
      }
      color.multiplyScalar(.97+variation*.25);
      color.toArray(colors,k*3);
      const p=k*4;
      pixels.data[p]=h<0?24:h<6?202:65+h*.045;
      pixels.data[p+1]=h<0?77:h<6?190:104+h*.04;
      pixels.data[p+2]=h<0?96:h<6?138:77+h*.03;
      pixels.data[p+3]=255;
    }
    ctx.putImageData(pixels,0,0);
    // Orchard blocks and shelterbelts are illustrative. The actual ridgelines
    // and coastline come from the height raster.
    const plots=document.createElement('canvas');
    plots.width=plots.height=1024;
    const pen=plots.getContext('2d')!;
    // One 8 km sheet, centred on Motueka. Vary block widths and let some
    // paddocks span two plots instead of repeating a kilometre-wide grid.
    const orchard=['#46633b','#638144','#576548','#365637'];
    const paddock=['#91994c','#b1a365','#6c914f','#bc854f','#b8bd75','#7a9e62','#c5a967','#845839'];
    pen.fillStyle='#a89d6b';pen.fillRect(0,0,1024,1024);
    for(let x=0;x<1024;){
      const w=19+Math.floor(rand()*33);
      // Neighbouring blocks follow the same drainage line for a few hundred metres.
      const skew=.35*Math.sin(x*.016)+.12*Math.cos(x*.037);
      pen.setTransform(1,skew,0,1,0,-x*skew);
      for(let y=-28;y<1052;){
        const rows=rand()<.36;
        const h=14+Math.floor(rand()*(rows?26:58));
        const palette=rows?orchard:paddock;
        pen.fillStyle=palette[Math.floor(rand()*palette.length)];
        pen.fillRect(x,y,w-.5,h-.5);
        const across=rand()<.5;
        pen.fillStyle=rows?'#c8d58745':'#fff0a518';
        for(let d=2;d<(across?h:w)-2;d+=rows?2.2:6){
          if(across)pen.fillRect(x+2,y+d,w-4,rows ? .95 : 3);
          else pen.fillRect(x+d,y+2,rows ? .95 : 3,h-4);
        }
        // A broken hedgerow, with a gate and a shadow on its shaded side.
        if(rand()<.65){
          pen.fillStyle='#18261765';pen.fillRect(x,y,2.8,h-3);
          for(let d=0;d<h-3;d+=1.3){
            pen.fillStyle=d%3<1?'#36472b':'#1c381f';
            pen.fillRect(x-.4,y+d,.8+rand(),1.7);
          }
        }
        if(rand()<.28){pen.fillStyle='#283d24bc';pen.fillRect(x+2,y,w-5,1.1);}
        y+=h;
      }
      x+=w;
    }
    pen.resetTransform();
    // Willow-lined gravel beds cut across the orchard rows. Keep these
    // shallow drainage features clear of the airstrip and both approaches.
    for(const [width,tint] of [[13,'#23452ab3'],[8,'#aba67a'],[4,'#647d68'],[2,'#356564']] as const){
      pen.lineWidth=width;pen.strokeStyle=tint;pen.beginPath();
      pen.moveTo(0,609);pen.bezierCurveTo(134,605,93,504,211,497);
      pen.bezierCurveTo(314,490,240,372,393,315);
      pen.bezierCurveTo(457,289,410,246,532,198);
      pen.bezierCurveTo(584,166,626,213,699,161);
      pen.bezierCurveTo(731,128,786,165,855,118);
      pen.stroke();
    }
    // Keep the obstacle stream independent of the number of painted fields.
    // This is the original LCG state at the start of the airport build.
    seed=1161528252;
    const map=new T.CanvasTexture(plots);
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.offset.set(.5,.5);map.anisotropy=4;
    const turf=document.createElement('canvas');turf.width=turf.height=512;
    const turfMap=new T.CanvasTexture(turf);
    turfMap.wrapS=turfMap.wrapT=T.RepeatWrapping;turfMap.repeat.set(1,9);
    const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:1,map});
    mat.onBeforeCompile=shader=>{
      shader.uniforms.fieldGrain={value:turfMap};
      shader.vertexShader='varying float farmland;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nfarmland=smoothstep(3.,9.,position.y)*(1.-smoothstep(35.,110.,position.y));');
      // The 8 km farm atlas resolves fields, not grass. Reuse the airport
      // turf at a 40 m scale only on close approaches and crash views.
      shader.fragmentShader='varying float farmland; uniform sampler2D fieldGrain;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
        diffuseColor.rgb *= mix(vec3(1.),texture2D(map,vMapUv).rgb,farmland);
        if(vViewPosition.z<180. && farmland>0.){
          vec3 grain=texture2D(fieldGrain,vMapUv*200.).rgb;
          float nearField=farmland*(1.-smoothstep(45.,180.,vViewPosition.z));
          diffuseColor.rgb *= 1.+(grain-.80)*1.45*nearField;
        }`);
    };
    for(let row=0;row<800;row+=100)for(let col=0;col<600;col+=100){
      const geo=new T.PlaneGeometry(8000,8000,100,100);
      geo.rotateX(-Math.PI/2);
      const tint=new Float32Array(101*101*3);
      for(let j=0;j<=100;j++)for(let i=0;i<=100;i++){
        const k=i+col+(j+row)*601,a=j*101+i;
        geo.attributes.position.setY(a,this.grid[k]);
        tint[a*3]=colors[3*k];tint[a*3+1]=colors[3*k+1];tint[a*3+2]=colors[3*k+2];
      }
      // Omit submerged faces altogether. At long sightlines the depth buffer
      // cannot reliably separate the water surface from a shallow seafloor.
      const faces=geo.index!, visible:number[]=[];
      for(let k=0;k<faces.count;k+=3){
        const a=faces.getX(k), b=faces.getX(k+1), d=faces.getX(k+2);
        const pos=geo.attributes.position;
        if(Math.max(pos.getY(a),pos.getY(b),pos.getY(d))>0)visible.push(a,b,d);
      }
      if(!visible.length){geo.dispose();continue;}
      geo.setIndex(visible);
      geo.setAttribute('color',new T.BufferAttribute(tint,3));
      geo.computeVertexNormals();
      const tile=new T.Mesh(geo,mat);
      tile.position.set(col*80-20000,0,row*80-36000);
      tile.receiveShadow=true;scene.add(tile);
    }
    const airport=new T.Group();
    airport.rotation.y=course;airport.position.y=11;
    scene.add(airport);airport.add(this.lights);
    const box=(w:number,h:number,d:number,x:number,y:number,z:number,tint:number)=>{
      const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color:tint}));
      m.position.set(x,y,z);m.receiveShadow=true;m.castShadow=h>1;airport.add(m);return m;
    };
    const verge=box(145,.04,881,-5,0,0,0x788049);
    const grass=turf.getContext('2d')!;
    grass.fillStyle='#d6d9ce';grass.fillRect(0,0,512,512);
    // A separate stream keeps surface wear independent of obstacle placement.
    let wearSeed=719;
    const wear=()=> (wearSeed=(Math.imul(wearSeed,1664525)+1013904223)>>>0)/4294967296;
    for(let i=0;i<640;i++){
      grass.fillStyle=i%3?'#49582f1f':'#f6c8864a';
      grass.fillRect(wear()*512,wear()*512,3+wear()*13,4+wear()*24);
    }
    for(let i=0;i<24000;i++){
      grass.fillStyle=i%2?'#384b2c78':'#fff2be80';
      grass.fillRect(rand()*512,rand()*512,.5+rand()*2,.6+rand()*6);
    }
    for(let i=0;i<512;i+=64){
      grass.fillStyle='#25302014';grass.fillRect(i,0,32,512);
    }
    verge.material.map=turfMap;
    const grassStrip=box(30,.03,733,-32,.027,0,0x909655);
    grassStrip.material.map=turfMap;
    const apron=box(55,.05,280,43,.023,45,0x888784);
    const slabs=document.createElement('canvas');slabs.width=128;slabs.height=512;
    const concrete=slabs.getContext('2d')!;
    concrete.fillStyle='#737475';concrete.fillRect(0,0,128,512);
    for(let x=0;x<128;x+=16)for(let y=0;y<512;y+=14){
      concrete.fillStyle=['#d0cfbf','#e4e0d3','#c7c9bc','#d9d9cc'][Math.floor(wear()*4)];
      concrete.fillRect(x,y,15.5,13.5);
    }
    // Worn yellow taxi line, pale gravel and grass encroaching from the west.
    concrete.fillStyle='#fab932b5';concrete.fillRect(25,0,.86,512);
    concrete.fillStyle='#beb78b';concrete.fillRect(0,0,4,512);
    for(let y=0;y<512;y++){
      concrete.fillStyle=y%3?'#a4ac55':'#888d46';
      concrete.fillRect(0,y,1+wear()*3,1);
    }
    for(let i=0;i<2800;i++){
      concrete.fillStyle=i%3?'#514e4625':'#fffde92c';
      concrete.fillRect(wear()*128,wear()*512,1,1+wear()*3);
    }
    apron.material.map=new T.CanvasTexture(slabs);
    const canvas=document.createElement('canvas');canvas.width=128;canvas.height=8192;
    const paint=canvas.getContext('2d')!;
    paint.fillStyle='#434448';paint.fillRect(0,0,128,8192);
    for(let i=0;i<70000;i++){
      paint.fillStyle=rand()>.5?'#ffffff11':'#00000017';
      paint.fillRect(rand()*128,rand()*8192,2,4);
    }
    // Irregular aggregate along the seal and rubber at both touchdown zones.
    for(let y=0;y<8192;y+=4){
      paint.fillStyle=y%12?'#928563af':'#756f52b0';
      paint.fillRect(0,y,1+wear()*4,4);
      paint.fillRect(128,y,-1-wear()*4,4);
    }
    paint.fillStyle='#17181b24';
    for(let i=0;i<320;i++){
      const y=410+wear()*1240;
      paint.fillRect(64+(i%2?1:-1)*(8+wear()*14),i%4<2?y:8192-y,1+wear()*2,12+wear()*95);
    }
    paint.fillStyle='#f3f1d9';
    for(let i=350;i<7500;i+=300)paint.fillRect(62,i,4,145);
    for(const end of [0,1]){
      paint.save();
      if(end){paint.translate(128,7890);paint.rotate(Math.PI);}
      for(let j=0;j<6;j++)paint.fillRect(9+j*19,8,13,99);
      paint.font='bold 72px Arial';paint.textAlign='center';
      paint.translate(64,235);paint.rotate(Math.PI);paint.fillText(end?'02':'20',0,0);
      paint.restore();
    }
    const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;
    const asphalt=new T.Mesh(new T.PlaneGeometry(12,811),new T.MeshStandardMaterial({map:tex}));
    asphalt.receiveShadow=true;
    asphalt.rotation.x=-Math.PI/2;asphalt.position.set(0,.069,15);airport.add(asphalt);
    for(let i=0;i<7;i++){
      const z=i*42-118;
      this.contacts.add('Hangar collision', runwayPosition(85,-z,14.65),34,7.3,32,course);
      box(32,7,31,85,3.5,z,i%2?0xc8c7b7:0x868e8c);
      box(34,.55,32,85,7,z,0x606e77);
      box(.4,5,23,68.9,2.6,z,0x323e45);
    }
    // A lightweight windsock anchored on the grass west of the apron.
    box(.17,7,.17,-63,3.5,-102,0xf3efe0);
    this.contacts.add('Windsock strike', runwayPosition(-63,102,14.5),.17,7,.17);
    this.sock.position.set(-63,7,-102);
    for(let i=0;i<5;i++){
      const part=new T.Mesh(new T.CylinderGeometry(.55-.06*i,.49-.06*i,.72,12,1,true),
        new T.MeshStandardMaterial({color:i%2?0xfff4de:0xe54914,side:T.DoubleSide}));
      part.rotation.x=Math.PI/2;part.position.z=-(i+.5)*.72;this.sock.add(part);
    }
    airport.add(this.sock);
    const lamps=new T.InstancedMesh(new T.SphereGeometry(.27,5,4),new T.MeshBasicMaterial({color:0xffe7a1}),54);
    for(let i=0;i<54;i++)lamps.setMatrixAt(i,new T.Matrix4().makeTranslation(i%2?7:-7,.33,Math.floor(i/2)*30-390));
    this.lights.add(lamps);
    const houses=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial(),1800);
    const dummy=new T.Object3D();
    let n=0;
    for(let i=0;i<1800;i++){
      const x=650+Math.floor(rand()*46)*42,z=500-Math.floor(rand()*90)*41;
      const h=this.height(x,z);
      if(h===null || h<2)continue;
      dummy.position.set(x,h+1.9,z);dummy.scale.set(10+rand()*10,4+rand()*3,13+rand()*9);dummy.updateMatrix();
      this.contacts.add('Building collision',dummy.position,dummy.scale.x,dummy.scale.y,dummy.scale.z);
      houses.setMatrixAt(n,dummy.matrix);houses.setColorAt(n++,color.setHex([0xc6c3b5,0x727878,0xab7661,0x999b88][i%4]));
    }
    houses.count=n;scene.add(houses);
    // Single indexed silhouette with layered, uneven branch skirts and dark undersides.
    const pine=new T.BufferGeometry(), branches:number[]=[], shades:number[]=[], faces:number[]=[];
    for(const [layer,[y,r,light]] of [[-.5,.55,.23],[1,.55,.32],[2.5,3.8,.51],[5,3.3,.8],[6.6,3.5,.76],[10,2.2,1.04],[12,0,1.35]].entries()){
      for(let j=0;j<5;j++){
        const angle=j*Math.PI*.4+layer*.14;
        const k=layer*5+j,next=layer*5+(j+1)%5;
        const spread=r*(1+.15*Math.cos(j*3+layer));
        branches.push(spread*Math.sin(angle),y+rand()*r*.55,spread*Math.cos(angle));
        shades.push(light,light,light*.94);
        if(layer>0)faces.push(k-5,next-5,k,k,next-5,next);
      }
    }
    pine.setAttribute('position',new T.Float32BufferAttribute(branches,3));
    pine.setAttribute('color',new T.Float32BufferAttribute(shades,3));
    pine.setIndex(faces);pine.computeVertexNormals();
    const needles=new T.MeshStandardMaterial({vertexColors:true,roughness:.96});
    this.wind.bind(pine,needles,y=>1.65*(y/13)**2);
    const trees=new T.InstancedMesh(pine,needles,8000);
    // Paint the shadow and low scrub into the same texture as the crops.
    // Canvas Y grows southwards. The half-tile UV offset puts NZMK at its centre.
    const patch=document.createElement('canvas');
    patch.width=patch.height=24;
    const ink=patch.getContext('2d')!;
    const shade=ink.createRadialGradient(12,12,0,12,12,12);
    shade.addColorStop(0,'#101d12ec');shade.addColorStop(.5,'#152b17a6');shade.addColorStop(1,'#263c1e00');
    ink.fillStyle=shade;ink.fillRect(0,0,24,24);
    n=0;
    for(let i=0;i<8000;i++){
      // Dense farm shelterbelts frame the field without blocking either approach.
      const belt=i<400;
      const {x,z}=belt?runwayPosition((i%2?1:-1)*(170+rand()*6),Math.floor(i/2)*5-490):
        {x:(rand()-.5)*9000,z:(rand()-.5)*9000};
      const {cross,along}=strip(x,z);
      if(Math.abs(cross)<160 && Math.abs(along)<920)continue;
      const h=this.height(x,z);
      if(!h || h<2)continue;
      dummy.position.set(x,h-.4,z);dummy.rotation.y=rand()*6.28;
      dummy.scale.setScalar(.65+rand()*.8);dummy.updateMatrix();
      trees.setColorAt(n,color.setHex([0x476c39,0x365d39,0x335446,0x5b7033][i%4]));
      const size=dummy.scale.x;
      const u=(x*.128+1536)%1024,v=(z*.128+1536)%1024;
      pen.drawImage(patch,u-1.7*size,v-1.4*size,3.8*size,3.6*size);
      if(!belt && i%3===0){
        pen.drawImage(patch,u-3,v-1,4,3);
        pen.drawImage(patch,u-.8,v-2.5,3,4);
      }
      this.contacts.add('Tree strike',new T.Vector3(x,h+5*size,z),4.2*size,11*size,4.2*size);
      trees.setMatrixAt(n++,dummy.matrix);
    }
    trees.count=n;scene.add(trees);
    // Narrow bands of rough grass between the strips and along the apron.
    const tuft=new T.BufferGeometry(), blades:number[]=[];
    for(let j=0;j<7;j++){
      const a=j*2.4,x=Math.cos(a),z=Math.sin(a);
      blades.push(.19*x-.04*z,0,.19*z+.04*x,.19*x+.04*z,0,.19*z-.04*x,
        .36*x,.18+rand()*.24,.36*z);
    }
    tuft.setAttribute('position',new T.Float32BufferAttribute(blades,3));tuft.computeVertexNormals();
    const straw=new T.MeshStandardMaterial({side:T.DoubleSide,roughness:1});
    this.wind.bind(tuft,straw,y=>y*.83);
    const fringe=new T.InstancedMesh(tuft,straw,4600);
    for(let i=0;i<fringe.count;i++){
      dummy.position.copy(runwayPosition((i%2?1:-1)*(8+rand()*6),rand()*830-415,11.018));
      dummy.rotation.y=rand()*6.28;dummy.scale.setScalar(.48+rand()*.82);dummy.updateMatrix();
      fringe.setMatrixAt(i,dummy.matrix);
      fringe.setColorAt(i,color.setHex(i%4?0x8e993e:0xb6ae61));
    }
    scene.add(fringe);
  }
  private sock=new T.Group();
  update(night:boolean,windX:number,windZ:number,t:number){
    this.wind.update(windX,windZ,t);
    this.lights.visible=night;
    this.sock.rotation.set(-1.45/(1+Math.hypot(windX,windZ)*.45)+Math.sin(t*6)*.04,
      Math.atan2(-windX,-windZ)-course+Math.sin(t*2)*.08,0,'YXZ');
  }
  height(x:number,z:number){
    const u=(x+24000)/80,v=(z+40000)/80;
    if(u<0||u>=600||v<0||v>=800)return null;
    const a=Math.floor(u)+Math.floor(v)*601, f=u%1,g=v%1,h=this.grid;
    const y=f+g<=1?h[a]*(1-f-g)+h[a+1]*f+h[a+601]*g:
      h[a+602]*(f+g-1)+h[a+601]*(1-f)+h[a+1]*(1-g);
    return y>0?y:null;
  }
}
