import {DZ_X,DZ_Z,MIN_JUMP,MAX_RANGE,distanceToDZ} from './Skydive.ts';

// Reciprocal of NZMK's 042° runway, offset over the west grass. Compass
// heading increases eastwards. Negate it for FlightDynamics.configureLand.
const inbound=-138*Math.PI/180;
const run=3200;

export function jumpStart(){
  // Motueka town lies about 5 m ASL here. At 88% power in calm air the
  // Cessna clears the jump minimum about 1.4 km before the target.
  return {x:DZ_X-Math.sin(inbound)*run,y:455,z:DZ_Z+Math.cos(inbound)*run,yaw:inbound};
}

/** x and z in map metres, y above terrain, yaw clockwise from north. */
export function jumpHint(x:number,y:number,z:number,yaw:number):string{
  const range=distanceToDZ(x,z);
  const bearing=Math.atan2(DZ_X-x,z-DZ_Z);
  const offset=Math.atan2(Math.sin(bearing-yaw),Math.cos(bearing-yaw))*180/Math.PI;
  const course=String((Math.round(bearing*180/Math.PI)+360)%360).padStart(3,'0')+'°';
  const climb=y<MIN_JUMP;
  if(range<200 || Math.abs(offset)>100)return 'Circle back · DZ '+course;
  const steer=Math.abs(offset)>4?(offset>0?'Right ':'Left ')+course:'Hold '+course;
  if(climb)return steer+' · Climb to '+MIN_JUMP+' m AGL';
  if(range>MAX_RANGE)return steer+' · Close to '+MAX_RANGE+' m';
  if(Math.abs(offset)>7)return steer+' · Line up with the DZ';
  // A neutral jumper from the normal run covers about 315 m with reserve
  // deployment. Earlier exits leave room to open manually and glide.
  if(range>355)return steer+' · Jump near 315 m out';
  return range>=280?'Jump now · Aim for the grass':'Jump now · Brake under canopy';
}
