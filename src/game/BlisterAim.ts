import {Vector3,Quaternion,type PerspectiveCamera} from 'three';

const outward=new Vector3();
const inverse=new Quaternion();
const offset=new Vector3();
const limit=.15;
const tangent=Math.sqrt(1-limit*limit);
export const blisterLength=.86;

export function blisterPivot(side:number,out:Vector3):Vector3 {
  return out.set(side<0 ? -2.55 : 2.55,.45,2.75);
}

/** Neutral midpoint of the Catalina's paired waist gun tips in airframe metres. */
export function blisterMuzzle(side:number,out:Vector3):Vector3 {
  blisterPivot(side,out);
  out.x+=side<0 ? -blisterLength : blisterLength;
  return out;
}

/** World-space origin when the deployed guns point directly outboard. */
export function blisterOrigin(position:Vector3,attitude:Quaternion,out:Vector3,side=1):Vector3 {
  return blisterMuzzle(side,out).applyQuaternion(attitude).add(position);
}

/** The swivelling camera and a wide screen's cursor can together look back
 * into the plane. Stop fire at the limit rather than deflect it off the sight.
 * Keep 8.6 degrees of outboard clearance, including room for dispersion. */
export function blisterBlocked(direction:Vector3,attitude:Quaternion,side=1):boolean {
  outward.set(side<0 ? -1 : 1,0,0).applyQuaternion(attitude);
  return !(direction.dot(outward)>limit*direction.length());
}

/** Local human gunner. The pivot, bore and muzzle are collinear, so the
 * camera's 250 m convergence point determines the entire swivel in one step. */
export class BlisterAim {
  readonly pivot=new Vector3();
  readonly muzzle=new Vector3();
  readonly direction=new Vector3();
  readonly local=new Vector3();
  blocked=true;
  private side=1;

  update(camera:PerspectiveCamera,position:Vector3,attitude:Quaternion,x:number,y:number,side=1){
    this.side=side<0 ? -1 : 1;
    blisterPivot(this.side,this.pivot).applyQuaternion(attitude).add(position);
    const eye=offset.setFromMatrixPosition(camera.matrixWorld);
    this.direction.set(2*x-1,1-2*y,.5).unproject(camera)
      .sub(eye).setLength(250).add(eye).sub(this.pivot).normalize();
    this.local.copy(this.direction).applyQuaternion(inverse.copy(attitude).invert());
    this.blocked=blisterBlocked(this.direction,attitude,this.side);
    if(this.blocked){
      // Stop the visible mechanism at its limit, including during a sudden
      // reversal while the view is still catching up. Never fire a clamped ray.
      const radial=Math.hypot(this.local.y,this.local.z);
      if(radial>1e-8 && Number.isFinite(radial)){
        this.local.set(this.side*limit,this.local.y*tangent/radial,this.local.z*tangent/radial);
      }else this.local.set(this.side,0,0);
      this.direction.copy(this.local).applyQuaternion(attitude);
    }
    this.muzzle.copy(this.pivot).addScaledVector(this.direction,blisterLength);
  }

  allows(hit:Vector3,attitude:Quaternion):boolean {
    return !blisterBlocked(offset.subVectors(hit,this.pivot),attitude,this.side);
  }
}
