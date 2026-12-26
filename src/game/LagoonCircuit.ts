import type {PacificMap} from '../world/PacificMaps';
import * as THREE from 'three';
import type {Conditions,MissionConfig} from '../types';
import {CircuitTrial} from './CircuitTrial.ts';

export const start = new THREE.Vector3(-10, 76, 145);
export const courses:Record<PacificMap,{name:string,points:number[][]}>={
  lagoon:{name:'Lagoon Circuit',points:[
    [-10,76,-92], [-28,84,-340], [-138,98,-540], [-360,95,-642],
    [-589,90,-591], [-753,80,-395], [-755,69,-140], [-593,66,47],
    [-361,74,111], [-139,85,48],
  ]},
  spires:{name:'Needle Pass',points:[
    [-10,76,-105],[0,84,-393],[114,96,-658],[351,103,-775],
    [649,95,-768],[912,83,-638],[1032,72,-396],[962,66,-144],
    [737,68,-63],[523,83,-188],[296,90,-353],[30,79,-358],
  ]},
  reach:{name:'Storm Chase',points:[
    [-10,76,-145],[40,78,-484],[253,79,-807],[617,81,-902],
    [1006,84,-876],[1390,83,-706],[1598,80,-368],[1578,76,47],
    [1360,73,385],[997,72,579],[586,74,572],[261,76,380],
  ]},
  coral:{name:'Reef Run',points:[
    [-10,76,-115],[-51,70,-417],[-186,66,-653],[-352,65,-917],
    [-648,69,-1116],[-963,84,-1067],[-1162,93,-801],[-1223,87,-412],
    [-1145,75,22],[-1008,66,398],[-799,67,709],[-506,75,800],
    [-297,86,626],[-191,89,408],
  ]},
  fjord:{name:'Narrows Run',points:[
    [-10,76,-155],[-45,78,-550],[-145,80,-995],[-232,83,-1430],
    [-230,84,-1900],[-166,85,-2350],[-12,88,-2640],[205,86,-2810],
    [480,82,-2770],[645,79,-2530],[660,76,-2150],[557,75,-1690],
    [360,75,-1130],[120,76,-522],
  ]},
  rift:{name:'Rift Slalom',points:[
    [-10,76,-125],[72,76,-382],[289,79,-522],[623,81,-530],
    [1090,84,-409],[1610,86,-233],[2220,85,-191],[2790,81,-85],
    [3090,82,121],[3130,79,409],[2900,76,607],[2420,76,620],
    [1840,78,491],[1200,78,266],
  ]},
};
const radius = 54;

// A crossing counts only in the direction of travel. Evaluate the intersection
// with the gate plane so a frame that skips over the hoop still registers.
export class LagoonCircuit {
  readonly group = new THREE.Group();
  readonly gates:{center:THREE.Vector3,normal:THREE.Vector3}[];
  index = 0;
  private previous = start.clone();
  private offset = new THREE.Vector3();
  private active = new THREE.MeshBasicMaterial({color:0xffb236, toneMapped:false});
  private preview = new THREE.MeshBasicMaterial({color:0xb2fff4, transparent:true, opacity:0.62, depthWrite:false});
  private flags = new THREE.MeshBasicMaterial({color:0xfff9d8});
  private hoops: THREE.Group[] = [];
  private readonly timer?:CircuitTrial;
  get trial(){return this.timer?.hud;}

  constructor(region:PacificMap='lagoon',config?:MissionConfig) {
    const route=courses[region].points.map(([x,y,z])=>new THREE.Vector3(x,y,z));
    this.gates=route.map((center,i)=>({
      center,
      normal:(route[i+1]??center).clone().sub(route[i-1]??start).normalize(),
    }));
    const ring = new THREE.TorusGeometry(radius, 0.78, 6, 96);
    const stripe = new THREE.TorusGeometry(radius, 1, 6, 5, Math.PI / 20);
    for (const {center,normal} of this.gates) {
      const hoop = new THREE.Group();
      hoop.position.copy(center);
      hoop.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),normal);
      hoop.add(new THREE.Mesh(ring,this.active));
      for (let j=0;j<8;j++) {
        const band = new THREE.Mesh(stripe,this.flags);
        band.rotation.z = j*Math.PI/4 - Math.PI/40;
        hoop.add(band);
      }
      this.hoops.push(hoop);
      this.group.add(hoop);
    }
    this.refresh();
    if(config)this.timer=new CircuitTrial(region,config,this.gates.length,start,this.group);
  }

  private refresh() {
    this.hoops.forEach((hoop,i) => {
      hoop.visible = i === this.index || i === this.index+1;
      (hoop.children[0] as THREE.Mesh).material = i === this.index ? this.active : this.preview;
    });
  }

  advance(position: THREE.Vector3,time?:number,rotation?:THREE.Quaternion,assisted=false,conditions?:Conditions): number {
    const gate = this.gates[this.index];
    if (!gate) return 0;
    const {center,normal} = gate;
    const before = this.offset.subVectors(this.previous,center).dot(normal);
    const after = this.offset.subVectors(position,center).dot(normal);
    let points = 0;
    let crossing:number|undefined;
    if (before < 0 && after >= 0) {
      const fraction=-before/(after-before);
      const miss = this.offset.lerpVectors(this.previous,position,fraction).distanceTo(center);
      if (miss <= radius) {
        crossing=fraction;
        points = 100 + Math.round(100*(1-miss/radius));
        this.index++;
        this.refresh();
      }
    }
    if(this.timer && time!==undefined && rotation)this.timer.step(time,position,rotation,assisted,conditions,crossing);
    this.previous.copy(position);
    return points;
  }

  guidance(position: THREE.Vector3) {
    const gate = this.gates[this.index];
    if (!gate) return undefined;
    const delta = this.offset.subVectors(gate.center,position);
    return {
      number:this.index+1, total:this.gates.length, x:gate.center.x, z:gate.center.z,
      distance:delta.length(), bearing:THREE.MathUtils.radToDeg(Math.atan2(delta.x,-delta.z)),
      height:delta.y, missed:delta.dot(gate.normal)<0,
    };
  }
}
