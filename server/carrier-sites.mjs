// Keep the approach clear of headlands for the first 950 m. On the two
// smaller volcanic maps, the carriers start outside the central reef.
export function teamCarrierSites(map,flagRun=false){
  // The four southern courses have both flags on the same east-west line.
  // Put the northbound port rails (4 m left of centre) directly behind
  // each home flag, with room to clear the deck before entering the gate.
  if(flagRun && map!=='fjord' && map!=='rift'){
    return {red:{x:-646,z:1780,reverse:false},blue:{x:654,z:1780,reverse:false}};
  }
  let x=-1150, z=1380, opposite=1150;
  switch(map){
    case 'coral': x=-220; z=1460; opposite=340; break;
    case 'reach': x=140; opposite=-140; break;
    case 'fjord': x=0; opposite=0; break;
    case 'rift': x=-300; z=650; opposite=300; break;
  }
  return {red:{x,z,reverse:false},blue:{x:opposite,z:-z,reverse:true}};
}
