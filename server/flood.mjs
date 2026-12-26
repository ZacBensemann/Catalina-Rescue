// The arena clock advances in milliseconds. Store thousandths during each
// calculation so many small ticks reach exactly the same sinking threshold.
export function advanceFlood(r,dt,now,waterLevel=0){
  if(!r.leak || !(r.hp>0) || !r.pose || !(dt>0) || !Number.isFinite(dt))return false;
  const age=now-r.at,y=r.pose[1]-waterLevel;
  const vx=r.pose[7],vz=r.pose[9];
  if(!(age>=0 && age<=500) || !Number.isFinite(y) || y < -3 ||
    !Number.isFinite(vx) || !Number.isFinite(vz))return false;
  // Current clients sample the local wave. Older ones use the calm waterline.
  // Accepted mooring is also evidence of contact on a wave crest, even when
  // a legacy client does not send a separate onWater flag.
  const pumping=r.repairStart!==undefined;
  const wet=y<=7 && (typeof r.onWater==='boolean' ? r.onWater : pumping || y<=2.15);
  // While planing, less hull is submerged, allowing time to slow for repairs.
  const planing=vx*vx+vz*vz>15**2;
  const rate=!wet ? -1 : pumping ? -10 : planing ? 2 : 5;
  const amount=Math.round((r.flood??0)*1000)+rate*Math.round(dt*1000);
  r.flood=Math.min(100000,Math.max(0,amount))/1000;
  return r.flood===100;
}
