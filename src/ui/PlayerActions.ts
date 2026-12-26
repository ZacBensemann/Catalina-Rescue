import type {RoomPlayer} from '../net/MultiplayerProtocol';
import type {MultiplayerClient} from '../net/MultiplayerClient';
import {downloadIncidentReport} from './IncidentReport';
import './player-actions.css';

/** Keep report notes and any removal confirmation scoped to one room and pilot. */
export function openPlayerActions(player:RoomPlayer,net:MultiplayerClient):void{
  if(!net.inRoom||player.id===net.playerId||document.querySelector('#player-actions[open]'))return;
  const room=net.roomCode;
  const target=()=>net.inRoom&&net.roomCode===room&&net.playerId!==player.id
    ?net.players.find(p=>p.id===player.id):undefined;
  if(!target())return;
  const dialog=document.createElement('dialog');
  dialog.id='player-actions';
  dialog.setAttribute('aria-labelledby','player-heading player-callsign');
  dialog.innerHTML=`
    <header>
      <div><span id="player-heading">Player actions</span><bdi id="player-callsign"></bdi></div>
      <button type="button" id="player-close" aria-label="Close player actions" autofocus>×</button>
    </header>
    <div id="player-options">
      <button type="button" id="player-remove" hidden>Remove from room…</button>
      <section aria-labelledby="player-report-title">
        <h2 id="player-report-title">Incident report</h2>
        <p id="player-report-info">Save a text file on this device with the UTC time, player ID, callsign, seat, reason and your notes. Nothing is uploaded.</p>
        <label for="player-report-reason">Reason</label>
        <select id="player-report-reason">
          <option value="harassment">Harassment or abusive chat</option>
          <option value="cheating">Suspected cheating</option>
          <option value="disruption">Disruptive play</option>
          <option value="other">Other</option>
        </select>
        <label for="player-report-notes">Notes (optional)</label>
        <textarea id="player-report-notes" rows="3" maxlength="500" placeholder="Describe what happened"></textarea>
        <button type="button" id="player-report-save" aria-describedby="player-report-info">Save report on device</button>
      </section>
    </div>
    <section id="player-removal" aria-labelledby="player-removal-title" hidden>
      <h2 id="player-removal-title">Remove this player?</h2>
      <p>They will leave the room and any active match immediately. Everyone else stays connected.</p>
      <label id="player-lock-label"><input id="player-remove-lock" type="checkbox"> Lock room after removal</label>
      <p id="player-lock-info"></p>
      <div class="player-decisions">
        <button type="button" id="player-remove-cancel">Cancel</button>
        <button type="button" id="player-confirm-remove" aria-describedby="player-lock-info">Remove player</button>
      </div>
    </section>
    <div id="player-action-status" role="status"></div>`;
  const el=(id:string)=>dialog.querySelector<HTMLElement>('#player-'+id)!;
  const callsign=el('callsign'),options=el('options'),removal=el('removal'),remove=el('remove');
  const reason=el('report-reason') as HTMLSelectElement;
  const notes=el('report-notes') as HTMLTextAreaElement;
  const lock=el('remove-lock') as HTMLInputElement;
  const confirm=el('confirm-remove') as HTMLButtonElement;
  const cancel=el('remove-cancel') as HTMLButtonElement;
  const status=el('action-status');
  let pending:number|undefined;

  function explainLock(){
    el('lock-info').textContent=net.room?.locked?'The room is already locked. No one can join until you unlock it.':
      lock.checked?'The room will be unlisted. No one can join or reconnect until you unlock it.':
      'The room stays open. This player can rejoin.';
  }
  function back(){
    removal.hidden=true;
    options.hidden=false;
    status.textContent='';
    lock.checked=false;
    (remove.hidden?el('close'):remove).focus();
  }
  function sync(){
    const current=target();
    if(!current){dialog.close();return;}
    remove.hidden=!net.isHost||current.host;
    if(!removal.hidden&&(remove.hidden||callsign.textContent!==current.name))back();
    callsign.textContent=current.name;
    el('lock-label').hidden=!!net.room?.locked;
    explainLock();
  }
  el('close').onclick=()=>dialog.close();
  remove.onclick=()=>{
    if(!dialog.open||!net.isHost||!target())return;
    options.hidden=true;
    removal.hidden=false;
    status.textContent='';
    explainLock();
    cancel.focus();
  };
  cancel.onclick=back;
  lock.onchange=explainLock;
  confirm.onclick=()=>{
    if(!dialog.open||removal.hidden||pending!==undefined)return;
    const current=target();
    if(!current||!net.isHost||current.host){dialog.close();return;}
    if(!net.removePlayer(current.id,lock.checked)){
      status.textContent='Could not send removal. Check your connection and retry.';
      return;
    }
    // The relay roster is authoritative. A queued request is not confirmation.
    confirm.disabled=cancel.disabled=lock.disabled=true;
    status.textContent='Waiting for the room to update…';
    pending=window.setTimeout(()=>{
      pending=undefined;
      confirm.disabled=cancel.disabled=lock.disabled=false;
      status.textContent='No update yet. Check the roster before retrying.';
    },6000);
  };
  el('report-save').onclick=()=>{
    const current=target();
    if(!dialog.open||options.hidden||!current)return;
    try{
      downloadIncidentReport(current,reason.value,notes.value);
      status.textContent='Download requested. Nothing was uploaded.';
    }catch{
      status.textContent='Could not download the report. Check browser downloads and retry.';
    }
  };
  dialog.onkeydown=e=>e.stopPropagation();
  document.body.append(dialog);
  sync();
  dialog.showModal();
  const offRoom=net.on('room',sync);
  const offStatus=net.on('status',sync);
  dialog.addEventListener('close',()=>{
    offRoom();
    offStatus();
    window.clearTimeout(pending);
    dialog.remove();
  },{once:true});
}
