import type {Formation} from './Formation';
import type {FireMission} from './FireMission';
import {multiplayer} from '../net/MultiplayerClient';

type Flight = Pick<Formation,'flightId'|'joinedId'>;
type Tanker = Pick<FireMission,'guest'|'release'|'sync'|'snapshot'|'acceptDrop'>;
type Link = Pick<typeof multiplayer,'room'|'isHost'|'mySeat'|'players'|'sendGameEvent'|
  'getLatestSnapshot'|'getInterpolatedWingmen'>;

/** One fire on the lead, one water tank per pilot. The existing formation
 * snapshot transports the incident at 4 Hz, independently of the pose rate.
 * Only the brief release command travels from wingman to lead. */
export class FireCoop {
  private untilSync=0;
  private previous:unknown;
  private lastRelease?:number;
  private nextFinal=0;
  constructor(private flight:Flight,private fire:Tanker,private net:Link=multiplayer){
    fire.guest=net.mySeat==='wingman';
  }

  update(dt:number){
    if(!this.fire.guest){
      this.untilSync-=dt;
      if(this.fire.release)this.untilSync=0;
      return;
    }
    this.read();
    const id=this.flight.joinedId,drop=this.fire.release,host=this.net.room?.hostId;
    if(id===undefined || !host || !drop || drop.id===this.lastRelease)return;
    if(this.net.sendGameEvent('waterDrop',{flightId:id,drop},host))this.lastRelease=drop.id;
  }

  read(){
    const id=this.flight.joinedId;
    const x=this.net.getLatestSnapshot()?.extra;
    if(id===undefined || x?.flightId!==id || x.nature!=='fire' || !x.fire || this.previous===x.fire)return;
    this.previous=x.fire;
    this.fire.sync(x.fire);
  }

  // Consume the interval only when a packet actually left the browser.
  snapshot(finished:boolean){
    // Physics stops on victory. Repeat the final report at 1 Hz so a
    // congested pilot can still catch up during the automatic debrief.
    if(finished ? performance.now()<this.nextFinal : this.untilSync>0)return;
    return this.fire.snapshot();
  }
  sent(finished:boolean){
    this.untilSync=.25;
    if(finished)this.nextFinal=performance.now()+1000;
  }

  receive(from:string,data:Record<string,unknown>){
    if(!this.net.isHost || data.flightId!==this.flight.flightId ||
       !this.net.players.some(p=>p.id===from && p.ready && p.seat==='wingman'))return false;
    const pilot=this.net.getInterpolatedWingmen(undefined,500).find(w=>
      w.id===from && w.flightId===this.flight.flightId && w.name==='free' && w.pose.hull>0);
    if(!pilot)return false;
    // Verify release against the relay-stamped sender's own recent pose.
    // Allow a short manoeuvre between the last pose and the drop. FireMission
    // checks terrain, payload, trajectory, cooldown and duplicate release IDs.
    const drop=data.drop as Partial<NonNullable<Tanker['release']>>|undefined;
    const a=drop?.from,b=drop?.to,t=drop?.seconds;
    if(!a || !b || !t || ![a.x,a.y,a.z,b.x,b.y,b.z,t].every(Number.isFinite) || t<=0)return false;
    const {pos,vel}=pilot.pose;
    if(Math.hypot(a.x-pos.x,a.y-pos.y,a.z-pos.z)>105 ||
       Math.hypot(b.x-a.x-vel.x*t,b.z-a.z-vel.z*t)>45+36*t)return false;
    if(!this.fire.acceptDrop(data.drop,from))return false;
    this.untilSync=0;
    return true;
  }
}
