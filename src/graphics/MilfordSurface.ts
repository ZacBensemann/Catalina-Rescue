import * as T from 'three';
import {grainMap} from './AlpineSurface.ts';

const smooth=T.MathUtils.smoothstep;
const sound=new T.Color(0x104355), shallows=new T.Color(0x328782);
const shingle=new T.Color(0x969180), meadow=new T.Color(0x748548);
const canopy=new T.Color(0x315737), moss=new T.Color(0x657e39), ravine=new T.Color(0x163e32);
const subalpine=new T.Color(0x817e4c), gneiss=new T.Color(0x484e57), snow=new T.Color(0xe4f3ff);

/** Ground pigments for both the flight chart and the terrain mesh. Slope is
 * rise/run. Beech and moss extend up steep ledges below the snow line. */
export function milfordColor(out:T.Color,x:number,z:number,h:number,slope:number,aspect:number):void{
  if(h<=0){
    out.copy(sound).lerp(shallows,smooth(h,-18,0));
    return;
  }
  const spur=Math.sin(.0031*x-.0027*z+.0012*h);
  const draw=Math.sin(.0068*x+.0051*z+2.5*spur);
  const grain=Math.sin(.025*x-.019*z+.015*h);
  const light=aspect*.46+spur*.21+draw*.27+grain*.13;
  const altitude=h-122*light;
  const stone=Math.max(smooth(slope+.06*grain,.67,1.36),smooth(altitude,1030,1240));
  const ice=smooth(altitude+74*draw+53*grain,1160,1480)*(1-smooth(slope,.88,1.73));
  out.copy(canopy).lerp(moss,smooth(light,-.16,.84))
    .lerp(ravine,1-smooth(light,-.78,-.08))
    .lerp(meadow,(1-smooth(h,5,38))*(1-smooth(slope,.08,.24)))
    .lerp(subalpine,smooth(altitude,775,1070))
    .lerp(gneiss,stone)
    .multiplyScalar(.98+grain*.12+draw*.09+aspect*.16)
    .lerp(snow,ice)
    .lerp(shingle,(1-smooth(h,.25,2.7))*(1-stone));
}

/** Three filtered samples on low settings. Share one packed, mipmapped
 * texture between hanging valleys, mineral bands, tree crowns and normals.
 * World metres keep the detail stationary through AlpineTiles LOD changes. */
export function milfordSurface(detailed:boolean,relief:Uint8Array,sun:T.Vector3):T.MeshStandardMaterial{
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.93});
  const grain=grainMap();
  grain.name='Milford · gneiss and rain channels';
  mat.name='Milford · wet cliffs and beech forest';
  const peaks=new T.DataTexture(relief,601,801,T.RedFormat);
  peaks.magFilter=peaks.minFilter=T.LinearFilter;
  peaks.needsUpdate=true;
  mat.addEventListener('dispose',()=>{grain.dispose();peaks.dispose();});
  mat.customProgramCacheKey=()=>detailed?'milford-close':'milford';
  mat.onBeforeCompile=shader=>{
    shader.uniforms.fjordMap={value:grain};
    shader.uniforms.fjordSun={value:sun};
    shader.uniforms.fjordHeights={value:peaks};
    const varying='varying vec3 vShelter; varying vec4 vFjord;\n';
    shader.vertexShader=varying+'uniform vec3 fjordSun; uniform sampler2D fjordHeights;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 point=(modelMatrix*vec4(position,1.)).xyz;
      vFjord=vec4(point,abs(normal.y));
      // Trace the sun against the same elevation grid as the flight model.
      // This is per terrain vertex, without rendering any extra shadow map.
      float shade=0.;
      float reach=150.;
      for(int i=0;i<6;i++){
        vec3 ray=point+fjordSun*reach;
        vec2 uv=((ray.xz+vec2(24000.,40000.))/80.+.5)/vec2(601.,801.);
        float hill=texture2D(fjordHeights,uv).r*2550.;
        shade=max(shade,smoothstep(16.,75.+.055*reach,hill-ray.y));
        reach=reach*1.8+36.;
      }
      // Slowly varying distortion keeps bedding from forming a repeated grid.
      vec2 fold=sin(point.xz*.0021+point.zx*.0018+point.y*.0037)
               +.42*sin(point.zx*.0053-point.xz*.0047);
      vShelter=vec3(fold,shade);
    `);
    shader.fragmentShader=varying+'uniform sampler2D fjordMap;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 p=vFjord.xyz;
        float slope=1.-vFjord.w;
        p.xz+=vShelter.xy*88.;
        float across=.76*p.x+.65*p.z;
        float along=.65*p.x-.76*p.z;
        // Narrow, mostly vertical drainage scars cut across tilted beds.
        vec4 vein=texture2D(fjordMap,vec2(across+.054*p.y,along*.49+.31*p.y)/942.);
        float warp=vein.r-.5;
        vec4 bed=texture2D(fjordMap,vec2(along+83.*warp,
          p.y-.32*along+.21*across+warp*67.)/vec2(934.,466.));
        vec4 detail=texture2D(fjordMap,vec2(across+.42*p.y,along-.73*p.y)/215.);
        float chips=detail.r-.5;
        ${detailed?'chips+=.57*(texture2D(fjordMap,vec2(p.x+.17*p.y,p.z+.74*p.y)/36.).r-.5);':''}
        float seam=1.-smoothstep(.01,.17,abs(warp+.044*chips));
        float ledge=bed.r-.5+chips*.34+(bed.g-.5)*.27;
        float steep=slope+ledge*.25+warp*.32;
        float rock=max(smoothstep(.215,.50,steep),
          smoothstep(895.,1160.,p.y+warp*218.+ledge*164.));
        // Cold blue stone with warm quartz edges, darkened by runoff.
        float rain=seam*smoothstep(.06,.29,slope);
        vec3 stone=mix(vec3(.028,.037,.044),vec3(.104,.117,.116),
          smoothstep(-.28,.32,ledge+.24*(vein.g-.5)));
        stone*=.78+.31*detail.g+.18*bed.g-.31*rain;
        stone+=vec3(.036,.034,.03)*smoothstep(.28,.57,ledge)*bed.g;
        vec3 trees=diffuseColor.rgb*clamp(.97+.69*warp+chips*.88+.24*(detail.g-.5),.47,1.62);
        trees=mix(trees,vec3(.009,.042,.022),seam*.4*smoothstep(10.,70.,p.y));
        trees*=vec3(.63,.69,.76);
        vec3 cover=mix(trees,stone,rock);
        // Snow fingers descend along gullies. Overhangs remain dark, even
        // near a snowy summit. Keep narrow shelves of ice on the high walls.
        float shelter=p.y+warp*313.+seam*188.-ledge*324.+chips*154.
          +smoothstep(.17,.67,diffuseColor.b)*175.-slope*708.;
        float drift=smoothstep(1220.,1380.,shelter)*(1.-smoothstep(.355,.59,steep));
        vec3 ice=mix(vec3(.39,.54,.66),vec3(.9,.95,1.),smoothstep(-.31,.31,ledge+.3*chips));
        cover=mix(cover,ice,drift);
        cover*=mix(vec3(1.),vec3(.39,.49,.6),vShelter.z);
        float tide=1.-smoothstep(.12,1.42+.67*warp,abs(p.y));
        cover=mix(cover,vec3(.053,.078,.071),tide*.76);
        diffuseColor.rgb=mix(cover,vec3(.006,.07,.06),smoothstep(0.,3.,-p.y));
      `)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec2 ridge=(bed.ba-.5)*.68+(vein.ba-.5)*.5+(detail.ba-.5)*.38;
        vec3 relief=mat3(viewMatrix)*vec3(.76*ridge.x+.65*ridge.y,ridge.y,.65*ridge.x-.76*ridge.y);
        normal=normalize(normal+relief*(.22+.43*rock)*(1.-.72*drift));
        roughnessFactor-=.41*max(tide,rain*(1.-drift));
      `);
  };
  return mat;
}
