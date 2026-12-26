// Run after the vis-dev-hist writer. Only the viewer changes. The same
// embedded v1 payload remains readable by record.mjs on the next run.
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import assert from 'node:assert/strict';

const path='VISUAL_HISTORY.html';
const html=readFileSync(path,'utf8');
const marker='<script type="application/json" id="vis-dev-hist-v1">';
const start='<!-- pacific-browser -->',end='<!-- /pacific-browser -->';
const tail='</body></html>';
assert(html.includes(marker) && html.includes(tail) && html.includes('function show(id)'));
const original=html.replace(/<!-- pacific-browser -->[\s\S]*?<!-- \/pacific-browser -->/,'');
const controls=`${start}
<style>
#explore{display:flex;align-items:center;gap:8px;margin:16px 0 0;border-top:1px solid #35515b;padding-top:14px}
#explore select{flex:1;min-width:0}
#explore button,#explore select{min-height:42px}
nav{flex-wrap:nowrap;overflow-x:auto;margin:6px 0 12px;border:0;padding:6px 3px 10px;scrollbar-width:thin;scrollbar-color:#537682 #10232a}
nav button{flex:none;padding:8px 12px}
#frame{max-height:66vh;margin:auto}
@media(max-width:610px){
 #explore{margin-top:10px;padding-top:10px;gap:5px}
 #explore button{padding:6px 12px}
 nav button{min-height:40px}
 nav{margin:2px 0}
 #pair{margin:8px 0 12px;gap:6px}
 #pair label{gap:2px}
}
</style>
<script>
{
 const nav=document.querySelector('nav');
 const bar=document.createElement('div');
 bar.id='explore';
 bar.innerHTML='<button aria-label="Previous view">←</button><select aria-label="Browse all views"></select><button aria-label="Next view">→</button><button id="latest">Latest</button>';
 nav.before(bar);
 const menu=bar.querySelector('select');
 const counts=new Map();
 for(const shot of all)counts.set(shot.scene,(counts.get(shot.scene)||0)+1);
 for(const paired of [true,false]){
   const group=document.createElement('optgroup');
   group.label=paired?'Before and after':'Single views';
   for(const [id,title] of [...scenes].sort((a,b)=>a[1].localeCompare(b[1]))){
     const count=counts.get(id);
     if((count>1)===paired)group.append(new Option(title+(paired?' · '+count:''),id));
   }
   if(group.children.length)menu.append(group);
 }
 const latest=stages.at(-1).shots[0].scene;
 const ids=[...scenes.keys()];
 function selectView(id){
   const active=nav.children[ids.indexOf(id)];
   if(active.getAttribute('aria-pressed')!=='true')show(id);
   menu.value=id;
   nav.scrollLeft+=active.getBoundingClientRect().left-nav.getBoundingClientRect().left-(nav.clientWidth-active.offsetWidth)/2;
 }
 nav.addEventListener('click',e=>{if(e.target.dataset.scene)selectView(e.target.dataset.scene)});
 menu.onchange=()=>selectView(menu.value);
 const step=delta=>selectView(ids[(ids.indexOf(menu.value)+delta+ids.length)%ids.length]);
 bar.firstElementChild.onclick=()=>step(-1);
 menu.nextElementSibling.onclick=()=>step(1);
 get('latest').onclick=()=>selectView(latest);
 const openScene=()=>selectView(scenes.has(location.hash.slice(1))?location.hash.slice(1):ids.find(id=>counts.get(id)>1)||latest);
 window.addEventListener('hashchange',openScene);
 openScene();
 wipe();
}
</script>
${end}`;
const result=original.replace(tail,()=>controls+tail);
assert.equal(result.split(marker)[1].split('</script>')[0],html.split(marker)[1].split('</script>')[0]);
if(result!==html){
 const tmp=path+'.'+process.pid+'.tmp';
 writeFileSync(tmp,result,{flag:'wx'});
 renameSync(tmp,path);
}
