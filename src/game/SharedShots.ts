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
export function wingShotAllowed(shot:NonNullable<ReturnType<typeof readShot>>,position:{x:number,y:number,z:number},elapsed:number){
  const {origin,kind,speed}=shot;
  return kind===1 && speed===250 && elapsed>=65 &&
    (origin.x-position.x)**2+(origin.y-position.y)**2+(origin.z-position.z)**2<=45**2;
}
