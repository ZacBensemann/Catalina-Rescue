import {escortsId} from './FlightScores.ts';
import {crossedHull} from './Duel.ts';
import { Euler, MathUtils, Quaternion, Vector3 } from 'three';
import type { EnemyUnit, MissionEntities } from '../entities/MissionEntities';
import type {Difficulty} from '../types';

// Skill only affects combat. Formation keeping, terrain clearance, damage
// per shot and the decision to disengage when hurt are shared by all crews.
const skills = {
  cadet:   {turn: .91, pursuit: .42, range: 190, lead: .66, interval: .96},
  veteran: {turn: 1.08, pursuit: .7, range: 245, lead: .9, interval: .7},
  ace:     {turn: 1.25, pursuit: .93, range: 285, lead: 1, interval: .55},
} satisfies Record<Difficulty, object>;

type Ally = {position:Vector3,velocity:Vector3,integrity:number,pilotId?:string};

/** Dogfight companions. Keep a horizon-relative formation even when the player rolls. */
export class Escorts {
  readonly ships;
  private readonly targets:Ally[]=[];
  onWingHit?:(id:string,damage:number)=>void;

  // Human poses are valid only for the current simulation step.
  trackWing(id:string,position:Vector3,velocity:{x:number,y:number,z:number},hull:number){
    if(hull>0)this.targets.push({pilotId:id,position,velocity:new Vector3().copy(velocity),integrity:hull*100});
  }
  private readonly lastLead: Vector3;
  private readonly heading = new Vector3(0,0,-1);
  private readonly velocity = new Vector3();
  private readonly goal = new Vector3();
  private readonly nose = new Vector3();
  private readonly aim = new Vector3();
  private readonly attitude = new Euler(0,0,0,'YXZ');
  private readonly claimed = new Set<EnemyUnit>();

  private readonly terrain: (x:number,z:number)=>number;
  private readonly skill: typeof skills[Difficulty];

  private readonly duel:boolean;
  constructor(count: number, lead: Vector3, terrain: (x:number,z:number)=>number = () => 0, difficulty: Difficulty = 'veteran', duel=false) {
    this.duel=duel;
    this.skill = skills[difficulty] ?? skills.veteran;
    this.terrain = terrain;
    this.lastLead = lead.clone();
    this.ships = Array.from({length: count}, (_, i) => {
      const rank = 1 + Math.floor(i / 2);
      const offset = (i % 2 ? 1 : -1) * rank * 43;
      const trail = 42 * rank;
      const position = new Vector3(offset, 9 * rank, trail).add(lead);
      position.y = Math.max(position.y, this.floor(position.x,position.z));
      return { position, offset, trail, rank, quaternion: new Quaternion(),
        integrity:100, velocity:new Vector3(0,0,-52),
        yaw: 0, pitch: 0, bank: 0, speed: 52, cooldown: 0.6 + i * 0.25 };
    });
    this.targets.push(...this.ships);
  }

  // In co-op one bandit per pair may pursue escorts. In duels every
  // fighter compares both pilots, falling back to the lead when closer.
  opponent(index:number,position:Vector3,lead:Vector3=this.lastLead){
    if((!this.duel && index%2===0) || !this.targets.length)return;
    let nearest=this.duel?position.distanceToSquared(lead):500**2;
    let selected:Ally|undefined;
    for(const ship of this.targets){
      const distance=position.distanceToSquared(ship.position);
      if(ship.integrity>0 && distance<nearest){
        nearest=distance;
        selected=ship;
      }
    }
    return selected;
  }

  // Test the whole tracer step so a slow frame cannot skip a companion.
  absorb(end:Vector3,velocity:Vector3,dt:number,damage:number,entities:MissionEntities){
    const length2=velocity.lengthSq();
    let closest=Infinity;
    let struck:Ally|undefined;
    for(const ship of this.targets){
      if(ship.integrity<=0)continue;
      if(this.duel){
        // Both duel pilots use the same moving-target sweep and hull radius.
        if(crossedHull(end,velocity,dt,ship.position,ship.velocity,10.5))struck=ship;
        continue;
      }
      const relative=this.aim.subVectors(ship.position,end);
      const t=length2 ? MathUtils.clamp(relative.dot(velocity)/length2,-dt,0) : 0;
      if(t<closest && relative.addScaledVector(velocity,-t).lengthSq()<8**2){
        struck=ship;
        closest=t;
      }
    }
    if(!struck)return false;
    if(struck.pilotId){
      this.onWingHit?.(struck.pilotId,damage);
      entities.spawnFireFlash(end.clone(),0xffbe69,2.5,.18);
      return true;
    }
    struck.integrity=Math.max(0,struck.integrity-damage);
    if(struck.integrity===0)entities.spawnExplosion(struck.position.clone(),0xff7835,22,8);
    else entities.spawnFireFlash(end.clone(),0xffbe69,2.5,.18);
    return true;
  }

  private floor(x:number,z:number) {
    return Math.max(22, this.terrain(x,z) + 14);
  }

  update(dt:number, lead:Vector3, rotation:Quaternion, entities:MissionEntities):void {
    this.targets.length=this.ships.length;
    if (dt <= 0 || !this.ships.length) return;
    const {heading,velocity,nose,goal,aim} = this;
    velocity.subVectors(lead, this.lastLead).divideScalar(dt).clampLength(0,110);
    this.lastLead.copy(lead);
    nose.set(0,0,-1).applyQuaternion(rotation).setY(0);
    if (nose.lengthSq() > 0.02) heading.copy(nose).normalize();
    this.claimed.clear();
    for (const ship of this.ships) {
      if(ship.integrity<=0)continue;
      const p = ship.position;
      let target: EnemyUnit | undefined;
      let best = Infinity;
      if (ship.integrity>30 && p.distanceTo(lead) < 530) {
        for (const e of entities.enemies) {
          if (e.hp <= 0 || e.position.distanceToSquared(lead) > 460 ** 2) continue;
          const score = p.distanceTo(e.position) + (this.claimed.has(e) ? 180 : 0);
          if (score < best) { best = score; target = e; }
        }
      }
      if (target) {
        this.claimed.add(target);
        goal.copy(target.position).addScaledVector(target.velocity, this.skill.pursuit);
        goal.y = Math.max(goal.y, 39);
      } else {
        goal.copy(lead).addScaledVector(heading, -ship.trail).addScaledVector(velocity, 1.25);
        goal.x -= heading.z * ship.offset;
        goal.z += heading.x * ship.offset;
        goal.y += ship.rank * 9;
      }
      for (const other of this.ships) {
        if (other.integrity<=0 || other === ship || p.distanceToSquared(other.position) >= 32 ** 2) continue;
        goal.y += ship.offset > other.offset ? 28 : -28;
      }
      // Sample ahead of the actual path as well as the destination.
      nose.set(0,0,-1).applyQuaternion(ship.quaternion);
      const ahead = this.floor(p.x + nose.x * 75, p.z + nose.z * 75);
      goal.y = Math.max(goal.y, this.floor(goal.x, goal.z), ahead);
      goal.sub(p);
      const desiredYaw = Math.atan2(-goal.x, -goal.z);
      const error = desiredYaw - ship.yaw;
      const turn = Math.atan2(Math.sin(error), Math.cos(error));
      const pitch = Math.atan2(goal.y, Math.max(10, Math.hypot(goal.x,goal.z)));
      const turnLimit=dt*(target ? this.skill.turn : 1.08);
      ship.yaw += MathUtils.clamp(turn,-turnLimit,turnLimit);
      ship.pitch = MathUtils.damp(ship.pitch, MathUtils.clamp(pitch,-0.6,0.75), 3,dt);
      ship.bank = MathUtils.damp(ship.bank, MathUtils.clamp(turn*1.65,-1.04,1.04), 4,dt);
      ship.quaternion.setFromEuler(this.attitude.set(ship.pitch,ship.yaw,ship.bank));
      nose.set(0,0,-1).applyQuaternion(ship.quaternion);
      const speed = target ? 65 : MathUtils.clamp(goal.length()/1.25,30,99);
      ship.speed = MathUtils.damp(ship.speed, speed, 2,dt);
      ship.velocity.copy(nose).multiplyScalar(ship.speed);
      p.addScaledVector(ship.velocity,dt);
      p.y = Math.max(p.y,this.floor(p.x,p.z));
      ship.cooldown -= dt;
      if (target && ship.cooldown <= 0) {
        const distance = p.distanceTo(target.position);
        if (distance > this.skill.range) continue;
        aim.subVectors(target.position,p).addScaledVector(target.velocity,distance/270*this.skill.lead).normalize();
        if (nose.dot(aim) > 0.84) {
          entities.spawnPlayerProjectile(goal.copy(p).addScaledVector(nose,5),aim,270,6,0,false,false,escortsId);
          ship.cooldown = this.skill.interval;
        }
      }
    }
  }
}
