// Both nacelles share a fire clock. Losing the other engine cannot buy
// another grace period or double the rate of hull damage.
export function ignite(row,index){
  const fire=row.fire??={mask:0,age:0,idle:0};
  fire.mask|=1<<index;
}

// Count whole damage points across tick boundaries, including ticks that
// straddle the transition from a nacelle fire to a burning wing.
function damageAt(ms){
  if(ms<=4000)return 0;
  if(ms<=12000)return Math.floor((ms-4000)/500);
  return 16+Math.floor((ms-12000)/200);
}

export function advanceFire(row,dtSeconds,nowMs){
  const fire=row.fire;
  if(!fire || !row.hp || !(dtSeconds>0))return false;
  const cooling=nowMs-row.at<=500 && (row.throttle<=.1 || row.repairStart!==undefined);
  const idle=cooling?Math.round(fire.idle*1000):0;
  const step=Math.min(Math.round(dtSeconds*1000),3000-idle);
  const before=Math.round(fire.age*1000);
  const after=before+step;
  fire.age=after/1000;
  fire.idle=cooling?(idle+step)/1000:0;
  const damage=damageAt(after)-damageAt(before);
  row.hp=Math.max(0,row.hp-damage);
  const spread=damageAt(after)-damageAt(Math.max(before,12000));
  if(spread>0){
    row.surfaces??=[0,0,0];
    for(let i=0;i<2;i++){
      if(fire.mask & (1<<i))row.surfaces[i]=Math.min(100,row.surfaces[i]+spread);
    }
  }
  if(fire.idle>=3 || !row.hp)row.fire=undefined;
  return row.hp===0;
}
