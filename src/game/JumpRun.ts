import {MOTUEKA,MIN_JUMP,MAX_RANGE,distanceToDZ,type DropZone} from './Skydive.ts';

// Clear of both strips and on the opposite side from the hangar apron.
const WANAKA:DropZone=Object.freeze({x:110,y:71,z:-80});
export function jumpZone(wanaka=false):DropZone{
  return wanaka?WANAKA:MOTUEKA;
}

export function jumpStart(wn=false,exit=false){
  // Compass yaw increases eastwards. Negate for FlightDynamics.configureLand.
  // At NZWF pass parallel to 11/29 on the northeast grass with the
  // mountains ahead. The valley on entry lies 46 m below the field.
  const zone=jumpZone(wn),yaw=(wn?-40:-138)*Math.PI/180;
  const run=exit?560:3200;
  const y=exit?zone.y+780:wn?480:455;
  return {x:zone.x-Math.sin(yaw)*run,y,z:zone.z+Math.cos(yaw)*run,yaw};
}

/** x and z in map metres, y above terrain, yaw clockwise from north. */
export function jumpHint(x:number,y:number,z:number,yaw:number,zone=jumpZone()):string{
  const range=distanceToDZ(x,z,zone);
  const bearing=Math.atan2(zone.x-x,z-zone.z);
  const offset=Math.atan2(Math.sin(bearing-yaw),Math.cos(bearing-yaw))*180/Math.PI;
  const course=String((Math.round(bearing*180/Math.PI)+360)%360).padStart(3,'0')+'°';
  const climb=y<MIN_JUMP;
  if(range<200 || Math.abs(offset)>100)return 'Circle back · DZ '+course;
  const steer=Math.abs(offset)>4?(offset>0?'Right ':'Left ')+course:'Hold '+course;
  if(climb)return steer+' · Climb to '+MIN_JUMP+' m AGL';
  if(range>MAX_RANGE)return steer+' · Close to '+MAX_RANGE+' m';
  if(Math.abs(offset)>7)return steer+' · Line up with the DZ';
  // Neutral travel is about 315 m from 700 m AGL. Extra freefall adds
  // 4 m forward per 50 m down. Allow a short reaction before release.
  const aim=5*Math.round((315+.08*(y-700))/5);
  if(range>aim+10)return steer+' · Jump near '+aim+' m out';
  return range>=aim-35?'Jump now · Aim for the grass':'Jump now · Brake under canopy';
}
