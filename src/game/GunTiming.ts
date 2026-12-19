// Seconds. Keep the fraction of a frame past the firing deadline only
// until this frame's trigger decision. An idle gun never banks free shots.
export function advanceGunCooldown(remaining:number,dt:number):number {
  if(remaining<=0)return 0;
  if(!Number.isFinite(dt) || dt<=0)return remaining;
  const next=remaining-dt;
  return Math.abs(next)<1e-9 ? 0 : next;
}

// Call once after an actual shot. The arena accepts Twin .50 shots 65 ms
// apart and gives the slower guns 25 ms of jitter allowance. Use at most
// that much credit even if a frame was delayed for much longer.
export function nextGunCooldown(remaining:number,fireRate:number):number {
  const interval=1/fireRate;
  return Math.max(.065,interval+Math.max(-.025,Math.min(0,remaining)));
}
