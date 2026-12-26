import type {HudSnapshot} from '../types';
type Contact=NonNullable<HudSnapshot['allies']>[number];

/** A north-up bearing and the other aircraft's height relative to us. */
export function formationGuide(p:Contact,x:number,y:number,z:number){
  const dx=p.x-x,dz=p.z-z;
  const range=Math.hypot(dx,dz);
  const angle=Math.atan2(dx,-dz);
  const bearing=(Math.round(angle*180/Math.PI)+360)%360;
  const height=Math.round((p.y??y)-y);
  const track=range<1?'—':String(bearing).padStart(3,'0')+'°';
  const distance=range<1000?Math.round(range)+' m':(range/1000).toFixed(1)+' km';
  const relative=Math.abs(height)<3?'Level':(height>0?'↑ ':'↓ ')+Math.abs(height)+' m';
  return {angle,range,readout:track+' · '+distance+' · '+relative};
}
