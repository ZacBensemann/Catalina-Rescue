// Hull is the common replicated value, so repairs and late joins require no
// extra engine state. Reserve 0 and 100 for the exact healthy and failed bands.
function radialLoss(hull:number):number{
  if(!Number.isFinite(hull) || hull>=.65)return 0;
  if(hull<=.30)return 100;
  return Math.max(1,Math.min(99,Math.round((.65-hull)*100/.35)));
}

export function formationEngines(hull:number,wing:boolean):{left:number,right:number}{
  const loss=radialLoss(hull);
  return wing?{left:0,right:loss}:{left:loss,right:0};
}

export function formationEngineHint(hull:number,wing:boolean,duel:boolean):string{
  const loss=radialLoss(hull);
  if(!loss)return '';
  const side=wing?'Right':'Left';
  const state=loss===100 ? 'out · '+(wing?'Left':'Right')+' rudder' : 'damaged';
  return side+' engine '+state+(duel?'':' · Repair');
}
