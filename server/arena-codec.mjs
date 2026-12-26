import {isArenaModelId, isArenaWeaponId} from './weapons.mjs';

const count = n => Number.isSafeInteger(n) && n >= 0;
const percent = n => Number.isFinite(n) && n >= 0 && n <= 100;
const flag = v => typeof v === 'boolean';
export const isArenaLivery = v => v === 'stock' || v === 'rescue' || v === 'lagoon' || v === 'night';
const label = v => typeof v === 'string' && v.length > 0 && v.length <= 64;
const record = v => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;

function vector(v, size, check) {
  if (!Array.isArray(v) || v.length !== size) return false;
  for (let i = 0; i < size; i++) if (!check(v[i])) return false;
  return true;
}

const rescueKeys = new Set(['x', 'y', 'z', 'signal', 'progress', 'by', 'savedBy', 'onLand']);
function rescue(v) {
  return record(v) && Number.isFinite(v.x) && Number.isFinite(v.y) && v.y >= 0 &&
    Number.isFinite(v.z) && count(v.signal) && v.signal <= 120 &&
    Number.isFinite(v.progress) && v.progress >= 0 && v.progress <= 1 &&
    (v.by === undefined || label(v.by)) && (v.savedBy === undefined || label(v.savedBy)) &&
    (v.onLand === undefined || flag(v.onLand)) &&
    Object.keys(v).every(key => rescueKeys.has(key));
}

// Only present damage, rescue, bot and launch details pay for their field names.
// This list also prevents extra fields from overriding core values on decode.
const extras = {
  livery: isArenaLivery,
  repair: count, deck: flag, deckProtected: flag,
  nextModel: isArenaModelId, nextWeapon: isArenaWeaponId,
  bot: flag, name: label, skill: v => v === 'cadet' || v === 'veteran' || v === 'ace',
  surfaces: v => vector(v, 3, percent),
  engines: v => vector(v, 2, percent),
  fire: v => record(v) && Object.keys(v).length === 3 &&
    count(v.mask) && v.mask <= 3 && Number.isFinite(v.age) && v.age >= 0 &&
    Number.isFinite(v.idle) && v.idle >= 0,
  shotDown: flag, killerId: label, graze: v => v === 1 || v === 2,
  leak: flag, flood: percent, sunk: flag, collision: flag, bailed: flag,
  rescue, rescues: v => count(v) && v > 0,
};
const extraKeys = Object.keys(extras);

export function packArenaRows(rows) {
  return rows.map(r => {
    const packed = [r.id, r.slot, r.team ?? null, r.life, r.hp, r.kills, r.deaths,
      r.assists ?? null, r.gunHits ?? null, r.model, r.weapon, r.pose, r.seconds];
    let detail;
    for (const key of extraKeys) {
      if (r[key] !== undefined) (detail ??= {})[key] = r[key];
    }
    if (detail) packed.push(detail);
    return packed;
  });
}

// Decode a whole snapshot or drop it. No state depends on a previous packet.
export function unpackArenaRows(packed) {
  if (!Array.isArray(packed) || packed.length < 1 || packed.length > 16) return null;
  const rows = [];
  const ids = new Set();
  let slots = 0;
  for (const tuple of packed) {
    if (!Array.isArray(tuple) || (tuple.length !== 13 && tuple.length !== 14)) return null;
    const [id, slot, team, life, hp, kills, deaths, assists, gunHits, model, weapon, pose, seconds, detail] = tuple;
    if (!label(id) || ids.has(id) || !count(slot) || slot >= 16 || (slots & (1 << slot)) ||
        (team !== null && team !== 'red' && team !== 'blue') ||
        !count(life) || !percent(hp) || !count(kills) || !count(deaths) ||
        (assists !== null && !count(assists)) || (gunHits !== null && !count(gunHits)) ||
        !isArenaModelId(model) || !isArenaWeaponId(weapon) ||
        (pose !== null && !vector(pose, 10, Number.isFinite)) || !count(seconds)) return null;
    ids.add(id);
    slots |= 1 << slot;
    const row = {id, slot, life, hp, kills, deaths, model, weapon, pose, seconds};
    if (team !== null) row.team = team;
    if (assists !== null) row.assists = assists;
    if (gunHits !== null) row.gunHits = gunHits;
    if (tuple.length === 14) {
      if (!record(detail)) return null;
      for (const key of Object.keys(detail)) {
        if (!Object.hasOwn(extras, key) || !extras[key](detail[key])) return null;
        row[key] = detail[key];
      }
    }
    rows.push(row);
  }
  return rows;
}
