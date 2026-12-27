import {MathUtils, Vector3, type Color, type Matrix4} from 'three';
import type {PacificMap} from './PacificMaps.ts';

// Relative height, spread, and red/blue balance over the site's existing tint.
const habit:Record<PacificMap,readonly [number,number,number,number]>={
  lagoon:[1.03,1.05,.92,1.12],
  spires:[.96,.98,1.07,1.03],
  coral:[.84,1.11,1.15,.93],
  reach:[.93,1.08,.85,1.29],
  fjord:[1.28,.84,.66,1.62],
  rift:[1.16,1.02,.79,1.28]
};
const scale=new Vector3();

/** Bake local variation once, before the near/far partition copies each tree.
 * Coordinates, rather than instance order, keep groves stable across flights. */
export function shapeCanopy(map:PacificMap,matrix:Matrix4,tint:Color){
  const [height,spread,red,blue]=habit[map];
  const e=matrix.elements,x=e[12],y=e[13],z=e[14];
  // Broader patches in the mountain regions. Warm, squat scrub breaks into
  // deeper green stands, punctuated by the occasional taller emergent.
  const frequency=map==='fjord'||map==='rift' ? .014 : .033;
  const grove=.55*Math.sin((x+.47*z)*frequency+y*.012)
    +.45*Math.cos((z-.31*x)*frequency*1.52);
  const variation=Math.sin(2.17*x+1.76*z+5.98*y);
  // Local flushes of coppery new growth interrupt the blue-green stands.
  // Keep pigment independent of tree shape so siblings of the same height
  // don't all change colour together. Apply to both detail levels.
  const flush=Math.sin(.218*x-.173*z+.041*y);
  const rise=MathUtils.smoothstep(variation+.38*grove,.91,1.36);
  const exposure=MathUtils.smoothstep(y,150,800);
  const growth=1+.20*grove+.085*variation+.24*rise-.14*exposure;
  matrix.scale(scale.set(spread*(1+.14*variation),height*growth,spread*(1-.13*variation)));
  tint.r*=red*(.91-.21*grove+.1*exposure+.17*flush);
  tint.g*=.96+.08*variation-.065*grove+.04*flush;
  tint.b*=blue*(1.13+.19*grove-.21*flush);
}
