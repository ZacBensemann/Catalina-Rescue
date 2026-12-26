import './crash-fate.css';

/** The shared status node also carries plain-text duel and flood messages.
 * Keep the entire presentation in its children so clearing it resets the HUD. */
export function showCrashFate(el:HTMLElement,impact:string,detail:string){
  const banner=document.createElement('div');
  banner.className='crash-fate';
  const title=document.createElement('strong');
  title.textContent=impact;
  const caption=document.createElement('span');
  caption.textContent=detail;
  banner.append(title,'\n',caption);
  el.replaceChildren(banner);
}
