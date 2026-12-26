import {queenstownCourse,queenstownLandmarks} from '../world/QueenstownGrid.ts';
import {wanakaCourse,wanakaLandmarks} from '../world/WanakaGrid.ts';
import {milfordCourse,milfordLandmarks,milfordStrip} from '../world/MilfordGrid.ts';

const ink='#071e2c',white='#f4f9f9',gold='#ffcc63',cyan='#79f4ea';
const degrees=(n:number)=>String((Math.round(n)%360+360)%360).padStart(3,'0')+'°';
const distance=(m:number)=>m<1000?Math.round(m)+' m':(m/1000).toFixed(1)+' km';

/** North-up navigator's chart. The incoming relief samples are centred on 80 m grid points. */
export function drawAlpineOpsChart(canvas:HTMLCanvasElement,chart:HTMLCanvasElement,wanaka:boolean,
  x:number,z:number,heading:number,destination:number,milford=false):void{
  const c=canvas.getContext('2d');
  if(!c || !Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(heading) ||
    Math.abs(x)>100000 || Math.abs(z)>100000)return;
  if(canvas.width!==1000)canvas.width=1000;
  if(canvas.height!==565)canvas.height=565;
  // The canvas also serves a narrow portrait camera pane. Keep its backing
  // resolution fixed while scaling the important symbols and labels.
  const width=canvas.clientWidth || canvas.parentElement?.clientWidth || 1000;
  const compact=width<500;
  const small=width<650;
  const places=milford?milfordLandmarks:wanaka?wanakaLandmarks:queenstownLandmarks;
  const selected=Number.isInteger(destination) && destination>=0 && destination<places.length?destination:0;
  const [name,tx,tz]=places[selected],dx=tx-x,dz=tz-z,range=Math.hypot(dx,dz);
  // Keep both endpoints inside the instrument-safe area. Allow extra room to
  // see the shoreline at lake waypoints and zoom closer on runway approaches.
  const px=Math.min(1000/(selected===0?7800:14600),726/Math.abs(dx),338/Math.abs(dz));
  const X=(v:number)=>500+(v-(x+tx)/2)*px;
  const Y=(v:number)=>302+(v-(z+tz)/2)*px;
  const ax=X(x),ay=Y(z),bx=X(tx),by=Y(tz);
  const rect=(u:number,v:number,w:number,h:number,color:string)=>{
    c.fillStyle=color;c.fillRect(u,v,w,h);
  };
  const text=(label:string,u:number,v:number,color:string,size:number,maxWidth=1000)=>{
    c.font='700 '+size+'px system-ui, sans-serif';c.fillStyle=color;
    c.fillText(label,u,v,maxWidth);
  };
  const circle=(u:number,v:number,r:number)=>{
    c.beginPath();c.arc(u,v,r,0,Math.PI*2);
  };
  c.save();
  c.textBaseline='middle';c.textAlign='left';
  rect(0,0,1000,565,ink);
  c.drawImage(chart,X(-24040),Y(-40040),chart.width*80*px,chart.height*80*px);
  rect(0,0,1000,565,'rgba(5,26,42,.18)');
  // Kilometre ticks remain anchored to world coordinates when the view pans.
  const km=[1,2,5,10,20,50].find(n=>1000*n*px>=82)??50;
  const tick=1000*km*px;
  c.beginPath();
  for(let u=X(0)%tick;u<1000;u+=tick){c.moveTo(u,0);c.lineTo(u,565);}
  for(let v=Y(0)%tick;v<565;v+=tick){c.moveTo(0,v);c.lineTo(1000,v);}
  c.lineWidth=1;c.strokeStyle='rgba(208,242,245,.17)';c.stroke();

  // Course, runway, target and the aircraft symbol have priority over labels.
  c.beginPath();c.moveTo(ax,ay);c.lineTo(bx,by);
  c.lineWidth=8;c.strokeStyle='rgba(5,23,32,.7)';c.stroke();
  c.lineWidth=4;c.strokeStyle=gold;c.setLineDash([16,7]);c.stroke();c.setLineDash([]);
  const length=Math.max(26,(milford?767:wanaka?1200:1891)*px);
  const rotation=-(milford?milfordCourse:wanaka?wanakaCourse:queenstownCourse);
  c.save();c.translate(X(0),Y(0));c.rotate(rotation);
  // The game guides NZMF arrivals along the sound towards runway 11.
  // Keep the direct bearing gold, with a pair of white lead-in rails.
  const strip=milford && selected===0?milfordStrip(x,z):undefined;
  const final=strip && strip.along>383.5 && strip.along<=4500 && Math.abs(strip.cross)<strip.along &&
    Math.cos(heading*Math.PI/180+milfordCourse)<0;
  if(final){
    c.strokeStyle='rgba(239,252,255,.85)';c.lineWidth=2;c.setLineDash([9,7]);
    c.beginPath();
    for(const side of [-1,1]){
      c.moveTo(side*7,-length/2);c.lineTo(side*18,-3400*px);
    }
    c.stroke();c.setLineDash([]);
  }
  rect(-7,-length/2-2,14,length+4,ink);
  rect(-5,-length/2,10,length,white);
  rect(-3,-length/2+4,6,length-8,ink);
  c.restore();
  const ring=compact?28:22;
  circle(bx,by,ring);c.strokeStyle=ink;c.lineWidth=8;c.stroke();
  c.lineWidth=4;c.strokeStyle=gold;c.stroke();
  if(selected!==0){circle(bx,by,7);c.fillStyle=gold;c.fill();}
  c.save();c.translate(ax,ay);c.rotate(heading*Math.PI/180);
  // Keep heading recognisable over the white runway bar and gold course.
  if(compact)c.scale(1.27,1.27);
  c.beginPath();c.moveTo(0,-26);c.lineTo(5,-19);c.lineTo(5,-9);
  c.lineTo(24,3);c.lineTo(24,10);c.lineTo(5,5);c.lineTo(4,15);
  c.lineTo(10,20);c.lineTo(10,24);c.lineTo(0,22);c.lineTo(-10,24);
  c.lineTo(-10,20);c.lineTo(-4,15);c.lineTo(-5,5);c.lineTo(-24,10);
  c.lineTo(-24,3);c.lineTo(-5,-9);c.lineTo(-5,-19);c.closePath();
  c.lineJoin='round';c.lineWidth=5;c.strokeStyle=ink;c.stroke();c.fillStyle=cyan;c.fill();
  c.restore();

  const rw=Math.abs(Math.sin(rotation))*length/2+8,rh=Math.abs(Math.cos(rotation))*length/2+8;
  const radius=compact?37:30;
  const occupied=[
    [ax-radius,ay-radius,ax+radius,ay+radius],[bx-ring-4,by-ring-4,bx+ring+4,by+ring+4],
    [X(0)-rw,Y(0)-rh,X(0)+rw,Y(0)+rh],[901,82,1000,187],[0,491,tick+49,565]
  ];
  // Reserve the route in small segments, so names can sit beside diagonal legs.
  const steps=Math.ceil(range*px/18);
  for(let i=1;i<steps;i++){
    const u=ax+(bx-ax)*i/steps,v=ay+(by-ay)*i/steps;
    occupied.push([u-9,v-9,u+9,v+9]);
  }
  for(const i of new Set([selected,...places.keys()])){
    const [label,lx,lz]=places[i],u=X(lx),v=Y(lz),target=i===selected;
    if(u<10 || u>990 || v<99 || v>553)continue;
    if(!target && i!==0 && occupied.some(([a,b,d,e])=>u>a-7 && u<d+7 && v>b-7 && v<e+7))continue;
    const size=target?(compact?32:small?27:24):(compact?27:small?23:21);
    c.font='700 '+size+'px system-ui, sans-serif';
    const w=c.measureText(label).width+20,h=size+12;
    const gap=i===0?Math.max(ring+11,rw+5):target?ring+11:11;
    const vertical=i===0?Math.max(ring+11,rh+5):target?ring+11:11;
    const options=[[u+gap,v-h/2],[u-gap-w,v-h/2],[u-w/2,v+vertical],[u-w/2,v-vertical-h]];
    for(const [left,top] of options){
      if(left<9 || left+w>991 || top<93 || top+h>556 ||
        occupied.some(([a,b,d,e])=>left<d+3 && left+w>a-3 && top<e+3 && top+h>b-3))continue;
      rect(left,top,w,h,target?gold:'rgba(5,24,37,.82)');
      text(label,left+10,top+h/2,target?ink:white,size);
      occupied.push([left,top,left+w,top+h]);
      if(!target && i!==0){
        circle(u,v,5);c.strokeStyle=ink;c.lineWidth=3;c.stroke();c.fillStyle=white;c.fill();
        occupied.push([u-6,v-6,u+6,v+6]);
      }
      break;
    }
  }

  rect(0,0,1000,81,'rgba(4,25,39,.95)');
  rect(0,80,1000,2,'#487789');
  for(const [u,title,value,color] of [
    [24,compact?'TO':'DESTINATION',final?name+' · RWY 11':name,gold],
    [440,'RANGE',distance(range),gold],
    [643,compact?'BRG':'BEARING',range<1?'—':degrees(Math.atan2(dx,-dz)*180/Math.PI),gold],
    [835,compact?'HDG':'HEADING',degrees(heading),cyan]
  ] as const){
    text(title,u,20,'#c9e2e8',compact?25:small?20:17);
    text(value,u,54,color,compact?36:small?32:30,u===24?396:u===440?190:148);
  }
  circle(949,135,40);c.fillStyle='rgba(4,25,39,.90)';c.fill();
  text('N',939,116,white,23);
  c.beginPath();c.moveTo(949,131);c.lineTo(963,161);c.lineTo(949,154);c.lineTo(935,161);c.closePath();
  c.fillStyle=white;c.fill();
  rect(12,497,tick+25,56,'rgba(4,25,39,.88)');
  text(km+' km',24,516,white,compact?27:21,tick+4);
  rect(24,538,tick,3,white);rect(24,531,3,10,white);rect(21+tick,531,3,10,white);
  c.restore();
}
