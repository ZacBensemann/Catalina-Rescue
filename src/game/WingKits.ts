import type {LoadoutConfig} from '../types';

// Shared guns keep the lead's projectile cadence and damage checks consistent.
export function wingKit(id?:string):LoadoutConfig {
  const standard:LoadoutConfig={airframe:'rescue',turret:'fifty_cal',engines:'standard',opsGear:'fast_winch'};
  if(id==='gunship')return {...standard,airframe:'gunship',opsGear:'reinforced_hull'};
  if(id==='scout')return {...standard,airframe:'scout',engines:'supercharged'};
  return standard;
}

export function kitLabel(kit:LoadoutConfig){
  const frame={rescue:'PBY Rescue',gunship:'PBY Gunship',scout:'XP-44 Scout'}[kit.airframe];
  const gun={fifty_cal:'Twin .50',autocannon:'20 mm',flak:'Flak'}[kit.turret];
  const gear={fast_winch:'Winch',rapid_defuser:'Defuser',reinforced_hull:'Armor'}[kit.opsGear];
  return [frame,gun,kit.engines==='standard'?'Standard':'Supercharged',gear].join(' · ');
}
