import type {RoomPlayer} from '../net/MultiplayerProtocol';

// Keep untrusted callsigns and pasted text from inserting fields or changing
// the reading direction of the surrounding report. Preserve lines in notes.
function clean(value:string){
  return value.replace(/\r\n?|[\u0085\u2028\u2029]/g,'\n')
    .replace(/[\p{Bidi_Control}]/gu,'')
    .replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g,' ');
}

const field=(value:string)=>clean(value).replace(/\s+/g,' ').trim();

export function serializeIncidentReport(player:RoomPlayer,reason:string,notes:string,created:Date):string{
  // Whitelist the visible identity only. Never serialize a room or player object.
  return [
    'MAYDAY PACIFIC · Incident report',
    '',
    'UTC          '+created.toISOString(),
    'Player ID    '+field(player.id),
    'Player name  '+field(player.name),
    'Seat         '+field(player.seat),
    'Reason       '+field(reason),
    '',
    'Notes',
    ...clean(notes).split('\n').map(line=>'  '+line),
    '',
  ].join('\n');
}

export function downloadIncidentReport(player:RoomPlayer,reason:string,notes:string):void{
  const created=new Date();
  const text=serializeIncidentReport(player,reason,notes,created);
  const link=document.createElement('a');
  link.download='mayday-incident-'+created.toISOString().replace(/[:.]/g,'-')+'.txt';
  const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
  try{
    link.href=url;
    link.hidden=true;
    document.body.append(link);
    link.click();
  }finally{
    link.remove();
    // Keep the blob alive while the browser hands the file to its download manager.
    setTimeout(()=>URL.revokeObjectURL(url),30_000);
  }
}
