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

// The 80 m height grid resolves individual spurs and gullies. Compare a
// point with opposing pairs 160 m away so an uninterrupted slope reads
// neutral even on a steep wall. Keep the original heights for sun tracing.
function milfordReliefMap(relief:Uint8Array){
  const width=601,height=801;
  const packed=new Uint8ClampedArray(relief.length*2);
  for(let z=0;z<height;z++)for(let x=0;x<width;x++){
    const k=z*width+x;
    const dx=Math.min(2,x,width-1-x),dz=Math.min(2,z,height-1-z)*width;
    packed[2*k]=relief[k];
    // Heights are in 10 m units. Encode +/-80 m of local prominence.
    packed[2*k+1]=128+4*(4*relief[k]-relief[k-dx]-relief[k+dx]-relief[k-dz]-relief[k+dz]);
  }
  const peaks=new T.DataTexture(new Uint8Array(packed.buffer),width,height,T.RGFormat);
  peaks.magFilter=peaks.minFilter=T.LinearFilter;
  peaks.needsUpdate=true;
  return peaks;
}

/** Three filtered samples on low settings. Share one packed, mipmapped
 * texture between hanging valleys, mineral bands, tree crowns and normals.
 * World metres keep the detail stationary through AlpineTiles LOD changes. */
export function milfordSurface(detailed:boolean,relief:Uint8Array,sun:T.Vector3):T.MeshStandardMaterial{
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.93});
  const grain=grainMap();
  grain.name='Milford · gneiss and rain channels';
  mat.name='Milford · wet cliffs and beech forest';
  const peaks=milfordReliefMap(relief);
  mat.addEventListener('dispose',()=>{grain.dispose();peaks.dispose();});
  mat.customProgramCacheKey=()=>detailed?'milford-close':'milford';
  mat.onBeforeCompile=shader=>{
    shader.uniforms.fjordMap={value:grain};
    shader.uniforms.fjordSun={value:sun};
    shader.uniforms.fjordHeights={value:peaks};
    const varying='varying vec4 vShelter; varying vec4 vFjord;\n';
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
      vec2 cell=((point.xz+vec2(24000.,40000.))/80.+.5)/vec2(601.,801.);
      float prominence=texture2D(fjordHeights,cell).g*2.-1.;
      // Fade local drainage before the tile grid becomes too coarse to
      // resolve its 160 m sampling radius. Match AlpineTiles' near ring.
      prominence*=1.-smoothstep(${detailed?'3100.,4500.':'1550.,2400.'},distance(cameraPosition.xz,point.xz));
      // Separate the slow tilt of the beds from the path of the water.
      vec2 fold=sin(point.xz*vec2(.0021,.0033)+point.zx*vec2(.0018,-.0026))
               +.42*sin(point.zx*.0053-point.xz*.0047+point.y*.0021);
      vShelter=vec4(fold,shade,prominence);
    `);
    shader.fragmentShader=varying+'uniform sampler2D fjordMap;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 p=vFjord.xyz;
        float slope=1.-vFjord.w;
        float spur=vShelter.w;
        float across=.76*p.x+.65*p.z+vShelter.x*58.;
        float along=.65*p.x-.76*p.z+vShelter.y*47.;
        // The long axis follows the sound. Runoff streaks cross several
        // beds before breaking up. Keep fine erosion out of the bed UVs so
        // it cannot blur the strata through mip selection at grazing angles.
        vec4 vein=texture2D(fjordMap,vec2(across+.037*p.y,.19*along+.23*p.y)/887.);
        float warp=vein.r-.5;
        vec4 bed=texture2D(fjordMap,vec2(along+.81*across,
          p.y-.23*along+.16*across+vShelter.y*65.+vShelter.x*31.)/vec2(1373.,319.));
        vec4 detail=texture2D(fjordMap,vec2(across+.42*p.y,along-.73*p.y)/193.);
        float chips=detail.r-.5;
        vec2 grainSlope=detail.ba-.5;
        ${detailed?`
        vec4 grit=texture2D(fjordMap,vec2(p.x+.17*p.y,p.z+.74*p.y)/36.);
        chips+=.57*(grit.r-.5);
        grainSlope+=.56*(grit.ba-.5);
        `:''}
        float seam=1.-smoothstep(.008,.124,abs(warp+.037*chips));
        float ledge=bed.r-.5+chips*.25+(bed.g-.5)*.22;
        float steep=slope+ledge*.24+warp*.23;
        float rock=max(smoothstep(.235,.49,steep),
          smoothstep(880.,1150.,p.y+warp*218.+ledge*164.+spur*86.));
        // Fractured pale gneiss dries on the ridges. Water collects in
        // concave grooves while sheltered shelves retain a strip of moss.
        float rain=seam*smoothstep(.06,.29,slope)*clamp(.75-.48*spur-.36*ledge,0.,1.);
        vec3 stone=mix(vec3(.022,.029,.034),vec3(.119,.12,.107),
          smoothstep(-.25,.31,ledge+.41*warp+.13*spur));
        stone+=vec3(.071,.065,.054)*smoothstep(.24,.48,ledge)*vein.g;
        stone*=.74+.33*detail.g+.21*bed.g+.15*spur-.46*rain;
        float growth=smoothstep(.07,.35,ledge+chips*.46-.17*spur-.46*rain)
          *(1.-smoothstep(.38,.68,slope))*(1.-smoothstep(690.,1030.,p.y+warp*236.));
        stone=mix(stone,vec3(.042,.081,.024)*(.63+.67*detail.g),growth*.87);
        vec3 trees=diffuseColor.rgb*clamp(.97+.73*warp+chips*1.12+.39*(detail.g-.5),.39,1.71);
        trees=mix(trees,vec3(.012,.049,.024),smoothstep(.12,.84,seam*.51-.62*spur)*smoothstep(10.,70.,p.y));
        trees*=vec3(.62,.72,.66);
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
        // Tilt ledge faces vertically and drainage ribs across the valley.
        // Only the tangent component should deflect the terrain normal.
        vec2 ridge=(vein.ba-.5)*vec2(.78,.16)+(bed.ba-.5)*.29+grainSlope*.44;
        vec3 relief=mat3(viewMatrix)*vec3(.76*ridge.x+.65*ridge.y,
          .83*(bed.a-.5)+.28*grainSlope.y,.65*ridge.x-.76*ridge.y);
        relief-=normal*dot(relief,normal);
        normal=normalize(normal+relief*(.29+.58*rock)*(1.-.72*drift));
        roughnessFactor-=.53*max(tide,rain*rock*(1.-drift));
      `);
  };
  return mat;
}
