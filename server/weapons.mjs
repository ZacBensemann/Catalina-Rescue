export function isArenaModelId(id){
  return id==='catalina' || id==='spitfire' || id==='zero' || id==='corsair' || id==='mustang';
}

// Arena guns share one trajectory. From the first hit, a 100-point hull
// takes 700, 675 or 700 ms to destroy with uninterrupted accurate fire.
function weapon(id,label,damage,intervalMs){
  return Object.freeze({id,label,damage,intervalMs,speed:250,lifeSeconds:3.6});
}

export const arenaWeapons=Object.freeze({
  fifty_cal:weapon('fifty_cal','Twin .50',14,100),
  autocannon:weapon('autocannon','20 mm',25,225),
  heavy:weapon('heavy','Heavy',34,350),
});

export function isArenaWeaponId(id){
  return typeof id==='string' && Object.hasOwn(arenaWeapons,id);
}

export const localBoostXp=30;
const boosted=Object.fromEntries(Object.values(arenaWeapons).map(({id,label,damage,intervalMs})=>
  [id,weapon(id,label,damage*115/100,intervalMs)]));

// Only the offline referee may enable the Pilot upgrade. Never take the
// boost flag from a shot, a network room's settings or a player packet.
export function arenaWeapon(id,localBoost=false){
  const key=isArenaWeaponId(id)?id:'fifty_cal';
  return localBoost===true?boosted[key]:arenaWeapons[key];
}
