import {DataTexture,LinearFilter,RGFormat,type ShaderMaterial} from 'three';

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
  float resolve=1.-smoothstep(3.,15.,fwidth(range));
  if(range<100. && margin*resolve>0.){
    // Thin broken crests travel towards shore. Sheltered lowland inlets
    // retain only a faint wash, especially in calm conditions.
    float ripple=range*.157+uTime*1.68+reef*5.4+h0*2.65;
    float wash=1.-smoothstep(3.,56.,abs(range-8.+(reef-.5)*27.));
    float lip=smoothstep(.35,.93,sin(ripple)+.65*(h0-.5));
    shoreSurf=wash*margin*resolve*mix(.46,.17,estuary)*smoothstep(.06,.56,reef+.35*h0)
      *(.12+.88*lip)*(.52+.48*smoothstep(.12,1.05,uSeaState));
  }
`;

/** Bind before the first render. Only CPU bytes persist between missions. */
export function bindTasmanCoast(material:ShaderMaterial,shore=coast){
  if(!shore || material.uniforms.uTasmanCoast)return;
  const anchor=/vec3\s+lagoonAqua\s*=\s*mix\([^;]+;/;
  if(!anchor.test(material.fragmentShader))return;
  const map=new DataTexture(shore,width,height,RGFormat);
  map.name='Tasman tidal margins';
  map.minFilter=map.magFilter=LinearFilter;
  map.needsUpdate=true;
  material.uniforms.uTasmanCoast={value:map};
  material.fragmentShader='uniform sampler2D uTasmanCoast;\n'+material.fragmentShader.replace(anchor,water);
  const release=()=>{
    material.removeEventListener('dispose',release);
    map.dispose();
  };
  material.addEventListener('dispose',release);
}
