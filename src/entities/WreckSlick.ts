import { CircleGeometry, Mesh, ShaderMaterial } from 'three';

/** One surface decal. The wreck owns its position and wave following. */
export function wreckSlick(): Mesh {
  const geometry = new CircleGeometry(22, 32).rotateX(-Math.PI / 2);
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 patchUV;
      void main() {
        patchUV = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 patchUV;
      float hash(vec2 p) {
        vec3 h = fract(p.xyx * vec3(.1031, .1030, .0973));
        h += dot(h, h.yzx + 33.33);
        return fract((h.x + h.y) * h.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), t = fract(p);
        t = t*t*(3.-2.*t);
        return mix(mix(hash(i),hash(i+vec2(1,0)),t.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),t.x),t.y);
      }
      void main() {
        vec2 p = patchUV;
        float billows = noise(4.*p + 2.3);
        float flecks = noise(p*vec2(21.,42.) + billows*3.);
        float r = length(p*vec2(1.25,1.)) + .33*(billows-.5) + .09*(flecks-.5);
        float oil = 1.-smoothstep(.42,.73,r);
        vec3 sheen = .5+.5*cos(vec3(0.,2.,4.) + r*18. + billows*5.);
        vec3 color = vec3(.006,.017,.023) + sheen*vec3(.046,.035,.065);
        float foam = (1.-smoothstep(.012,.115,abs(r-.72))) * smoothstep(.38,.8,flecks);
        color = mix(color,vec3(.77,.94,.91),foam);
        float fade = (1.-smoothstep(.8,1.,length(p))) * (1.-smoothstep(500.,1350.,gl_FragCoord.w > 0. ? 1./gl_FragCoord.w : 1350.));
        gl_FragColor = vec4(color,fade*max(.57*oil,.86*foam));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  return new Mesh(geometry, material);
}
