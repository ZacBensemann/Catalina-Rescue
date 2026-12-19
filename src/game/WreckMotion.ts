// Evaluate from elapsed seconds so a late join sees the same wreck as the lead.
// Subtract depth from the sampled sea surface. Angles and phase are radians.
export function wreckMotion(age:number, phase:number){
  const t=Math.max(0,age);
  const u=Math.min(1,t/10);
  const settled=u*u*(3-2*u);
  const wash=Math.min(1,t)*Math.exp(-.52*t);
  const side=Math.cos(phase)>=0 ? 1 : -1;
  return {
    depth:1.8*settled,
    roll:side*(.39*settled+.19*wash*Math.sin(2.4*t))+.035*settled*Math.sin(1.45*t+phase),
    pitch:.095*settled+.055*wash*Math.sin(1.9*t)+.014*settled*Math.sin(.94*t+phase),
    smoke:Math.max(0,1-t/35)**2,
  };
}
