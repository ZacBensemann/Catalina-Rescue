import type {PilotInput} from '../types';
import type {FlightDynamics} from '../physics/FlightDynamics';
import type {DeckHud} from './DeckQualification';

const limit=(v:number,range:number)=>Math.max(-range,Math.min(range,v));

// Follow the moving glide path with aerodynamic controls only. The pilot
// owns power, gear, flaps and trim. Stick deflection overrides each axis.
export function deckAssist(f:FlightDynamics,h:DeckHud,input:PilotInput):PilotInput {
  if(h.phase!=='approach' || f.grounded || f.telemetry.isOnWater ||
      f.telemetry.isInverted || f.telemetry.airspeedMs<28 || Math.abs(h.bank)>45)return input;
  const v=f.velocity,w=f.angularVelocity;
  const descent=limit((v.z+7)*Math.tan(3.5*Math.PI/180)-h.glide*.5,4.5);
  const correction=limit(-h.line*.4,4)-v.x;
  const slip=h.distance<85 ? v.dot(f.getRightVector()) : 0;
  const mix=(raw:number,aid:number)=>limit(raw+aid*(1-Math.min(1,Math.abs(raw)*2)),1);
  return {...input,
    pitch:mix(input.pitch,limit(.085*(descent-v.y)-w.x*.48+.01,.45)),
    roll:mix(input.roll,limit((limit(correction*3,12)-h.bank)*.04+w.z*.36,.6)),
    yaw:mix(input.yaw,limit(correction*.056+w.y*.35+slip*.07,.55))};
}
