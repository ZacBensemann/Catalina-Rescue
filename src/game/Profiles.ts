export type Profile = {id:string, name:string};

const key='mayday.profiles.v1';
const initial:Profile={id:'default',name:'Pilot 1'};
let profiles:Profile[]=[initial];
let active=initial.id;
let memoryOnly=false;
export function profilesSessionOnly(){return memoryOnly;}

function clean(value:unknown){
  if(typeof value!=='string' || /[\p{Cc}\u200b\u202a-\u202e\u2066-\u2069]/u.test(value))return '';
  return value.normalize('NFC').trim().replace(/\s+/gu,' ');
}

function checkName(value:string, except?:string){
  const name=clean(value);
  if(!name || !/[^\p{Cf}\p{M}\s]/u.test(name))throw new Error('Enter a visible pilot name.');
  if([...name].length>24)throw new Error('Use 24 characters or fewer.');
  if(profiles.some(p=>p.id!==except && p.name.toLowerCase()===name.toLowerCase())){
    throw new Error('That pilot name is already in use.');
  }
  return name;
}

// Refresh names before edits so a second tab cannot overwrite a pilot just
// added elsewhere. Only load the saved selection when opening this tab.
function refresh(opening=false){
  if(memoryOnly)return;
  let raw;
  try {raw=localStorage.getItem(key);}
  catch {memoryOnly=true;return;}
  if(!raw)return;
  let data;
  try {data=JSON.parse(raw);}
  catch {return;}
  if(!Array.isArray(data?.profiles))return;
  const rows:Profile[]=[];
  const ids=new Set<string>(),names=new Set<string>();
  for(const row of data.profiles){
    const id=row?.id,name=clean(row?.name);
    if(typeof id!=='string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(id) || ids.has(id))continue;
    if(!/[^\p{Cf}\p{M}\s]/u.test(name) || [...name].length>24 || names.has(name.toLowerCase()))continue;
    ids.add(id);
    names.add(name.toLowerCase());
    rows.push({id,name});
  }
  // Never redirect an active career to a different ID if storage is damaged.
  if(!ids.has(initial.id) || !ids.has(active))return;
  profiles=rows;
  if(opening && ids.has(data.active))active=data.active;
}

refresh(true);

function save(){
  if(!memoryOnly){
    try {localStorage.setItem(key,JSON.stringify({active,profiles}));}
    catch {memoryOnly=true;}
  }
  return selected();
}

function selected():Profile {
  return {...profiles.find(p=>p.id===active)!};
}

export function profileKey(base:string,id=activeProfile().id):string {
  return id===initial.id ? base : base+'.'+id;
}

export function activeProfile():Profile {
  refresh();
  return selected();
}

export function listProfiles():Profile[] {
  refresh();
  return profiles.map(p=>({...p}));
}

export function createProfile(name:string, stage?:(id:string)=>boolean):Profile {
  refresh();
  const label=checkName(name);
  // getRandomValues also works on plain HTTP when playing on a local network.
  const id=Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
  const previous=active;
  profiles.push({id,name:label});
  active=id;
  // Make a pending pilot available to the import validators, but publish its
  // ID to other tabs only after all of its data has been persisted.
  if(stage){
    try {
      if(!stage(id))memoryOnly=true;
    } catch(error){
      active=previous;
      profiles=profiles.filter(p=>p.id!==id);
      throw error;
    }
  }
  return save();
}

export function renameProfile(name:string):Profile {
  refresh();
  const label=checkName(name,active);
  profiles=profiles.map(p=>p.id===active ? {id:active,name:label} : p);
  return save();
}

export function selectProfile(id:string):Profile {
  refresh();
  if(!profiles.some(p=>p.id===id))throw new Error('Choose a pilot from the list.');
  active=id;
  return save();
}
