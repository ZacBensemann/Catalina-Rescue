import {isArenaModelId, isArenaWeaponId} from './weapons.mjs';

// Mirror the portable v1 format in ProfileBackup.ts without loading browser code.
// Reconstruct every level so local IDs and multiplayer references stay private.
const paintXP = new Map([['stock', 0], ['rescue', 0], ['lagoon', 30], ['night', 120]]);
const maps = ['lagoon', 'spires', 'coral', 'reach', 'fjord', 'rift'];
const unsafeText = /[\p{Cc}\p{Cs}\u200b\u202a-\u202e\u2066-\u2069]/u;
const counts = ['flights', 'kills', 'assists', 'deaths', 'rescued'];
const awardIds = new Set(['prayer','wing','ditch','guardian','glide','storm','deck','low','crew','survivor']);
const serviceLimits = {lowMetres:1e12, landings:1e7, peakMetres:100000};

function check(valid) {
  if (!valid) throw new Error('Invalid pilot backup.');
}

function object(value) {
  check(value !== null && typeof value === 'object' && !Array.isArray(value));
  const proto = Object.getPrototypeOf(value);
  check(proto === Object.prototype || proto === null);
  return value;
}

function text(value, name = false) {
  check(typeof value === 'string' && value.length <= 100 && !unsafeText.test(value));
  const label = value.normalize('NFC').trim().replace(/\s+/gu, ' ');
  check(/[^\p{Cf}\p{M}\s]/u.test(label));
  if (name) check([...label].length <= 24);
  return label;
}

const count = n => Number.isSafeInteger(n) && n >= 0;
const bounded = n => Number.isFinite(n) && Math.abs(n) <= Number.MAX_SAFE_INTEGER;

function serviceRecord(input) {
  const clean = {};
  for (const [field, value] of Object.entries(object(input))) {
    if (field === 'awards') {
      check(Array.isArray(value) && value.length > 0 && value.length <= awardIds.size);
      const unique = new Set(value);
      check(unique.size === value.length);
      for (const id of unique) check(awardIds.has(id));
      clean.awards = [...unique];
    } else {
      check(Object.hasOwn(serviceLimits, field) && count(value) && value <= serviceLimits[field]);
      clean[field] = value;
    }
  }
  check(Object.keys(clean).length > 0);
  return clean;
}

function stats(row) {
  const {seconds, score, kills, assists, deaths, rescued} = object(row);
  check(bounded(seconds) && seconds >= 0 && bounded(score));
  check([kills, assists, deaths, rescued].every(count));
  return {seconds, score, kills, assists, deaths, rescued};
}

function flight(row) {
  const fields = stats(row);
  const {aircraft, mode, result, at} = row;
  check(count(at) && at <= 8.64e15);
  const clean = {aircraft:text(aircraft), mode:text(mode), ...fields, result:text(result), at};
  if (row.captures !== undefined) {
    check(count(row.captures));
    clean.captures = row.captures;
  }
  if (row.service !== undefined) clean.service = serviceRecord(row.service);
  return clean;
}

function archive(row) {
  const fields = stats(row);
  const {flights, bestKills} = row;
  check(count(flights) && count(bestKills) && bestKills <= fields.kills);
  check(bestKills * flights >= fields.kills);
  if (!flights) check(Object.values(fields).every(n => n === 0));
  const clean = {flights, ...fields, bestKills};
  if (row.service !== undefined) {
    check(flights > 0);
    clean.service = serviceRecord(row.service);
  }
  return clean;
}

function bestTimes(input) {
  const result = {orangeSmoke:{}, circuit:{}};
  for (const [mode, times] of Object.entries(object(input))) {
    check(mode==='canyon' || Object.hasOwn(result, mode));
    for (const [map, seconds] of Object.entries(object(times))) {
      check(maps.includes(map) && bounded(seconds) && seconds > 0);
      (result[mode] ??= {})[map] = seconds;
    }
  }
  return result;
}

export function validateBackup(backup) {
  const {format, version, name, livery, log, bests, kit} = object(backup);
  check(format === 'mayday.pilot' && version === 1 && paintXP.has(livery));
  const {flights:recent, archived:history} = object(log);
  check(Array.isArray(recent) && recent.length <= 100);
  const archived = archive(history);
  const flights = Array.from(recent, flight).sort((a, b) => b.at - a.at);
  const total = {...archived};
  for (const row of flights) {
    for (const key of counts) {
      total[key] += key === 'flights' ? 1 : row[key];
      check(count(total[key]));
    }
    total.seconds += row.seconds;
    total.score += row.score;
    check(bounded(total.seconds) && bounded(total.score));
  }
  // Match careerRank: round accumulated flight time once, to the nearest ms.
  const base = Math.floor(Math.round(total.seconds * 1000) / 10000);
  const bonus = total.kills * 3 + total.assists * 2 + total.rescued * 6;
  check(base + Math.min(bonus, Math.floor(base / 2)) >= paintXP.get(livery));
  const clean = {format, version, name:text(name, true), livery, log:{flights, archived}};
  if (bests !== undefined) clean.bests = bestTimes(bests);
  if (kit !== undefined) {
    const {model, weapon} = object(kit);
    check((model === 'mitchell' || isArenaModelId(model)) && isArenaWeaponId(weapon));
    if (model !== 'catalina' || weapon !== 'fifty_cal') clean.kit = {model, weapon};
  }
  return clean;
}
