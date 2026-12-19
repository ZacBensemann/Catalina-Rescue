import {isArenaModelId, isArenaWeaponId, type ArenaWeaponId} from '../../server/weapons.mjs';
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

// Keep a failed import available in this tab without leaving an orphaned
// preference on disk. Only the new pilot's staged key can be discarded.
export function discardStagedKit(pilotId:string):void {
  if(!pilotId || pilotId==='default')return;
  sessionOnly.add(pilotId);
  try { localStorage.removeItem(profileKey(key,pilotId)); }
  catch { /* Storage may have become unavailable during import. */ }
}

// Backups require both IDs. Copy only the selection, never derived stats.
export function validatePilotKit(data:unknown):PilotKit | undefined {
  if(data===undefined)return;
  if(data && typeof data==='object' && !Array.isArray(data) && 'model' in data && 'weapon' in data){
    const {model,weapon}=data;
    if((model==='mitchell' || isArenaModelId(model)) && isArenaWeaponId(weapon)){
      if(model==='catalina' && weapon==='fifty_cal')return;
      return {model,weapon};
    }
  }
  throw new Error('Unknown aircraft or weapon in pilot backup.');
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
