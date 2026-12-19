import {MathUtils,Vector3} from 'three';

// One directional light and one shadow map serve both sky bodies. Rotate
// between them only while direct light is off, leaving ambient light intact.
const handover=.018;

export class Twilight {
  readonly sun=new Vector3();
  readonly moon=new Vector3();
  readonly key=new Vector3();
  hour=12;
  daylight=1;
  twilight=0;
  intensity=1;

  constructor(){this.setHour(12);}

  setHour(hour:number):this{
    this.hour=Number.isFinite(hour)?((hour%24)+24)%24:12;
    const angle=(this.hour-12)*Math.PI/12;
    const north=Math.cos(angle);
    const altitude=north*.91;
    const distance=Math.abs(altitude);
    this.daylight=MathUtils.smoothstep(altitude,-.16,.2);
    this.twilight=1-MathUtils.smoothstep(distance,.03,.35);
    this.intensity=MathUtils.smoothstep(distance,handover,.11);

    // East at sunrise, north at noon. Sky directions stay on their orbits
    // even below the horizon, independent of the shadow projection.
    this.sun.set(-Math.sin(angle),altitude,-.415*north).normalize();
    this.moon.copy(this.sun).negate();
    if(distance>=handover){
      this.key.copy(altitude>0?this.sun:this.moon);
    }else{
      const turn=Math.PI*MathUtils.smoothstep(-altitude,-handover,handover);
      const c=Math.cos(turn),s=Math.sin(turn);
      this.key.set(this.sun.x*c+this.sun.z*s,0,this.sun.z*c-this.sun.x*s);
    }
    // Keep grazing shadows finite on the sea even at the horizon.
    this.key.y=Math.max(.055,this.key.y);
    this.key.normalize();
    return this;
  }
}
