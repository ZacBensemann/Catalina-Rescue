/// <reference types="vite/client" />
import {activeProfile, createProfile, listProfiles, profilesSessionOnly, renameProfile, selectProfile} from '../game/Profiles';
import {serializeProfile, restoreProfile} from '../game/ProfileBackup';
import {logSessionOnly} from '../game/PilotLog';
import {pilotKitSessionOnly} from '../game/PilotKit';
import {liverySessionOnly} from '../game/Livery';
import {bestsSessionOnly, exportBests} from '../game/PersonalBests';
import {pacificMaps, type PacificMap} from '../world/PacificMaps';

const byteLimit=1024*1024;

function mountBests(host:HTMLElement,id:string){
  const bests=exportBests(id);
  const modes:(keyof typeof bests)[]=['orangeSmoke','circuit'];
  if(bests.canyon)modes.push('canyon');
  const maps=(Object.keys(pacificMaps) as PacificMap[]).filter(map=>
    modes.some(mode=>bests[mode]?.[map]!==undefined));
  if(!maps.length)return;
  const section=document.createElement('details');
  section.id='profile-bests';
  section.innerHTML=`
    <summary>Personal bests</summary>
    <table aria-label="Fastest completion times">
      <thead><tr><th scope="col">Map</th><th scope="col">Orange Smoke</th><th scope="col">Circuit</th>${bests.canyon?'<th scope="col">Canyon Run</th>':''}</tr></thead>
      <tbody></tbody>
    </table>`;
  const body=section.querySelector('tbody')!;
  for(const map of maps){
    const row=body.insertRow();
    row.dataset.map=map;
    const label=document.createElement('th');
    label.scope='row';
    label.textContent=pacificMaps[map].name;
    row.append(label);
    for(const mode of modes){
      const time=bests[mode]?.[map];
      const cell=row.insertCell();
      cell.dataset.mode=mode;
      cell.textContent=time===undefined?'—':time.toFixed(1)+' s';
      if(time===undefined)cell.setAttribute('aria-label','No time recorded');
    }
  }
  host.append(section);
}

export function refreshProfileStorage(dialog:HTMLElement):void {
  const storage=dialog.querySelector<HTMLElement>('#profile-storage');
  if(!storage)return;
  const {id}=activeProfile();
  const temporary=profilesSessionOnly() || logSessionOnly(id) || bestsSessionOnly(id) || pilotKitSessionOnly(id);
  const paintOnly=liverySessionOnly(id);
  storage.toggleAttribute('data-session',temporary || paintOnly);
  const text=temporary ? 'Storage unavailable. Download a backup before closing or reloading this tab.'
    : paintOnly ? 'Paint is saved for this tab only. Download a backup to keep your selection.'
    : 'Saved in this browser only. Back up before clearing site data.';
  if(storage.textContent!==text)storage.textContent=text;
}

export function mountProfiles(host:HTMLElement, refresh:()=>void, locked:boolean|(()=>boolean)):void {
  const isLocked=()=>typeof locked==='function' ? locked() : locked;
  host.id='pilot-log-profiles';
  host.innerHTML=`
    <div class="profile-picker">
      <label for="profile-select">Pilot</label>
      <select id="profile-select" aria-describedby="profile-message"></select>
      <button type="button" id="profile-new">New pilot</button>
      <button type="button" id="profile-rename">Rename</button>
    </div>
    <form class="profile-editor" hidden>
      <label for="profile-name">Name</label>
      <input id="profile-name" type="text" placeholder="Pilot name" autocomplete="off"
        aria-describedby="profile-message" spellcheck="false" enterkeyhint="done">
      <button type="submit" id="profile-save">Save</button>
      <button type="button" id="profile-cancel">Cancel</button>
    </form>
    <p id="profile-message" role="status" hidden></p>
    <p id="profile-storage" role="status"></p>
    <details id="profile-transfer">
      <summary>Transfer pilot</summary>
      <p>Backups include your career, paint, best times and starting equipment for offline dogfights. Import creates a new pilot. Choose a UTF-8 JSON file up to 1 MB.</p>
      <div class="profile-transfer-actions">
        <button type="button" id="profile-export">Download backup</button>
        <button type="button" id="profile-import">Import backup</button>
        <input type="file" id="profile-file" accept=".json,application/json" hidden>
      </div>
      <p id="profile-transfer-status" role="status" hidden></p>
    </details>`;
  const picker=host.querySelector<HTMLElement>('.profile-picker')!;
  const select=host.querySelector<HTMLSelectElement>('#profile-select')!;
  const create=host.querySelector<HTMLButtonElement>('#profile-new')!;
  const rename=host.querySelector<HTMLButtonElement>('#profile-rename')!;
  const form=host.querySelector('form')!;
  const name=host.querySelector<HTMLInputElement>('#profile-name')!;
  const save=host.querySelector<HTMLButtonElement>('#profile-save')!;
  const feedback=host.querySelector<HTMLElement>('#profile-message')!;
  const current=activeProfile();
  for(const pilot of listProfiles())select.add(new Option(pilot.name,pilot.id));
  select.value=current.id;
  mountBests(host,current.id);
  refreshProfileStorage(host);
  const transfer=host.querySelector<HTMLDetailsElement>('#profile-transfer')!;
  const download=host.querySelector<HTMLButtonElement>('#profile-export')!;
  const upload=host.querySelector<HTMLButtonElement>('#profile-import')!;
  const file=host.querySelector<HTMLInputElement>('#profile-file')!;
  const status=host.querySelector<HTMLElement>('#profile-transfer-status')!;
  if(isLocked()){
    select.disabled=create.disabled=rename.disabled=download.disabled=upload.disabled=file.disabled=true;
    feedback.textContent='Finish your flight and leave multiplayer before changing pilots.';
    feedback.hidden=false;
    return;
  }

  if(import.meta.env.VITE_PUBLIC_BUILD!=='true' && document.querySelector('meta[name="local-pilot-accounts"]')){
    void import('./PilotAccount').then(({mountAccount})=>{
      if(host.isConnected && !isLocked())mountAccount(host,refresh,isLocked);
    });
  }
  function report(text:string,error=false){
    status.textContent=text;
    status.toggleAttribute('data-error',error);
    status.hidden=false;
    if(error && status.isConnected && transfer.open)status.scrollIntoView({block:'nearest'});
  }
  download.addEventListener('click',()=>{
    if(isLocked())return;
    try{
      const blob=new Blob([serializeProfile()],{type:'application/json;charset=utf-8'});
      if(blob.size>byteLimit)throw new Error('This backup exceeds the 1 MB limit.');
      const link=document.createElement('a');
      link.download='mayday-pilot.json';
      link.href=URL.createObjectURL(blob);
      try{link.click();}
      finally{setTimeout(()=>URL.revokeObjectURL(link.href),30000);}
      report('Backup download requested.');
    }catch(error){
      report(error instanceof Error ? error.message : 'Could not download this pilot.',true);
    }
  });
  upload.addEventListener('click',()=>{if(!isLocked())file.click();});
  file.addEventListener('change',async()=>{
    const source=file.files?.[0];
    file.value='';
    if(!source || file.disabled || isLocked())return;
    if(!/\.json$/i.test(source.name) || source.size>byteLimit){
      report('Choose a .json file up to 1 MB.',true);
      return;
    }
    upload.disabled=file.disabled=true;
    report('Reading backup…');
    try{
      const bytes=await source.arrayBuffer();
      // A new flight, profile switch or logbook close can invalidate a pending read.
      if(!host.isConnected || !host.contains(file) || host.closest('dialog')?.open===false ||
         isLocked() || select.disabled || transfer.hidden || current.id!==activeProfile().id)return;
      let raw:string;
      try{raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
      catch{throw new Error('Choose a UTF-8 JSON backup.');}
      restoreProfile(raw);
    }catch(error){
      report(error instanceof Error ? error.message : 'Could not read this pilot backup.',true);
      return;
    }finally{
      upload.disabled=file.disabled=isLocked();
    }
    refresh();
  });

  function message(text='',error=false){
    feedback.textContent=text;
    feedback.hidden=!text;
    feedback.toggleAttribute('data-error',error);
    if(error && !form.hidden)name.setAttribute('aria-invalid','true');
    else name.removeAttribute('aria-invalid');
  }
  function apply(change:()=>void){
    if(isLocked())return;
    try{
      change();
    }catch(error){
      select.value=current.id;
      message(error instanceof Error ? error.message : 'Unable to update this pilot.',true);
      if(!form.hidden)name.focus();
      return;
    }
    refresh();
  }
  let trigger=create;
  function edit(button:HTMLButtonElement){
    if(isLocked())return;
    trigger=button;
    status.hidden=true;
    transfer.hidden=true;
    picker.hidden=true;
    form.hidden=false;
    save.textContent=button===create?'Create':'Save';
    name.value=button===create?'':current.name;
    message('Use 1–24 characters.');
    name.focus();
    name.select();
  }
  function cancel(){
    form.hidden=true;
    transfer.hidden=false;
    picker.hidden=false;
    message();
    trigger.focus();
  }
  select.addEventListener('change',()=>apply(()=>selectProfile(select.value)));
  create.addEventListener('click',()=>edit(create));
  rename.addEventListener('click',()=>edit(rename));
  form.querySelector('#profile-cancel')!.addEventListener('click',cancel);
  form.addEventListener('keydown',event=>{
    if(event.key==='Escape' && !event.isComposing){
      event.preventDefault();
      cancel();
    }
  });
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if(!form.hidden)apply(()=>trigger===create ? createProfile(name.value) : renameProfile(name.value));
  });
}
