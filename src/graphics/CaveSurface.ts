import type {MeshStandardMaterial} from 'three';
import {grainMap} from './AlpineSurface.ts';

/** All gates in a run share the same rock material. Sample by world metre
 * so the strata continue across the buttresses, vault and detached stacks.
 * The atlas stores filtered relief slopes in BA as well as colour noise. */
export function dressCave(material:MeshStandardMaterial,range=false){
  const field=grainMap();
  field.name='Basalt · rock joints and fractured beds';
  material.flatShading=false;
  material.addEventListener('dispose',()=>field.dispose());
  material.customProgramCacheKey=()=> range?'ridge-weathering-v1':'cave-weathering-v1';
  material.onBeforeCompile=shader=>{
    shader.uniforms.caveField={value:field};
    const varying='varying vec3 vCave;\n';
    shader.vertexShader=varying+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vCave=(modelMatrix*vec4(position,1.)).xyz;
    `);
    shader.fragmentShader=varying+'uniform sampler2D caveField;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 p=vCave;
        vec3 q=p*${range?'.27':'1.'};
        vec2 uv=vec2(.82*q.x+.57*q.z,.82*q.z-.57*q.x);
        vec4 joint=texture2D(caveField,vec2(uv.x+.23*uv.y,.26*q.y+.16*uv.y)/147.);
        vec4 layer=texture2D(caveField,vec2(uv.y-.31*uv.x,q.y+.11*uv.x+.065*uv.y)/vec2(239.,46.));
        vec4 grit=texture2D(caveField,(uv+q.y*vec2(.36,-.62))/29.);
        float plant=smoothstep(.008,.049,diffuseColor.g-diffuseColor.r);
        float crack=1.-smoothstep(.013,.13,abs(joint.r+.14*grit.r-.57));
        float seam=smoothstep(.51,.84,layer.r+.22*(grit.r-.5));
        float wet=1.-smoothstep(.45,4.2+2.7*joint.r,p.y);
        float moss=smoothstep(.53,.84,joint.r+.31*(grit.r-.5)+.18*seam)
          *smoothstep(3.,16.,p.y)*(1.-plant);
        ${range?`
        // Follow the slope as well as the biome paint on the distant ridges.
        // Keep snow above the treeline and darken the forest floor at the foot.
        vec3 up=normalize(cross(dFdx(p),dFdy(p)));
        float ledge=smoothstep(.21,.82,abs(up.y)+.4*(joint.r-.5)+.25*(grit.r-.5));
        float ice=smoothstep(.32,.77,diffuseColor.b);
        plant=max(plant,ledge*.87)*(1.-smoothstep(700.,1160.,p.y))*(1.-ice);
        vec3 mineral=mix(diffuseColor.rgb,vec3(.092,.087,.075),.42*(1.-ice));
        `:'vec3 mineral=mix(diffuseColor.rgb,vec3(.135,.113,.083),.22);'}
        mineral*=.61+.45*layer.g+.44*(joint.r-.5)+.36*seam;
        mineral=mix(mineral,vec3(.042,.081,.021),moss*.85);
        mineral*=1.-.45*crack;
        vec3 leaf=diffuseColor.rgb*vec3(.56,.51,.44)*(.61+.61*joint.r+.33*grit.g);
        ${range?`
        leaf=mix(leaf,vec3(.021,.072,.028)*(.52+.81*grit.g+.38*layer.r),.62);
        mineral=mix(mineral,diffuseColor.rgb,ice*.84);
        `:''}
        diffuseColor.rgb=mix(mineral,leaf,plant)*clamp(.63+.72*grit.r,.48,1.32);
        diffuseColor.rgb*=mix(vec3(1.),vec3(.36,.54,.57),wet);
      `)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        // Retain broken edges without making the whole cavern faceted.
        vec3 facet=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
        normal=normalize(mix(normal,facet,.24));
        vec2 grooves=(joint.ba-.5)*vec2(.82,.16)+(grit.ba-.5)*.52;
        vec3 relief=mat3(viewMatrix)*vec3(.82*grooves.x-.57*grooves.y,
          .65*(layer.a-.5)+.28*grooves.y,.57*grooves.x+.82*grooves.y);
        normal=normalize(normal+(relief-normal*dot(relief,normal))*(.79-.38*plant));
        roughnessFactor-=.43*wet+.13*crack;
      `);
  };
}
