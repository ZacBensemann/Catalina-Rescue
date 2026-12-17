import {Vector3} from 'three';

// Network shots carry a cosmetic origin and direction. The lead owns damage.
export function readShot(raw:unknown,expectedFlight:number|undefined,flight:unknown){
  if(expectedFlight===undefined || flight!==expectedFlight || !Array.isArray(raw) ||
    raw.length!==8 || !raw.every(Number.isFinite))return;
  const [x,y,z,dx,dy,dz,speed,kind]=raw;
  if(speed<100 || speed>300 || ![0,1,2].includes(kind))return;
  const direction=new Vector3(dx,dy,dz);
  if(Math.abs(direction.lengthSq()-1)>.02)return;
  return {origin:new Vector3(x,y,z),direction:direction.normalize(),speed,kind};
}

// Wing pilots currently use the standard Catalina turret. Allow a small position
// difference for the interpolated pose and a nose, tail or belly camera muzzle.
export function wingShotAllowed(shot:NonNullable<ReturnType<typeof readShot>>,position:{x:number,y:number,z:number}){
  const {origin,kind,speed}=shot;
  return kind===1 && speed===250 &&
    (origin.x-position.x)**2+(origin.y-position.y)**2+(origin.z-position.z)**2<=45**2;
}

// A reliable stream can deliver several distinct rounds together after a delay.
// Check spacing on the firing clock, but enforce the long-run rate on the host.
export class WingCadence {
  private stamp=-Infinity;
  private accepted=-Infinity;
  private credit=2;

  accept(now:number,stamp:unknown){
    const elapsed=now-this.accepted;
    if(stamp===undefined){
      if(elapsed<65)return false; // Older pilots have no firing clock.
    }else if(typeof stamp!=='number' || !Number.isFinite(stamp) || stamp-this.stamp<65)return false;
    const available=Math.min(2,this.credit+elapsed/100);
    if(available<1)return false;
    this.accepted=now;
    this.credit=available-1;
    if(typeof stamp==='number')this.stamp=stamp;
    return true;
  }
}
