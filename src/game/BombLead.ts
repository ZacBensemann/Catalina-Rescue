type Point={x:number,z:number};
type Vector=Point & {y:number};
type Boat={position:Point,yaw:number};

export const bombGravity=9.81;

/** Positive root of h = y + vy*t - g*t²/2, ignoring intervening terrain. */
export function bombFallTime(p:Vector,v:Vector,height=0):number{
  return (v.y+Math.sqrt(v.y*v.y+2*bombGravity*Math.max(0,p.y-height)))/bombGravity;
}

/** Integrate the circular gunboat patrol in MissionEntities from the latest
 * local pose or lead snapshot. Its bow faces -Z at heading zero. */
export function predictBoat(boat:Boat,seconds:number):Point{
  const rate=.14, radius=11/rate;
  const a=boat.yaw, b=a+rate*seconds;
  return {
    x:boat.position.x+radius*(Math.cos(b)-Math.cos(a)),
    z:boat.position.z-radius*(Math.sin(b)-Math.sin(a))
  };
}

/** Horizontal miss distance in metres for a release at this instant. */
export function bombRange(p:Vector,v:Vector,boat:Boat):number{
  const t=bombFallTime(p,v);
  const target=predictBoat(boat,t);
  return Math.hypot(p.x+v.x*t-target.x,p.z+v.z*t-target.z);
}
