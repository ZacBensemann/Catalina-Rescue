import {CONTROL_BINDINGS_EVENT,loadControlBindings} from '../input/ControlBindings';
import {arenaRadius as tagRadius,wanakaTagCenter} from '../game/TagRound';
import {courses} from '../game/LagoonCircuit';
import {pacificMaps} from '../world/PacificMaps';
import {reliefTile} from './ChartTile';
import {formationGuide} from './FormationGuide';
import type { HudSnapshot, IslandInfo } from '../types';
import {lakeDatum,queenstownLandmarks,queenstownRunway} from '../world/QueenstownGrid';
import {wanakaDatum,wanakaLandmarks,wanakaRunway} from '../world/WanakaGrid';
import {fjordRoutes} from '../game/FjordRoutes';
import {milfordDatum,milfordLandmarks,milfordRunway} from '../world/MilfordGrid';
import { landmarks, runwayPosition } from '../world/Tasman';
import './flight-map.css';

const scales = [250, 500, 1000, 2000, 4000, 8000, 16000, 32000, 64000];
const tau = Math.PI * 2;
const previewTint = '#ffdc89';
const previewDash = [2,4];
const flagTeams=['red','blue'] as const;
const flagColors={red:'#ff675d',blue:'#57caff'};
const mapLabel = 'North-up moving map';
const alpineEnds=[queenstownRunway(0,-945.5),queenstownRunway(0,945.5)];
const wanakaEnds=[wanakaRunway(0,-600),wanakaRunway(0,600)];
const milfordEnds=[milfordRunway(0,383.5),milfordRunway(0,-383.5)];
const grassEnds=[wanakaRunway(-47,-460),wanakaRunway(-47,460)];
const airportEnds = [runwayPosition(0,-420.5),runwayPosition(0,390.5)];
const distance = (m:number) => m < 1000 ? m + ' m' : m/1000 + ' km';

type Traffic = {x:number;y:number;friendly:boolean;color:string;count:number;crowded:boolean};

/** North-up chart. The displayed scale is the full width in metres. */
export class FlightMap {
  private readonly panel = document.createElement('section');
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d')!;
  private readonly key=document.createElement('div');
  private readonly scale = document.createElement('span');
  private readonly title = document.createElement('span');
  private readonly expand = document.createElement('button');
  private readonly plus = document.createElement('button');
  private readonly minus = document.createElement('button');
  private readonly guide=document.createElement('button');
  private readonly callsign=document.createElement('strong');
  private readonly vector=document.createElement('span');
  private pilots:NonNullable<HudSnapshot['allies']>=[];
  private following?:string;
  private tracking=true;
  private readonly events = new AbortController();
  private readonly resize?: ResizeObserver;
  private width = 0;
  private height = 0;
  private zoom = 3;
  private defaultZoom = -1;
  private expanded = false;
  private chart?: HTMLCanvasElement;
  private drawnAt = -Infinity;
  private hopSeconds = -1;
  private hopSector = -1;
  private hopLabel = '';
  private time = -1;
  private track: {x:number;z:number;t:number}[] = [];
  private readonly traffic:Traffic[]=[];

  private drawTraffic(snap:HudSnapshot,w:number,h:number,px:number) {
    const c=this.ctx, cx=w/2, cy=h/2;
    const compact=w<160 || h<96;
    const gap=compact ? 7 : 9;
    const threatSlot=snap.arena && !snap.arena.waitingForRespawn && !snap.arena.seconds && !snap.arena.winner &&
      snap.arena.signal!=='lost' ? snap.rearThreat?.slot : undefined;
    let threat:Traffic|undefined;
    let used=0;
    const add=(x:number,z:number,friendly:boolean,color:string)=>{
      const dx=(x-snap.shipX)*px, dy=(z-snap.shipZ)*px;
      const edge=Math.abs(dx)<=cx && Math.abs(dy)<=cy ? 1
        : Math.max(Math.abs(dx)/Math.max(1,cx-5),Math.abs(dy)/Math.max(1,cy-5));
      const u=dx/edge,v=dy/edge;
      let crowded=false;
      for(let i=0;i<used;i++){
        const p=this.traffic[i],d=(u-p.x)**2+(v-p.y)**2;
        // Combine only arrows of the same allegiance. Keep every visible
        // pilot at its measured position, even inside a tight formation.
        if(edge>1 && p.count && p.friendly===friendly && d<12*12){
          p.count++;
          p.x+=(u-p.x)/p.count;
          p.y+=(v-p.y)/p.count;
          return p;
        }
        if(d<gap*gap)crowded=p.crowded=true;
      }
      const p=this.traffic[used] ??= {x:0,y:0,friendly:false,color:'',count:0,crowded:false};
      p.x=u;p.y=v;p.friendly=friendly;p.color=color;p.count=edge>1 ? 1 : 0;p.crowded=crowded;
      used++;
      return p;
    };
    // Arena contacts cover both teams, including aircraft behind the pilot.
    // Its enemies array is the gunsight's projected subset of those contacts.
    for(const p of snap.allies??[]){
      const friendly=!!p.friendly || (!snap.arena && !snap.duel);
      const symbol=add(p.x,p.z,friendly,!friendly?'#ff4052':!snap.arena && p.integrity<=50?'#ffb03a':'#41deff');
      if(!friendly && threatSlot!==undefined && p.slot===threatSlot)threat=symbol;
    }
    if(!snap.arena)for(const p of snap.enemies)if(p.hpRatio>0)add(p.x,p.z,false,'#ff6863');

    c.save();
    c.textAlign='center';c.textBaseline='middle';
    c.font='bold 10px "Segoe UI",sans-serif';
    c.lineJoin='round';
    // Edge arrows first. Prioritise live, on-chart threats over distant counts.
    for(let i=0;i<used;i++){
      const p=this.traffic[i];
      if(!p.count)continue;
      const angle=Math.atan2(p.y,p.x);
      c.save();
      // Separate friendly and hostile arrows on a shared bearing.
      let u=cx+p.x,v=cy+p.y;
      if(p.friendly)for(let j=0;j<used;j++){
        const other=this.traffic[j];
        if(!other.count || other.friendly || (p.x-other.x)**2+(p.y-other.y)**2>=100)continue;
        if(Math.abs(p.y)*cx>=Math.abs(p.x)*cy)u=cx+other.x+(other.x>0?-10:10);
        else v=cy+other.y+(other.y>0?-10:10);
        break;
      }
      c.translate(u,v);
      c.rotate(angle);
      c.beginPath();c.moveTo(4,0);c.lineTo(-3,-4);
      if(p.friendly)c.lineTo(-1,0);
      c.lineTo(-3,4);c.closePath();
      c.fillStyle=p.color;c.strokeStyle='#062032';c.lineWidth=2;
      c.stroke();c.fill();
      if(p.count>1){
        c.translate(-9,0);c.rotate(-angle);
        const count=String(p.count);
        c.lineWidth=3;c.strokeText(count,0,0);
        c.fillStyle=p.friendly?'#9af5ff':'#ffd6d4';c.fillText(count,0,0);
      }
      c.restore();
    }
    // Draw hollow allied squares below hostile dots so even a stacked pair
    // has two distinct silhouettes. Bearing arcs remain outside the ownship.
    for(let pass=0;pass<2;pass++)for(let i=0;i<used;i++){
      const p=this.traffic[i];
      if(p.count || p.friendly!==(pass===0))continue;
      const near=p.x*p.x+p.y*p.y;
      if(near<14*14){
        const bearing=Math.atan2(p.y,p.x),half=near<.25 ? Math.PI : p.crowded ? .17 : .29;
        c.beginPath();c.arc(cx,cy,p.friendly?12:15,bearing-half,bearing+half);
        c.strokeStyle='#062032';c.lineWidth=4;c.stroke();
        c.strokeStyle=p.color;c.lineWidth=2.5;c.stroke();
      }
      const x=cx+p.x,y=cy+p.y;
      c.beginPath();
      if(p.friendly){
        const r=compact?3.6:4.4;
        c.rect(x-r,y-r,r*2,r*2);
        c.rect(x-r+1.7,y-r+1.7,r*2-3.4,r*2-3.4);
      }else c.arc(x,y,p.crowded?2.1:compact?2.8:3.5,0,tau);
      c.strokeStyle='#062032';c.lineWidth=2;c.stroke();
      c.fillStyle=p.color;c.fill('evenodd');
    }
    if(threat){
      // Follow the actual symbol, even when merged into an edge arrow.
      // Where the pilot silhouette covers it, outline its bearing instead.
      const {x,y,count}=threat;
      c.beginPath();
      if(!count && x*x+y*y<14*14){
        const bearing=Math.atan2(y,x),half=x*x+y*y<.25?Math.PI:.31;
        c.arc(cx,cy,18,bearing-half,bearing+half);
      }else c.arc(cx+x,cy+y,count || compact ? 5.5 : 6.5,0,tau);
      c.strokeStyle='#071622';c.lineWidth=3;c.stroke();
      c.strokeStyle='#fff4d7';c.lineWidth=1.5;c.stroke();
    }
    c.restore();
  }

  constructor(root:HTMLElement) {
    root.classList.add('with-flight-map');
    this.panel.className = 'flight-map';
    this.panel.setAttribute('aria-label','Navigation chart');
    this.canvas.setAttribute('aria-label',mapLabel);
    this.canvas.setAttribute('role','img');
    const bar = document.createElement('div');
    bar.className = 'flight-map-bar';
    let chartShortcut=true;
    const refreshShortcut=()=>{
      chartShortcut=!Object.values(loadControlBindings().keys).includes('KeyN');
      this.expand.title=chartShortcut ? 'Toggle chart size (N)' : 'Toggle chart size';
    };
    refreshShortcut();
    const {signal}=this.events;
    window.addEventListener(CONTROL_BINDINGS_EVENT,refreshShortcut,{signal});
    this.expand.setAttribute('aria-expanded','false');
    this.plus.title = 'Zoom in';
    this.minus.title = 'Zoom out';
    this.plus.textContent = '+';
    this.minus.textContent = '\u2212';
    this.expand.textContent = '\u2922';
    for(const b of [this.expand,this.plus,this.minus]) {
      b.type='button';
      b.setAttribute('aria-label',b.title);
    }
    bar.append(this.title,this.scale,this.minus,this.plus,this.expand);
    this.key.id='chart-key';
    for(const [band,label] of [['shore','Coast'],['land','Ridge'],['peak','Summit']]){
      const swatch=document.createElement('span');
      swatch.setAttribute('data-band',band);
      swatch.textContent=label;
      this.key.append(swatch);
    }
    this.guide.className='formation-guide';
    this.guide.hidden=true;
    this.guide.type='button';
    this.guide.append(this.callsign,this.vector);
    this.guide.onclick=()=>{
      const index=this.tracking?this.pilots.findIndex(p=>p.pilotId===this.following):-1;
      this.following=this.pilots[index+1]?.pilotId;
      this.tracking=!!this.following;
      this.drawnAt=-Infinity;
    };
    this.panel.append(this.canvas,this.key,this.guide,bar);
    root.append(this.panel);
    // The HUD writes styles just before update(). Observe the CSS box after
    // layout so drawing never forces another layout on the same frame.
    if(typeof ResizeObserver!=='undefined'){
      this.resize=new ResizeObserver(([entry])=>{
        const width=Math.round(entry.contentRect.width), height=Math.round(entry.contentRect.height);
        if(width===this.width && height===this.height)return;
        this.width=width;
        this.height=height;
        this.drawnAt=-Infinity;
      });
      this.resize.observe(this.canvas);
    }
    this.expand.onclick = () => this.toggle();
    this.plus.onclick = () => this.zoomBy(-1);
    this.minus.onclick = () => this.zoomBy(1);
    this.panel.onmousedown = e => e.stopPropagation();
    this.panel.onwheel = e => {
      e.preventDefault();
      e.stopPropagation();
      if (e.deltaY) this.zoomBy(Math.sign(e.deltaY));
    };
    window.addEventListener('keydown',e=>{
      if(!chartShortcut || e.code !== 'KeyN' || e.repeat || e.altKey || e.metaKey || e.ctrlKey ||
         !this.panel.getClientRects().length || e.target instanceof HTMLInputElement ||
         e.target instanceof HTMLSelectElement) return;
      this.toggle();
    },{signal});
    window.addEventListener('pagehide',event=>{
      if(!event.persisted)this.dispose();
    },{signal});
  }

  dispose(){
    this.resize?.disconnect();
    this.events.abort();
    this.panel.parentElement?.classList.remove('with-flight-map');
    this.panel.remove();
  }

  private toggle() {
    this.expanded = !this.expanded;
    this.panel.classList.toggle('expanded',this.expanded);
    this.expand.setAttribute('aria-expanded',String(this.expanded));
    this.expand.textContent = this.expanded ? '\u2921' : '\u2922';
    this.drawnAt = -Infinity;
  }

  private zoomBy(change:number) {
    this.zoom = Math.min(scales.length-1,Math.max(0,this.zoom+change));
    this.drawnAt = -Infinity;
  }

  update(snap:HudSnapshot,islands:IslandInfo[],chart?:HTMLCanvasElement):void {
    // Keep the tighter combat scale even on the largest maps. Never override
    // manual zoom in flight, including after respawns.
    const region=snap.pacificMap??'lagoon';
    const touring=!!snap.volcano || snap.sortie==='free' || snap.sortie==='circuit';
    const defaultZoom=snap.arena ? 3 : chart ? 5 : !touring ? 3 :
      region==='fjord' || region==='rift' ? 5 : region==='reach' ? 4 : 3;
    if(snap.missionTime < this.time || this.chart !== chart || this.defaultZoom!==defaultZoom) {
      this.track = [];
      this.following=undefined;
      this.tracking=true;
      this.drawnAt = -Infinity;
      if(this.defaultZoom!==defaultZoom || this.chart!==chart){
        this.defaultZoom=defaultZoom;
        this.zoom=defaultZoom;
      }
      this.chart = chart;
    }
    this.time = snap.missionTime;
    // A respawn starts a new trail. Do not show live contacts while down.
    const down = snap.arena?.waitingForRespawn || (snap.arena?.seconds ?? 0) > 0;
    if(down) this.track.length = 0;
    const hidden=snap.missionState !== 'playing' || down;
    if(this.panel.hidden!==hidden){
      this.panel.hidden=hidden;
      this.drawnAt=-Infinity;
    }
    const now = performance.now();
    if(this.panel.hidden || document.documentElement.dataset.mapSide === 'off' || now-this.drawnAt < 67) return;
    const w = this.resize ? this.width : this.canvas.clientWidth;
    const h = this.resize ? this.height : this.canvas.clientHeight;
    if (!w || !h) return;
    this.drawnAt = now;
    const dpi = Math.min(2,window.devicePixelRatio || 1);
    if(this.canvas.width!==Math.round(w*dpi) || this.canvas.height!==Math.round(h*dpi)) {
      this.canvas.width = Math.round(w*dpi);
      this.canvas.height = Math.round(h*dpi);
    }
    const span = scales[this.zoom], px = w/span;
    const wanaka=!!(snap.wanaka || snap.airfield?.wanaka);
    const milford=!!(snap.milford || snap.airfield?.milford);
    const alpine=milford || wanaka || !!(snap.queenstown || snap.airfield?.queenstown);
    const datum=milford?milfordDatum:wanaka?wanakaDatum:lakeDatum;
    const places=milford?milfordLandmarks:wanaka?wanakaLandmarks:alpine?queenstownLandmarks:landmarks;
    const ends=milford?milfordEnds:wanaka?wanakaEnds:alpine?alpineEnds:airportEnds;
    const title=chart ? (milford?'NZMF':wanaka?'NZWF':alpine?'NZQN':'TASMAN') : pacificMaps[snap.pacificMap??'lagoon'].chart;
    const scale=distance(span);
    if(this.title.textContent!==title)this.title.textContent=title;
    if(this.scale.textContent!==scale)this.scale.textContent=scale;
    const widest=this.zoom===scales.length-1, closest=this.zoom===0;
    if(this.minus.disabled!==widest)this.minus.disabled=widest;
    if(this.plus.disabled!==closest)this.plus.disabled=closest;
    if(this.key.hidden!==!!chart)this.key.hidden=!!chart;
    const c = this.ctx;
    const X = (x:number)=>w/2+(x-snap.shipX)*px;
    const Y = (z:number)=>h/2+(z-snap.shipZ)*px;
    const dot = (x:number,y:number,r:number,color:string) => {
      c.beginPath(); c.arc(x,y,r,0,tau); c.fillStyle=color; c.fill();
    };
    const line = (x:number,y:number,x2:number,y2:number) => {
      c.beginPath(); c.moveTo(x,y); c.lineTo(x2,y2); c.stroke();
    };
    c.setTransform(dpi,0,0,dpi,0,0);
    c.fillStyle = '#123e50';
    c.fillRect(0,0,w,h);
    if(chart) {
      // Texel (300,500) is the runway datum. Offsetting by half a texel
      // keeps the centre of the DEM sample aligned at taxi zoom levels.
      c.drawImage(chart,X(-24040),Y(-40040),chart.width*80*px,chart.height*80*px);
      const [a,b] = ends;
      if(wanaka && 47*px>=5){
        const [g0,g1]=grassEnds;
        c.lineWidth=Math.max(2,30*px);
        c.strokeStyle='#a4b85c';
        line(X(g0.x),Y(g0.z),X(g1.x),Y(g1.z));
        c.lineWidth=1;
        c.setLineDash([3,5]);
        c.strokeStyle='#fff2c8';
        line(X(g0.x),Y(g0.z),X(g1.x),Y(g1.z));
        c.setLineDash([]);
      }
      c.lineWidth=Math.max(3,(milford?16:wanaka?30:alpine?45:18)*px);
      c.strokeStyle='#24333c';
      line(X(a.x),Y(a.z),X(b.x),Y(b.z));
      c.lineWidth=Math.max(1,4*px);
      c.strokeStyle='#fff2c8';
      c.setLineDash([4,3]);
      line(X(a.x),Y(a.z),X(b.x),Y(b.z));
      c.setLineDash([]);
    } else {
      if(this.expanded){
        // The grid moves with the world, with one interval per scale bar.
        const step=span/8;
        c.lineWidth=1;
        c.strokeStyle='#87d1dc26';
        const firstX=Math.ceil((snap.shipX-span/2)/step)*step;
        const firstZ=Math.ceil((snap.shipZ-h/(2*px))/step)*step;
        for(let i=0;i<8;i++){
          const x=X(firstX+i*step);
          line(x,0,x,h);
        }
        for(let i=0;i<Math.ceil(8*h/w);i++){
          const y=Y(firstZ+i*step);
          line(0,y,w,y);
        }
      }
      for(const island of pacificMaps[region].islands){
        const x=X(island.x),y=Y(island.z),r=island.r*1.1*px;
        if(x+r<0 || x-r>w || y+r<0 || y-r>h)continue;
        c.drawImage(reliefTile(region,island),x-r,y-r,2*r,2*r);
      }
      if(snap.rangeChart){
        const edge=6500*257/256;
        c.drawImage(snap.rangeChart,X(-edge),Y(-edge),edge*2*px,edge*2*px);
      }
      if(this.expanded){
        // Label the highest actual vertex, not the nominal island height.
        // Preserve room for the aircraft, radio contacts and scale.
        if(!snap.arena && !snap.duel && w>=200 && h>=115){
          const placed:{x:number,y:number}[]=[];
          c.save();
          c.font='bold 10px "Segoe UI"';
          c.textAlign='center';
          for(const island of islands){
            if(!island.summit || island.radius*px<17)continue;
            const {x,z,metres}=island.summit;
            const u=X(x),v=Y(z);
            if(u<22 || u>w-22 || v<10 || v>h-19 || u<38 && v<30 ||
               u<90 && v>h-43 || Math.abs(u-w/2)<32 && Math.abs(v-h/2)<29 ||
               placed.some(p=>Math.abs(p.x-u)<46 && Math.abs(p.y-v)<26))continue;
            placed.push({x:u,y:v});
            c.fillStyle='#08212ad9';
            c.fillRect(u-19,v+3,38,13);
            c.fillStyle='#fff5cf';
            c.fillText(metres+' m',u,v+13);
            c.beginPath();
            c.moveTo(u,v-5);c.lineTo(u-4,v+2);c.lineTo(u+4,v+2);c.closePath();
            c.lineWidth=2;c.strokeStyle='#08212a';c.stroke();c.fill();
          }
          c.restore();
        }
        const unit=span/8,bar=w/8;
        c.save();
        c.fillStyle='#041d29dc';
        c.fillRect(6,h-25,Math.max(52,bar+12),21);
        c.fillStyle='#e5f5ef';
        c.font='bold 10px "Segoe UI"';
        c.textAlign='left';
        c.fillText(distance(unit),11,h-13);
        c.fillRect(11,h-10,bar,2);
        for(let i=0;i<=2;i++)c.fillRect(11+bar*i/2,h-12,1,4);
        c.restore();
      }
    }
    if(snap.nature==='tag'){
      c.save();
      c.beginPath();
      c.arc(X(wanaka?wanakaTagCenter.x:0),Y(wanaka?wanakaTagCenter.z:0),tagRadius*px,0,2*Math.PI);
      c.lineWidth=3;
      c.strokeStyle='#132634bb';
      c.stroke();
      c.setLineDash([7,3]);
      c.lineWidth=1.6;
      c.strokeStyle='#ffcd71';
      c.stroke();
      c.restore();
    }
    const zone=snap.arena?.zone,flags=snap.arena?.flags;
    if(flags){
      c.save();
      for(const team of flagTeams){
        const base=flags.bases[team],color=flagColors[team];
        dot(X(base.x),Y(base.z),flags.radius*px,color+'30');
        c.strokeStyle=color;
        c.lineWidth=2;
        c.stroke();
      }
      c.restore();
    }
    const nextX=zone?.nextX,nextZ=zone?.nextZ,remaining=zone?.remaining,sector=zone?.sector;
    const hop=zone?.rotating && nextX!==undefined && nextZ!==undefined &&
      remaining!==undefined && sector!==undefined;
    // Leave the incoming site's edge arrow visible even on a phone-sized chart.
    const badgeY=hop && Y(nextZ)<30 ? h-14 : 14;
    const tint=zone?.status==='red'?'#ff7469':zone?.status==='blue'?'#6acfff':
      zone?.status==='contested'?'#ffce65':'#c8ffed';
    if(zone){
      if(hop){
        // The future boundary is only a guide. Keep the live team's fill and outline above it.
        c.save();
        c.beginPath();
        c.arc(X(nextX),Y(nextZ),zone.radius*px,0,tau);
        c.strokeStyle=previewTint;
        c.lineWidth=1.5;
        c.setLineDash(previewDash);
        c.stroke();
        c.restore();
      }
      c.save();
      dot(X(zone.x),Y(zone.z),zone.radius*px,tint+'25');
      c.strokeStyle=tint;
      c.lineWidth=2;
      if(zone.status==='contested')c.setLineDash([5,4]);
      c.stroke();
      c.restore();
    }
    // Grid follows the terrain, with four divisions across the frame.
    const spacing = w/4;
    c.lineWidth=1;
    c.strokeStyle='#e8f9ff1c';
    for(let x=X(0)%spacing; x<w; x+=spacing) line(x,0,x,h);
    for(let y=Y(0)%spacing; y<h; y+=spacing) line(0,y,w,y);
    if(snap.gate){
      const points=courses[snap.pacificMap??'lagoon'].points;
      const active=snap.gate.number-1;
      c.lineWidth=1.6;
      c.strokeStyle='#ffda87d9';
      c.setLineDash([4,3]);
      c.beginPath();
      c.moveTo(w/2,h/2);
      for(let i=active;i<points.length;i++)c.lineTo(X(points[i][0]),Y(points[i][2]));
      c.stroke();
      c.setLineDash([]);
      for(let i=active+1;i<points.length;i++){
        dot(X(points[i][0]),Y(points[i][2]),this.expanded?3:1.8,'#b2fff4');
      }
    }
    const last = this.track.at(-1);
    if(!last || this.time-last.t>.55) {
      this.track.push({x:snap.shipX,z:snap.shipZ,t:this.time});
      if(this.track.length>130) this.track.shift();
    }
    c.strokeStyle='#f4eccbaa'; c.lineWidth=1.4;
    c.beginPath();
    for(const p of this.track) c.lineTo(X(p.x),Y(p.z));
    c.stroke();
    const marker = (x:number,y:number,color:string,kind:string) => {
      const relativeX = X(x)-w/2, relativeY = Y(y)-h/2;
      const edge = Math.max(1,Math.abs(relativeX)/(w/2-9),Math.abs(relativeY)/(h/2-10));
      c.save();
      // Keep the true position below the aircraft. A short arc outside its
      // silhouette shows the bearing of a contact that would be obscured.
      const near=relativeX*relativeX+relativeY*relativeY;
      if(near<14*14 && (kind==='enemy' || kind==='ally' || kind==='friendly' || (kind==='extract' && !chart))){
        const bearing=Math.atan2(relativeY,relativeX);
        const half=near<.25?Math.PI:.32;
        c.beginPath();
        c.arc(w/2,h/2,15,bearing-half,bearing+half);
        c.lineWidth=4;c.strokeStyle='#062032';c.stroke();
        c.lineWidth=2.5;c.strokeStyle=color;c.stroke();
      }
      c.translate(w/2+relativeX/edge,h/2+relativeY/edge);
      c.fillStyle=color;
      c.strokeStyle='#062032';
      c.lineWidth=1.5;
      c.beginPath();
      if(kind==='beacon'){
        if(near<18*18)c.translate(relativeX<0?-16:16,0);
        c.arc(0,0,7,0,tau);
        c.fillStyle='#032732';c.fill();
        c.strokeStyle=color;c.lineWidth=2;c.stroke();
        c.lineWidth=2.5;
        line(-4,0,4,0);line(0,-4,0,4);
        c.restore();
        return;
      }
      if(kind==='flag' || kind==='carried'){
        // Plant the pole clear of the aircraft symbol, even on the map rim.
        const outward=relativeX>=0?1:-1;
        const side=near<26*26?outward:-outward;
        if(near<14*14)c.translate(side*14,0);
        else if(kind==='carried')c.translate(side*5,0);
        c.moveTo(0,7);c.lineTo(0,-8);c.lineTo(10*side,-8);
        c.lineTo(7*side,-4);c.lineTo(10*side,0);c.lineTo(0,0);
        c.strokeStyle='#041626';c.lineWidth=3;c.stroke();c.fill();
        c.strokeStyle='#fff6da';c.lineWidth=1.5;line(0,7,0,-8);
        c.restore();
        return;
      }
      if(kind==='battery'){
        // A casemate and a raised barrel fit inside the active objective ring.
        c.moveTo(-6,4);c.lineTo(-4,-1);c.lineTo(3,-1);c.lineTo(5,4);c.closePath();
        c.fill();c.stroke();
        c.strokeStyle=color;c.lineWidth=2.5;
        line(0,0,5,-5);
        c.restore();
        return;
      }
      if(kind==='fuel'){
        c.moveTo(0,-6);
        c.bezierCurveTo(-1,-4,-5,0,-5,2);
        c.bezierCurveTo(-5,8,5,8,5,2);
        c.bezierCurveTo(5,0,1,-4,0,-6);
        c.fill();c.stroke();
        c.restore();
        return;
      }
      if(kind==='radar'){
        c.strokeStyle=color;
        c.lineWidth=2;
        c.moveTo(-5,5);c.lineTo(0,-4);c.lineTo(5,5);
        c.moveTo(-6,-6);c.quadraticCurveTo(0,2,6,-6);
        c.stroke();
        c.restore();
        return;
      }
      if(kind==='breakwater'){
        c.arc(0,0,8,0,tau);
        c.strokeStyle=color;
        c.lineWidth=2;
        c.stroke();
        c.restore();
        return;
      }
      if(edge>1) {
        c.rotate(Math.atan2(relativeY,relativeX));
        c.moveTo(6,0); c.lineTo(-4,-5); c.lineTo(-4,5); c.closePath();
      } else if(kind==='gate' || kind==='mine') {
        c.rotate(Math.PI/4); c.rect(-4,-4,8,8);
      } else if(kind==='extract' || kind==='friendly') {
        c.rect(-5,-5,10,10);
      } else c.arc(0,0,kind==='enemy'?3.6:6,0,tau);
      c.fill(); c.stroke();
      if(edge===1 && kind==='rescue') {
        c.strokeStyle='#212728'; c.lineWidth=2;
        line(-3,0,3,0); line(0,-3,0,3);
      }
      c.restore();
    };
    const drawShip=({x,z,reverse=false}:{x:number,z:number,reverse?:boolean},id:string,color:string)=>{
      const u=X(x), v=Y(z);
      const half=Math.max(4,19*px), length=Math.max(16,135*px);
      if(u+half<0 || u-half>w || v+length<0 || v-length>h){
        marker(x,z,color,'carrier');
      }else{
        // Preserve the deck footprint at approach scale. The pointed bow
        // shows the launch direction even when the ownship covers the centre.
        c.save();
        c.fillStyle='#163e4d';
        c.strokeStyle=color;
        c.lineWidth=1.5;
        c.beginPath();
        const dir=reverse ? -1 : 1;
        c.moveTo(u,v-length*dir);
        c.lineTo(u+half,v-(length-half)*dir);
        c.lineTo(u+half,v+length*dir);
        c.lineTo(u-half,v+length*dir);
        c.lineTo(u-half,v-(length-half)*dir);
        c.closePath();c.fill();c.stroke();
        line(u,v-length+4,u,v+length-3);
        const right=u+half+5,left=u-half-45;
        const labelX=right+40<w && (u>=w/2 || left<0) ? right : left;
        const labelY=Math.max(10,Math.min(h-10,v));
        c.fillStyle='#041d29ed';c.fillRect(labelX,labelY-8,40,16);
        c.fillStyle=color;c.textAlign='center';c.textBaseline='middle';
        c.font='bold 10px "Segoe UI",sans-serif';
        c.fillText(id,labelX+20,labelY);
        c.restore();
      }
    };
    if(snap.teamCarriers){
      drawShip(snap.teamCarriers.red,'CV-47','#ff8080');
      drawShip(snap.teamCarriers.blue,'CV-48','#6cdcff');
    }else if(snap.carrier)drawShip(snap.carrier,'CV-47','#89f1dc');
    if(hop)marker(nextX,nextZ,previewTint,'gate');
    if(zone)marker(zone.x,zone.z,tint,'gate');
    if(chart) {
      const labels: {x:number;y:number;right:number}[] = [];
      c.font = '600 10px "Segoe UI",sans-serif';
      c.textAlign='left';
      c.lineJoin='round';
      if(alpine && this.expanded && w>=185 && h>=122){
        // Alpine terrain is relative to the local water level. Match the chart's
        // unshaded 200 m colour bands, but label them in cockpit metres ASL.
        c.fillStyle='#041d29ed';
        c.fillRect(4,h-21,174,17);
        c.fillStyle='#eef5ee';
        c.fillText('m ASL',9,h-9);
        for(let i=0;i<3;i++){
          const u=47+i*43,band=i*.4;
          c.fillStyle=`rgb(${74+band*119} ${115+band*68} ${80+band*100})`;
          c.fillRect(u,h-17,9,9);
          c.fillStyle='#eef5ee';
          c.fillText(String(datum+i*800),u+12,h-9);
        }
        labels.push({x:4,y:h-9,right:178});
      }
      const thresholds=alpine && (milford?767:wanaka?1200:1891)*px>=54 && h>=74;
      if(thresholds){
        for(const [i,end] of ends.entries()){
          const u=X(end.x),v=Y(end.z);
          if(u<11 || u>w-11 || v<0 || v>h)continue;
          const top=v+(end.z>0?22:-14);
          if(top<14 || top>h-5 || (top<38 && u<35) ||
            (Math.abs(top-h/2)<17 && Math.abs(u-w/2)<22) ||
            labels.some(p=>Math.abs(p.y-top)<17 && u<p.right+10))continue;
          c.fillStyle='#041d29ed';
          c.fillRect(u-10,top-11,20,14);
          c.fillStyle='#fff2c8';
          c.fillText(wanaka||milford?(i===0?'11':'29'):(i===0?'05':'23'),u-6,top);
          labels.push({x:u-10,y:top,right:u+10});
        }
      }
      for(const [name,x,z] of places) {
        const u=X(x),v=Y(z), airport=name==='NZMK'||name==='NZQN'||name==='NZWF'||name==='NZMF';
        if(airport) marker(x,z,'#ffdb78','extract');
        if(u<0 || v<10 || u>w || v>h-4)continue;
        const length=c.measureText(name).width;
        const left = airport && thresholds ? u-length/2 : u+length+12>w ? u-length-10 : u+10;
        const top = airport && thresholds ? v-16 : v-6;
        if(alpine && (left<2 || left+length>w-2 || top<11 || (top<35 && left<27)))continue;
        if((alpine || !airport) && (labels.some(p=>Math.abs(p.y-top)<13 && left<p.right && left+length>p.x)
          || (Math.abs(top-h/2)<15 && left<w/2+14 && left+length>w/2-14))) continue;
        labels.push({x:left,y:top,right:left+length});
        if(!airport) dot(u,v,2,'#efe7d0');
        c.strokeStyle='#081f2aaa'; c.lineWidth=3;
        c.strokeText(name,left,top);
        c.fillStyle=airport?'#ffda75':'#fcf9ec';
        c.fillText(name,left,top);
      }
    }
    if(chart && snap.fjord){
      const {x,z,point,radius,routeIndex,hunters}=snap.fjord;
      const course=fjordRoutes[routeIndex].points;
      const end=this.expanded?course.length:Math.min(course.length,point+3);
      // Show the bend beyond the objective before the HUD hands it over.
      c.save();
      c.setLineDash([5,4]);c.lineWidth=2;
      c.strokeStyle='#ffce65';
      line(w/2,h/2,X(x),Y(z));
      c.setLineDash([]);
      c.beginPath();c.arc(X(x),Y(z),Math.max(7,px*radius),0,tau);
      c.fillStyle='#ffbd4438';c.fill();c.stroke();
      c.strokeStyle='#a6f8ffd6';
      for(let i=point+1;i<end;i++){
        const p=course[i-1],q=course[i];
        line(X(p.x),Y(p.z),X(q.x),Y(q.z));
        dot(X(q.x),Y(q.z),3,'#affafc');
      }
      c.restore();
      marker(x,z,'#ffcc69','gate');
      for(const hunter of hunters)marker(hunter.x,hunter.z,'#ff6863','enemy');
    }else if(chart && snap.alpineRescue){
      const {x,z,phase}=snap.alpineRescue;
      c.save();
      c.setLineDash([5,4]);
      c.strokeStyle='#ffda6e';c.lineWidth=2;
      line(w/2,h/2,X(x),Y(z));
      c.setLineDash([]);
      c.beginPath();c.arc(X(x),Y(z),Math.max(7,px*(phase==='search'?400:75)),0,tau);
      c.fillStyle='#ffbd4438';c.fill();c.stroke();
      c.restore();
      marker(x,z,'#ffcf6b','rescue');
    }else if(chart && snap.airfield) {
      const [,x,z]=places[snap.airfield.destination]??places[0];
      c.setLineDash([6,4]);
      c.strokeStyle='#ffcc69';c.lineWidth=1.6;
      line(w/2,h/2,X(x),Y(z));
      c.setLineDash([]);
      marker(x,z,'#ffcc69','gate');
    }
    const goal=snap.wildfire??snap.natureFlight;
    if(goal){
      c.save();
      // Look through the active arch to the next bends. The compact
      // display shows two turns, the expanded chart shows the full route.
      if(snap.canyonRoute && snap.trial){
        const gates=snap.canyonRoute,next=snap.trial.times.length;
        const end=this.expanded?gates.length:Math.min(gates.length,next+3);
        c.lineWidth=1.7;
        c.setLineDash([4,3]);
        for(let i=this.expanded?1:next+1;i<end;i++){
          const a=gates[i-1],b=gates[i],u=X(b.x),v=Y(b.z);
          c.strokeStyle=i<=next?'#ffffff55':'#82f8f4';
          line(X(a.x),Y(a.z),u,v);
          if(i<=next || u<0 || v<0 || u>w || v>h)continue;
          dot(u,v,4,'#091f2b');
          dot(u,v,2.5,'#88f8ec');
          if(this.expanded && Math.hypot(u-X(a.x),v-Y(a.z))>60){
            c.font='bold 11px "Segoe UI",sans-serif';
            c.textAlign='left';
            c.setLineDash([]);
            c.strokeStyle='#081f2a';c.lineWidth=3;
            const label=(i+1)+' · '+b.y+' m';
            c.strokeText(label,u+6,v-4);
            c.fillStyle='#cbfffb';c.fillText(label,u+6,v-4);
            c.lineWidth=1.7;c.setLineDash([4,3]);
          }
        }
        c.setLineDash([]);
      }
      const diversion=snap.natureFlight?.diversion;
      if(diversion)marker(diversion.x,diversion.z,'#6bf6ca','gate');
      if(snap.nature==='search' && snap.natureFlight && snap.natureFlight.progress<.5){
        c.beginPath();c.arc(X(goal.x),Y(goal.z),goal.radius*px,0,tau);
        c.fillStyle='#ffce591f';c.fill();c.strokeStyle='#ffce59';c.stroke();
      }
      if(snap.nature==='hurricane'){
        for(const r of [360,800]){
          c.strokeStyle='#d5eeffac';c.lineWidth=2;
          c.beginPath();c.arc(X(0),Y(0),r*px,0,tau);c.stroke();
        }
      }
      if(snap.wildfire){
        const {village,cells}=snap.wildfire;
        for(const cell of cells)if(cell.heat>0)dot(X(cell.x),Y(cell.z),Math.max(3,14*px),'#ff652d');
        marker(village.x,village.z,'#7de1be','gate');
      }
      c.strokeStyle='#ffcb62';c.lineWidth=1.5;c.setLineDash([5,4]);
      line(w/2,h/2,X(goal.x),Y(goal.z));
      c.setLineDash([]);
      marker(goal.x,goal.z,'#ffcb62','gate');
      c.restore();
    }
    if(snap.volcano){
      // Show the active window only. At taxi zoom the ring is the actual boarding radius.
      const e=snap.volcano,home=e.phase==='extract';
      const color=home?'#6cedb8':'#ffd460';
      // Keep the hazard anchored to the vent, even when only its rim is on the chart.
      const ventX=X(e.ventX),ventY=Y(e.ventZ),radius=e.dangerRadius*px;
      if(ventX+radius>=0 && ventY+radius>=0 && ventX-radius<=w && ventY-radius<=h){
        const warning=Math.max(0,1-e.surgeIn/8);
        const pulse=warning*(.5-.5*Math.cos(snap.missionTime*tau));
        c.save();
        c.beginPath();
        c.arc(ventX,ventY,radius,0,tau);
        c.fillStyle='rgba(238,70,27,'+(.11+.19*e.surge)+')';
        c.fill();
        c.setLineDash([5,3]);
        c.strokeStyle='#481e19';
        c.lineWidth=3+1.5*pulse;
        c.stroke();
        c.lineWidth=1.4+1.5*pulse;
        c.strokeStyle='rgb(255,'+Math.round(102+84*pulse)+',66)';
        c.stroke();
        c.setLineDash([]);
        c.translate(ventX,ventY);
        c.beginPath();
        c.moveTo(-8,6);c.lineTo(-3,-4);c.lineTo(0,-2);c.lineTo(3,-4);c.lineTo(8,6);c.closePath();
        c.fillStyle='#442622';c.fill();c.stroke();
        dot(0,-6,2+pulse,'#ffca64');
        c.restore();
      }
      c.save();
      c.strokeStyle=color;
      c.lineWidth=1.5;
      c.setLineDash([4,4]);
      line(w/2,h/2,X(e.x),Y(e.z));
      c.setLineDash([]);
      c.beginPath();
      c.arc(X(e.x),Y(e.z),Math.max(9,e.radius*px),0,tau);
      c.fillStyle=home?'#6cedb822':'#ffd46022';
      c.fill();c.stroke();
      c.restore();
      marker(e.x,e.z,color,home?'extract':'rescue');
    }else for (const obj of snap.objectives) {
      if(obj.completed || (obj.type==='extract' && (chart || snap.gate || snap.sortie==='dogfight'))) continue;
      marker(obj.x,obj.z,obj.type==='extract'?'#6cedb8':obj.type==='rescue'?'#ffd460':'#ff9966',obj.type);
    }
    if (snap.gate) marker(snap.gate.x,snap.gate.z,'#ffd05a','gate');
    if(snap.arena && this.expanded) {
      // Ash-grey crosses indicate settled aircraft, never live targets.
      c.save();
      for(const site of snap.arena.sites){
        const x=X(site.x),y=Y(site.z);
        if(x<6 || x>w-6 || y<6 || y>h-6)continue;
        c.beginPath();
        c.moveTo(x-4,y-4);c.lineTo(x+4,y+4);
        c.moveTo(x-4,y+4);c.lineTo(x+4,y-4);
        c.strokeStyle='#16232a';c.lineWidth=4;c.stroke();
        c.strokeStyle='#c6c4bd';c.lineWidth=1.6;c.stroke();
      }
      c.restore();
      // Match only contacts supplied by the simulation. Rank order changes on kills.
      const {ranks,teams} = snap.arena;
      const pilots = (snap.allies ?? []).map(p=>({
        x:X(p.x), y:Y(p.z), friendly:p.friendly, callsign:ranks.find(r=>r.slot===p.slot)?.name
      }));
      const occupied = [
        {x:w/2,y:h/2,rx:14,ry:14}, {x:14,y:14,rx:12,ry:12},
        ...pilots.map(({x,y})=>({x,y,rx:6,ry:6}))
      ];
      if(hop)occupied.push({x:67,y:badgeY,rx:39,ry:9});
      c.save();
      c.font='600 11px "Segoe UI",sans-serif';
      c.textAlign='center';
      c.textBaseline='middle';
      for(const {x,y,friendly,callsign} of pilots) {
        if(!callsign || x<9 || x>w-9 || y<10 || y>h-10) continue;
        const name=teams ? (friendly?'ALLY · ':'FOE · ')+callsign : callsign;
        const rx=Math.ceil(c.measureText(name).width/2)+4, ry=8;
        // Keep the perimeter clear for off-chart arrows. Drop crowded labels first.
        for(const [u,v] of [[x+rx+8,y],[x-rx-8,y],[x,y-18],[x,y+18]]) {
          if(u-rx<16 || u+rx>w-16 || v-ry<16 || v+ry>h-16) continue;
          if(occupied.some(b=>Math.abs(b.x-u)<b.rx+rx+1 && Math.abs(b.y-v)<b.ry+ry+1)) continue;
          occupied.push({x:u,y:v,rx,ry});
          c.fillStyle='#071e2beb';
          c.fillRect(u-rx,v-ry,2*rx,2*ry);
          c.fillStyle=friendly?'#90eeff':'#ffd6d4';
          c.fillText(name,u,v);
          break;
        }
      }
      c.restore();
    }
    const combat=snap.arena || snap.duel || snap.sortie==='dogfight';
    if(!combat){
      for(const contact of snap.allies ?? []) {
        if(contact.friendly) marker(contact.x,contact.z,'#41deff','friendly');
        else marker(contact.x,contact.z,contact.integrity<=50?'#ffb03a':'#41deff','ally');
      }
      for(const enemy of snap.enemies) if(enemy.hpRatio>0) marker(enemy.x,enemy.z,'#ff6863','enemy');
    }
    // Aircraft in close formation often project to the same pixel at valley
    // scale. Keep the bearing legible outside the ownship silhouette.
    const guiding=alpine && !!snap.airfield && !!snap.allies?.length;
    if(this.guide.hidden===guiding)this.guide.hidden=!guiding;
    if(guiding){
      this.pilots=snap.allies!;
      const pilot=this.tracking?(this.pilots.find(p=>p.pilotId===this.following)??this.pilots[0]):undefined;
      const i=pilot?this.pilots.indexOf(pilot):-1;
      this.following=pilot?.pilotId;
      const caption=pilot?(pilot.lead?'Lead · ':'Wing · ')+pilot.pilotName:'Find a pilot';
      const hint=i===this.pilots.length-1?'Hide pilot bearing':'Show next pilot';
      if(this.guide.title!==hint)this.guide.title=hint;
      if(this.callsign.textContent!==caption)this.callsign.textContent=caption;
      const cue=pilot && formationGuide(pilot,snap.shipX,(snap.airfield!.asl??datum)-datum,snap.shipZ);
      const readout=cue?.readout??'Bearing off';
      if(this.vector.textContent!==readout)this.vector.textContent=readout;
      if(cue && cue.range>=1){
        const dx=Math.sin(cue.angle),dy=-Math.cos(cue.angle);
        const radius=Math.min(Math.max(cue.range*px,19),(w/2-8)/Math.abs(dx),(h/2-8)/Math.abs(dy));
        c.save();
        c.translate(w/2+dx*radius,h/2+dy*radius);
        c.rotate(cue.angle);
        c.beginPath();c.moveTo(-5,3);c.lineTo(0,-5);c.lineTo(5,3);c.lineTo(0,1);c.closePath();
        c.lineWidth=3;c.strokeStyle='#032430';c.stroke();
        c.fillStyle='#75ffec';c.fill();c.restore();
      }
    }
    const radar=snap.breakwater?.radar;
    if(radar)marker(radar.x,radar.z,snap.breakwater?.radarHp?'#ffac67':'#99acb0',snap.breakwater?.coastalStrike?'battery':'radar');
    const depot=snap.breakwater?.fuel;
    if(depot)marker(depot.x,depot.z,snap.breakwater?.fuelHp?'#7ff5e5':'#99acb0','fuel');
    const next=snap.breakwater?.target;
    if(next)marker(next.x,next.z,'#ffda68','breakwater');
    dot(14,14,10,'#041d29ca');
    c.fillStyle='#f9f5e8'; c.font='bold 10px "Segoe UI"'; c.textAlign='center'; c.fillText('N',14,18);
    if(hop){
      const seconds=Math.ceil(remaining);
      if(this.hopSeconds!==seconds || this.hopSector!==sector){
        this.hopSeconds=seconds;
        this.hopSector=sector;
        this.hopLabel='NEXT '+(this.hopSector%3+1)+' · '+seconds+'s';
        this.canvas.setAttribute('aria-label',mapLabel+' · '+this.hopLabel);
      }
      c.fillStyle='#041d29ed';
      c.fillRect(28,badgeY-9,78,18);
      c.fillStyle=previewTint;
      c.fillText(this.hopLabel,67,badgeY+4);
    }else if(this.hopLabel){
      this.hopLabel='';
      this.hopSector=-1;
      this.canvas.setAttribute('aria-label',mapLabel);
    }
    if(combat)this.drawTraffic(snap,w,h,px);
    if(snap.arena && !snap.arena.waitingForRespawn && snap.arena.signal!=='lost'){
      for(const survivor of snap.arena.survivors??[]){
        if(survivor.signal>0 && !survivor.savedBy)marker(survivor.x,survivor.z,'#67ffe2','beacon');
      }
    }
    if(flags && snap.arena){
      for(const team of flagTeams){
        const base=flags.bases[team],color=flagColors[team];
        if(!base.carrier){
          marker(base.x,base.z,color,'flag');
          continue;
        }
        marker(base.x,base.z,color,'gate');
        if(snap.arena.signal==='lost')continue;
        if(base.carrier===snap.arena.playerId){
          marker(snap.shipX,snap.shipZ,color,'carried');
        }else{
          const slot=snap.arena.ranks.find(r=>r.id===base.carrier)?.slot;
          const contact=slot===undefined?undefined:snap.allies?.find(p=>p.slot===slot);
          if(contact)marker(contact.x,contact.z,color,'carried');
        }
      }
    }
    c.save();
    c.translate(w/2,h/2);
    c.rotate(snap.headingDeg*Math.PI/180);
    c.beginPath();
    c.moveTo(0,-11);
    for(const [x,y] of [[2,-8],[2,-3],[10,1],[10,3],[2,2],[1.5,6],[4,8],[4,9],[0,8],[-4,9],[-4,8],[-1.5,6],[-2,2],[-10,3],[-10,1],[-2,-3],[-2,-8]]) c.lineTo(x,y);
    c.closePath(); c.fillStyle='#fffdf2'; c.strokeStyle='#102733'; c.lineWidth=3;
    c.stroke(); c.fill(); c.restore();
  }
}
