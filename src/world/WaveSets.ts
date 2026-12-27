// Groups of swell travel more slowly than their individual crests. The
// crossing trains pass about every 29 and 46 seconds, with different phases
// along the coast. Use world metres and simulation seconds for all effects.
export function waveSet(x:number,z:number,t:number){
  const a=.0057*x+.0027*z+.219*t;
  const b=-.0031*x+.0069*z+.137*t+1.7;
  return .5+.32*Math.sin(a)+.18*Math.sin(b);
}

// The eight amplitudes sum to 3 m before the weather multiplier. Taper the
// extra travel near that limit so projectile and hull bounds still hold.
export function setHeight(h:number,intensity:number){
  return h*(1+(.56*intensity-.34)*(1-h*h/9));
}

// Return intensity and its horizontal gradient for ocean lighting. Wakes
// and coastal spray only need x, so their unused cosine terms can drop out.
export const waveSetGLSL=`
  vec3 waveSet(float x,float z,float t){
    vec2 k=vec2(.0057,.0027),l=vec2(-.0031,.0069);
    float a=dot(k,vec2(x,z))+.219*t;
    float b=dot(l,vec2(x,z))+.137*t+1.7;
    return vec3(.5+.32*sin(a)+.18*sin(b),.32*cos(a)*k+.18*cos(b)*l);
  }
  float setHeight(float h,float intensity){
    return h*(1.+(.56*intensity-.34)*(1.-h*h/9.));
  }
`;
