export type ArenaModelId='catalina'|'spitfire'|'zero'|'corsair'|'mustang';
export function isArenaModelId(id:unknown):id is ArenaModelId;
export type ArenaWeaponId='fifty_cal'|'autocannon'|'heavy';
export type ArenaWeapon=Readonly<{
  id:ArenaWeaponId;
  label:string;
  damage:number;
  intervalMs:number;
  speed:number;
  lifeSeconds:number;
}>;
export const arenaWeapons:Readonly<Record<ArenaWeaponId,ArenaWeapon>>;
export const localBoostXp:30;
export function isArenaWeaponId(id:unknown):id is ArenaWeaponId;
export function arenaWeapon(id:unknown,localBoost?:boolean):ArenaWeapon;
