import * as T from 'three';

const fade=T.MathUtils.smoothstep;
const pasture=new T.Color(0x79844d), tussock=new T.Color(0xb48b55);
const beech=new T.Color(0x263f33), scrub=new T.Color(0x636c40);
const scree=new T.Color(0x887e71), schist=new T.Color(0x4b4b4c);
const snow=new T.Color(0xe6f0fa), shingle=new T.Color(0xcfc4a1);
const shelf=new T.Color(0x56c5be), deep=new T.Color(0x185b73);

/** Lake-relative metres. Use continuous world fields so duplicated edge
 * vertices on adjacent terrain tiles have identical pigments. */
export function alpineColor(out:T.Color,x:number,z:number,h:number,slope:number,aspect:number):void {
  if(h<0){
    out.copy(deep).lerp(shelf,fade(h,-24,-4)).lerp(shingle,fade(h,-3,0));
    return;
  }
  // Long folds follow the range, with finer gullies cutting across them.
  const fold=Math.sin(.0027*x-.0012*z+.0017*h);
  const gully=Math.sin(.0069*z+.0031*x+fold*2.6);
  const grain=Math.sin(.026*x+.017*z-.019*h)*.5;
  const exposure=T.MathUtils.clamp(aspect,-1,1);
  const dry=fold*.24+gully*.22+grain*.16+exposure*.39;
  const grass=fade(h+dry*178,38,365);
  const timber=fade(h,2,108)*(1-fade(h+dry*152,615,828));
  const forest=timber*(1-fade(dry,-.38,.23))*fade(slope,.06,.36);
  out.copy(pasture).lerp(tussock,grass)
    .lerp(scrub,fade(-dry,-.29,.38)*.68)
    .lerp(beech,forest);

  // Sun-facing faces dry earlier. Angular rubble gives way to blue-grey
  // schist on steep walls. Very steep bluffs shed even the summit snow.
  const rock=fade(slope+.08*grain,.49,.98);
  const alpine=fade(h+dry*102,790,1210);
  const drift=h-exposure*145+gully*88+fold*59+grain*127;
  const accumulation=fade(drift,1180,1510)*(1-fade(slope,.69,1.44));
  out.lerp(scree,alpine*.93).lerp(schist,rock)
    .multiplyScalar(1+grain*.18+fold*.044+exposure*.085)
    .lerp(snow,accumulation)
    .lerp(shingle,(1-fade(h,0,7))*(1-rock));
}

// A single periodic height field serves both the long mineral bands and
// the near-ground grain. Use hardware mipmaps instead of per-pixel noise.
export function grainMap(){
  const size=256,values=new Float32Array(size*size);
  let seed=71957;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296-.5);
  for(const [width,weight] of [[8,.42],[16,.32],[32,.28],[64,.27],[128,.24],[256,.25]]){
    const table=Float32Array.from({length:width*width},random);
    const f=width/size;
    for(let y=0;y<size;y++){
      const v=y*f,j=Math.floor(v),a=j*width,b=(j+1)%width*width;
      const dy=fade(v-j,0,1);
      for(let x=0;x<size;x++){
        const u=x*f,i=Math.floor(u),k=(i+1)%width,dx=fade(u-i,0,1);
        const top=table[a+i]+dx*(table[a+k]-table[a+i]);
        const bottom=table[b+i]+dx*(table[b+k]-table[b+i]);
        values[y*size+x]+=weight*(top+dy*(bottom-top));
      }
    }
  }
  // Red stores the broad shapes, green the sharp fractures, BA their
  // signed slopes. Bake these once so rough faces need no extra lookups.
  const bytes=new Uint8ClampedArray(size*size*4);
  for(let i=0;i<values.length;i++){
    bytes[4*i]=128+values[i]*249;
    bytes[4*i+1]=255*fade(Math.abs(values[i]),.012,.203);
  }
  for(let i=0;i<values.length;i++){
    const x=i%size;
    const left=i+(x===0?size-1:-1),right=i+(x===size-1?1-size:1);
    const top=(i+values.length-size)%values.length,bottom=(i+size)%values.length;
    bytes[4*i+2]=128+.57*(bytes[4*left+1]-bytes[4*right+1]);
    bytes[4*i+3]=128+.57*(bytes[4*top+1]-bytes[4*bottom+1]);
  }
  const grain=new T.DataTexture(new Uint8Array(bytes.buffer),size,size,T.RGBAFormat);
  grain.name='Wakatipu · schist and tussock';
  grain.wrapS=grain.wrapT=T.RepeatWrapping;
  grain.generateMipmaps=true;
  grain.magFilter=T.LinearFilter;
  grain.minFilter=T.LinearMipmapLinearFilter;
  grain.needsUpdate=true;
  return grain;
}

export function alpineSurface(detailed:boolean,district:T.CanvasTexture):T.MeshStandardMaterial {
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.94});
  const grain=grainMap();
  const wanaka=district.name==='Wanaka';
  mat.name=wanaka?'Wānaka · alpine land':'Queenstown · alpine land';
  district.colorSpace=T.SRGBColorSpace;
  mat.addEventListener('dispose',()=>{grain.dispose();district.dispose();});
  mat.customProgramCacheKey=()=>(detailed?'alpine-close':'alpine')+(wanaka?'-wanaka':'');
  mat.onBeforeCompile=shader=>{
    shader.uniforms.alpineGrain={value:grain};
    shader.uniforms.alpineDistrict={value:district};
    const varying='varying vec4 vAlpine;\n';
    shader.vertexShader=varying+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vAlpine=vec4((modelMatrix*vec4(position,1.)).xyz,
        abs(normalize(mat3(modelMatrix)*normal).y));
    `);
    shader.fragmentShader=varying+'uniform sampler2D alpineGrain,alpineDistrict;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 ridge=vAlpine.xyz;
      float h=ridge.y;
      // Long, tilted beds intersect vertical gullies. Warp both through the
      // same broad fold, letting the channels cut through several rock beds.
      vec4 mass=texture2D(alpineGrain,ridge.xz/4330.);
      float fold=mass.r-.5;
      vec2 bedding=vec2(.66*ridge.x+.72*ridge.z,
        h+.32*ridge.x-.18*ridge.z+fold*124.);
      vec4 band=texture2D(alpineGrain,bedding/vec2(1590.,343.));
      vec4 ravine=texture2D(alpineGrain,vec2(.47*ridge.x+.94*ridge.z+fold*94.,
        h+.13*ridge.z-.16*ridge.x)/vec2(587.,2560.));
      vec4 grit=texture2D(alpineGrain,vec2(ridge.z-ridge.x,ridge.x+.69*h)/167.);
      float channel=1.-smoothstep(.04,.24,abs(ravine.r-.5)+.075*(grit.g-.5));
      float cracks=.48*band.g+.28*ravine.g+.24*grit.g;
      float tooth=band.r-.5+.39*(cracks-.5);
      float steep=1.-vAlpine.w;
      float wall=smoothstep(.052,.32,steep+tooth*.24+fold*.12);
      float stone=max(wall,smoothstep(694.,1030.,h+fold*345.+tooth*182.));
      vec3 cliff=mix(vec3(.053,.058,.065),vec3(.255,.221,.184),smoothstep(-.18,.26,tooth));
      cliff*=.48+.94*cracks-.21*channel;
      float hollow=smoothstep(.33,.65,.48*channel+.38*(1.-mass.g)+.24*grit.r);
      vec3 grass=diffuseColor.rgb*clamp(.96+fold*.56+(grit.r-.5)*.85+.28*tooth,.48,1.39);
      grass=mix(grass,vec3(.022,.051,.024),hollow*.68*smoothstep(15.,130.,h));
      vec3 cover=mix(grass,cliff,stone);

      // Accumulation has its own edge at pixel scale, independent of the
      // interpolated vertex snow. Scoured spurs remain bare above the line.
      float exposure=1.-smoothstep(.18,.72,diffuseColor.b);
      float lee=h+fold*460.+channel*287.-tooth*290.+(grit.r-.5)*175.
        -exposure*142.-steep*1060.;
      float drift=smoothstep(1230.,1350.,lee)*(1.-smoothstep(.28,.46,steep-tooth*.12));
      vec3 ice=mix(vec3(.43,.57,.69),vec3(.85,.91,.97),smoothstep(.04,.76,cracks));
      cover=mix(cover,ice,drift);
      ${detailed?`
      float chips=texture2D(alpineGrain,vec2(ridge.x+ridge.z,h-.47*ridge.z)/29.).r-.5;
      cover*=1.+chips*(.75-.54*drift);
      `:''}
      float shore=1.-smoothstep(1.,5.+fold*4.,abs(h+1.));
      cover=mix(cover,vec3(.53,.46,.33),shore*.76);
      cover=mix(cover,vec3(.068,.51,.48),.79*smoothstep(.4,4.,-h));
      vec2 lot=${wanaka?'vec2((ridge.x+12288.)/16384.,(2048.-ridge.z)/8192.)':'vec2((ridge.x+8000.)/10240.,(2560.-ridge.z)/5120.)'};
      if(h>.5 && all(greaterThan(lot,vec2(0.))) && all(lessThan(lot,vec2(1.)))){
        vec4 district=texture2D(alpineDistrict,lot);
        cover=mix(cover,district.rgb,district.a*(1.-stone)*smoothstep(.5,2.,h));
      }
      diffuseColor.rgb=cover;
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec2 relief=(band.ba-.5)*.56+(ravine.ba-.5)*.33+(grit.ba-.5)*.26;
      vec3 abrasion=mat3(viewMatrix)*vec3(relief.x,relief.y,.56*relief.x-.62*relief.y);
      normal=normalize(normal+abrasion*(.12+.91*stone)*(1.-.74*drift));
    `);
  };
  return mat;
}
