import * as T from 'three';
import {hasHaweaVertex} from '../world/WanakaGrid.ts';

const width=601,step=80,level=65;

// Clip each marked DEM triangle to the lake plane. The 61 m bed also
// occurs in dry valleys, so never infer lake membership from height.
function surface(grid:Float32Array){
  let west=600,east=0,north=800,south=0;
  for(let k=0;k<grid.length;k++)if(hasHaweaVertex(grid,k)){
    const i=k%width,j=Math.floor(k/width);
    west=Math.min(west,i);east=Math.max(east,i);
    north=Math.min(north,j);south=Math.max(south,j);
  }
  if(east<west)return;
  west=Math.max(0,west-1);east=Math.min(600,east+1);
  north=Math.max(0,north-1);south=Math.min(800,south+1);
  // A short distance field gives broad turquoise shallows even where
  // the entire submerged bed is represented by one constant elevation.
  const start=north*width+west,end=south*width+east;
  const shore=new Uint8Array(end-start+1);
  for(let j=north;j<=south;j++)for(let i=west;i<=east;i++){
    const k=j*width+i-start;
    if(hasHaweaVertex(grid,k+start))shore[k]=1+Math.min(8,shore[k-1]??8,shore[k-width]??8);
  }
  for(let j=south;j>=north;j--)for(let i=east;i>=west;i--){
    const k=j*width+i-start;
    if(shore[k])shore[k]=Math.min(shore[k],1+(shore[k+1]??8),1+(shore[k+width]??8));
  }
  const position:number[]=[],depth:number[]=[],faces:number[]=[];
  const vertices=new Uint32Array(shore.length);
  function point(k:number){
    const slot=k-start;
    if(vertices[slot])return vertices[slot]-1;
    position.push(k%width*step-24000,level,Math.floor(k/width)*step-40000);
    vertices[slot]=depth.push(Math.max(0,shore[slot]-.72));
    return vertices[slot]-1;
  }
  const poly=new Uint32Array(4);
  let count=0;
  function edge(a:number,b:number){
    if(grid[a]<=level)poly[count++]=point(a);
    if((grid[a]<level && grid[b]>level)||(grid[a]>level && grid[b]<level)){
      // Start at the wet endpoint in either winding to avoid hairline gaps.
      if(grid[a]>level){const t=b;b=a;a=t;}
      const u=(level-grid[a])/(grid[b]-grid[a]);
      position.push((a%width+u*(b%width-a%width))*step-24000,level,
        (Math.floor(a/width)+u*(Math.floor(b/width)-Math.floor(a/width)))*step-40000);
      poly[count++]=depth.push(0)-1;
    }
  }
  function triangle(a:number,b:number,c:number){
    if(!(shore[a-start]||shore[b-start]||shore[c-start]))return;
    if(grid[a]<=level && grid[b]<=level && grid[c]<=level){
      faces.push(point(a),point(b),point(c));
      return;
    }
    count=0;
    edge(a,b);edge(b,c);edge(c,a);
    if(count>=3)faces.push(poly[0],poly[1],poly[2]);
    if(count===4)faces.push(poly[0],poly[2],poly[3]);
  }
  for(let j=north;j<south;j++)for(let i=west;i<east;i++){
    const a=j*width+i;
    triangle(a,a+width,a+1);
    triangle(a+width,a+width+1,a+1);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geo.setAttribute('shelf',new T.Float32BufferAttribute(depth,1));
  geo.setIndex(faces);
  return geo;
}

export function createHaweaLake(scene:T.Scene,grid:Float32Array,detailed:boolean){
  const geometry=surface(grid);
  if(!geometry)return ()=>{};
  const sun=scene.getObjectByProperty('type','DirectionalLight') as T.DirectionalLight|undefined;
  const uniforms={
    ...T.UniformsUtils.clone(T.UniformsLib.fog),
    uClock:{value:0},uDay:{value:1},uSun:{value:new T.Vector3(.54,.32,-.78).normalize()},
    uGlint:{value:1}
  };
  const material=new T.ShaderMaterial({
    uniforms,fog:true,
    vertexShader:`
      attribute float shelf;
      varying vec3 vLake;
      #include <fog_pars_vertex>
      void main(){
        vLake=vec3(position.xz,shelf);
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader:`
      uniform float uClock,uDay,uGlint;
      uniform vec3 uSun;
      varying vec3 vLake;
      #include <fog_pars_fragment>
      void main(){
        vec2 p=vLake.xy;
        vec3 view=normalize(cameraPosition-vec3(p.x,65.,p.y));
        // The oblique footprint grows quickly when skimming the lake.
        // Fade unresolved ripples before they shimmer at subpixel scales.
        float footprint=length(fwidth(p));
        float t=uClock;
        vec2 q=mat2(.8,.6,-.6,.8)*p;
        float plume=sin(.0023*q.x+.0028*q.y+.95*sin(q.y*.009));
        float shelf=smoothstep(.0,3.9,vLake.z*(1.+.18*plume));
        float bank=1.-smoothstep(.0,.31,vLake.z);
        // Bend the swell along two wind directions to keep the distant
        // reflection from resolving into straight, evenly spaced stripes.
        vec2 drift=sin(vec2(.017*q.x+.008*q.y,.013*q.y-.005*q.x)+plume);
        vec2 broad=sin(vec2(.031*q.y,.021*q.x)+vec2(.47,-.32)*t+3.4*drift);
        broad=.54*broad+.46*sin(vec2(.063*q.y-.034*q.x,.052*q.x+.029*q.y)+2.7*broad-.68*t);
        vec2 ripple=.022*broad*(1.-smoothstep(8.,50.,footprint));
        vec2 chop=sin(vec2(.77*q.y+.33*q.x,.35*q.y-.57*q.x)+broad*3.+vec2(2.2,-1.85)*t);
        ripple+=.047*chop*(1.-smoothstep(.55,4.,footprint));
        ${detailed?`
        if(footprint<.84){
          vec2 cap=sin(vec2(5.23*q.y+.79*q.x,3.42*q.x-2.61*q.y)+chop*2.8+vec2(-5.,3.6)*t);
          ripple+=.035*cap*(1.-smoothstep(.085,.84,footprint));
        }
        `:''}
        vec3 normal=normalize(vec3(ripple.x,1.,ripple.y));
        vec3 sky=reflect(-view,normal);
        float fresnel=pow(1.-clamp(dot(normal,view),0.,1.),4.);
        vec3 lake=mix(vec3(.032,.326,.287),vec3(.006,.095,.149),shelf);
        lake*=1.+.067*plume+.024*broad.x;
        lake=mix(lake,vec3(.265,.519,.428),bank*.73);
        vec3 reflection=mix(vec3(.385,.55,.66),vec3(.09,.276,.47),smoothstep(.0,.81,sky.y));
        vec3 col=mix(lake,reflection,.11+.71*fresnel);
        float highlight=max(0.,dot(sky,uSun));
        float sparkle=.32*pow(highlight,54.)+2.9*pow(highlight,mix(880.,160.,smoothstep(.1,6.,footprint)));
        col*=mix(vec3(.034,.052,.095),vec3(1.),uDay);
        col+=sparkle*uGlint*mix(vec3(.14,.24,.43),vec3(1.,.895,.695),uDay);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `
  });
  const lake=new T.Mesh(geometry,material);
  lake.name='Lake Hāwea';
  scene.add(lake);
  return (time:number,night:boolean)=>{
    uniforms.uClock.value=time;
    uniforms.uDay.value=night?0:1;
    if(sun)uniforms.uSun.value.subVectors(sun.position,sun.target.position).normalize();
    uniforms.uGlint.value=Math.min(1,(sun?.intensity??2.55)/2.55)*(night?.13:1);
  };
}
