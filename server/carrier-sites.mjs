// Keep the approach clear of headlands for the first 950 m. On the two
// smaller volcanic maps, the carriers start outside the central reef.
export function teamCarrierSites(map){
  let x=-1150, z=1380, opposite=1150;
  switch(map){
    case 'coral': x=-220; z=1460; opposite=340; break;
    case 'reach': x=140; opposite=-140; break;
    case 'fjord': x=0; opposite=0; break;
    case 'rift': x=-300; z=650; opposite=300; break;
  }
  return {red:{x,z,reverse:false},blue:{x:opposite,z:-z,reverse:true}};
}
