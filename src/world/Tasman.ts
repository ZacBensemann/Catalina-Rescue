import {districtCanvas,tasmanSurface} from '../graphics/TasmanSurface.ts';
import {paintMotuekaTown} from '../graphics/MotuekaTown.ts';
import {prepareTasmanCoast} from '../graphics/TasmanCoast.ts';
import {coastalHeights} from './CoastalHeights.ts';
import {paintTasmanFields} from '../graphics/TasmanFields.ts';
import {createAirfieldBuildings} from '../graphics/AirfieldBuildings.ts';
import {paintTurf,createApronTexture,createRunwayTexture} from '../graphics/RunwayPaint.ts';
import {createAirfieldVerge} from '../graphics/AirfieldVerge.ts';
import {createTasmanHomes,siteTasmanHomes} from '../graphics/TasmanHomes.ts';
import {tasmanGroves,tasmanPine,tasmanTreeColor} from '../graphics/TasmanTrees.ts';
import { createRunwayLights } from '../graphics/RunwayLights.ts';
import { tasmanWindows } from '../graphics/TasmanWindows.ts';
import { SceneryContacts } from './SceneryContacts.ts';
import { TasmanActivity } from './TasmanActivity.ts';
import * as T from 'three';

// Local tangent plane, X east, -Z north. NZMK airfield datum ~11 m ASL.
export const course = -42*Math.PI/180;
export const runwayPosition = (cross:number, along:number, y=11) =>
  new T.Vector3(cross,y,-along).applyAxisAngle(new T.Vector3(0,1,0),course);
export { landmarks } from './landmarks.ts';
let data:Int16Array;
let fetching:Promise<void>|undefined;
export const terrainReady=()=>!!data;
export function loadTerrain(){
  if(data)return Promise.resolve();
  return fetching??=downloadTerrain().finally(()=>{fetching=undefined;});
}
async function downloadTerrain(){
  const r=await fetch(new URL('tasman.bin',document.baseURI));
  if(!r.ok)throw Error('Terrain unavailable');
  const buf=await r.arrayBuffer();
  if(buf.byteLength!==601*801*2)throw Error('Invalid elevation grid');
  const grid=coastalHeights(new Int16Array(buf),601);
  prepareTasmanCoast(grid);
  data=grid;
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
  constructor(scene:T.Scene,detailed=false){
    const chart=this.chart;
    chart.width=601;chart.height=801;
    const ctx=chart.getContext('2d')!;
    const pixels=ctx.createImageData(601,801);
    const colors=new Float32Array(this.grid.length*3);
    const color=new T.Color();
    const shingle=new T.Color(0x998f73),sand=new T.Color(0xe0ce9f);
    const pasture=new T.Color(0xabb786),beech=new T.Color(0x294d39);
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
      const west=i?Math.max(0,data[k-1]):Math.max(0,h),east=i<600?Math.max(0,data[k+1]):Math.max(0,h);
      const north=j?Math.max(0,data[k-601]):Math.max(0,h),south=j<800?Math.max(0,data[k+601]):Math.max(0,h);
      if(h<=0)color.copy(shingle);
      else {
        // The source also includes deep bathymetry. Stop shore slopes at sea level.
        const relief=Math.max(Math.abs(east-west),Math.abs(north-south));
        const ridge=T.MathUtils.clamp((4*h-west-east-north-south)/95,-1,1);
        color.copy(pasture).lerp(beech,Math.max(fade(h,35,140),fade(relief,12,52)));
        // Most of Motueka is on low alluvial land. Only exposed shore samples
        // get the pale sand tint, preserving the grass in the inland valley.
        if(h<9 && Math.min(west,east,north,south)===0)color.lerp(sand,1-fade(h,2,9));
        if(h>800)color.lerp(tussock,fade(h+ridge*95+variation*100,900,1210));
        if(relief>70)color.lerp(rock,fade(relief,70,155)*.78);
        color.multiplyScalar(1+ridge*.18);
      }
      color.multiplyScalar(.97+variation*.25);
      color.toArray(colors,k*3);
      const p=k*4;
      // The navigation chart shares the terrain grid. Northwest illumination
      // separates ridges from valleys without obscuring the white place names.
      const shade=T.MathUtils.clamp((east+south-west-north)*.29,-36,31);
      const fringe=h<0 && Math.max(west,east,north,south)>0;
      const beach=h>0 && h<9 && Math.min(west,east,north,south)===0;
      const rise=fade(h,0,1400);
      pixels.data[p]=h<0?(fringe?35:22):beach?197:68+rise*86+shade;
      pixels.data[p+1]=h<0?(fringe?113:74):beach?178:109+rise*25+shade;
      pixels.data[p+2]=h<0?(fringe?124:96):beach?123:78+rise*22+shade;
      pixels.data[p+3]=255;
    }
    ctx.putImageData(pixels,0,0);
    // Orchard blocks and shelterbelts are illustrative. The actual ridgelines
    // and coastline come from the height raster.
    const plots=document.createElement('canvas');
    plots.width=plots.height=detailed?2048:1024;
    const pen=plots.getContext('2d')!;
    if(detailed)pen.scale(2,2);
    const hedges:[number,number,number][]=[];
    paintTasmanFields(pen,(x,start,end)=>hedges.push([x,start,end]));
    // Keep the obstacle stream independent of the number of painted fields.
    // This is the original LCG state at the start of the airport build.
    seed=1161528252;
    const map=new T.CanvasTexture(plots);
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.offset.set(.5,.5);map.anisotropy=4;
    const turf=document.createElement('canvas');turf.width=turf.height=512;
    const turfMap=new T.CanvasTexture(turf);
    turfMap.wrapS=turfMap.wrapT=T.RepeatWrapping;turfMap.repeat.set(1,9);
    const district=districtCanvas(detailed);
    const mat=tasmanSurface(map,turfMap,district.sheet);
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
      // Shared edge vertices must use the same neighbours on both tiles.
      const normals=geo.attributes.normal;
      const slope=new T.Vector3();
      for(let j=0;j<=100;j++)for(let i=0;i<=100;i++){
        const x=col+i,z=row+j,k=x+z*601;
        slope.set(this.grid[x?k-1:k]-this.grid[x<600?k+1:k],160,
          this.grid[z?k-601:k]-this.grid[z<800?k+601:k]).normalize();
        normals.setXYZ(j*101+i,slope.x,slope.y,slope.z);
      }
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
    // A separate stream keeps surface wear independent of obstacle placement.
    let wearSeed=719;
    const wear=()=> (wearSeed=(Math.imul(wearSeed,1664525)+1013904223)>>>0)/4294967296;
    paintTurf(turf,rand,wear);
    verge.material.map=turfMap;
    const grassStrip=box(30,.03,733,-32,.027,0,0x909655);
    grassStrip.material.map=turfMap;
    const apron=box(55,.05,280,43,.023,45,0x888784);
    apron.material.map=createApronTexture(wear);
    const tex=createRunwayTexture(rand,wear);
    const asphalt=new T.Mesh(new T.PlaneGeometry(12,811),new T.MeshStandardMaterial({map:tex}));
    asphalt.receiveShadow=true;
    asphalt.rotation.x=-Math.PI/2;asphalt.position.set(0,.069,15);airport.add(asphalt);
    for(let i=0;i<7;i++){
      const z=i*42-118;
      this.contacts.add('Hangar collision', runwayPosition(85,-z,14.65),34,7.3,32,course);
    }
    airport.add(createAirfieldBuildings());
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
    this.lights.add(createRunwayLights());
    const houses=createTasmanHomes();
    const dummy=new T.Object3D();
    let n=0;
    for(let i=0;i<1800;i++){
      const x=650+Math.floor(rand()*46)*42,z=500-Math.floor(rand()*90)*41;
      const h=this.height(x,z);
      if(h===null || h<2)continue;
      dummy.position.set(x,h+1.9,z);dummy.scale.set(10+rand()*10,4+rand()*3,13+rand()*9);dummy.updateMatrix();
      houses.setMatrixAt(n,dummy.matrix);houses.setColorAt(n++,color.setHex([0xc6c3b5,0x727878,0xab7661,0x999b88][i%4]));
    }
    houses.count=n;scene.add(houses);
    // Single indexed silhouette with layered, uneven branch skirts and dark undersides.
    const pine=tasmanPine(rand);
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
      trees.setColorAt(n,tasmanTreeColor(i,color));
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
    const scrub=tasmanGroves(trees,hedges,(x,z)=>this.height(x,z),strip);
    this.wind.bind(scrub.geometry,scrub.material,y=>.24*Math.max(0,y)**2);
    scene.add(scrub);
    siteTasmanHomes(houses,trees,(x,z)=>this.height(x,z),strip,this.contacts);
    paintMotuekaTown(district.pen,houses);
    // One chart pixel spans 80 m. Use the district sheet as a settlement tint.
    ctx.save();
    ctx.globalAlpha=.52;
    ctx.drawImage(district.sheet,308,458,25,50);
    ctx.restore();
    this.lights.add(tasmanWindows(houses,(x,z)=>this.height(x,z),runwayPosition));
    scene.add(createAirfieldVerge(this.wind,runwayPosition));
    this.activity=new TasmanActivity(airport,scene,trees,(x,z)=>this.height(x,z),course);
  }
  private readonly activity:TasmanActivity;
  private sock=new T.Group();
  update(night:boolean,windX:number,windZ:number,t:number,pilot?:T.Vector3){
    this.activity.update(t,night,pilot);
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
