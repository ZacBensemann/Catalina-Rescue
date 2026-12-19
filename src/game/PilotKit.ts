import {isArenaWeaponId, type ArenaWeaponId} from '../../server/weapons.mjs';
import {isFighter, type Fighter} from '../types.ts';
import {activeProfile, profileKey, profilesSessionOnly} from './Profiles.ts';

/** The last offline dogfight launch. A Mitchell is valid in solo vs bots. */
export type PilotKit = {model:'catalina' | Fighter, weapon:ArenaWeaponId};

const key='mayday.dogfightKit.v1';
const cache=new Map<string,PilotKit>();
const sessionOnly=new Set<string>();

function normalize(model:unknown,weapon:unknown):PilotKit {
  return {
    model:isFighter(model) ? model : 'catalina',
    weapon:isArenaWeaponId(weapon) ? weapon : 'fifty_cal',
  };
}

export function pilotKitSessionOnly(pilotId=activeProfile().id):boolean {
  return profilesSessionOnly() || sessionOnly.has(pilotId);
}

export function readPilotKit(pilotId=activeProfile().id):PilotKit {
  if(!sessionOnly.has(pilotId)){
    try {
      const raw=localStorage.getItem(profileKey(key,pilotId));
      let data;
      try { if(raw)data=JSON.parse(raw); }
      catch { /* A damaged preference can be replaced on the next launch. */ }
      cache.set(pilotId,normalize(data?.model,data?.weapon));
    } catch {
      sessionOnly.add(pilotId);
    }
  }
  const kit=cache.get(pilotId);
  return kit ? {...kit} : normalize(undefined,undefined);
}

export function savePilotKit(model:string,weapon?:string,pilotId=activeProfile().id):PilotKit {
  // Solo vs bots has fixed guns. Keep the pilot's last arena weapon for later.
  const kit=normalize(model,weapon===undefined ? readPilotKit(pilotId).weapon : weapon);
  cache.set(pilotId,kit);
  if(profilesSessionOnly())sessionOnly.add(pilotId);
  if(!sessionOnly.has(pilotId)){
    try { localStorage.setItem(profileKey(key,pilotId),JSON.stringify(kit)); }
    catch { sessionOnly.add(pilotId); }
  }
  return {...kit};
}
