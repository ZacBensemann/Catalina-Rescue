// Air starts face the enemy flag. Mirror the formation for each team
// so both first pilots have the same route and pass on separate tracks.
export function flagLaunch(bases,team,slot){
  const from=bases[team],to=bases[team==='red'?'blue':'red'];
  const dx=to.x-from.x,dz=to.z-from.z,span=Math.hypot(dx,dz);
  const fx=dx/span,fz=dz/span;
  // Mirrored slot pairs spread across the wings before filling higher
  // and lower flights. Slot identity is stable when other pilots leave.
  const seat=team==='red'?slot:slot^1;
  const lane=[45,-135,225,-315][(seat>>1)&3];
  const rank=(seat>>3)*2+(seat&1);
  const y=[550,710,390,870][rank];
  const x=from.x-fx*60-fz*lane,z=from.z-fz*60+fx*lane;
  // Aim inside the ring, retaining lateral clearance through the merge.
  const trim=lane*.44;
  return {x,y,z,yaw:Math.atan2(-(dx+fx*60+fz*trim),-(dz+fz*60-fx*trim))};
}
