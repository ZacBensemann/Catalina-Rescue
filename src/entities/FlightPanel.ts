import {CanvasTexture,Euler,LinearFilter,SRGBColorSpace,type Quaternion} from 'three';

// Scale limits are dial graduations, not aircraft speed limits.
const faces={
  cessna:   {name:'C172   •   SKYHAWK',  metal:'#786f61',knots:160},
  spitfire: {name:'SPITFIRE   •   RAF',  metal:'#384641',knots:360},
  zero:     {name:'A6M   •   ZERO',       metal:'#284840',knots:320},
  corsair:  {name:'F4U   •   CORSAIR',    metal:'#33434b',knots:400},
  mustang:  {name:'P-51D   •   MUSTANG', metal:'#3e4534',knots:440},
  mitchell: {name:'B-25   •   MITCHELL', metal:'#49503b',knots:300},
};
const rad=Math.PI/180;
const dials=['KNOTS','BANK','ALT M','HDG','PWR %','GEAR'];
const clamp=(x:number)=>Math.max(0,Math.min(x,1));
type Ctx=CanvasRenderingContext2D;

function disc(c:Ctx,r:number,fill:string|CanvasGradient){
  c.fillStyle=fill;
  c.beginPath();
  c.arc(0,0,r,0,2*Math.PI);
  c.fill();
}

function text(c:Ctx,s:string,y:number,size:number,color:string){
  c.font='bold '+size+'px "Consolas", monospace';
  c.fillStyle=color;
  c.fillText(s,0,y);
}

// Stamped instrument mount. The dial hides its middle, leaving four
// chamfered ears under the slotted screws.
function mount(c:Ctx,night:boolean){
  c.beginPath();
  c.moveTo(-56,-70);
  c.lineTo(56,-70);c.lineTo(70,-56);
  c.lineTo(70,56);c.lineTo(56,70);
  c.lineTo(-56,70);c.lineTo(-70,56);
  c.lineTo(-70,-56);c.lineTo(-56,-70);
  c.lineWidth=5;
  c.strokeStyle='#020608ae';
  c.stroke();
  const rim=c.createLinearGradient(-30,-70,30,70);
  rim.addColorStop(0,night?'#976345':'#839189');
  rim.addColorStop(.48,night?'#4b382e':'#414f50');
  rim.addColorStop(1,'#0b0e0e');
  c.lineWidth=2;
  c.strokeStyle=rim;
  c.stroke();
  c.fillStyle=night?'#221812':'#202a2c';
  c.fill();
}

export class FlightPanel {
  readonly texture:CanvasTexture;
  private readonly face:typeof faces[keyof typeof faces];
  private readonly count:number;
  private readonly scale:number;
  private readonly fixed=document.createElement('canvas');
  private readonly live=document.createElement('canvas');
  private readonly ctx:Ctx;
  private readonly euler=new Euler();
  private night?:boolean;
  private ink='';
  private needle='';

  constructor(model:keyof typeof faces){
    this.face=faces[model];
    this.count=model==='mitchell'?6:5;
    this.scale=this.count===6?1.1:1;
    this.fixed.width=this.live.width=this.count===6?1024:768;
    this.fixed.height=this.live.height=256;
    this.ctx=this.live.getContext('2d',{alpha:false})!;
    this.ctx.textAlign='center';
    this.texture=new CanvasTexture(this.live);
    this.texture.colorSpace=SRGBColorSpace;
    this.texture.generateMipmaps=false;
    this.texture.minFilter=LinearFilter;
    this.backplate(false);
    this.ctx.drawImage(this.fixed,0,0);
  }

  private center(c:Ctx,i:number){
    c.save();
    c.translate((i+.5)*this.live.width/this.count,118);
    c.scale(this.scale,this.scale);
  }

  // Cache the engraved scales, metal, recessed rings and fasteners. Only
  // moving elements are redrawn between changes of instrument lighting.
  private backplate(night:boolean){
    this.night=night;
    this.ink=night?'#ffd28c':'#fff6d9';
    this.needle=night?'#ff7a38':'#ffa141';
    const c=this.fixed.getContext('2d')!,w=this.fixed.width;
    const paint=c.createLinearGradient(0,0,0,256);
    paint.addColorStop(0,night?'#181514':'#171e1c');
    paint.addColorStop(.45,night?'#38251e':this.face.metal);
    paint.addColorStop(1,night?'#120f0e':'#232722');
    c.fillStyle=paint;
    c.fillRect(0,0,w,256);
    c.textAlign='center';
    // Recessed flange below the glare shield, interrupted by the nameplate.
    const span=w/2-126;
    for(const start of [0,w-span]){
      c.fillStyle='#030709c0';
      c.fillRect(start,20,span,3);
      c.fillStyle=night?'#99664466':'#a3b6ad66';
      c.fillRect(start,23,span,1.5);
      for(let j=0;j<3;j++){
        c.save();
        c.translate(start+16+(span-32)*j/2,21);
        disc(c,5,'#090c0d');
        disc(c,3.5,night?'#694632':'#606d6c');
        c.translate(-.5,-1.5);
        disc(c,1.8,night?'#ca8b55':'#bdc3b8');
        c.restore();
      }
    }
    c.save();
    c.translate(w/2,0);
    // Recess the manufacturer's plate under the instrument coaming.
    c.fillStyle=night?'#65442d':'#8a9182';
    c.fillRect(-119,6,238,27);
    c.fillStyle='#131816';
    c.fillRect(-118,5,236,26);
    c.fillStyle=night?'#9d7248':'#c3c1ab';
    c.fillRect(-111,16,4,4);
    c.fillRect(107,16,4,4);
    text(c,this.face.name,24,17,this.ink);
    c.restore();
    for(let i=0;i<this.count;i++){
      this.center(c,i);
      mount(c,night);
      // Directional contact shadow, then a rolled metal edge and dark gasket.
      c.save();
      c.translate(1,5);
      const shadow=c.createRadialGradient(0,0,65,0,0,78);
      shadow.addColorStop(0,'#020405dc');
      shadow.addColorStop(1,'#02040500');
      disc(c,78,shadow);
      c.restore();
      const metal=c.createLinearGradient(-36,-70,28,70);
      metal.addColorStop(0,night?'#73513b':'#acaea1');
      metal.addColorStop(.09,night?'#aa7950':'#dedbcc');
      metal.addColorStop(.19,night?'#432b21':'#505b5a');
      metal.addColorStop(.42,'#202526');
      metal.addColorStop(.8,'#080b0c');
      metal.addColorStop(1,night?'#4f3525':'#747873');
      disc(c,72,'#0b0d0e');
      disc(c,70,metal);
      disc(c,66,'#030506');
      const inner=c.createLinearGradient(0,-64,0,64);
      inner.addColorStop(0,'#050709');
      inner.addColorStop(.68,night?'#492819':'#273436');
      inner.addColorStop(1,night?'#915735':'#97a59f');
      disc(c,64,inner);
      const glass=c.createRadialGradient(-18,-26,0,0,0,62);
      glass.addColorStop(0,night?'#382219':'#203239');
      glass.addColorStop(.75,night?'#150f0c':'#0a1015');
      glass.addColorStop(1,night?'#4e2613':'#24323a');
      disc(c,62,glass);
      // The glass catches a soft, oblique reflection above the readout.
      // Paint under the scale so no highlight can wash out a graduation.
      const reflection=c.createLinearGradient(-25,-58,9,26);
      reflection.addColorStop(0,night?'#ffb05d24':'#c7eaff47');
      reflection.addColorStop(.37,night?'#ffb05d0d':'#c7eaff17');
      reflection.addColorStop(.39,'#c7eaff00');
      disc(c,61,reflection);
      // Reflected lip of the bezel, baked once along with the graduations.
      c.beginPath();
      c.arc(0,0,63,1.12*Math.PI,1.68*Math.PI);
      c.strokeStyle=night?'#bc733f':'#879991';
      c.lineWidth=1.6;
      c.stroke();
      for(const x of [-59,59])for(const y of [-59,59]){
        c.save();
        c.translate(x,y);
        disc(c,5,'#101413');
        disc(c,3.5,night?'#594b3a':'#848375');
        c.rotate(x*y*.001);
        c.fillStyle='#25241f';
        c.fillRect(-3,-.8,6,1.6);
        c.restore();
      }
      const compass=i===3,bank=i===1;
      const circular=compass||i===2||bank;
      // Ten-degree bank and heading marks. Altitude wraps every 1000 m;
      // power reads in tens of percent. Gear uses distinct UP and DOWN stops.
      const ticks=compass||bank?36:i===2||i===4?50:i===5?10:40;
      for(let j=0;j<(circular?ticks:ticks+1);j++){
        if(bank && j>9 && j<27)continue;
        c.save();
        c.rotate(rad*(circular?360*j/ticks:-135+270*j/ticks));
        const major=j%(compass||bank?3:5)===0;
        c.fillStyle=i===5 && j===ticks?'#86ec9b':bank && j===0?this.needle:
          major?this.ink:night?'#be915e':'#b8bdb2';
        c.fillRect(major?-2:-1,-60,major?4:2,major?10:5);
        if(compass && j%9===0){
          c.translate(0,-42);
          c.rotate(-rad*j*10);
          text(c,'NESW'[j/9],4,13,j===0?this.needle:this.ink);
        }
        c.restore();
      }
      if(i===4){
        // The engine heat model enters combat power above 88% throttle.
        c.beginPath();
        c.arc(0,0,47,rad*(-225+270*.88),rad*45);
        c.strokeStyle=night?'#fa6540':'#ff6848';
        c.lineWidth=3;
        c.stroke();
      }
      c.restore();
    }
  }

  private horizon(c:Ctx,pitch:number,roll:number){
    c.save();
    c.beginPath();
    c.arc(0,0,48,0,2*Math.PI);
    c.clip();
    // Aircraft roll is about local +Z. A right bank has negative roll,
    // so the horizon must rise to the right on the Y-down canvas.
    c.rotate(roll);
    c.translate(0,Math.max(-46,Math.min(46,pitch*66)));
    c.fillStyle=this.night?'#254456':'#427996';
    c.fillRect(-50,-105,100,105);
    c.fillStyle=this.night?'#583621':'#98613c';
    c.fillRect(-50,0,100,105);
    c.fillStyle=this.ink;
    c.fillRect(-50,-1.5,100,3);
    for(const y of [-24,-12,12,24])c.fillRect(-10,y-1,20,2);
    c.restore();
    c.fillStyle='#ffce51';
    c.fillRect(-41,-2,27,4);
    c.fillRect(14,-2,27,4);
    disc(c,4,'#ffce51');
  }

  // Called by each airframe's existing instrument timer, using game units.
  update(q:Quaternion,power:number,speed:number,altitude:number,night:boolean,running:boolean,gearExtension:number){
    if(this.night!==night)this.backplate(night);
    const c=this.ctx;
    c.drawImage(this.fixed,0,0);
    const e=this.euler.setFromQuaternion(q,'YXZ');
    const knots=speed*1.94384,heading=(360-e.y/rad)%360;
    const throttle=running?clamp(power):0;
    for(let i=0;i<this.count;i++){
      this.center(c,i);
      let value:string;
      if(i===1){
        this.horizon(c,e.x,e.z);
        value=Math.round(-e.z/rad)+'°';
      }else{
        let angle:number;
        switch(i){
          case 0: angle=-135+270*clamp(knots/this.face.knots); value=String(Math.round(knots));break;
          case 2: angle=altitude*.36; value=String(Math.round(altitude));break;
          case 3: angle=heading; value=String(Math.round(heading)%360).padStart(3,'0');break;
          case 4: angle=-135+270*throttle; value=running?String(Math.round(100*throttle)):'OFF';break;
          default: angle=-135+270*clamp(gearExtension);value=gearExtension>=.999?'DOWN':gearExtension<=.001?'UP':'TRVL';
        }
        c.save();
        c.rotate(angle*rad);
        c.fillStyle=this.needle;
        c.beginPath();
        c.moveTo(-3.5,8);c.lineTo(-2,-43);c.lineTo(-5,-43);c.lineTo(0,-61);
        c.lineTo(5,-43);c.lineTo(2,-43);c.lineTo(3.5,8);
        c.fill();
        c.restore();
        disc(c,7,'#060708');
        disc(c,4,this.needle);
        // Keep the unit plate above the moving shaft, even at due north.
        const half=dials[i].length*5.5+2;
        c.fillStyle=this.night?'#180f09':'#091014';
        c.fillRect(-half,-32,half*2,23);
        text(c,dials[i],-15,18,this.ink);
      }
      // A narrow window leaves the compass rose and pointer tip visible.
      const size=value.length>4?22:value.length===4?25:28;
      const half=Math.max(27,Math.min(36,value.length*size*.3+4));
      const y=i===3?7:10;
      c.fillStyle=this.night?'#70452a':'#475151';
      c.fillRect(-half,y,half*2,29);
      c.fillStyle='#030607';
      c.fillRect(-half,y,half*2,27);
      text(c,value,y+22,size,i===5 && gearExtension>=.999?'#86ec9b':this.ink);
      c.restore();
    }
    this.texture.needsUpdate=true;
  }
}
