import {DataTexture,LinearFilter,RedFormat,RGFormat,type ShaderMaterial} from 'three';

const width=601,height=801,cell=80,diagonal=113;
let coast:Uint8Array|undefined;

// A zero in the source means water, not a sounding. Build a distance field
// from the same dry samples and -4 m submerged edge used by the terrain.
// R stores signed coast distance in 4 m steps. G distinguishes low estuary
// margins from rocky headlands using a moving window of nearby elevations.
export function prepareTasmanCoast(grid:Int16Array,save=true){
  if(grid.length!==width*height)throw new RangeError('Invalid Tasman coast grid');
  const packed=new Uint8Array(grid.length*2);
  const distance=new Uint16Array(grid.length);
  const hills=new Uint32Array((width+1)*(height+1));
  const stride=width+1;
  for(let y=0;y<height;y++){
    let count=0;
    for(let x=0;x<width;x++){
      const i=y*width+x,h=grid[i];
      // A summed-area table allows a 1.6 km relief sample in four reads.
      if(h>=15)count++;
      hills[(y+1)*stride+x+1]=hills[y*stride+x+1]+count;
      if(h>0){
        distance[i]=0;
        packed[i*2]=Math.round(20*4/(h+4));
        continue;
      }
      // Seed each wet edge at the zero crossing of its steepest neighbour.
      const near=Math.max(x?grid[i-1]:0,x<width-1?grid[i+1]:0,
                          y?grid[i-width]:0,y<height-1?grid[i+width]:0);
      let d=near>0?Math.round(cell*4/(near+4)):940;
      if(x)d=Math.min(d,distance[i-1]+cell);
      if(y){
        d=Math.min(d,distance[i-width]+cell);
        if(x)d=Math.min(d,distance[i-width-1]+diagonal);
        if(x<width-1)d=Math.min(d,distance[i-width+1]+diagonal);
      }
      distance[i]=d;
    }
  }
  for(let y=height-1;y>=0;y--){
    const top=Math.max(0,y-10)*stride,bottom=Math.min(height,y+11)*stride;
    for(let x=width-1;x>=0;x--){
      const i=y*width+x;
      let d=distance[i];
      if(d){
        if(x<width-1)d=Math.min(d,distance[i+1]+cell);
        if(y<height-1){
          d=Math.min(d,distance[i+width]+cell);
          if(x)d=Math.min(d,distance[i+width-1]+diagonal);
          if(x<width-1)d=Math.min(d,distance[i+width+1]+diagonal);
        }
        distance[i]=d;
        packed[i*2]=20+Math.round(d/4);
      }
      const left=Math.max(0,x-10),right=Math.min(width,x+11);
      const relief=hills[bottom+right]-hills[bottom+left]-hills[top+right]+hills[top+left];
      packed[i*2+1]=255-Math.min(255,relief*2);
    }
  }
  if(save)coast=packed;
  return packed;
}

// This runs in the existing ocean pass, upstream of glints, lighting, fog
// and foam. Reuse its reef noise and moving filaments instead of drawing
// transparent shoreline meshes over the whole bay.
const water=/* glsl */ `
  vec2 grid=(p+vec2(24000.,40000.))/80.;
  vec2 edge=min(grid,vec2(600.,800.)-grid);
  float margin=smoothstep(0.,7.,min(edge.x,edge.y));
  vec2 coast=texture2D(uTasmanCoast,(grid+.5)/vec2(601.,801.)).rg;
  float range=1020.*coast.r-80.;
  float estuary=smoothstep(.12,.93,coast.g);
  float bank=range+(reef-.5)*(36.+.12*max(range,0.));
  float flats=1.-smoothstep(-25.,mix(110.,240.,estuary),bank);
  float shelfFade=1.-smoothstep(0.,mix(340.,770.,estuary),bank);
  shallow=margin*(.47*shelfFade+.35*flats);
  vec3 inlet=mix(vec3(.027,.175,.197),vec3(.063,.222,.201),estuary);
  vec3 sand=mix(vec3(.104,.316,.291),vec3(.235,.33,.214),estuary);
  vec3 lagoonAqua=mix(inlet,sand,flats*(.85-.48*reef));
  #ifdef FJORD
    deepOcean=vec3(.003,.025,.047);
    midTurquoise=vec3(.007,.079,.095);
    crestEmerald=vec3(.019,.15,.14);
    lagoonAqua=mix(vec3(.01,.092,.108),vec3(.048,.18,.153),flats);
    float reach=max(120.,range+70.);
    float rise=max(.0,R.y*invHorizontal+.025*(h0-.5));
    // Accumulate the nearest covered portion of the reflected ray. A
    // snowfield behind a low forest must not brighten the whole hillside.
    // Use the existing seven relief taps, including partial skyline hits.
    vec2 reflectedProfile=vec2(0.);
    for(int k=0;k<7;k++){
      vec2 sampleGrid=grid+viewDir*(reach/80.);
      vec2 uv=(sampleGrid+.5)/vec2(601.,801.);
      float wall=texture2D(uFiordRelief,uv).r*2550.;
      float softness=32.+.048*reach;
      float hit=smoothstep(0.,softness,wall-reach*rise);
      float coverage=max(0.,hit*margin-reflectedLand);
      reflectedProfile+=coverage*vec2(reach*rise,reach);
      reflectedLand+=coverage;
      reach=reach*1.46+124.;
    }
    reflectedProfile/=max(.01,reflectedLand);
    float height=reflectedProfile.x;
    vec3 reflectedSlope=mix(vec3(.018,.054,.036),vec3(.086,.108,.124),
      smoothstep(120.,900.,height+110.*scatter));
    reflectedSlope=mix(reflectedSlope,vec3(.39,.49,.56),smoothstep(1160.,1510.,height));
    reflectedSlope*=.93+.24*scatter+.15*(reef-.5);
  #endif
  float resolve=1.-smoothstep(3.,15.,fwidth(range));
  #ifdef TIDAL_COAST
  if(range<155. && margin*resolve>0.){
    // Low tidal flats absorb the swell. In Milford the entrance beyond
    // Dale Point takes the full sea while the inner sound stays protected.
    float exposure=mix(1.,.32,estuary);
    #ifdef FJORD
      exposure*=mix(.22,1.,smoothstep(15600.,22200.,-p.x-p.y));
    #endif
    float sea=smoothstep(.1,1.65,uSeaState);
    float surge=exposure*(.28+.72*sea);
    float setWave=mix(.68,1.18,vSetStrength);
    float runup=range+9.*(reef-.5)+4.*(h0-.5);
    float surfWidth=23.+96.*surge*setWave;
    float shoal=smoothstep(-22.,-3.,runup)*(1.-smoothstep(.22*surfWidth,surfWidth,runup));
    // Increasing phase advances towards smaller signed distances. Break
    // first over the shoal, leaving a wider aerated trail behind each lip.
    float phase=runup*.139+uTime*1.42+reef*2.7+h0*1.4;
    float lip=smoothstep(.51,.97,sin(phase)+.26*(h0-.5));
    float trailing=smoothstep(.1,.91,sin(phase-1.24));
    float splash=1.-smoothstep(2.,12.+15.*surge,abs(runup-3.));
    float fragments=smoothstep(.11,.82,reef*.62+h0*.61+.16*crest);
    float wash=shoal*(.78*lip+.28*trailing)+splash*(.16+.49*crest);
    shoreSurf=margin*resolve*fragments*wash*(.13+.84*surge);
    // Briefly lighten the water just outside the lip before it breaks.
    lagoonAqua+=vec3(.018,.078,.061)*margin*resolve*shoal*lip*surge;
  }
  #else
  if(range<100. && margin*resolve>0.){
    // Thin broken crests travel towards shore. Sheltered lowland inlets
    // retain only a faint wash, especially in calm conditions.
    float ripple=range*.157+uTime*1.68+reef*5.4+h0*2.65;
    float wash=1.-smoothstep(3.,56.,abs(range-8.+(reef-.5)*27.));
    float lip=smoothstep(.35,.93,sin(ripple)+.65*(h0-.5));
    shoreSurf=wash*margin*resolve*mix(.46,.17,estuary)*smoothstep(.06,.56,reef+.35*h0)
      *(.12+.88*lip)*(.52+.48*smoothstep(.12,1.05,uSeaState));
  }
  #endif
`;

/** Bind before the first render. Only CPU bytes persist between missions. */
export function bindTasmanCoast(material:ShaderMaterial,shore=coast,relief?:Uint8Array){
  if(!shore || material.uniforms.uTasmanCoast)return;
  const anchor=/vec3\s+lagoonAqua\s*=\s*mix\([^;]+;/;
  if(!anchor.test(material.fragmentShader))return;
  const map=new DataTexture(shore,width,height,RGFormat);
  map.name='Tasman tidal margins';
  map.minFilter=map.magFilter=LinearFilter;
  map.needsUpdate=true;
  material.uniforms.uTasmanCoast={value:map};
  // Only the cached Tasman field and Milford's relief describe sea coasts.
  // Wānaka and Queenstown supply their own freshwater fields.
  if(shore===coast || relief)material.defines.TIDAL_COAST=1;
  material.fragmentShader='uniform sampler2D uTasmanCoast;\n'+material.fragmentShader.replace(anchor,water);
  if(relief){
    // A filtered elevation lookup approximates the silhouette along the
    // reflected view ray without a second scene render or a depth buffer.
    const peaks=new DataTexture(relief,width,height,RedFormat);
    peaks.minFilter=peaks.magFilter=LinearFilter;
    peaks.needsUpdate=true;
    material.defines.FJORD=1;
    material.uniforms.uFiordRelief={value:peaks};
    material.fragmentShader='uniform sampler2D uFiordRelief;\n'+material.fragmentShader;
    material.addEventListener('dispose',()=>peaks.dispose());
  }
  const release=()=>{
    material.removeEventListener('dispose',release);
    map.dispose();
  };
  material.addEventListener('dispose',release);
}
