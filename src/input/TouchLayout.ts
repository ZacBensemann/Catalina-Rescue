/** The editor and the live touch pad use the same CSS pixel geometry.
 * Store fractions of each control's travel, keeping edge placements anchored
 * through browser chrome changes, screen rotation and different HUD zoom. */
export const controls={
  stick:['Flight stick','Stick'],
  reduce:['Reduce power','−'],add:['Add power','+'],
  left:['Left rudder','◀'],right:['Right rudder','▶'],
  flaps:['Flaps','Flaps'], fire:['Fire / drop','Fire / drop'],
  ground:['Start / brake','Start / brake'],
  mark:['Crew mark / NAV','Mark / NAV']
} as const;
export type Control=keyof typeof controls;
export const keys=Object.keys(controls) as Control[];
export type Placement={x:number,y:number,size:number,opacity:number};
export type Layout=Partial<Record<Control,Placement>>;
export type Box={x:number,y:number,w:number,h:number};
export type Boxes=Record<Control,Box>;
export type Orientation='portrait'|'landscape';
export const orientation=(w:number,h:number):Orientation=>w>h?'landscape':'portrait';
const clamp=(v:number,max:number)=>Math.max(0,Math.min(max,v));
const finite=(v:unknown):v is number=>typeof v==='number' && Number.isFinite(v);

export function readLayout(data:unknown):Layout {
  const result:Layout={};
  if(!data || typeof data!=='object')return result;
  for(const key of keys){
    const p=(data as Layout)[key];
    if(!p || !finite(p.x)|| !finite(p.y)|| !finite(p.size)|| !finite(p.opacity))continue;
    result[key]={x:clamp(p.x,1),y:clamp(p.y,1),size:Math.max(80,clamp(p.size,150)),
      opacity:Math.max(35,clamp(p.opacity,100))};
  }
  return result;
}

// Leave the centre of the bottom row for instruments and targeting controls.
export function instruments(w:number,h:number):Box{
  const span=w>=670?392:w>530?214:Math.min(98,w-248);
  return {x:Math.floor((w-span)/2),y:h-Math.min(h,span<=98?94:60),w:Math.max(0,span),h:Math.min(h,span<=98?94:60)};
}

export function overlap(a:Box,b:Box){
  return a.x<b.x+b.w+4 && a.x+a.w+4>b.x && a.y<b.y+b.h+4 && a.y+a.h+4>b.y;
}

// Snap to the nearest available edge when a drag or resize would make
// another control unreachable. This never runs on the simulation clock.
function fit(w:number,h:number,desired:Box,taken:Box[]){
  const width=w-desired.w,height=h-desired.h;
  const xs=[clamp(desired.x,width),0,width],ys=[clamp(desired.y,height),0,height];
  for(const b of taken){
    xs.push(b.x-desired.w-4,b.x+b.w+4);
    ys.push(b.y-desired.h-4,b.y+b.h+4);
  }
  let best:Box|undefined,cost=Infinity;
  for(const x of xs)for(const y of ys){
    if(x<0 || y<0 || x>width || y>height)continue;
    const d=(x-desired.x)**2+(y-desired.y)**2;
    if(d>=cost)continue;
    const box={...desired,x,y};
    if(taken.some(b=>overlap(box,b)))continue;
    if(!d)return box;
    best=box;
    cost=d;
  }
  return best;
}

export function locate(key:Control,w:number,h:number,p?:Placement):Box{
  const stick=key==='stick',ground=key==='ground';
  const scale=(p?.size??100)/100;
  const width=stick?110:ground?113:54;
  const height=stick?110:46;
  const bw=Math.min(w,Math.max(42,Math.round(width*scale)));
  const bh=Math.min(h,Math.max(42,Math.round(height*scale)));
  const column=key==='add'||key==='right'||key==='fire'?1:0;
  const row=ground?3:key==='fire'||key==='flaps'?2:key==='reduce'||key==='add'?1:0;
  // New controls come last so existing saved positions win when fitting.
  const x=p?p.x*(w-bw):stick?w-bw-6:key==='mark'?w-bw-121:6+column*59;
  const y=p?p.y*(h-bh):key==='mark'?h-bh-(w<530?98:64):h-bh-3-row*51;
  return {x:clamp(Math.round(x),w-bw),y:clamp(Math.round(y),h-bh),w:bw,h:bh};
}

export function position(box:Box,w:number,h:number,p?:Placement):Placement{
  return {x:box.x/Math.max(1,w-box.w),y:box.y/Math.max(1,h-box.h),
    size:p?.size??100,opacity:p?.opacity??100};
}

export function arrange(layout:Layout,w:number,h:number,moving?:Control):Boxes{
  const boxes={} as Boxes;
  const reserved=instruments(w,h);
  const taken:Box[]=[reserved];
  // Move only the selected control. A neighbour must never jump away
  // from the finger selecting it.
  const order=moving?[...keys.filter(key=>key!==moving),moving]:keys;
  for(const key of order){
    const desired=locate(key,w,h,layout[key]);
    let result=fit(w,h,desired,taken);
    if(!result)result=fit(w,h,desired,taken.slice(1));
    if(!result){
      const min=locate(key,w,h,{x:0,y:0,size:80,opacity:100});
      result=fit(w,h,min,taken.slice(1));
    }
    // Only a very small viewport or a heavily fragmented layout can run
    // out of room. Fall back to the compact grid, retaining saved edits.
    if(!result && Object.keys(layout).length)return arrange({},w,h);
    boxes[key]=result??desired;
    taken.push(boxes[key]);
  }
  return boxes;
}
