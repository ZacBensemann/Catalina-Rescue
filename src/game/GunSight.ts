import {Vector3, type PerspectiveCamera} from 'three';

/** A pose travels down to the pilot, then the shot travels back to the
 * referee before bullet flight begins. Advance only the sight solution.
 * Reuse the supplied scratch vector without moving the rendered aircraft. */
export function arenaIntercept(origin:Vector3,target:Vector3,velocity:Vector3,rttMs:number,out:Vector3){
  const offset=Number.isFinite(rttMs)?Math.min(150,Math.max(0,rttMs))/1000:0;
  out.copy(target).addScaledVector(velocity,offset);
  const time=interceptSeconds(origin,out,velocity,250,3.6);
  return time===undefined ? undefined : out.addScaledVector(velocity,time);
}

/** First intercept of a constant-velocity target before the projectile expires. */
export function interceptSeconds(origin:Vector3,target:Vector3,velocity:Vector3,speed:number,lifetime:number):number|undefined {
  if(!(speed>0 && lifetime>0))return;
  const x=target.x-origin.x,y=target.y-origin.y,z=target.z-origin.z;
  // |relative position + velocity * t|² = speed² * t²
  const a=velocity.lengthSq()-speed*speed;
  const b=x*velocity.x+y*velocity.y+z*velocity.z;
  const c=x*x+y*y+z*z;
  if(c===0)return 0;
  if(a>=0 && b>=0)return;
  const disc=b*b-a*c;
  if(disc<0)return;
  // Rationalize the approaching case to avoid cancellation near equal
  // speeds. This also gives the linear solution when a is zero.
  const t=b<0 ? c/(Math.sqrt(disc)-b) : -(b+Math.sqrt(disc))/a;
  return t>0 && t<lifetime ? t : undefined;
}

/** Aim from the muzzle through the reticle's point 250 m along the camera ray.
 * Coordinates are fractions of the displayed viewport, measured from top left. */
export function sightDirection(camera:PerspectiveCamera,muzzle:Vector3,x:number,y:number):Vector3 {
  const eye=new Vector3().setFromMatrixPosition(camera.matrixWorld);
  return new Vector3(2*x-1,1-2*y,.5).unproject(camera)
    .sub(eye).setLength(250).add(eye).sub(muzzle).normalize();
}

/** Project the required muzzle ray onto the same 250 m sight sphere used
 * by sightDirection. This accounts for a chase camera above the muzzle. */
export function interceptCue(eye:Vector3,muzzle:Vector3,hit:Vector3):Vector3 {
  const direction=hit.clone().sub(muzzle).normalize();
  const offset=muzzle.clone().sub(eye);
  const b=offset.dot(direction);
  const discriminant=b*b+250*250-offset.lengthSq();
  if(discriminant<0 || direction.lengthSq()===0)return hit.clone();
  const distance=Math.sqrt(discriminant)-b;
  return distance>0 ? direction.multiplyScalar(distance).add(muzzle) : hit.clone();
}
