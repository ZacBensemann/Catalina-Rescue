import {careerRank} from './Career.ts';
import {discardStagedLivery, getLivery, liveries, liverySessionOnly, setLivery} from './Livery.ts';
import {discardStagedLog, exportLog, importLog, logCareer, logSessionOnly, validateLog} from './PilotLog.ts';
import {bestsSessionOnly, discardStagedBests, exportBests, importBests, validateBests} from './PersonalBests.ts';
import {activeProfile, createProfile, listProfiles, profilesSessionOnly, type Profile} from './Profiles.ts';
import {discardStagedKit, pilotKitSessionOnly, readPilotKit, savePilotKit, validatePilotKit} from './PilotKit.ts';

const format='mayday.pilot';
const version=1;

export function serializeProfile():string {
  const {id,name}=activeProfile();
  const log=exportLog(id);
  const livery=getLivery(careerRank(logCareer(log)).xp,id).id;
  // Export portable fields only. The active profile ID, local multiplayer match
  // references and all connection settings belong to the original browser.
  const flights=log.flights.map(({aircraft,mode,seconds,score,kills,captures,assists,deaths,rescued,result,at,service})=>
    ({aircraft,mode,seconds,score,kills,captures,assists,deaths,rescued,result,at,service}));
  const {flights:count,seconds,score,kills,assists,deaths,rescued,bestKills,service}=log.archived;
  const archived={flights:count,seconds,score,kills,assists,deaths,rescued,bestKills,service};
  const times=exportBests(id);
  // Only fastest times travel. Per-division splits and flight traces stay local.
  const bests=Object.values(times).some(entries=>Object.keys(entries).length) ? times : undefined;
  const kit=validatePilotKit(readPilotKit(id));
  return JSON.stringify({format,version,name,livery,log:{flights,archived},bests,kit},null,2);
}

function unusedName(value:unknown){
  if(typeof value!=='string' || /\p{Cc}/u.test(value))throw new Error('Invalid pilot name in backup.');
  const name=value.normalize('NFC').trim().replace(/\s+/gu,' ');
  const names=new Set(listProfiles().map(p=>p.name.toLowerCase()));
  if(!names.has(name.toLowerCase()))return name;
  for(let n=2;;n++){
    const suffix=` (${n})`;
    const copy=[...name].slice(0,24-suffix.length).join('').trimEnd()+suffix;
    if(!names.has(copy.toLowerCase()))return copy;
  }
}

export function restoreProfile(raw:string):Profile {
  if(typeof raw!=='string' || raw.length>1024*1024)throw new Error('Choose a pilot backup under 1 MB.');
  let data;
  try {data=JSON.parse(raw.replace(/^\uFEFF/,''));}
  catch {throw new Error('Choose a valid pilot backup JSON file.');}
  if(data?.format!==format || data.version!==version)throw new Error('Unsupported pilot backup format or version.');
  const name=unusedName(data.name);
  const log=validateLog(data.log);
  const bests=validateBests(data.bests);
  const kit=validatePilotKit(data.kit);
  const {xp}=careerRank(logCareer(log));
  if(!liveries.some(p=>p.id===data.livery && p.xp<=xp))throw new Error('This paint is unknown or locked for this pilot.');
  // Create a new ID only after validating the entire backup. Never take an ID
  // from the file, even when its pilot name happens to be available locally.
  const pilot=createProfile(name,id=>{
    importLog(log,id);
    if(data.bests!==undefined){
      try {importBests(bests,id);}
      catch(error){
        discardStagedLog(id);
        throw error;
      }
    }
    setLivery(data.livery,xp,id);
    if(kit)savePilotKit(kit.model,kit.weapon,id);
    return !logSessionOnly(id) && !liverySessionOnly(id) && !bestsSessionOnly(id) && !pilotKitSessionOnly(id);
  });
  // A quota failure can occur on any key, including the roster itself.
  // Keep this copy usable in memory, leaving the previous disk career intact.
  if(profilesSessionOnly()){
    discardStagedLog(pilot.id);
    discardStagedLivery(pilot.id);
    if(kit)discardStagedKit(pilot.id);
    if(data.bests!==undefined)discardStagedBests(pilot.id);
  }
  return pilot;
}
