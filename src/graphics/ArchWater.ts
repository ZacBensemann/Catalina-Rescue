import * as T from 'three';
import type {Passage} from '../game/NatureRoutes.ts';
import {waveSetGLSL} from '../world/WaveSets.ts';

// One atlas for the course. A texel covers 3m of sea, with room for a soft
// shadow beyond the furthest rock on each side of the passage.
const width=272,height=160,scale=3,columns=4;

// Return height before the weather multiplier and the strength of this
// breaking crest. Spray samples this same surface at its launch time.
export const archSurge=waveSetGLSL+`
vec2 archWave(vec2 p,float t){
  float s4=sin(dot(p,vec2(.036,-.028))+t*2.1);
  float c5=cos(dot(p,vec2(-.024,-.031))+t*1.72);
  float h=.90*sin(dot(p,vec2(.017,.008))+t*1.45)
         +.72*cos(dot(p,vec2(-.009,.021))+t*1.18)
         +.48*sin(dot(p,vec2(.013,.013))-t*.92)
         +.22*s4+.18*c5+.10*sin(dot(p,vec2(.052,.015))-t*2.45);
  // Use the view centre for the short-wave fade. The ocean grid centres
  // on the aircraft, which can differ by the chase camera offset.
  vec2 delta=p-cameraPosition.xz;
  float chop=0.;
  if(dot(delta,delta)<310.*310. && cameraPosition.y<180.){
    float weight=(1.-smoothstep(100.,310.,length(delta)))*
                 (1.-smoothstep(85.,180.,cameraPosition.y));
    float p7=dot(p,vec2(.109,.237))-t*1.60+1.45*s4;
    float p8=dot(p,vec2(.308,-.142))+t*1.82+1.27*c5;
    chop=weight*(.25*sin(p7)+.15*cos(p8));
  }
  float strength=waveSet(p.x,p.y,t).x;
  float height=setHeight(h+chop,strength);
  float crest=.5+.26*height+.19*chop+.18*(strength-.5);
  return vec2(height,clamp(crest,0.,1.));
}
float surge(vec2 p,float time){
  return archWave(p,time).y;
}`;

/** Intersect the indexed cliff triangles with sea level, in local metres. */
export function archWaterline(geometry:T.BufferGeometry,segment:(x:number,z:number,u:number,v:number)=>void){
  const pos=geometry.attributes.position,index=geometry.index!;
  const cut=new Float32Array(4);
  function edge(a:number,b:number,n:number){
    const ay=pos.getY(a),by=pos.getY(b);
    if((ay<0)===(by<0))return n;
    const t=ay/(ay-by);
    const at=ay<0?0:2; // ascending crossing first for outward spray
    cut[at]=T.MathUtils.lerp(pos.getX(a),pos.getX(b),t);
    cut[at+1]=T.MathUtils.lerp(pos.getZ(a),pos.getZ(b),t);
    return n+2;
  }
  for(let i=0;i<index.count;i+=3){
    const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
    if(Math.min(pos.getY(a),pos.getY(b),pos.getY(c))>=0)continue;
    let count=edge(a,b,0);
    count=edge(b,c,count);
    if(edge(c,a,count)!==4)continue;
    if(cut[0]!==cut[2]||cut[1]!==cut[3])segment(cut[0],cut[1],cut[2],cut[3]);
  }
}

function waterline(geometry:T.BufferGeometry,dist:Float32Array){
  dist.fill(Infinity);
  archWaterline(geometry,(ax,az,bx,bz)=>{
    const x=width/2-.5+ax/scale,z=height/2-.5+az/scale;
    const u=width/2-.5+bx/scale,v=height/2-.5+bz/scale;
    // The nearest segment wins even where a stack overlaps the main cliff.
    const dx=u-x,dz=v-z;
    const inv=1/Math.max(.00001,dx*dx+dz*dz);
    const x0=Math.max(0,Math.ceil(Math.min(x,u)-10)),x1=Math.min(width-1,Math.max(x,u)+10);
    const z0=Math.max(0,Math.ceil(Math.min(z,v)-10)),z1=Math.min(height-1,Math.max(z,v)+10);
    for(let j=z0;j<=z1;j++)for(let k=x0;k<=x1;k++){
      const f=T.MathUtils.clamp(((k-x)*dx+(j-z)*dz)*inv,0,1);
      const slot=j*width+k;
      dist[slot]=Math.min(dist[slot],(k-x-dx*f)**2+(j-z-dz*f)**2);
    }
  });
}

// Keep the contact sheet above the ocean between grid samples. The delayed
// pulse pushes foam back out after each hit.
const uniforms=`
uniform vec2 uSurf;
varying vec2 vShore;
varying vec2 vPulse;
`;
const swell=`
  #include <begin_vertex>
  float t=uSurf.x;
  vec2 p=position.xz;
  vShore=p;
  vec2 wave=archWave(p,t);
  vPulse=vec2(wave.y,surge(p,t-.83));
  transformed.y=wave.x*uSurf.y+.24+.16*uSurf.y;
`;
const surf=`
  float d=(1.-texture2D(map,vMapUv).a)*30.;
  if(d>29.)discard;
  float t=uSurf.x;
  float energy=clamp(uSurf.y*.64,0.,1.);
  float tide=.5+.5*sin(.173*t+dot(vShore,vec2(.001,.002)));
  float crest=smoothstep(.26,.9,vPulse.x);
  float retreat=smoothstep(.22,.94,vPulse.y);
  // The noise channels span the whole atlas, independent of tile borders.
  // Two scales drift past each other to tear gaps in the receding whitewater.
  vec2 flow=vec2(.86,-.51)*(t+1.7*retreat);
  vec2 coarse=texture2D(map,(vShore+flow)*.00058).rg;
  vec2 fine=texture2D(map,(vShore-flow*.31)*.0023).rg;
  float lace=.48*coarse.x+.30*fine.y+.22*fine.x;
  float depth=d+(coarse.y-.5)*4.+(fine.x-.5)*1.7;
  float width=3.+tide*2.+energy*(3.+crest*9.);
  float froth=1.-smoothstep(width*(.23+.16*crest),width+2.,depth);
  float front=3.+(6.+energy*12.)*retreat;
  float band=1.-smoothstep(.2,2.3+2.*energy,abs(depth-front));
  float frothyEdge=band*retreat*(.45+.55*energy);
  float cells=smoothstep(.21,.64,lace+.23*froth);
  float foam=clamp((froth*(.32+.83*crest)+frothyEdge)*cells,0.,1.)*smoothstep(0.,.42,energy);
  float shadow=.57*pow(max(0.,1.-d/30.),2.);
  vec3 tint=mix(vec3(.004,.043,.062),vec3(.09,.49,.5),froth*.6+frothyEdge*.35);
  diffuseColor=vec4(diffuseColor.rgb*mix(tint,vec3(.89,1.,.98),foam),max(shadow,.88*foam));
`;

/** One sparse grid and a single distance atlas for all the rocky passages. */
export function archWater(gates:Passage[],rocks:T.BufferGeometry[]){
  const w=width*columns,h=height*Math.max(1,Math.ceil(gates.length/columns));
  const data=new Uint8Array(w*h*4),dist=new Float32Array(width*height);
  const positions:number[]=[],uv:number[]=[],indices:number[]=[];
  let seed=7749;
  for(let i=0;i<data.length;i+=4){
    seed=Math.imul(seed,1664525)+1013904223;
    data[i]=seed>>>24;
    data[i+1]=(seed>>>16)&255;
  }
  gates.forEach((g,i)=>{
    waterline(rocks[i],dist);
    const left=(i%columns)*width,top=Math.floor(i/columns)*height;
    for(let j=0;j<dist.length;j++){
      if(dist[j]>=100)continue;
      const x=j%width,z=Math.floor(j/width),d=Math.sqrt(dist[j]);
      const p=((top+z)*w+left+x)*4;
      data[p+3]=255*(1-d/10);
    }
    const step=4,cols=width/step+1;
    const first=positions.length/3;
    for(let t=0;t<=height;t+=step)for(let s=0;s<=width;s+=step){
      const x=(s-width/2)*scale,z=(t-height/2)*scale;
      positions.push(g.x+x*g.nz+z*g.nx,0,g.z-x*g.nx+z*g.nz);
      uv.push((left+s)/w,(top+t)/h);
      if(!s||!t)continue;
      // Skip cells over open water and inside the solid rock.
      let empty=true;
      for(let y=t-step;y<t&&empty;y++)for(let x=s-step;x<s;x++){
        if(dist[y*width+x]<100){empty=false;break;}
      }
      if(empty)continue;
      const a=first+(t/step-1)*cols+s/step-1;
      indices.push(a,a+cols,a+cols+1,a,a+cols+1,a+1);
    }
  });
  const map=new T.DataTexture(data,w,h);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=map.minFilter=T.LinearFilter;
  map.needsUpdate=true;
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  const material=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,alphaTest:.005});
  const state=new T.Vector2(0,1);
  material.onBeforeCompile=shader=>{
    shader.uniforms.uSurf={value:state};
    shader.vertexShader=uniforms+archSurge+'\n'+shader.vertexShader.replace('#include <begin_vertex>',swell);
    shader.fragmentShader=uniforms+shader.fragmentShader.replace('#include <map_fragment>',surf);
  };
  material.customProgramCacheKey=()=> 'arch-surf';
  const mesh=Object.assign(new T.Mesh(geo,material),{state});
  mesh.name='Canyon tidal wash';
  return mesh;
}

export function updateArchWater(mesh:ReturnType<typeof archWater>,time:number,seaState:number,daylight=1){
  mesh.state.set(time,T.MathUtils.clamp(seaState,0,3));
  mesh.material.color.setScalar(.055+.945*daylight);
}
